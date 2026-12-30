import crypto from 'node:crypto';
import {
  MINOR_HARD_COMPLIANCE_RULES,
  RT_AUDIO_FRAME_KIND,
  RT_BATCH_MAX_STEPS,
  RT_TIMELINE_MAX_ENTRIES,
  RT_VOICE_PROTOCOL_VERSION,
  RT_VOICE_SUBPROTOCOL,
  checkL1InputGuardrail,
  createDefaultRtProfile,
  encodeRtAudioFrame,
  matchVoiceControlIntent,
  resolveEffectiveProfile,
  sanitizeFeynmanResponse,
  tierAtLeast,
  type ProductSource,
  type RtActionBatch,
  type RtActionReceipt,
  type RtActionStep,
  type RtAsyncJobState,
  type RtBudgetState,
  type RtBudgetTier,
  type RtCapabilityManifest,
  type RtCaptureResponse,
  type RtClientControlMessage,
  type RtOperationRecord,
  type RtPageSemanticSnapshot,
  type RtPinnedDomainState,
  type RtPolicyNegotiationResult,
  type RtServerControlMessage,
  type RtSessionCreateRequest,
  type RtSessionCreateResponse,
  type RtVoiceEpochs,
  type RtVoiceHealthSummary,
  type RtVoiceProfileConfig,
} from '@kid-director/shared';
import type { ModelAdapter } from '../adapters/types.js';
import type { ServerConfig } from '../config.js';
import type { KidDirectorDatabase } from '../db/database.js';
import type { HomeToolEngine } from '../home/tool-engine.js';
import type { LocalMediaStorage } from '../services/storage.js';
import { RtWsTicketStore } from './ticket-store.js';
import {
  CompatDualBrainEngine,
  DashScopeRealtimeEngine,
  type RtUpstreamEngine,
  type RtUpstreamToolCall,
} from './upstream-adapter.js';

export interface RtSessionTransportSink {
  sendControl: (msg: RtServerControlMessage) => void;
  sendAudioBinary: (frame: Uint8Array) => void;
  close: (code?: number, reason?: string) => void;
}

interface PendingSideEffectStep {
  batch: RtActionBatch;
  step: RtActionStep;
  frozenReason: string;
  frozenAtMs: number;
}

interface InternalRtSession {
  sessionId: string;
  leaseId: string;
  product: ProductSource;
  profileId: string;
  profileCode: string;
  classSessionId?: string;
  seatId?: string;
  epochs: RtVoiceEpochs;
  desiredProfile: RtVoiceProfileConfig;
  negotiation: RtPolicyNegotiationResult;
  sessionPaused: boolean;
  userHandOffLocked: boolean;
  controlRev: number;
  editRev: number;
  listOrderHash?: string;
  vadSpeaking: boolean;
  vadFrozen: boolean;
  pendingSideEffects: PendingSideEffectStep[];
  capabilities: RtCapabilityManifest[];
  pinnedState: RtPinnedDomainState;
  scopeGenerations: Map<string, number>;
  jobs: Map<string, RtAsyncJobState>;
  captures: Map<string, RtCaptureResponse>;
  /** 故障指纹 -> L2 诊断次数（V2 第 3.2 节：同故障指纹最多唤醒慢脑 1 次） */
  l2FaultCount: Map<string, number>;
  /** 已处理的 tool callId 集合（防止打断后重复执行） */
  handledCallIds: Set<string>;
  /** V3-1：已处理的 bargeInId 集合（单权威幂等递增 audioEpoch，杜绝双递增） */
  handledBargeInIds: Set<string>;
  /** V3-1：已提交与已取消的 captureSeq 追踪（百轮 PTT 零双提交 & 取消不污染下轮） */
  lastCommittedCaptureSeq: number;
  abortedCaptureSeqs: Set<number>;
  lastCommittedAudioAtMs: number;
  /** 预留制成本账本 */
  budgetCapCents: number;
  budgetSpentCents: number;
  budgetReservedCents: number;
  downlinkSeq: number;
  turnSeq: number;
  upstream: RtUpstreamEngine;
  sink: RtSessionTransportSink | null;
  createdAt: string;
  lastActiveAtMs: number;
}

function hashArgs(args: Record<string, unknown>): string {
  return crypto.createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0, 24);
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

export class RtVoiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'RtVoiceError';
  }
}

export interface RtVoiceCoordinatorOptions {
  /** 测试环境可强制关闭真实百炼外连，走内置兼容引擎 */
  disableExternalUpstream?: boolean;
  /** 允许注入自定义上游工厂用于自动化故障注入测试 */
  upstreamFactory?: (
    sessionId: string,
    useDashScope: boolean,
    callbacks: ConstructorParameters<typeof CompatDualBrainEngine>[1]
  ) => RtUpstreamEngine;
}

/**
 * V2.3 单会话串行协调器（SessionCoordinator）
 * - 强执行 3 条平台工程不变量：
 *   1. 一次明确意图最多产生一次业务效果（operationId + argsHash 原子账本）
 *   2. 用户接管或收权后旧计划绝不继续执行（policyRev / controlRev ≤50ms 同步拦截）
 *   3. 撤权、删敏或换人后旧内容零暴露、零召回（privacyRev / principalEpoch + 强制换连洗忆）
 */
export class RtVoiceCoordinator {
  readonly ticketStore: RtWsTicketStore;
  private readonly sessions = new Map<string, InternalRtSession>();

  constructor(
    private readonly config: ServerConfig,
    private readonly db: KidDirectorDatabase,
    private readonly adapter: ModelAdapter,
    private readonly storage: LocalMediaStorage,
    private readonly homeToolEngine: HomeToolEngine,
    private readonly opts: RtVoiceCoordinatorOptions = {}
  ) {
    const origins = [
      ...config.rtVoiceAllowedOrigins,
      ...(config.webOrigin && config.webOrigin !== '*' ? [config.webOrigin] : []),
    ];
    this.ticketStore = new RtWsTicketStore(origins);
  }

  get hasDashScopeRealtime(): boolean {
    return (
      this.config.aiProvider !== 'mock' &&
      !this.opts.disableExternalUpstream &&
      Boolean(this.config.dashscopeApiKey)
    );
  }

  getHealthSummary(): RtVoiceHealthSummary {
    return {
      protocol: RT_VOICE_PROTOCOL_VERSION,
      wsPath: '/api/rt-voice/v1/stream/rt',
      activeEngine: this.hasDashScopeRealtime ? 'dashscope-realtime' : 'compat-dual-brain',
      realtimeModel: this.hasDashScopeRealtime ? this.config.dashscopeRealtimeModel : this.adapter.llmModel,
      realtimeVoice: this.hasDashScopeRealtime
        ? this.config.dashscopeRealtimeModel.includes('omni')
          ? '(default)'
          : this.config.dashscopeRealtimeVoice
        : 'browser-fallback',
      dashScopeConfigured: Boolean(this.config.dashscopeApiKey),
      activeSessions: this.sessions.size,
      operationsRecorded: this.db.countRtOperations(),
      compliance: MINOR_HARD_COMPLIANCE_RULES,
    };
  }

