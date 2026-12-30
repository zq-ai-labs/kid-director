'use client';

import {
  RT_AUDIO_FRAME_KIND,
  decodeRtAudioFrame,
  encodeRtAudioFrame,
} from '@kid-director/shared';

export type MicCapabilityMode = 'audio_worklet_ready' | 'http_insecure_fallback' | 'unsupported';

export interface RtAudioEngineCallbacks {
  onUplinkFrame: (encodedFrame: Uint8Array) => void;
  onVadChange: (speaking: boolean, durationMs: number) => void;
  onBargeInTriggered: (audioEpoch: number, playedMs: number, bargeInId: string) => void;
  onRmsLevel?: (rms: number) => void;
  onPlayingChange?: (playing: boolean) => void;
  onError?: (message: string) => void;
}

/** 内联 AudioWorkletProcessor 源码（经 Blob URL 加载，避免打包路径问题，彻底禁用 ScriptProcessorNode） */
const WORKLET_PROCESSOR_SOURCE = `
class KidRtCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.ratio = sampleRate / this.targetRate;
    this.phase = 0;
    this.pcmBuf = [];
    this.chunkSamples = 640; // 40ms @ 16kHz (2 x 20ms 基元)
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) return true;
    const ch = input[0];

    // 计算当前帧 RMS 能量用于端侧 VAD 预冻结
    let sumSq = 0;
    for (let i = 0; i < ch.length; i++) {
      sumSq += ch[i] * ch[i];
    }
    const rms = Math.sqrt(sumSq / ch.length);

    // 有状态线性重采样至 16kHz PCM16LE
    let pos = this.phase;
    while (pos < ch.length - 1) {
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const sample = ch[idx] * (1 - frac) + ch[idx + 1] * frac;
      const clamped = Math.max(-1, Math.min(1, sample));
      this.pcmBuf.push(clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767));
      pos += this.ratio;
    }
    this.phase = pos - (ch.length - 1);

    if (this.pcmBuf.length >= this.chunkSamples) {
      const out = new Int16Array(this.chunkSamples);
      for (let i = 0; i < this.chunkSamples; i++) {
        out[i] = this.pcmBuf[i];
      }
      this.pcmBuf = this.pcmBuf.slice(this.chunkSamples);
      this.port.postMessage({ pcmBuffer: out.buffer, rms }, [out.buffer]);
    }
    return true;
  }
}
registerProcessor('kid-rt-capture-processor', KidRtCaptureProcessor);
`;

export function detectMicCapability(): MicCapabilityMode {
  if (typeof window === 'undefined') return 'unsupported';
  if (!window.isSecureContext) return 'http_insecure_fallback';
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
    return 'unsupported';
  }
  return 'audio_worklet_ready';
}

/**
 * V2 音频引擎：
 * - 上行：AudioWorklet 16kHz PCM16LE 40ms 封包 + 12B 小端帧头 + 端侧 VAD 两阶段打断（≤100ms 软制动 / ≤250ms 停播）
 * - 下行：24kHz PCM16LE 环形调度播放 + audioEpoch 丢旧帧 + playedMs 游标估算
 * - 非 HTTPS 纯 HTTP 环境下平滑降级不抛异常
 */
export class RtAudioEngine {
  private captureCtx: AudioContext | null = null;
  private playbackCtx: AudioContext | null = null;
  private playbackGain: GainNode | null = null;
  private mediaStream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private activeSources: Set<AudioBufferSourceNode> = new Set();

  private audioEpoch = 1;
  private discardUntilEpoch = 0;
  private captureSeq = 0;
  private uplinkSeq = 0;
  private nextPlayTime = 0;
  private playbackStartCtxTime = 0;
  private isPlayingAudio = false;
  private capturing = false;
  private lastRmsEmitMs = 0;

  // 端侧 VAD 状态
  private vadSpeaking = false;
  private vadStartMs = 0;
  private vadSilenceSinceMs = 0;
  private vadThreshold = 0.022;

  constructor(private readonly callbacks: RtAudioEngineCallbacks) {}

  get isCapturing(): boolean {
    return this.capturing;
  }

  get currentAudioEpoch(): number {
    return this.audioEpoch;
  }

  get currentCaptureSeq(): number {
    return this.captureSeq;
  }

