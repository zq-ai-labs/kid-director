'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RT_VOICE_SUBPROTOCOL,
  type ProductSource,
  type RtActionBatch,
  type RtActionReceipt,
  type RtActionStep,
  type RtAsyncJobState,
  type RtBudgetState,
  type RtCapabilityManifest,
  type RtCaptureResponse,
  type RtClientControlMessage,
  type RtControlMode,
  type RtPinnedDomainState,
  type RtPolicyNegotiationResult,
  type RtServerControlMessage,
  type RtSessionCreateResponse,
  type RtTimelineEntry,
  type RtVoiceEpochs,
  type RtVoiceProfileConfig,
} from '@kid-director/shared';
import type { ActiveGuideHighlight } from '@/components/GuideOverlay';
import { getApiBase } from '@/lib/api';
import { RtAudioEngine, detectMicCapability, type MicCapabilityMode } from './audio-engine';
import { attachIntentHandOffListeners } from './control-manager';

export type RtCapabilityExecutor = (
  step: RtActionStep
) => Promise<{ ok: boolean; message?: string; data?: Record<string, unknown>; validationErrors?: string[] }> | {
  ok: boolean;
  message?: string;
  data?: Record<string, unknown>;
  validationErrors?: string[];
};

export interface UseRtVoiceOptions {
  product: ProductSource;
  profileCode?: string;
  sessionIdOrCode?: string;
  seatId?: string;
  route: string;
  viewState: string;
  pinnedDomainState: RtPinnedDomainState;
  capabilities: RtCapabilityManifest[];
  editRev: number;
  listOrderHash?: string;
  executeCapability: RtCapabilityExecutor;
  onAssistantText?: (msg: { text: string; final: boolean; tag?: string; persona: string }) => void;
  onJobUpdate?: (job: RtAsyncJobState) => void;
  onGuardrailBlocked?: (code: string, message: string) => void;
  autoConnect?: boolean;
}