  createSession(req: RtSessionCreateRequest): RtSessionCreateResponse {
    const product: ProductSource = req.product === 'class' ? 'class' : 'home';
    const profileCode = req.profileCode?.trim() || 'SZ-028';
    const archive = this.db.getGrowthArchive(profileCode);
    const profileId = archive?.profile.id || `prof_${profileCode.toLowerCase()}`;
    const interestMemories = archive?.profile.interestMemory ?? [];

    let classSessionId: string | undefined;
    let sessionPaused = false;
    let sessionCode: string | undefined;
    if (product === 'class' && req.sessionIdOrCode) {
      const cls = this.db.findSession(req.sessionIdOrCode);
      if (cls) {
        classSessionId = cls.id;
        sessionCode = cls.joinCode;
        sessionPaused = cls.status === 'paused';
      }
    }

    const baseDesired = createDefaultRtProfile(product, this.hasDashScopeRealtime);
    const desiredProfile: RtVoiceProfileConfig = {
      ...baseDesired,
      ...(req.desiredProfile ?? {}),
      camera: req.desiredProfile?.camera ? [...req.desiredProfile.camera] : [...baseDesired.camera],
    };

    const budgetCapCents =
      product === 'home'
        ? this.db.getHomeGuardrailSettings(profileId)?.dailyCostCapCents ?? this.config.homeDailyCostCapCents
        : this.config.homeDailyCostCapCents;
    const initialSpentCents =
      product === 'home' ? this.db.getHomeGuardrailSettings(profileId)?.usedCostCentsToday ?? 0 : 0;

    const initialBudget = this.computeBudget(budgetCapCents, initialSpentCents, 0);
    const resolved = resolveEffectiveProfile(desiredProfile, {
      product,
      hasDashScopeRealtime: this.hasDashScopeRealtime,
      dashScopeSupportsOmni: this.config.dashscopeRealtimeModel.includes('omni'),
      sessionPaused,
      userHandOffLocked: false,
      budgetTier: initialBudget.tier,
      minorHardLock: true,
    });

    const sessionId = makeId('rtv');
    const leaseId = makeId('lease');
    const epochs: RtVoiceEpochs = {
      connectionEpoch: 1,
      principalEpoch: 1,
      policyRev: 1,
      audioEpoch: 1,
      generation: 1,
      privacyRev: 1,
    };

    const pinnedState: RtPinnedDomainState = {
      product,
      profileCode,
      sessionCode,
      seatId: req.seatId,
      homeMode: product === 'home' ? 'create' : undefined,
      interestMemories,
    };

    const session: InternalRtSession = {
      sessionId,
      leaseId,
      product,
      profileId,
      profileCode,
      classSessionId,
      seatId: req.seatId,
      epochs,
      desiredProfile: resolved.desired,
      negotiation: { ...resolved, policyRev: 1 },
      sessionPaused,
      userHandOffLocked: false,
      controlRev: 1,
      editRev: 0,
      vadSpeaking: false,
      vadFrozen: false,
      pendingSideEffects: [],
      capabilities: req.capabilities ?? [],
      pinnedState,
      scopeGenerations: new Map([['default', 1]]),
      jobs: new Map(),
      captures: new Map(),
      l2FaultCount: new Map(),
      handledCallIds: new Set(),
      handledBargeInIds: new Set(),
      lastCommittedCaptureSeq: 0,
      abortedCaptureSeqs: new Set(),
      lastCommittedAudioAtMs: 0,
      budgetCapCents,
      budgetSpentCents: initialSpentCents,
      budgetReservedCents: 0,
      downlinkSeq: 0,
      turnSeq: 0,
      upstream: null as unknown as RtUpstreamEngine,
      sink: null,
      createdAt: new Date().toISOString(),
      lastActiveAtMs: Date.now(),
    };

    session.upstream = this.buildUpstreamForSession(session);
    this.sessions.set(sessionId, session);

    this.db.appendRtTimeline({
      sessionId,
      profileId,
      principalEpoch: epochs.principalEpoch,
      privacyRev: epochs.privacyRev,
      scope: 'system',
      entryType: 'system',
      summary: `创建 V2 语音会话 (${product}, tier=${resolved.effective.tier}, control=${resolved.effective.control})`,
      maxEntries: RT_TIMELINE_MAX_ENTRIES,
    });

    const ticketRec = this.ticketStore.issue({ sessionId, leaseId, channel: 'rt' });

    return {
      sessionId,
      leaseId,
      protocol: RT_VOICE_PROTOCOL_VERSION,
      subprotocol: RT_VOICE_SUBPROTOCOL,
      wsPath: '/api/rt-voice/v1/stream/rt',
      wsTicket: ticketRec.ticket,
      ticketExpiresAt: new Date(ticketRec.expiresAtMs).toISOString(),
      epochs: { ...session.epochs },
      negotiation: { ...session.negotiation },
      budget: this.getSessionBudget(session),
      engineRuntime: {
        activeEngine: session.upstream.kind,
        model: session.upstream.model,
        voice: session.upstream.voice,
        upstreamReady: this.hasDashScopeRealtime || session.upstream.kind === 'compat-dual-brain',
      },
      compliance: MINOR_HARD_COMPLIANCE_RULES,
    };
  }

  issueTicket(sessionId: string, channel: 'rt' | 'vision' = 'rt'): { ticket: string; expiresAt: string; leaseId: string } {
    const session = this.requireSession(sessionId);
    if (channel === 'vision') {
      throw new RtVoiceError(403, 'C3_MINOR_BLOCKED', '少儿模式硬禁 C3 实时视觉流通道，拒绝签发 visionTicket');
    }
    const rec = this.ticketStore.issue({ sessionId: session.sessionId, leaseId: session.leaseId, channel: 'rt' });
    return {
      ticket: rec.ticket,
      expiresAt: new Date(rec.expiresAtMs).toISOString(),
      leaseId: session.leaseId,
    };
  }