  setAudioEpoch(epoch: number): void {
    if (epoch > this.audioEpoch) {
      this.audioEpoch = epoch;
      if (epoch >= this.discardUntilEpoch) {
        this.discardUntilEpoch = epoch;
      }
      this.stopPlaybackImmediately();
    }
  }

  /** 本地先丢弃当前代残余下行帧，等待服务端单权威递增并广播 audioEpoch */
  markDiscardCurrentEpoch(): void {
    this.discardUntilEpoch = Math.max(this.discardUntilEpoch, this.audioEpoch + 1);
    this.stopPlaybackImmediately();
  }

  async startCapture(): Promise<{ ok: boolean; mode: MicCapabilityMode; reason?: string }> {
    const mode = detectMicCapability();
    if (mode !== 'audio_worklet_ready') {
      return {
        ok: false,
        mode,
        reason:
          mode === 'http_insecure_fallback'
            ? '当前为纯 HTTP 非安全地址，浏览器已禁用麦克风（本机 localhost 或升级 HTTPS 后即启用真 AudioWorklet 全双工）'
            : '当前浏览器不支持 AudioWorklet 音频采集',
      };
    }

    if (this.capturing) return { ok: true, mode };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      this.mediaStream = stream;

      const ctx = new AudioContext();
      this.captureCtx = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const blob = new Blob([WORKLET_PROCESSOR_SOURCE], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      try {
        await ctx.audioWorklet.addModule(blobUrl);
      } finally {
        URL.revokeObjectURL(blobUrl);
      }

      const source = ctx.createMediaStreamSource(stream);
      const worklet = new AudioWorkletNode(ctx, 'kid-rt-capture-processor');
      this.sourceNode = source;
      this.workletNode = worklet;

      worklet.port.onmessage = (ev: MessageEvent<{ pcmBuffer: ArrayBuffer; rms: number }>) => {
        if (!this.capturing) return;
        const { pcmBuffer, rms } = ev.data;
        const now = performance.now();

        // V3-1 真实 RMS 音浪节流上报（~50ms）
        if (now - this.lastRmsEmitMs >= 50) {
          this.lastRmsEmitMs = now;
          this.callbacks.onRmsLevel?.(Math.min(1, rms * 6.5));
        }

        // 端侧 VAD 两阶段打断检测
        if (rms >= this.vadThreshold) {
          this.vadSilenceSinceMs = 0;
          if (!this.vadSpeaking) {
            this.vadSpeaking = true;
            this.vadStartMs = now;
            // Stage A 软制动（≤100ms 压低播报音量）
            this.duckPlayback(0.15);
            this.callbacks.onVadChange(true, 0);
          } else if (this.isPlayingAudio && now - this.vadStartMs >= 110) {
            // Stage B 确认打断：本地立即静默丢旧帧，交由服务端凭 bargeInId 单权威递增 audioEpoch
            const playedMs = this.estimatePlayedMs();
            const bargeInId = `bi_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
            this.markDiscardCurrentEpoch();
            this.callbacks.onBargeInTriggered(this.audioEpoch, playedMs, bargeInId);
          }
        } else if (this.vadSpeaking) {
          if (this.vadSilenceSinceMs === 0) {
            this.vadSilenceSinceMs = now;
          } else if (now - this.vadSilenceSinceMs >= 320) {
            const dur = Math.round(now - this.vadStartMs);
            this.vadSpeaking = false;
            this.vadSilenceSinceMs = 0;
            this.duckPlayback(1.0);
            this.callbacks.onVadChange(false, dur);
          }
        }

        this.uplinkSeq += 1;
        const frame = encodeRtAudioFrame({
          kind: RT_AUDIO_FRAME_KIND.UPLINK_PCM16_16K,
          isLast: false,
          audioEpoch: this.audioEpoch,
          frameSeq: this.uplinkSeq,
          payload: new Uint8Array(pcmBuffer),
        });
        this.callbacks.onUplinkFrame(frame);
      };

      source.connect(worklet);
      // 不连接到 destination 防止本地麦克风啸叫
      this.captureSeq += 1;
      this.capturing = true;
      return { ok: true, mode };
    } catch (err) {
      this.stopCapture(false);
      const msg = err instanceof Error ? err.message : '麦克风权限未授予或设备不可用';
      this.callbacks.onError?.(msg);
      return { ok: false, mode, reason: msg };
    }
  }

  stopCapture(sendFinalMarker = true): void {
    const wasCapturing = this.capturing;
    this.capturing = false;
    this.vadSpeaking = false;
    this.vadSilenceSinceMs = 0;
    this.callbacks.onRmsLevel?.(0);

    if (wasCapturing && sendFinalMarker) {
      this.uplinkSeq += 1;
      const finalFrame = encodeRtAudioFrame({
        kind: RT_AUDIO_FRAME_KIND.UPLINK_PCM16_16K,
        isLast: true,
        audioEpoch: this.audioEpoch,
        frameSeq: this.uplinkSeq,
        payload: new Uint8Array(0),
      });
      this.callbacks.onUplinkFrame(finalFrame);
    }

    try {
      this.workletNode?.disconnect();
      this.sourceNode?.disconnect();
    } catch {
      // ignore
    }
    this.workletNode = null;
    this.sourceNode = null;

    if (this.mediaStream) {
      for (const t of this.mediaStream.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignore
        }
      }
      this.mediaStream = null;
    }

    if (this.captureCtx) {
      void this.captureCtx.close().catch(() => {});
      this.captureCtx = null;
    }
  }

  /** 接收下行 12B 帧头 + 24kHz PCM16LE 语音帧并经 70ms 缓冲播放 */
  enqueueDownlinkFrame(raw: Uint8Array): void {
    const decoded = decodeRtAudioFrame(raw);
    if (!decoded || decoded.kind !== RT_AUDIO_FRAME_KIND.DOWNLINK_PCM16_24K) return;
    if (decoded.audioEpoch < Math.max(this.audioEpoch, this.discardUntilEpoch)) return; // 严禁旧代音频漏播
    if (decoded.payload.byteLength < 2) return;

    this.ensurePlaybackContext();
    const ctx = this.playbackCtx;
    const gain = this.playbackGain;
    if (!ctx || !gain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const sampleCount = Math.floor(decoded.payload.byteLength / 2);
    const view = new DataView(decoded.payload.buffer, decoded.payload.byteOffset, sampleCount * 2);
    const audioBuf = ctx.createBuffer(1, sampleCount, 24000);
    const channel = audioBuf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      channel[i] = view.getInt16(i * 2, true) / 32768;
    }

    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(gain);

    const now = ctx.currentTime;
    if (this.nextPlayTime < now + 0.02) {
      // 70ms 起播抗抖缓冲
      this.nextPlayTime = now + 0.07;
      this.playbackStartCtxTime = this.nextPlayTime;
    }
    src.start(this.nextPlayTime);
    this.nextPlayTime += audioBuf.duration;
    if (!this.isPlayingAudio) {
      this.isPlayingAudio = true;
      this.callbacks.onPlayingChange?.(true);
    }
    this.activeSources.add(src);

    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0 && this.isPlayingAudio) {
        this.isPlayingAudio = false;
        this.callbacks.onPlayingChange?.(false);
      }
    };
  }

  stopPlaybackImmediately(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    if (this.isPlayingAudio) {
      this.isPlayingAudio = false;
      this.callbacks.onPlayingChange?.(false);
    }
    this.nextPlayTime = 0;
    this.duckPlayback(1.0);
  }

  estimatePlayedMs(): number {
    if (!this.playbackCtx || !this.isPlayingAudio || this.playbackStartCtxTime <= 0) return 0;
    return Math.max(0, Math.round((this.playbackCtx.currentTime - this.playbackStartCtxTime) * 1000));
  }

  dispose(): void {
    this.stopCapture(false);
    this.stopPlaybackImmediately();
    if (this.playbackCtx) {
      void this.playbackCtx.close().catch(() => {});
      this.playbackCtx = null;
      this.playbackGain = null;
    }
  }

  private ensurePlaybackContext(): void {
    if (this.playbackCtx || typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext({ sampleRate: 24000 });
    const gain = ctx.createGain();
    gain.gain.value = 1.0;
    gain.connect(ctx.destination);
    this.playbackCtx = ctx;
    this.playbackGain = gain;
  }

  private duckPlayback(targetGain: number): void {
    if (!this.playbackCtx || !this.playbackGain) return;
    this.playbackGain.gain.setTargetAtTime(targetGain, this.playbackCtx.currentTime, 0.02);
  }
}