function buildRtWsUrl(wsPath: string): string {
  const base = getApiBase();
  if (base) {
    return `${base.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')}${wsPath}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${wsPath}`;
}

export function useRtVoice(opts: UseRtVoiceOptions) {
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [epochs, setEpochs] = useState<RtVoiceEpochs | null>(null);
  const [negotiation, setNegotiation] = useState<RtPolicyNegotiationResult | null>(null);
  const [budget, setBudget] = useState<RtBudgetState | null>(null);
  const [engineRuntime, setEngineRuntime] = useState<{
    activeEngine: 'dashscope-realtime' | 'compat-dual-brain';
    model: string;
    voice: string;
    upstreamConnected: boolean;
  } | null>(null);
  const [micMode, setMicMode] = useState<MicCapabilityMode>('unsupported');
  const [micActive, setMicActive] = useState(false);
  const [vadSpeaking, setVadSpeaking] = useState(false);
  const [activeGuide, setActiveGuide] = useState<ActiveGuideHighlight | null>(null);
  const [timeline, setTimeline] = useState<RtTimelineEntry[]>([]);
  const [lastNotice, setLastNotice] = useState<string | null>(null);
  const [jobs, setJobs] = useState<RtAsyncJobState[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const audioRef = useRef<RtAudioEngine | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const policyRevRef = useRef<number>(1);
  const controlRevRef = useRef<number>(1);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    setMicMode(detectMicCapability());
  }, []);

  const sendControl = useCallback((msg: RtClientControlMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const buildSnapshot = useCallback(() => {
    const cur = optsRef.current;
    return {
      route: cur.route,
      product: cur.product,
      viewState: cur.viewState,
      editRev: cur.editRev,
      listOrderHash: cur.listOrderHash,
      pinnedDomainState: cur.pinnedDomainState,
      capabilities: cur.capabilities,
      timestamp: new Date().toISOString(),
    };
  }, []);

  const runActionBatch = useCallback(
    async (batch: RtActionBatch) => {
      for (const step of batch.steps) {
        const cur = optsRef.current;
        // G0-2 端侧双重保护：人工编辑版本递增时绝不覆盖
        if (step.expectedEditRev !== undefined && cur.editRev > step.expectedEditRev) {
          const conflictReceipt: RtActionReceipt = {
            operationId: step.operationId,
            batchId: batch.batchId,
            capabilityId: step.capabilityId,
            status: 'conflict',
            scope: step.scope,
            generation: step.generation,
            policyRev: policyRevRef.current,
            editRev: cur.editRev,
            message: '检测到你刚刚手动编辑了输入内容，已停止自动覆盖',
            verifiedBy: 'L0',
            timestamp: new Date().toISOString(),
          };
          sendControl({ type: 'action.receipt', receipt: conflictReceipt });
          break;
        }

        try {
          const outcome = await cur.executeCapability(step);
          const receipt: RtActionReceipt = {
            operationId: step.operationId,
            batchId: batch.batchId,
            capabilityId: step.capabilityId,
            status: outcome.ok ? 'verified' : outcome.validationErrors ? 'validation_error' : 'blocked',
            scope: step.scope,
            generation: step.generation,
            policyRev: policyRevRef.current,
            editRev: optsRef.current.editRev,
            validationErrors: outcome.validationErrors,
            message: outcome.message,
            data: outcome.data,
            verifiedBy: 'L0',
            timestamp: new Date().toISOString(),
          };
          sendControl({ type: 'action.receipt', receipt });
          if (!outcome.ok) break;
        } catch (err) {
          sendControl({
            type: 'action.receipt',
            receipt: {
              operationId: step.operationId,
              batchId: batch.batchId,
              capabilityId: step.capabilityId,
              status: 'unknown',
              scope: step.scope,
              generation: step.generation,
              policyRev: policyRevRef.current,
              message: err instanceof Error ? err.message : '前端能力执行异常',
              verifiedBy: 'L0',
              timestamp: new Date().toISOString(),
            },
          });
          break;
        }
      }
    },
    [sendControl]
  );

  const connect = useCallback(async () => {
    if (connecting || wsRef.current?.readyState === WebSocket.OPEN) return;
    setConnecting(true);
    try {
      const cur = optsRef.current;
      const res = await fetch(`${getApiBase()}/api/rt-voice/v1/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product: cur.product,
          profileCode: cur.profileCode,
          sessionIdOrCode: cur.sessionIdOrCode,
          seatId: cur.seatId,
          capabilities: cur.capabilities,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setLastNotice(err.error || `建立 V2 语音会话失败 (HTTP ${res.status})`);
        return;
      }

      const data = (await res.json()) as RtSessionCreateResponse;
      sessionIdRef.current = data.sessionId;
      policyRevRef.current = data.epochs.policyRev;
      setSessionId(data.sessionId);
      setEpochs(data.epochs);
      setNegotiation(data.negotiation);
      setBudget(data.budget);
      setEngineRuntime({
        activeEngine: data.engineRuntime.activeEngine,
        model: data.engineRuntime.model,
        voice: data.engineRuntime.voice,
        upstreamConnected: data.engineRuntime.upstreamReady,
      });

      if (!audioRef.current) {
        audioRef.current = new RtAudioEngine({
          onUplinkFrame: (frame) => {
            const ws = wsRef.current;
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(frame);
            }
          },
          onVadChange: (speaking, durationMs) => {
            setVadSpeaking(speaking);
            sendControl({
              type: 'vad.state',
              speaking,
              durationMs,
              editRev: optsRef.current.editRev,
            });
          },
          onBargeInTriggered: (audioEpoch, playedMs) => {
            sendControl({ type: 'barge_in', audioEpoch, playedMs, reason: 'local_vad_barge_in' });
          },
          onError: (msg) => setLastNotice(msg),
        });
      }
      audioRef.current.setAudioEpoch(data.epochs.audioEpoch);

      const wsUrl = buildRtWsUrl(data.wsPath);
      const ws = new WebSocket(wsUrl, [RT_VOICE_SUBPROTOCOL, `ticket.${data.wsTicket}`]);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        sendControl({ type: 'snapshot.sync', snapshot: buildSnapshot() });
      };

      ws.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          audioRef.current?.enqueueDownlinkFrame(new Uint8Array(ev.data));
          return;
        }
        try {
          const msg = JSON.parse(String(ev.data)) as RtServerControlMessage;
          switch (msg.type) {
            case 'session.ready':
              policyRevRef.current = msg.epochs.policyRev;
              setEpochs(msg.epochs);
              setNegotiation(msg.negotiation);
              setBudget(msg.budget);
              setEngineRuntime(msg.engineRuntime);
              audioRef.current?.setAudioEpoch(msg.epochs.audioEpoch);
              break;
            case 'policy.updated':
              policyRevRef.current = msg.epochs.policyRev;
              setEpochs(msg.epochs);
              setNegotiation(msg.negotiation);
              if (msg.negotiation.effective.tier === 'I0' || msg.negotiation.effective.control === 'hand_off') {
                audioRef.current?.stopCapture(false);
                audioRef.current?.stopPlaybackImmediately();
                setMicActive(false);
              }
              if (msg.negotiation.denied.length > 0) {
                setLastNotice(msg.negotiation.denied[0].reason);
              }
              break;
            case 'budget.updated':
              setBudget(msg.budget);
              if (msg.budget.message) setLastNotice(msg.budget.message);
              break;
            case 'epochs.updated':
              setEpochs(msg.epochs);
              audioRef.current?.setAudioEpoch(msg.epochs.audioEpoch);
              break;
            case 'audio.stop':
              audioRef.current?.setAudioEpoch(msg.audioEpoch);
              audioRef.current?.stopPlaybackImmediately();
              break;
            case 'assistant.text':
              optsRef.current.onAssistantText?.({
                text: msg.text,
                final: msg.final,
                tag: msg.tag,
                persona: msg.persona,
              });
              break;
            case 'action.batch':
              void runActionBatch(msg.batch);
              break;
            case 'guide.highlight':
              setActiveGuide({
                operationId: msg.operationId,
                anchor: msg.anchor,
                parentAnchor: msg.parentAnchor,
                hint: msg.hint,
                verify: msg.verify,
                scope: msg.scope,
                generation: msg.generation,
              });
              break;
            case 'guide.clear':
              setActiveGuide(null);
              break;
            case 'job.update':
              setJobs((prev) => {
                const idx = prev.findIndex((j) => j.jobId === msg.job.jobId);
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = msg.job;
                  return next;
                }
                return [msg.job, ...prev].slice(0, 8);
              });
              optsRef.current.onJobUpdate?.(msg.job);
              break;
            case 'timeline.entries':
              setTimeline(msg.entries);
              break;
            case 'privacy.purged':
              setTimeline([]);
              setActiveGuide(null);
              setLastNotice('已触发隐私删敏/换席，上游实时上下文已强制重建洗忆');
              break;
            case 'guardrail.blocked':
              setLastNotice(msg.message);
              optsRef.current.onGuardrailBlocked?.(msg.code, msg.message);
              break;
            case 'error':
              setLastNotice(msg.message);
              break;
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setConnected(false);
        setMicActive(false);
        audioRef.current?.stopCapture(false);
      };
    } finally {
      setConnecting(false);
    }
  }, [buildSnapshot, connecting, runActionBatch, sendControl]);

  // 自动连接与清理
  useEffect(() => {
    if (opts.autoConnect !== false) {
      void connect();
    }
    return () => {
      const sid = sessionIdRef.current;
      wsRef.current?.close();
      wsRef.current = null;
      audioRef.current?.dispose();
      audioRef.current = null;
      if (sid) {
        void fetch(`${getApiBase()}/api/rt-voice/v1/sessions/${encodeURIComponent(sid)}`, {
          method: 'DELETE',
        }).catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 权威状态/视图变化时实时同步快照给 Coordinator
  useEffect(() => {
    if (!connected) return;
    sendControl({ type: 'snapshot.sync', snapshot: buildSnapshot() });
  }, [connected, opts.viewState, opts.editRev, opts.listOrderHash, opts.pinnedDomainState, buildSnapshot, sendControl]);

  // 真实意图级手势让权（仅在 auto 模式下监听，命中 ≤50ms 切 hand_off 且绝不自动抢回）
  useEffect(() => {
    const controlMode = negotiation?.effective.control;
    if (!connected || controlMode !== 'auto') return;

    return attachIntentHandOffListeners({
      enabled: true,
      onUserHandOff: (trigger) => {
        controlRevRef.current += 1;
        audioRef.current?.stopPlaybackImmediately();
        setActiveGuide(null);
        sendControl({
          type: 'control.handoff',
          controlRev: controlRevRef.current,
          trigger,
          editRev: optsRef.current.editRev,
        });
        setLastNotice('检测到你的手动操作，控制权已立即交还给你（HandOff）；如需恢复请点击「恢复协作」');
      },
    });
  }, [connected, negotiation?.effective.control, sendControl]);

  // 业务后置条件自动核销 Guide-Only 光圈（不以原始 click 误跳）
  const notifyGuideStepVerified = useCallback(
    (capabilityId: string, message?: string) => {
      if (!activeGuide) return;
      sendControl({
        type: 'action.receipt',
        receipt: {
          operationId: activeGuide.operationId,
          capabilityId,
          status: 'verified',
          scope: activeGuide.scope,
          generation: activeGuide.generation,
          policyRev: policyRevRef.current,
          editRev: optsRef.current.editRev,
          message: message || '已由小导演亲手完成本步操作！',
          verifiedBy: 'L0',
          timestamp: new Date().toISOString(),
        },
      });
      setActiveGuide(null);
    },
    [activeGuide, sendControl]
  );

  const patchProfile = useCallback(
    async (patch: Partial<RtVoiceProfileConfig>, explicitUserResume = false) => {
      const sid = sessionIdRef.current;
      if (!sid) return null;

      // 收权先行：本地零等待停麦停播
      if (patch.tier === 'I0' || patch.control === 'hand_off') {
        audioRef.current?.stopCapture(false);
        audioRef.current?.stopPlaybackImmediately();
        setMicActive(false);
        setActiveGuide(null);
      }

      const res = await fetch(`${getApiBase()}/api/rt-voice/v1/sessions/${encodeURIComponent(sid)}/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'If-Match': String(policyRevRef.current),
        },
        body: JSON.stringify({ desired: patch, explicitUserResume }),
      });

      if (res.status === 412) {
        const conflict = (await res.json().catch(() => ({}))) as { currentPolicyRev?: number };
        if (conflict.currentPolicyRev) {
          policyRevRef.current = conflict.currentPolicyRev;
        }
        return null;
      }

      if (!res.ok) return null;
      const result = (await res.json()) as RtPolicyNegotiationResult;
      policyRevRef.current = result.policyRev;
      setNegotiation(result);
      if (result.denied.length > 0) {
        setLastNotice(result.denied[0].reason);
      }
      return result;
    },
    []
  );

  const resumeControl = useCallback(
    (targetMode: Exclude<RtControlMode, 'hand_off'>) => {
      controlRevRef.current += 1;
      sendControl({
        type: 'control.resume',
        controlRev: controlRevRef.current,
        targetMode,
        snapshot: buildSnapshot(),
      });
      setLastNotice(
        targetMode === 'guide_only' ? '已恢复为「仅高亮引导（Guide-Only）」模式' : '已恢复「自动协作（Auto）」模式'
      );
    },
    [buildSnapshot, sendControl]
  );

  const startMic = useCallback(async () => {
    if (!audioRef.current) return { ok: false, reason: '音频引擎尚未就绪' };
    if (negotiation?.effective.tier === 'I0') {
      const msg = '当前档位为 I0（停用），请先开启 I1–I3 档位';
      setLastNotice(msg);
      return { ok: false, reason: msg };
    }
    const result = await audioRef.current.startCapture();
    setMicMode(result.mode);
    setMicActive(result.ok);
    if (!result.ok && result.reason) {
      setLastNotice(result.reason);
    }
    return result;
  }, [negotiation?.effective.tier]);

  const stopMic = useCallback(
    (commitTurn = true) => {
      audioRef.current?.stopCapture(commitTurn);
      setMicActive(false);
      if (commitTurn && audioRef.current) {
        sendControl({ type: 'audio.commit', audioEpoch: audioRef.current.currentAudioEpoch });
      }
    },
    [sendControl]
  );

  const sendUtterance = useCallback(
    (text: string, scope = 'default') => {
      const clean = text.trim();
      if (!clean) return;
      sendControl({
        type: 'utterance.text',
        text: clean,
        scope,
        editRev: optsRef.current.editRev,
      });
    },
    [sendControl]
  );

  const triggerBargeIn = useCallback(
    (scope?: string) => {
      const epoch = (audioRef.current?.currentAudioEpoch ?? epochs?.audioEpoch ?? 1) + 1;
      const playedMs = audioRef.current?.estimatePlayedMs() ?? 0;
      audioRef.current?.setAudioEpoch(epoch);
      audioRef.current?.stopPlaybackImmediately();
      sendControl({ type: 'barge_in', audioEpoch: epoch, playedMs, scope, reason: 'manual_barge_in' });
    },
    [epochs?.audioEpoch, sendControl]
  );

  const recallTimeline = useCallback(
    (query?: string) => {
      sendControl({ type: 'timeline.recall', query, limit: 20 });
    },
    [sendControl]
  );

  const uploadCaptureC1 = useCallback(
    async (payload: {
      imageDataUrl?: string;
      qualityScore: number;
      faceDetectedLocal: boolean;
      targetSeatId?: string;
    }): Promise<RtCaptureResponse | null> => {
      const sid = sessionIdRef.current;
      if (!sid) return null;
      const res = await fetch(`${getApiBase()}/api/rt-voice/v1/captures`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: sid,
          ...payload,
        }),
      });
      const data = (await res.json().catch(() => null)) as RtCaptureResponse | null;
      if (data?.summary) {
        setLastNotice(data.summary);
      }
      return data;
    },
    []
  );

  const purgePrivacy = useCallback(async (switchPrincipal = false) => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    await fetch(`${getApiBase()}/api/rt-voice/v1/sessions/${encodeURIComponent(sid)}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileCode: optsRef.current.profileCode,
        switchPrincipal,
        reason: switchPrincipal ? 'principal_switch' : 'manual_privacy_purge',
      }),
    });
  }, []);

  return {
    connected,
    connecting,
    sessionId,
    epochs,
    negotiation,
    budget,
    engineRuntime,
    micMode,
    micActive,
    vadSpeaking,
    activeGuide,
    clearGuide: () => setActiveGuide(null),
    notifyGuideStepVerified,
    timeline,
    jobs,
    lastNotice,
    clearNotice: () => setLastNotice(null),
    connect,
    patchProfile,
    resumeControl,
    startMic,
    stopMic,
    sendUtterance,
    triggerBargeIn,
    recallTimeline,
    uploadCaptureC1,
    purgePrivacy,
  };
}