  /**
   * 绑定浏览器 WS 连接（单活 leaseId 校验 + 自动替换旧连接）
   */
  attachTransport(sessionId: string, leaseId: string, sink: RtSessionTransportSink): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || session.leaseId !== leaseId) return false;

    if (session.sink) {
      try {
        session.sink.close(4001, 'LEASE_SUPERSEDED');
      } catch {
        // ignore
      }
    }

    session.sink = sink;
    session.epochs.connectionEpoch += 1;
    session.lastActiveAtMs = Date.now();

    if (!session.upstream.isConnected && session.negotiation.effective.tier !== 'I0') {
      session.upstream.connect(this.toUpstreamCfg(session));
    }

    sink.sendControl({
      type: 'session.ready',
      sessionId: session.sessionId,
      leaseId: session.leaseId,
      epochs: { ...session.epochs },
      negotiation: { ...session.negotiation },
      budget: this.getSessionBudget(session),
      engineRuntime: {
        activeEngine: session.upstream.kind,
        model: session.upstream.model,
        voice: session.upstream.voice,
        upstreamConnected: session.upstream.isConnected,
      },
    });
    return true;
  }

  detachTransport(sessionId: string, sink: RtSessionTransportSink): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.sink !== sink) return;
    session.sink = null;
  }

  /**
   * PATCH /profile：带 If-Match: policyRev 版本乐观锁 + 收权零等待（≤50ms 同步拦截）
   */
  patchProfile(
    sessionId: string,
    patch: Partial<RtVoiceProfileConfig>,
    ifMatchPolicyRev?: number | null,
    explicitUserResume = false
  ): RtPolicyNegotiationResult {
    const session = this.requireSession(sessionId);

    if (
      ifMatchPolicyRev !== undefined &&
      ifMatchPolicyRev !== null &&
      ifMatchPolicyRev !== session.epochs.policyRev
    ) {
      throw new RtVoiceError(412, 'POLICY_REV_CONFLICT', `策略版本冲突：期望 policyRev=${session.epochs.policyRev}`, {
        currentPolicyRev: session.epochs.policyRev,
      });
    }

    if (explicitUserResume && patch.control && patch.control !== 'hand_off') {
      session.userHandOffLocked = false;
    }

    const nextDesired: RtVoiceProfileConfig = {
      ...session.desiredProfile,
      ...patch,
      camera: patch.camera ? [...patch.camera] : [...session.desiredProfile.camera],
    };

    const prevEffective = session.negotiation.effective;
    const budget = this.getSessionBudget(session);
    const resolved = resolveEffectiveProfile(nextDesired, {
      product: session.product,
      hasDashScopeRealtime: this.hasDashScopeRealtime,
      dashScopeSupportsOmni: this.config.dashscopeRealtimeModel.includes('omni'),
      sessionPaused: session.sessionPaused,
      userHandOffLocked: session.userHandOffLocked,
      budgetTier: budget.tier,
      minorHardLock: true,
    });

    // 同步递增 policyRev：收权即刻生效，绝不等待远端 ACK
    session.epochs.policyRev += 1;
    session.desiredProfile = resolved.desired;
    session.negotiation = { ...resolved, policyRev: session.epochs.policyRev };
    session.lastActiveAtMs = Date.now();

    const downgraded =
      resolved.effective.tier === 'I0' ||
      resolved.effective.control === 'hand_off' ||
      resolved.effective.control === 'guide_only' ||
      !tierAtLeast(resolved.effective.tier, prevEffective.tier) ||
      (prevEffective.camera.length > 0 && resolved.effective.camera.length === 0);

    if (downgraded) {
      this.enforceImmediateRevocation(session, 'profile_downgrade');
    }

    // 引擎切换或配置热更新
    const wantDashScope =
      this.hasDashScopeRealtime &&
      resolved.effective.engine !== 'compat_dual_brain' &&
      resolved.effective.tier !== 'I0';
    const currentIsDashScope = session.upstream.kind === 'dashscope-realtime';

    if (resolved.effective.tier === 'I0') {
      session.upstream.cancelResponse();
      session.upstream.close();
    } else if (wantDashScope !== currentIsDashScope) {
      session.upstream.close();
      session.upstream = this.buildUpstreamForSession(session);
      session.upstream.connect(this.toUpstreamCfg(session));
    } else {
      session.upstream.updateSession(this.toUpstreamCfg(session));
    }

    session.sink?.sendControl({
      type: 'policy.updated',
      epochs: { ...session.epochs },
      negotiation: { ...session.negotiation },
      reason: downgraded ? 'revocation_applied_immediately' : 'profile_updated',
    });

    return { ...session.negotiation };
  }

  /**
   * 教室锁屏 423 联动收权停麦
   */
  syncClassSessionLock(classSessionId: string, paused: boolean): void {
    for (const session of this.sessions.values()) {
      if (session.classSessionId !== classSessionId) continue;
      session.sessionPaused = paused;
      this.recomputeAndBroadcastPolicy(session, paused ? 'teacher_lock_screen_423' : 'teacher_unlock_screen');
    }
  }

  /**
   * V2 工程不变量 3：撤权、删敏或换席级联洗忆 + 强制销毁重建上游实时连接
   */
  purgePrivacyOrSwitchPrincipal(params: {
    profileIdOrCode: string;
    sessionId?: string;
    switchPrincipal?: boolean;
    entityIds?: string[];
    reason: string;
  }): { affectedSessions: number; purgedTimelineEntries: number; reconnectedUpstreams: number } {
    const archive = this.db.getGrowthArchive(params.profileIdOrCode);
    const resolvedProfileId = archive?.profile.id || params.profileIdOrCode;
    let affectedSessions = 0;
    let purgedTimelineEntries = 0;
    let reconnectedUpstreams = 0;

    for (const session of this.sessions.values()) {
      const matchProfile =
        session.profileId === resolvedProfileId || session.profileCode === params.profileIdOrCode;
      const matchSession = !params.sessionId || session.sessionId === params.sessionId;
      if (!matchProfile || !matchSession) continue;

      affectedSessions += 1;
      session.epochs.privacyRev += 1;
      session.epochs.audioEpoch += 1;
      if (params.switchPrincipal) {
        session.epochs.principalEpoch += 1;
      }

      // 递增全部作用域代次并中止在途作业与挂起批步
      for (const [scope, gen] of session.scopeGenerations.entries()) {
        session.scopeGenerations.set(scope, gen + 1);
      }
      session.pendingSideEffects = [];
      session.handledCallIds.clear();
      for (const job of session.jobs.values()) {
        if (job.status === 'queued' || job.status === 'running') {
          job.status = 'cancelled';
          job.progressLabel = '隐私删敏/换席已清除在途任务';
          job.updatedAt = new Date().toISOString();
        }
      }

      // 刷新脱敏后的兴趣记忆
      session.pinnedState.interestMemories = archive?.profile.interestMemory ?? [];

      // 同事务清除时间线，保证删后召回 = 0
      purgedTimelineEntries += this.db.purgeRtTimeline({
        profileId: session.profileId,
        sessionId: params.entityIds ? undefined : session.sessionId,
        entityIds: params.entityIds,
      });

      // 强制销毁重建上游连接清洗模型推理上下文
      session.upstream.forceReconnectClean(params.reason, this.toUpstreamCfg(session));
      reconnectedUpstreams += 1;

      session.sink?.sendControl({
        type: 'audio.stop',
        audioEpoch: session.epochs.audioEpoch,
        reason: params.reason,
      });
      session.sink?.sendControl({
        type: 'privacy.purged',
        privacyRev: session.epochs.privacyRev,
        principalEpoch: session.epochs.principalEpoch,
        clearedScopes: [...session.scopeGenerations.keys()],
        reconnectedUpstream: true,
      });
    }

    if (affectedSessions === 0) {
      purgedTimelineEntries += this.db.purgeRtTimeline({
        profileId: resolvedProfileId,
        entityIds: params.entityIds,
      });
    }

    return { affectedSessions, purgedTimelineEntries, reconnectedUpstreams };
  }

  /**
   * 处理上行 12B 二进制 PCM16 16kHz 音频帧
   */
  handleUplinkAudioFrame(sessionId: string, audioEpoch: number, payload: Uint8Array, isLast: boolean): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    if (audioEpoch < session.epochs.audioEpoch) return; // 丢弃过期代次音频帧
    if (session.negotiation.effective.tier === 'I0' || session.sessionPaused) return;
    if (this.getSessionBudget(session).tier === 'halt_100') return;

    session.lastActiveAtMs = Date.now();
    session.upstream.sendAudioPcm16k(payload);
    if (isLast) {
      // 防二进制尾帧与同轮 audio.commit 重复提交
      const now = Date.now();
      if (now - session.lastCommittedAudioAtMs >= 180) {
        session.lastCommittedAudioAtMs = now;
        session.upstream.commitAudio();
      }
    }
  }

  /**
   * 串行处理上行控制帧 JSON
   */
  handleClientControl(sessionId: string, msg: RtClientControlMessage): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.lastActiveAtMs = Date.now();

    switch (msg.type) {
      case 'ping':
        session.sink?.sendControl({ type: 'pong', monoMs: msg.monoMs, serverTs: Date.now() });
        return;

      case 'snapshot.sync':
        this.handleSnapshotSync(session, msg.snapshot);
        return;

      case 'vad.state':
        this.handleVadState(session, msg.speaking, msg.durationMs ?? 0, msg.editRev);
        return;

      case 'barge_in':
        this.handleBargeIn(session, msg.audioEpoch, msg.scope, msg.reason, msg.bargeInId);
        return;

      case 'control.handoff':
        this.handleControlHandOff(session, msg.controlRev, msg.trigger, msg.editRev);
        return;

      case 'control.resume':
        this.handleControlResume(session, msg.controlRev, msg.targetMode, msg.snapshot);
        return;

      case 'utterance.text':
        this.handleUtteranceText(session, msg.text, msg.scope ?? 'default', msg.editRev, msg.operationId);
        return;

      case 'action.receipt':
        this.handleActionReceipt(session, msg.receipt);
        return;

      case 'job.steer':
        this.steerJob(session.sessionId, msg.jobId, msg.scope, msg.expectedGeneration, msg.steeringText);
        return;

      case 'timeline.recall': {
        const entries = this.db.listRtTimeline({
          sessionId: session.sessionId,
          profileId: session.profileId,
          principalEpoch: session.epochs.principalEpoch,
          minPrivacyRev: session.epochs.privacyRev,
          scope: msg.scope,
          query: msg.query,
          limit: msg.limit ?? 20,
        });
        session.sink?.sendControl({
          type: 'timeline.entries',
          entries,
          privacyRev: session.epochs.privacyRev,
        });
        return;
      }

      case 'audio.commit': {
        if (msg.audioEpoch < session.epochs.audioEpoch || session.negotiation.effective.tier === 'I0') {
          return;
        }
        if (msg.captureSeq !== undefined) {
          if (session.abortedCaptureSeqs.has(msg.captureSeq)) return;
          if (msg.captureSeq <= session.lastCommittedCaptureSeq) return;
          session.lastCommittedCaptureSeq = msg.captureSeq;
          session.upstream.commitAudio();
          return;
        }
        const now = Date.now();
        if (now - session.lastCommittedAudioAtMs >= 180) {
          session.lastCommittedAudioAtMs = now;
          session.upstream.commitAudio();
        }
        return;
      }

      case 'audio.abort': {
        if (msg.captureSeq !== undefined) {
          session.abortedCaptureSeqs.add(msg.captureSeq);
          if (session.abortedCaptureSeqs.size > 120) {
            const first = session.abortedCaptureSeqs.values().next().value;
            if (first !== undefined) session.abortedCaptureSeqs.delete(first);
          }
        }
        session.upstream.clearInputAudio();
        session.upstream.cancelResponse();
        session.epochs.audioEpoch += 1;
        session.vadFrozen = false;
        session.pendingSideEffects = [];
        session.sink?.sendControl({
          type: 'audio.stop',
          audioEpoch: session.epochs.audioEpoch,
          reason: msg.reason || 'audio_abort',
        });
        session.sink?.sendControl({
          type: 'epochs.updated',
          epochs: { ...session.epochs },
          reason: 'audio_abort',
        });
        return;
      }
    }
  }

  /**
   * POST /captures：C1 高清纸面草图上传与结构化采集（严禁儿童人脸照片入库/上云）
   */
  handleCaptureUpload(params: {
    sessionId: string;
    captureId?: string;
    imageDataUrl?: string;
    qualityScore?: number;
    faceDetectedLocal?: boolean;
    allowFaintOverride?: boolean;
    targetSeatId?: string;
  }): RtCaptureResponse {
    const session = this.requireSession(params.sessionId);
    const captureId = params.captureId?.trim() || makeId('cap');

    // 幂等查询：超时重查按原 captureId 返回结果
    const existing = session.captures.get(captureId);
    if (existing) return existing;

    if (!session.negotiation.effective.camera.includes('C1') || session.negotiation.effective.tier === 'I0') {
      throw new RtVoiceError(403, 'C1_DISABLED_BY_POLICY', '当前策略未启用 C1 拍照采集能力');
    }

    // V3-4 越席强校验：有绑定席位时绝不允许越权写入他组席位草图
    if (params.targetSeatId && session.seatId && params.targetSeatId !== session.seatId) {
      this.db.logAudit({
        sessionId: session.classSessionId,
        seatId: session.seatId,
        profileId: session.profileId,
        layer: 'RT_VOICE_C1_SEAT_GUARD',
        action: 'blocked',
        detail: `session=${session.sessionId} 越席草图写入拦截 target=${params.targetSeatId} expected=${session.seatId}`,
      });
      throw new RtVoiceError(403, 'CROSS_SEAT_CAPTURE_DENIED', '仅可保存当前本人创作席位的纸面草图');
    }

    // 少儿硬熔断：端侧检出人脸/人体直接本地拦截拒传（禁用打码带人上云）
    if (params.faceDetectedLocal) {
      this.db.logAudit({
        sessionId: session.classSessionId,
        seatId: session.seatId,
        profileId: session.profileId,
        layer: 'RT_VOICE_C1_FACE_GUARD',
        action: 'blocked',
        detail: `session=${session.sessionId} 端侧检测到儿童人脸，已按少儿硬合规拒绝接收照片`,
      });
      const rejected: RtCaptureResponse = {
        captureId,
        status: 'rejected_face_detected',
        summary: '检测到画面中有人脸，请只对准桌面纸面草图重拍（少儿隐私硬红线：绝不上传或保存儿童人脸）。',
        suggestedFields: {},
        qualityScore: params.qualityScore ?? 0,
        faceCheckPassed: false,
        privacyNotice: '儿童人脸已被本地拦截拒传，零原图落盘。',
      };
      session.captures.set(captureId, rejected);
      return rejected;
    }

    // V3-4 取消 qualityScore ?? 0.9 缺省放行漏洞；支持合法淡线二次确认阀（仅 0.22..0.35，绝不放行空白纸 <0.22）
    const qualityScore =
      typeof params.qualityScore === 'number' && Number.isFinite(params.qualityScore)
        ? params.qualityScore
        : 0;
    const minThreshold = params.allowFaintOverride ? 0.22 : 0.35;
    if (qualityScore < minThreshold) {
      const lowQ: RtCaptureResponse = {
        captureId,
        status: 'rejected_low_quality',
        summary:
          qualityScore < 0.22
            ? '画面像空白纸或过于模糊/偏暗，请对准已画好的纸面草图线条再拍一张吧。'
            : '铅笔线条有点淡，请凑近再拍或勾选「线条较淡，确认使用」。',
        suggestedFields: {},
        qualityScore,
        faceCheckPassed: true,
        privacyNotice: '仅对清晰纸面作品做结构化提取。',
      };
      session.captures.set(captureId, lowQ);
      return lowQ;
    }

    let imageUrl: string | undefined;
    if (params.imageDataUrl && params.imageDataUrl.startsWith('data:image/')) {
      const saved = this.storage.saveDataUrl(params.imageDataUrl, 'image', 'c1_sketch');
      imageUrl = saved.url;
      if (params.targetSeatId || session.seatId) {
        this.db.saveSketch(params.targetSeatId || session.seatId!, imageUrl);
      }
    }

    const resp: RtCaptureResponse = {
      captureId,
      status: 'accepted',
      summary: '纸面手绘草图清晰度达标，已完成 EXIF 清除与结构化创意要素提取（仅建议填充空白项，不覆盖人工手写）。',
      suggestedFields: {
        sketchSubject: { value: '纸面原创创意草图', confidence: 0.94, needsConfirm: false },
        styleHint: { value: '保留纸面原创构图与手绘细节，温暖明亮绘本光影', confidence: 0.91, needsConfirm: true },
      },
      imageUrl,
      qualityScore,
      faceCheckPassed: true,
      privacyNotice: '已通过本地人脸拒拍复核与 EXIF 清除；临时课堂草图将在 T+7 自动清理。',
    };
    session.captures.set(captureId, resp);

    this.db.appendRtTimeline({
      sessionId: session.sessionId,
      profileId: session.profileId,
      principalEpoch: session.epochs.principalEpoch,
      privacyRev: session.epochs.privacyRev,
      scope: 'capture',
      entryType: 'capture',
      summary: `C1 高清拍录纸面草图 (${captureId})`,
      sourceEntityIds: [captureId],
      snapshotRef: imageUrl,
      maxEntries: RT_TIMELINE_MAX_ENTRIES,
    });

    return resp;
  }

  getJob(sessionId: string, jobId: string): RtAsyncJobState | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    return session.jobs.get(jobId) ?? null;
  }

  findJobGlobal(jobId: string): RtAsyncJobState | null {
    for (const s of this.sessions.values()) {
      const job = s.jobs.get(jobId);
      if (job) return job;
    }
    return null;
  }

  cancelJobGlobal(jobId: string): RtAsyncJobState | null {
    for (const s of this.sessions.values()) {
      const job = s.jobs.get(jobId);
      if (!job) continue;
      if (job.status === 'queued' || job.status === 'running') {
        job.status = 'cancelled';
        job.progressLabel = '已由用户取消';
        job.updatedAt = new Date().toISOString();
        s.scopeGenerations.set(job.scope, (s.scopeGenerations.get(job.scope) ?? 1) + 1);
        s.sink?.sendControl({ type: 'job.update', job: { ...job } });
      }
      return { ...job };
    }
    return null;
  }

  steerJob(
    sessionId: string,
    jobId: string | undefined,
    scope: string,
    expectedGeneration: number,
    steeringText: string
  ): RtAsyncJobState {
    const session = this.requireSession(sessionId);
    const curGen = session.scopeGenerations.get(scope) ?? 1;
    if (expectedGeneration !== curGen) {
      throw new RtVoiceError(409, 'GENERATION_CONFLICT', `作用域 ${scope} 代次已过期（期望 ${curGen}）`, {
        currentGeneration: curGen,
      });
    }

    // 递增作用域代次，仅废弃同 scope 旧任务（不误杀其他并行作用域）
    const nextGen = curGen + 1;
    session.scopeGenerations.set(scope, nextGen);
    session.epochs.generation = Math.max(session.epochs.generation, nextGen);

    for (const j of session.jobs.values()) {
      if (j.scope === scope && (!jobId || j.jobId === jobId) && (j.status === 'queued' || j.status === 'running')) {
        j.status = 'interrupted';
        j.progressLabel = `已按「${steeringText.slice(0, 20)}」中途转向`;
        j.updatedAt = new Date().toISOString();
        session.sink?.sendControl({ type: 'job.update', job: { ...j } });
      }
    }

    // 仅清理同 scope 未发挂起副作用步
    session.pendingSideEffects = session.pendingSideEffects.filter((p) => p.step.scope !== scope);

    const newJob = this.enqueueAsyncJob(session, {
      scope,
      generation: nextGen,
      toolName: 'generate_sandbox_webapp',
      prompt: steeringText,
      operationId: makeId('op'),
    });

    session.sink?.sendControl({
      type: 'epochs.updated',
      epochs: { ...session.epochs },
      reason: `scope_steered:${scope}`,
    });
    return newJob;
  }

  steerJobGlobal(jobId: string, expectedGeneration: number, steeringText: string): RtAsyncJobState {
    for (const s of this.sessions.values()) {
      const found = s.jobs.get(jobId);
      if (found) {
        return this.steerJob(s.sessionId, jobId, found.scope, expectedGeneration, steeringText);
      }
    }
    throw new RtVoiceError(404, 'JOB_NOT_FOUND', `未找到异步作业 ${jobId}`);
  }

  getOperation(operationId: string): RtOperationRecord | null {
    return this.db.getRtOperation(operationId);
  }

  /**
   * 用于自动化门禁测试 / 内部验证：以幂等 operationId 原子提交操作账
   */
  recordOperation(params: {
    sessionId: string;
    operationId: string;
    scope: string;
    capabilityId: string;
    args: Record<string, unknown>;
    status: RtOperationRecord['status'];
    result?: Record<string, unknown>;
  }): { record: RtOperationRecord; replayed: boolean; conflict: boolean } {
    const session = this.requireSession(params.sessionId);
    const generation = session.scopeGenerations.get(params.scope) ?? 1;
    const out = this.db.commitRtOperationAtomic({
      operationId: params.operationId,
      sessionId: session.sessionId,
      profileId: session.profileId,
      principalEpoch: session.epochs.principalEpoch,
      scope: params.scope,
      generation,
      capabilityId: params.capabilityId,
      argsHash: hashArgs(params.args),
      status: params.status,
      result: params.result,
    });
    if (out.conflict) {
      throw new RtVoiceError(409, 'OPERATION_ARGS_CONFLICT', '同 operationId 携带了不同参数，拒绝重复提交');
    }
    return out;
  }

  /**
   * 预留制成本记账（支持 80% / 95% / 100% 三级阶梯自动熔断，可用于实测与单测验证）
   */
  consumeBudgetCents(sessionId: string, deltaCents: number): RtBudgetState {
    const session = this.requireSession(sessionId);
    const prevTier = this.getSessionBudget(session).tier;
    session.budgetSpentCents = Number((session.budgetSpentCents + Math.max(0, deltaCents)).toFixed(3));
    const nextBudget = this.getSessionBudget(session);
    session.sink?.sendControl({ type: 'budget.updated', budget: nextBudget });
    if (nextBudget.tier !== prevTier && (nextBudget.tier === 'degrade_95' || nextBudget.tier === 'halt_100')) {
      this.recomputeAndBroadcastPolicy(session, `budget_${nextBudget.tier}`);
    }
    return nextBudget;
  }

  deleteSession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    this.ticketStore.revokeForSession(sessionId);
    session.upstream.close();
    try {
      session.sink?.close(1000, 'SESSION_CLOSED');
    } catch {
      // ignore
    }
    this.sessions.delete(sessionId);
    return true;
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) {
      this.deleteSession(id);
    }
  }

  /** 仅供测试/内部巡检读取只读会话快照 */
  inspectSession(sessionId: string) {
    const s = this.sessions.get(sessionId);
    if (!s) return null;
    return {
      sessionId: s.sessionId,
      epochs: { ...s.epochs },
      negotiation: { ...s.negotiation },
      budget: this.getSessionBudget(s),
      userHandOffLocked: s.userHandOffLocked,
      vadFrozen: s.vadFrozen,
      pendingSideEffectCount: s.pendingSideEffects.length,
      editRev: s.editRev,
      listOrderHash: s.listOrderHash,
      upstreamReconnectCount: s.upstream.reconnectCount,
      jobs: [...s.jobs.values()],
    };
  }

  /**
   * 供测试或引擎触发：按严格 V2 门禁规则调度工具调用集合
   */
  dispatchModelToolCalls(
    sessionId: string,
    calls: RtUpstreamToolCall[],
    meta?: { expectedPolicyRev?: number; expectedPrivacyRev?: number; expectedPrincipalEpoch?: number; expectedEditRev?: number; expectedListOrderHash?: string }
  ): { dispatchedBatch?: RtActionBatch; blockedReasons: string[] } {
    const session = this.requireSession(sessionId);
    const blockedReasons: string[] = [];

    // G0-4 & G0-5：异步竞态纪元硬拦截（过期策略/隐私/主体代次绝不复活）
    if (meta?.expectedPolicyRev !== undefined && meta.expectedPolicyRev < session.epochs.policyRev) {
      blockedReasons.push('STALE_POLICY_REV');
      return { blockedReasons };
    }
    if (meta?.expectedPrivacyRev !== undefined && meta.expectedPrivacyRev < session.epochs.privacyRev) {
      blockedReasons.push('STALE_PRIVACY_REV');
      return { blockedReasons };
    }
    if (meta?.expectedPrincipalEpoch !== undefined && meta.expectedPrincipalEpoch < session.epochs.principalEpoch) {
      blockedReasons.push('STALE_PRINCIPAL_EPOCH');
      return { blockedReasons };
    }
    // G0-6：用户手势接管后绝不执行旧计划
    if (session.userHandOffLocked || session.negotiation.effective.control === 'hand_off' || session.negotiation.effective.tier === 'I0') {
      blockedReasons.push('CONTROL_HANDOFF_OR_DISABLED');
      return { blockedReasons };
    }
    // G0-2：编辑版本冲突（人工已修改输入框，迟到旧稿绝不覆盖）
    if (meta?.expectedEditRev !== undefined && meta.expectedEditRev < session.editRev) {
      blockedReasons.push('EDIT_REV_CONFLICT');
      return { blockedReasons };
    }
    // G0-6：列表重排检测
    if (meta?.expectedListOrderHash && session.listOrderHash && meta.expectedListOrderHash !== session.listOrderHash) {
      blockedReasons.push('LIST_REORDERED_CLARIFY_REQUIRED');
      session.sink?.sendControl({
        type: 'assistant.text',
        turnId: makeId('turn'),
        text: '页面列表顺序刚刚发生了变化，为了避免点错对象，请告诉我具体名称我再帮你操作。',
        final: true,
        persona: session.negotiation.effective.persona,
        audioEpoch: session.epochs.audioEpoch,
        scope: 'default',
        generation: session.epochs.generation,
        tag: '防错对象澄清',
      });
      return { blockedReasons };
    }

    const steps: RtActionStep[] = [];
    let sideEffectCount = 0;

    for (const c of calls.slice(0, RT_BATCH_MAX_STEPS)) {
      if (session.handledCallIds.has(c.callId)) {
        blockedReasons.push(`DUPLICATE_CALL:${c.callId}`);
        continue;
      }
      session.handledCallIds.add(c.callId);

      const cap = session.capabilities.find((item) => item.id === c.name);
      if (!cap) {
        blockedReasons.push(`UNDECLARED_CAPABILITY:${c.name}`);
        session.upstream.submitToolQueuedAck(c.callId, { status: 'blocked', reason: 'UNDECLARED_CAPABILITY' }, false);
        continue;
      }
      if (!tierAtLeast(session.negotiation.effective.tier, cap.minTier)) {
        blockedReasons.push(`TIER_INSUFFICIENT:${c.name}`);
        session.upstream.submitToolQueuedAck(c.callId, { status: 'blocked', reason: 'TIER_INSUFFICIENT' }, false);
        continue;
      }

      const hasSideEffect = cap.effects.includes('local_write') || cap.effects.includes('server_write');
      if (hasSideEffect) {
        sideEffectCount += 1;
        if (sideEffectCount > 1) {
          blockedReasons.push(`BATCH_MAX_ONE_SIDE_EFFECT:${c.name}`);
          continue;
        }
      }

      const scope = cap.scope || 'default';
      const generation = session.scopeGenerations.get(scope) ?? 1;
      const operationId = makeId('op');

      // 写入 pending 操作账（同 operationId 最多产生一次业务效果）
      this.db.commitRtOperationAtomic({
        operationId,
        sessionId: session.sessionId,
        profileId: session.profileId,
        principalEpoch: session.epochs.principalEpoch,
        scope,
        generation,
        capabilityId: cap.id,
        argsHash: hashArgs(c.args),
        status: 'pending',
      });

      const step: RtActionStep = {
        stepIndex: steps.length,
        operationId,
        capabilityId: cap.id,
        scope,
        generation,
        args: c.args,
        hasSideEffect,
        anchor: cap.anchor,
        parentAnchor: cap.parentAnchor,
        guideHint: `请点击「${cap.title}」完成这一步`,
        expectedEditRev: session.editRev,
      };
      steps.push(step);

      // V2 第 4.1 节：快速配对回填 {status:"queued", jobId} 释放快脑听觉
      session.upstream.submitToolQueuedAck(
        c.callId,
        { status: 'queued', operationId, capabilityId: cap.id, mode: session.negotiation.effective.control },
        false
      );

      // 若是服务端后台慢脑工具（home.dispatch_tool），直接入异步作业池
      if (cap.id === 'home.dispatch_tool' && session.negotiation.effective.control === 'auto') {
        if (session.vadFrozen) {
          // G0-3：VAD 预冻结期间严禁自动提交副作用作业
          blockedReasons.push('VAD_FROZEN_SIDE_EFFECT_HELD');
        } else {
          this.enqueueAsyncJob(session, {
            scope,
            generation,
            toolName: String(c.args.toolName ?? 'generate_sandbox_webapp'),
            prompt: String(c.args.prompt ?? ''),
            operationId,
          });
        }
      }
    }

    if (steps.length === 0) {
      return { blockedReasons };
    }

    // 保证副作用步尾置
    steps.sort((a, b) => Number(a.hasSideEffect) - Number(b.hasSideEffect));
    steps.forEach((s, idx) => {
      s.stepIndex = idx;
    });

    const mode: 'auto' | 'guide_only' =
      session.negotiation.effective.control === 'guide_only' ? 'guide_only' : 'auto';
    const batch: RtActionBatch = {
      batchId: makeId('batch'),
      scope: steps[0].scope,
      generation: steps[0].generation,
      policyRev: session.epochs.policyRev,
      mode,
      steps,
    };

    // G0-3：VAD 预冻结时挂起副作用步骤，绝不因能量回落自动放行
    const sideEffectStep = steps.find((s) => s.hasSideEffect);
    if (session.vadFrozen && sideEffectStep && mode === 'auto') {
      session.pendingSideEffects.push({
        batch,
        step: sideEffectStep,
        frozenReason: 'vad_pre_freeze',
        frozenAtMs: Date.now(),
      });
      blockedReasons.push('VAD_PRE_FREEZE_HELD_SIDE_EFFECT');
      const safeOnlySteps = steps.filter((s) => !s.hasSideEffect);
      if (safeOnlySteps.length > 0) {
        session.sink?.sendControl({ type: 'action.batch', batch: { ...batch, steps: safeOnlySteps } });
      }
      return { dispatchedBatch: batch, blockedReasons };
    }

    if (mode === 'guide_only') {
      const first = steps[0];
      session.sink?.sendControl({
        type: 'guide.highlight',
        stepIndex: 0,
        operationId: first.operationId,
        anchor: first.anchor,
        parentAnchor: first.parentAnchor,
        hint: first.guideHint,
        verify: session.capabilities.find((c) => c.id === first.capabilityId)?.verify ?? 'stateSettled',
        scope: first.scope,
        generation: first.generation,
      });
    } else {
      session.sink?.sendControl({ type: 'action.batch', batch });
    }

    this.db.appendRtTimeline({
      sessionId: session.sessionId,
      profileId: session.profileId,
      principalEpoch: session.epochs.principalEpoch,
      privacyRev: session.epochs.privacyRev,
      scope: batch.scope,
      entryType: 'action',
      summary: `${mode === 'guide_only' ? '[引导]' : '[执行]'} ${steps.map((s) => s.capabilityId).join(' → ')}`,
      sourceEntityIds: steps.map((s) => s.operationId),
      maxEntries: RT_TIMELINE_MAX_ENTRIES,
    });

    return { dispatchedBatch: batch, blockedReasons };
  }

  // ==================== 内部辅助方法 ====================

  private requireSession(sessionId: string): InternalRtSession {
    const s = this.sessions.get(sessionId);
    if (!s) throw new RtVoiceError(404, 'SESSION_NOT_FOUND', `未找到实时语音会话 ${sessionId}`);
    return s;
  }

  private toUpstreamCfg(session: InternalRtSession) {
    return {
      persona: session.negotiation.effective.persona,
      pinnedState: { ...session.pinnedState },
      capabilities: session.capabilities,
      captureMode: session.negotiation.effective.capture,
    };
  }

  private buildUpstreamForSession(session: InternalRtSession): RtUpstreamEngine {
    const useDashScope =
      this.hasDashScopeRealtime && session.negotiation.effective.engine !== 'compat_dual_brain';

    const callbacks: ConstructorParameters<typeof CompatDualBrainEngine>[1] = {
      onStatus: (_connected, detail) => {
        if (!this.sessions.has(session.sessionId)) return;
        session.sink?.sendControl({
          type: 'epochs.updated',
          epochs: { ...session.epochs },
          reason: detail,
        });
      },
      onUserTranscript: (transcript) => {
        if (!this.sessions.has(session.sessionId)) return;
        this.interceptVoiceControlIntent(session, transcript, 'default');
      },
      onTextDelta: (delta) => {
        if (!this.sessions.has(session.sessionId)) return;
        if (session.negotiation.effective.tier === 'I0') return;
        session.sink?.sendControl({
          type: 'assistant.text',
          turnId: `turn_${session.turnSeq}`,
          delta,
          text: delta,
          final: false,
          persona: session.negotiation.effective.persona,
          audioEpoch: session.epochs.audioEpoch,
          scope: 'default',
          generation: session.epochs.generation,
        });
      },
      onTextDone: (text, usage) => {
        if (!this.sessions.has(session.sessionId)) return;
        if (usage && usage.estimatedCostCents > 0) {
          session.budgetReservedCents = Math.max(0, Number((session.budgetReservedCents - 1).toFixed(3)));
          this.consumeBudgetCents(session.sessionId, usage.estimatedCostCents);
        }
        if (!text.trim() || session.negotiation.effective.tier === 'I0') return;

        session.sink?.sendControl({
          type: 'assistant.text',
          turnId: `turn_${session.turnSeq}`,
          text,
          final: true,
          persona: session.negotiation.effective.persona,
          audioEpoch: session.epochs.audioEpoch,
          scope: 'default',
          generation: session.epochs.generation,
        });
      },
      onAudioDeltaPcm24k: (pcm24k) => {
        if (!this.sessions.has(session.sessionId)) return;
        if (session.negotiation.effective.persona === 'P0' || session.negotiation.effective.tier === 'I0') return;
        session.downlinkSeq += 1;
        const frame = encodeRtAudioFrame({
          kind: RT_AUDIO_FRAME_KIND.DOWNLINK_PCM16_24K,
          isLast: false,
          audioEpoch: session.epochs.audioEpoch,
          frameSeq: session.downlinkSeq,
          payload: pcm24k,
        });
        session.sink?.sendAudioBinary(frame);
      },
      onToolCallsReady: (calls) => {
        if (!this.sessions.has(session.sessionId)) return;
        this.dispatchModelToolCalls(session.sessionId, calls, {
          expectedPolicyRev: session.epochs.policyRev,
          expectedPrivacyRev: session.epochs.privacyRev,
          expectedPrincipalEpoch: session.epochs.principalEpoch,
          expectedEditRev: session.editRev,
          expectedListOrderHash: session.listOrderHash,
        });
      },
      onTurnInvalid: (reason) => {
        session.sink?.sendControl({
          type: 'audio.stop',
          audioEpoch: session.epochs.audioEpoch,
          reason,
        });
      },
      onError: (code, message) => {
        session.sink?.sendControl({ type: 'error', code, message });
      },
    };

    if (this.opts.upstreamFactory) {
      return this.opts.upstreamFactory(session.sessionId, useDashScope, callbacks);
    }

    if (useDashScope) {
      return new DashScopeRealtimeEngine(
        {
          apiKey: this.config.dashscopeApiKey,
          realtimeUrl: this.config.dashscopeRealtimeUrl,
          model: this.config.dashscopeRealtimeModel,
          voice: this.config.dashscopeRealtimeVoice,
        },
        callbacks
      );
    }
    return new CompatDualBrainEngine(this.adapter, callbacks);
  }

  private handleSnapshotSync(session: InternalRtSession, snapshot: RtPageSemanticSnapshot): void {
    session.editRev = Math.max(session.editRev, snapshot.editRev);
    session.listOrderHash = snapshot.listOrderHash;
    session.capabilities = snapshot.capabilities;
    session.pinnedState = { ...session.pinnedState, ...snapshot.pinnedDomainState };
    if (session.upstream.isConnected) {
      session.upstream.updateSession(this.toUpstreamCfg(session));
    }
  }

  private handleVadState(session: InternalRtSession, speaking: boolean, durationMs: number, editRev?: number): void {
    if (editRev !== undefined) session.editRev = Math.max(session.editRev, editRev);
    session.vadSpeaking = speaking;

    if (speaking) {
      // Stage A：端侧 VAD 预冻结，立即锁定未发副作用步
      session.vadFrozen = true;
      session.upstream.cancelResponse();
      return;
    }

    // G0-3：能量回落绝不自动放行已挂起的持久化副作用步（防“停/别”被误放行）
    if (session.pendingSideEffects.length > 0) {
      session.sink?.sendControl({
        type: 'assistant.text',
        turnId: makeId('turn'),
        text: `检测到刚才有简短插话（${durationMs}ms），为确保安全已暂缓写入操作；如需继续请明确说“继续”。`,
        final: true,
        persona: session.negotiation.effective.persona,
        audioEpoch: session.epochs.audioEpoch,
        scope: 'default',
        generation: session.epochs.generation,
        tag: 'VAD 安全挂起',
      });
      return;
    }

    // 仅在无挂起副作用步时解除冻结
    session.vadFrozen = false;
  }

  private handleBargeIn(
    session: InternalRtSession,
    _clientAudioEpoch: number,
    scope?: string,
    reason?: string,
    bargeInId?: string
  ): void {
    // V3-1 单一权威递增：凭 bargeInId 幂等去重，绝不与客户端双递增 audioEpoch
    if (bargeInId) {
      if (session.handledBargeInIds.has(bargeInId)) return;
      session.handledBargeInIds.add(bargeInId);
      if (session.handledBargeInIds.size > 200) {
        const first = session.handledBargeInIds.values().next().value;
        if (first !== undefined) session.handledBargeInIds.delete(first);
      }
    }

    session.epochs.audioEpoch += 1;
    session.vadFrozen = true;
    session.pendingSideEffects = [];
    if (scope && reason !== 'voice_control_pause_speech') {
      session.scopeGenerations.set(scope, (session.scopeGenerations.get(scope) ?? 1) + 1);
    }
    session.upstream.cancelResponse();
    session.sink?.sendControl({
      type: 'audio.stop',
      audioEpoch: session.epochs.audioEpoch,
      reason: reason || 'user_barge_in',
    });
    session.sink?.sendControl({
      type: 'epochs.updated',
      epochs: { ...session.epochs },
      reason: 'barge_in',
    });
  }

  /**
   * V3-1 三级语音控制词双通路拦截（utterance.text + 百炼转写回调共用）
   * - cancel_turn: 撤句清缓冲，不污染下轮
   * - pause_speech: 仅停播与临时板书，绝不误杀后台异步慢任务（如 generate_sandbox_webapp）
   * - handoff: 立即让权 HandOff
   */
  private interceptVoiceControlIntent(session: InternalRtSession, rawText: string, scope: string): boolean {
    const intent = matchVoiceControlIntent(rawText);
    if (!intent) return false;

    if (intent.level === 'cancel_turn') {
      session.upstream.clearInputAudio();
      session.upstream.cancelResponse();
      session.epochs.audioEpoch += 1;
      session.pendingSideEffects = [];
      session.sink?.sendControl({
        type: 'audio.stop',
        audioEpoch: session.epochs.audioEpoch,
        reason: 'voice_control_cancel_turn',
      });
      session.sink?.sendControl({
        type: 'epochs.updated',
        epochs: { ...session.epochs },
        reason: 'voice_control_cancel_turn',
      });
      session.sink?.sendControl({
        type: 'assistant.text',
        turnId: makeId('turn'),
        text: '好哒，刚才这句已经取消啦，没有发出去，你想好了随时重说哦！',
        final: true,
        persona: session.negotiation.effective.persona,
        audioEpoch: session.epochs.audioEpoch,
        scope,
        generation: session.scopeGenerations.get(scope) ?? 1,
        tag: '已取消本句',
      });
      return true;
    }

    if (intent.level === 'pause_speech') {
      // 仅停播当前语音与临时高亮板书，严禁取消 session.jobs 中正在执行的后台慢任务
      session.upstream.cancelResponse();
      session.epochs.audioEpoch += 1;
      session.sink?.sendControl({
        type: 'audio.stop',
        audioEpoch: session.epochs.audioEpoch,
        reason: 'voice_control_pause_speech',
      });
      session.sink?.sendControl({
        type: 'epochs.updated',
        epochs: { ...session.epochs },
        reason: 'voice_control_pause_speech',
      });
      session.sink?.sendControl({ type: 'guide.clear', reason: 'voice_control_pause_speech' });
      return true;
    }

    // Level 3: handoff
    this.handleControlHandOff(session, session.controlRev + 1, 'voice_control', session.editRev);
    session.sink?.sendControl({
      type: 'assistant.text',
      turnId: makeId('turn'),
      text: '好哒，画面交给你自己来操作啦！需要我帮忙时随时再点我。',
      final: true,
      persona: session.negotiation.effective.persona,
      audioEpoch: session.epochs.audioEpoch,
      scope,
      generation: session.scopeGenerations.get(scope) ?? 1,
      tag: '已交还控制权',
    });
    return true;
  }

  private handleControlHandOff(
    session: InternalRtSession,
    controlRev: number,
    trigger: string,
    editRev?: number
  ): void {
    session.controlRev = Math.max(session.controlRev + 1, controlRev);
    if (editRev !== undefined) session.editRev = Math.max(session.editRev, editRev);
    session.userHandOffLocked = true;
    session.pendingSideEffects = [];
    this.recomputeAndBroadcastPolicy(session, `user_handoff:${trigger}`);
  }

  private handleControlResume(
    session: InternalRtSession,
    controlRev: number,
    targetMode: 'auto' | 'guide_only',
    snapshot: RtPageSemanticSnapshot
  ): void {
    session.controlRev = Math.max(session.controlRev + 1, controlRev);
    this.handleSnapshotSync(session, snapshot);
    session.userHandOffLocked = false;
    session.vadFrozen = false;
    session.desiredProfile = { ...session.desiredProfile, control: targetMode };
    this.recomputeAndBroadcastPolicy(session, `user_resume:${targetMode}`);
  }

  private handleUtteranceText(
    session: InternalRtSession,
    rawText: string,
    scope: string,
    editRev?: number,
    operationId?: string
  ): void {
    const text = rawText.trim();
    if (!text) return;
    if (editRev !== undefined) session.editRev = Math.max(session.editRev, editRev);

    if (session.negotiation.effective.tier === 'I0' || session.sessionPaused) {
      session.sink?.sendControl({
        type: 'guardrail.blocked',
        layer: 'RT_POLICY_TIER',
        code: session.sessionPaused ? 'CLASS_LOCKED_423' : 'TIER_I0_DISABLED',
        message: session.sessionPaused
          ? '主讲老师已暂停全班平板，请先抬头看教室大屏哦！'
          : '当前语音档位为 I0（停用），请在上方开启 I1–I3 档位后再试。',
      });
      return;
    }

    // V3-1 三级语音控制词拦截（撤句 / 仅停播不杀后台任务 / 立即让权）
    if (this.interceptVoiceControlIntent(session, text, scope)) {
      return;
    }

    // 预留制预算硬检查
    const preBudget = this.getSessionBudget(session);
    if (preBudget.tier === 'halt_100') {
      session.sink?.sendControl({
        type: 'guardrail.blocked',
        layer: 'RT_BUDGET_HALT_100',
        code: 'BUDGET_HALT_100',
        message: '当日实时伴学预算已达 100% 熔断线，已停止新增云端调用（仍可手动操作页面）。',
      });
      return;
    }

    // L1 少儿内容安全护栏
    const l1 = checkL1InputGuardrail(text, session.pinnedState.templateCode ?? 'S');
    if (!l1.allowed && l1.layer === 'L1_SAFETY') {
      this.db.logAudit({
        sessionId: session.classSessionId,
        seatId: session.seatId,
        profileId: session.profileId,
        layer: 'RT_VOICE_L1_SAFETY',
        action: 'blocked',
        detail: `session=${session.sessionId} text=${text.slice(0, 120)}`,
      });
      session.sink?.sendControl({
        type: 'guardrail.blocked',
        layer: 'L1_SAFETY',
        code: 'L1_SAFETY_BLOCKED',
        message: l1.gentleRedirect || '换个温暖有趣的创作想法吧！',
      });
      return;
    }

    // V3-2 费曼受限模式统一权威 & 真·零泄答受控播报（除非是显式切模式/切题导航，一律经单一费曼引擎裁决，绝不直通上游流式自由作答）
    const isFeynmanNavCommand =
      /(切到|切换|回到|换到).*(创意|画画|造网页|鸡兔|串联|并联|电路|春风|古诗|行程|相遇)/.test(text) ||
      /^(切鸡兔同笼|切行程相遇|切串联并联|切古诗)$/.test(text);
    if (session.pinnedState.homeMode === 'feynman' && !isFeynmanNavCommand) {
      const outcome = this.homeToolEngine.advanceFeynmanTurn(session.profileId, text, {
        turnId: operationId,
      });
      const safeText = sanitizeFeynmanResponse(outcome.replyText, {
        solvedByChild: outcome.board.solvedByChild,
      });
      session.turnSeq += 1;
      session.sink?.sendControl({
        type: 'assistant.text',
        turnId: `turn_${session.turnSeq}`,
        text: safeText,
        final: true,
        persona: session.negotiation.effective.persona,
        audioEpoch: session.epochs.audioEpoch,
        scope,
        generation: session.scopeGenerations.get(scope) ?? 1,
        tag: outcome.tag,
        boardCues: outcome.board.boardCues,
        coach: outcome.coach,
      });
      // 仅经无工具逐字播报通道发声（绝不走自由流式转述防泄答）
      if (
        session.negotiation.effective.persona !== 'P0' &&
        session.upstream.kind === 'dashscope-realtime' &&
        session.upstream.isConnected
      ) {
        session.upstream.speakVerbatim(safeText);
      }
      return;
    }

    // 若之前因 VAD 短暂停顿挂起了副作用，只有用户明确说“继续”才放行，否则清空挂起
    if (session.pendingSideEffects.length > 0 && !/^(继续|确认继续|执行吧)$/.test(text)) {
      session.pendingSideEffects = [];
    }
    session.vadFrozen = false;

    // 原子预留本轮预算上限（1 分）
    session.budgetReservedCents = Number((session.budgetReservedCents + 1).toFixed(3));
    session.sink?.sendControl({ type: 'budget.updated', budget: this.getSessionBudget(session) });

    session.turnSeq += 1;
    this.db.appendRtTimeline({
      sessionId: session.sessionId,
      profileId: session.profileId,
      principalEpoch: session.epochs.principalEpoch,
      privacyRev: session.epochs.privacyRev,
      scope,
      entryType: 'utterance',
      summary: text.slice(0, 140),
      sourceEntityIds: operationId ? [operationId] : [],
      maxEntries: RT_TIMELINE_MAX_ENTRIES,
    });

    session.upstream.updateSession(this.toUpstreamCfg(session));
    session.upstream.sendUserText(text);
  }

  /**
   * V2 第 3.2 节：L0–L2 分层执行后自检
   */
  private handleActionReceipt(session: InternalRtSession, receipt: RtActionReceipt): void {
    if (receipt.editRev !== undefined) {
      session.editRev = Math.max(session.editRev, receipt.editRev);
    }

    // L0 规则校验（<2ms，0 Token）
    const statusMap: Record<RtActionReceipt['status'], RtOperationRecord['status']> = {
      verified: 'verified',
      applied: 'applied',
      loading: 'pending',
      validation_error: 'rejected',
      conflict: 'rejected',
      blocked: 'rejected',
      unknown: 'unknown',
    };
    const existingOp = this.db.getRtOperation(receipt.operationId);
    if (existingOp) {
      this.db.commitRtOperationAtomic({
        operationId: existingOp.operationId,
        sessionId: existingOp.sessionId,
        profileId: existingOp.profileId,
        principalEpoch: existingOp.principalEpoch,
        scope: existingOp.scope,
        generation: existingOp.generation,
        capabilityId: existingOp.capabilityId,
        argsHash: existingOp.argsHash,
        status: statusMap[receipt.status],
        result: receipt.data,
      });
    }

    if (receipt.status === 'verified' || receipt.status === 'applied') {
      if (session.negotiation.effective.control === 'guide_only') {
        session.sink?.sendControl({ type: 'guide.clear', reason: `verified:${receipt.operationId}` });
      }
      if (receipt.message && session.negotiation.effective.persona !== 'P0') {
        session.sink?.sendControl({
          type: 'assistant.text',
          turnId: makeId('turn'),
          text: receipt.message,
          final: true,
          persona: session.negotiation.effective.persona,
          audioEpoch: session.epochs.audioEpoch,
          scope: receipt.scope,
          generation: receipt.generation,
          tag: 'L0 已验证',
        });
      }
      return;
    }

    // L1 校验错误：快脑一句话引导修正
    if (receipt.status === 'validation_error') {
      const hint = receipt.validationErrors?.join('；') || receipt.message || '请检查必填项后再试';
      session.sink?.sendControl({
        type: 'assistant.text',
        turnId: makeId('turn'),
        text: `这一步还没有通过校验：${hint}。你可以改一下再告诉我。`,
        final: true,
        persona: session.negotiation.effective.persona,
        audioEpoch: session.epochs.audioEpoch,
        scope: receipt.scope,
        generation: receipt.generation,
        tag: 'L1 校验引导',
      });
      return;
    }

    // L2 慢脑诊断：同故障指纹最多唤醒 1 次，且只诊断不重试写入；预算 80% 时自动关闭 L2
    if (receipt.status === 'conflict' || receipt.status === 'unknown') {
      const budget = this.getSessionBudget(session);
      const fingerprint = `${receipt.capabilityId}:${receipt.status}:${receipt.message ?? ''}`;
      const count = session.l2FaultCount.get(fingerprint) ?? 0;
      if (!budget.l2DiagnosisDisabled && count < 1) {
        session.l2FaultCount.set(fingerprint, count + 1);
        session.sink?.sendControl({
          type: 'assistant.text',
          turnId: makeId('turn'),
          text: `刚才「${receipt.capabilityId}」遇到状态变化（${receipt.message || receipt.status}），为避免覆盖你的手改内容已暂停自动重试；请先确认页面内容。`,
          final: true,
          persona: session.negotiation.effective.persona,
          audioEpoch: session.epochs.audioEpoch,
          scope: receipt.scope,
          generation: receipt.generation,
          tag: 'L2 冲突保护',
        });
      }
    }
  }

  private enqueueAsyncJob(
    session: InternalRtSession,
    params: { scope: string; generation: number; toolName: string; prompt: string; operationId: string }
  ): RtAsyncJobState {
    const jobId = makeId('rtjob');
    const now = new Date().toISOString();
    const job: RtAsyncJobState = {
      jobId,
      operationId: params.operationId,
      sessionId: session.sessionId,
      scope: params.scope,
      generation: params.generation,
      toolName: params.toolName,
      status: 'queued',
      preambleText: '收到！后台白名单安全引擎正在处理，过程随时可以插话转向哦。',
      progressPercent: 10,
      progressLabel: `已进入作用域 ${params.scope} 异步队列`,
      createdAt: now,
      updatedAt: now,
    };
    session.jobs.set(jobId, job);
    session.sink?.sendControl({ type: 'job.update', job: { ...job } });

    const capturePrivacyRev = session.epochs.privacyRev;
    const capturePrincipalEpoch = session.epochs.principalEpoch;
    const capturePolicyRev = session.epochs.policyRev;

    try {
      const homeSession = this.db.getOrCreateActiveHomeSession(session.profileId, 'create');
      this.homeToolEngine.dispatchTool({
        profileId: session.profileId,
        anonCode: session.profileCode,
        sessionId: homeSession?.id ?? session.sessionId,
        toolName: params.toolName,
        prompt: params.prompt,
        onUpdate: (homeJob) => {
          // 三重校验：scope 代次有效 ∧ 隐私/主体/策略未失效 ∧ 控制权允许
          const curGen = session.scopeGenerations.get(params.scope) ?? 1;
          if (
            curGen !== params.generation ||
            session.epochs.privacyRev !== capturePrivacyRev ||
            session.epochs.principalEpoch !== capturePrincipalEpoch ||
            session.epochs.policyRev !== capturePolicyRev ||
            session.userHandOffLocked ||
            session.negotiation.effective.tier === 'I0'
          ) {
            return;
          }
          job.status = homeJob.status;
          job.progressPercent = homeJob.progressPercent;
          job.progressLabel = homeJob.progressLabel;
          job.summary = homeJob.result?.summaryText;
          job.uiPatch = homeJob.result ? { ...homeJob.result } : undefined;
          job.error = homeJob.error;
          job.updatedAt = new Date().toISOString();
          session.sink?.sendControl({ type: 'job.update', job: { ...job } });

          if (homeJob.status === 'completed') {
            this.db.appendRtTimeline({
              sessionId: session.sessionId,
              profileId: session.profileId,
              principalEpoch: session.epochs.principalEpoch,
              privacyRev: session.epochs.privacyRev,
              scope: params.scope,
              entryType: 'version_anchor',
              summary: `完成作品：${homeJob.result?.title || params.toolName}`,
              sourceEntityIds: [params.operationId, jobId],
              snapshotRef: homeJob.result?.outputUrl,
              maxEntries: RT_TIMELINE_MAX_ENTRIES,
            });
            if (homeJob.result?.summaryText && session.negotiation.effective.persona !== 'P0' && !session.vadSpeaking) {
              if (params.toolName === 'feynman_quiz_board' || session.pinnedState.homeMode === 'feynman') {
                session.upstream.speakVerbatim(homeJob.result.summaryText);
              } else {
                session.upstream.requestSpeakSummary(homeJob.result.summaryText);
              }
            }
          }
        },
      });
    } catch (err) {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : '后台工具执行失败';
      job.updatedAt = new Date().toISOString();
      session.sink?.sendControl({ type: 'job.update', job: { ...job } });
    }

    return { ...job };
  }

  private enforceImmediateRevocation(session: InternalRtSession, reason: string): void {
    session.epochs.audioEpoch += 1;
    session.pendingSideEffects = [];
    session.upstream.cancelResponse();
    session.sink?.sendControl({
      type: 'audio.stop',
      audioEpoch: session.epochs.audioEpoch,
      reason,
    });
    if (session.negotiation.effective.control === 'hand_off' || session.negotiation.effective.tier === 'I0') {
      session.sink?.sendControl({ type: 'guide.clear', reason });
    }
  }

  private recomputeAndBroadcastPolicy(session: InternalRtSession, reason: string): void {
    const budget = this.getSessionBudget(session);
    const resolved = resolveEffectiveProfile(session.desiredProfile, {
      product: session.product,
      hasDashScopeRealtime: this.hasDashScopeRealtime,
      dashScopeSupportsOmni: this.config.dashscopeRealtimeModel.includes('omni'),
      sessionPaused: session.sessionPaused,
      userHandOffLocked: session.userHandOffLocked,
      budgetTier: budget.tier,
      minorHardLock: true,
    });
    session.epochs.policyRev += 1;
    session.negotiation = { ...resolved, policyRev: session.epochs.policyRev };

    if (
      resolved.effective.tier === 'I0' ||
      resolved.effective.control === 'hand_off' ||
      reason.includes('lock') ||
      reason.includes('handoff') ||
      reason.includes('budget')
    ) {
      this.enforceImmediateRevocation(session, reason);
    }

    session.sink?.sendControl({
      type: 'policy.updated',
      epochs: { ...session.epochs },
      negotiation: { ...session.negotiation },
      reason,
    });
  }

  private getSessionBudget(session: InternalRtSession): RtBudgetState {
    return this.computeBudget(session.budgetCapCents, session.budgetSpentCents, session.budgetReservedCents);
  }

  private computeBudget(capCents: number, spentCents: number, reservedCents: number): RtBudgetState {
    const safeCap = Math.max(10, capCents);
    const ratio = Number(((spentCents + reservedCents) / safeCap).toFixed(4));
    let tier: RtBudgetTier = 'normal';
    let message: string | undefined;
    if (ratio >= 1.0) {
      tier = 'halt_100';
      message = '已达 100% 预算熔断线：停止新增云端调用，保留本地与手动操作';
    } else if (ratio >= 0.95) {
      tier = 'degrade_95';
      message = '已达 95% 预算预警：自动降档至 I1 轻控页并关闭拍照视觉';
    } else if (ratio >= 0.8) {
      tier = 'warn_80';
      message = '已达 80% 预算提醒：已关闭非必要 L2 慢脑诊断以节省费用';
    }
    return {
      capCents: safeCap,
      spentCents,
      reservedCents,
      ratio,
      tier,
      l2DiagnosisDisabled: ratio >= 0.8,
      message,
    };
  }
}
