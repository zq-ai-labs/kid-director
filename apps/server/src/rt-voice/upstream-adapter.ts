import { WebSocket } from 'ws';
import {
  FEYNMAN_MENTOR_SYSTEM_PROMPT,
  sanitizeFeynmanResponse,
  type RtCapabilityManifest,
  type RtPersonaMode,
  type RtPinnedDomainState,
} from '@kid-director/shared';
import type { ModelAdapter } from '../adapters/types.js';

export interface RtUpstreamToolCall {
  callId: string;
  name: string;
  args: Record<string, unknown>;
}

export interface RtUpstreamUsage {
  inputTokens: number;
  outputTokens: number;
  audioOutputTokens: number;
  estimatedCostCents: number;
}

export interface RtUpstreamCallbacks {
  onStatus: (connected: boolean, detail: string) => void;
  onUserTranscript?: (transcript: string) => void;
  onTextDelta: (delta: string) => void;
  onTextDone: (text: string, usage?: RtUpstreamUsage) => void;
  onAudioDeltaPcm24k: (pcm24kBytes: Uint8Array) => void;
  onToolCallsReady: (calls: RtUpstreamToolCall[]) => void;
  onTurnInvalid?: (reason: string) => void;
  onError: (code: string, message: string) => void;
}

export interface RtUpstreamSessionConfig {
  persona: RtPersonaMode;
  pinnedState: RtPinnedDomainState;
  capabilities: RtCapabilityManifest[];
  captureMode: 'ptt' | 'single_turn_15s' | 'duplex_60s';
}

export interface RtUpstreamEngine {
  readonly kind: 'dashscope-realtime' | 'compat-dual-brain';
  readonly model: string;
  readonly voice: string;
  readonly isConnected: boolean;
  readonly reconnectCount: number;
  connect(cfg: RtUpstreamSessionConfig): void;
  updateSession(cfg: RtUpstreamSessionConfig): void;
  sendAudioPcm16k(pcm16k: Uint8Array): void;
  commitAudio(): void;
  clearInputAudio(): void;
  sendUserText(text: string): void;
  submitToolQueuedAck(callId: string, payload: Record<string, unknown>, triggerReply: boolean): void;
  requestSpeakSummary(summary: string): void;
  /** V3-2 费曼受限模式零泄答逐字受控播报（无工具、不自由改写，确保零音频泄答） */
  speakVerbatim(sanitizedText: string): void;
  cancelResponse(): void;
  /** 删敏 / 换席 / 120 分钟寿命 / 经济水位强制销毁重建上游连接洗忆 */
  forceReconnectClean(reason: string, nextCfg: RtUpstreamSessionConfig): void;
  close(): void;
}

function buildSystemInstructions(cfg: RtUpstreamSessionConfig): string {
  const personaRule =
    cfg.persona === 'P0'
      ? '播报人格 P0（静默操作官）：只执行意图或输出极简结构化结果，不闲聊。'
      : cfg.persona === 'P1'
        ? '播报人格 P1（精炼顾问）：每次回复不超过 2 句精炼中文总结，严禁抢报未验证成功的操作。'
        : '播报人格 P2（实时陪伴引导员）：用温暖鼓励的语气陪伴 6-12 岁小导演，启发提问不代劳，严禁直接报作业答案或抢报未验证结果。';

  const stateJson = JSON.stringify({
    product: cfg.pinnedState.product,
    step: cfg.pinnedState.step,
    template: cfg.pinnedState.templateCode,
    compareLayout: cfg.pinnedState.compareLayout,
    latestVersionNo: cfg.pinnedState.latestVersionNo,
    homeMode: cfg.pinnedState.homeMode,
    feynmanTopic: cfg.pinnedState.feynmanTopicTitle,
    feynmanStep: cfg.pinnedState.feynmanStep,
    interests: (cfg.pinnedState.interestMemories ?? []).slice(0, 5),
  });

  return [
    FEYNMAN_MENTOR_SYSTEM_PROMPT,
    personaRule,
    `当前业务权威托管状态（PinnedDomainState，勿自行臆测计数与版本）：${stateJson}`,
    '重要安全红线：绝不索要儿童真实姓名/手机号/人脸；仅可调用已声明的白名单第一方工具；工具执行结果以回执为准。',
  ].join('\n');
}

function toDashScopeTools(capabilities: RtCapabilityManifest[]) {
  // 工具数量与描述双预算：仅向 System 1 注入最紧凑的候选（上限 12 个），剥离非必要 JSON Schema 扩展字段提高兼容性
  return capabilities.slice(0, 12).map((cap) => ({
    type: 'function' as const,
    name: cap.id.replace(/\./g, '__'),
    description: `${cap.title}：${cap.description.slice(0, 90)}`,
    parameters: {
      type: cap.parameters.type,
      properties: cap.parameters.properties,
      ...(cap.parameters.required ? { required: cap.parameters.required } : {}),
    },
  }));
}

function decodeToolName(encoded: string): string {
  return encoded.replace(/__/g, '.');
}

function estimateUsageCostCents(
  model: string,
  inputTokens: number,
  outputTokens: number,
  audioOutTokens: number,
  audioInTokens = 0
): number {
  const isOmni = model.includes('omni');
  // V3-2 校准百炼北京区目录价：qwen-audio-3.1-realtime-flash 音频入 ¥6/1M tokens（~12.5 tok/s），文本入 ¥1.5/1M，文本出 ¥4.5/1M，音频出 ¥12/1M
  const textIn = Math.max(0, inputTokens - audioInTokens);
  const textOut = Math.max(0, outputTokens - audioOutTokens);
  const yuan =
    (textIn * (isOmni ? 2.5 : 1.5) +
      audioInTokens * (isOmni ? 8.0 : 6.0) +
      textOut * 4.5 +
      audioOutTokens * 12) /
    1_000_000;
  return Math.max(0.05, Number((yuan * 100).toFixed(3)));
}

/**
 * 阿里云百炼真实实时语音上游适配器（V2.3 生产级）
 * - 基于 M0 实测：默认 qwen-audio-3.1-realtime-flash + longpaopao_v3.6 音色（P0 切 modalities:['text'] 物理静默）
 * - 修复旧原型 4 处缺陷：等 response.output_item.done 收齐有效工具项且未发 turn_invalid 才派发；快速配对回填 queued；支持删敏换连洗忆；不机械每 200s 重连
 */
export class DashScopeRealtimeEngine implements RtUpstreamEngine {
  readonly kind = 'dashscope-realtime' as const;
  private ws: WebSocket | null = null;
  private disposed = false;
  private connected = false;
  private connecting = false;
  private sessionUpdatedReady = false;
  private hasActiveResponse = false;
  private lastCfg: RtUpstreamSessionConfig | null = null;
  private pendingUserTexts: string[] = [];
  private pendingTurnTools: RtUpstreamToolCall[] = [];
  private turnInvalidated = false;
  private currentTextAcc = '';
  private sessionOpenedAtMs = 0;
  private _reconnectCount = 0;
  private maxLifetimeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly opts: {
      apiKey: string;
      realtimeUrl: string;
      model: string;
      voice: string;
    },
    private readonly callbacks: RtUpstreamCallbacks
  ) {}

  get model(): string {
    return this.opts.model;
  }

  get voice(): string {
    return this.opts.model.includes('omni') ? '(default)' : this.opts.voice;
  }

  get isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }

  get reconnectCount(): number {
    return this._reconnectCount;
  }

  connect(cfg: RtUpstreamSessionConfig): void {
    if (this.disposed) return;
    this.lastCfg = cfg;
    if (this.connecting || this.isConnected) {
      if (this.isConnected) this.sendSessionUpdate(cfg);
      return;
    }
    this.teardownSocketOnly();
    this.connecting = true;
    this.sessionUpdatedReady = false;

    const endpoint = `${this.opts.realtimeUrl}?model=${encodeURIComponent(this.opts.model)}`;
    const ws = new WebSocket(endpoint, {
      headers: {
        Authorization: `Bearer ${this.opts.apiKey}`,
      },
    });
    this.ws = ws;

    ws.on('open', () => {
      if (this.ws !== ws || this.disposed) {
        ws.close();
        return;
      }
      this.connecting = false;
      this.connected = true;
      this.sessionOpenedAtMs = Date.now();
      this.scheduleLifetimeGuard();
      this.sendSessionUpdate(this.lastCfg ?? cfg);
      this.callbacks.onStatus(true, `百炼实时语音已连接 (${this.opts.model})`);
    });

    ws.on('message', (raw) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(raw)) as Record<string, unknown>;
        this.handleUpstreamMessage(msg);
      } catch {
        // ignore non-json
      }
    });

    ws.on('close', () => {
      if (this.ws !== ws) return;
      this.connecting = false;
      this.connected = false;
      this.sessionUpdatedReady = false;
      this.ws = null;
      if (!this.disposed) {
        this.callbacks.onStatus(false, '百炼实时上游连接已关闭');
      }
    });

    ws.on('error', (err) => {
      if (this.ws !== ws) return;
      this.connecting = false;
      this.callbacks.onError('UPSTREAM_WS_ERROR', err.message);
    });
  }

  updateSession(cfg: RtUpstreamSessionConfig): void {
    this.lastCfg = cfg;
    if (this.isConnected) {
      this.sendSessionUpdate(cfg);
    }
  }

  sendAudioPcm16k(pcm16k: Uint8Array): void {
    if (!this.isConnected || pcm16k.byteLength === 0) return;
    const b64 = Buffer.from(pcm16k.buffer, pcm16k.byteOffset, pcm16k.byteLength).toString('base64');
    this.sendJson({ type: 'input_audio_buffer.append', audio: b64 });
  }

  commitAudio(): void {
    if (!this.isConnected) return;
    this.sendJson({ type: 'input_audio_buffer.commit' });
    this.sendJson({ type: 'response.create' });
  }

  clearInputAudio(): void {
    this.turnInvalidated = true;
    this.pendingTurnTools = [];
    if (!this.isConnected) return;
    this.sendJson({ type: 'input_audio_buffer.clear' });
  }

  sendUserText(text: string): void {
    if (!this.isConnected || !this.sessionUpdatedReady) {
      this.pendingUserTexts.push(text);
      if (!this.connecting && !this.isConnected && this.lastCfg) {
        this.connect(this.lastCfg);
      }
      return;
    }
    this.dispatchUserTextNow(text);
  }

  private dispatchUserTextNow(text: string): void {
    this.turnInvalidated = false;
    this.pendingTurnTools = [];
    this.currentTextAcc = '';
    this.sendJson({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text }],
      },
    });
    this.sendJson({ type: 'response.create' });
  }

  submitToolQueuedAck(callId: string, payload: Record<string, unknown>, triggerReply: boolean): void {
    if (!this.isConnected) return;
    this.sendJson({
      type: 'conversation.item.create',
      item: {
        type: 'function_call_output',
        call_id: callId,
        output: JSON.stringify(payload),
      },
    });
    if (triggerReply) {
      this.sendJson({ type: 'response.create' });
    }
  }

  requestSpeakSummary(summary: string): void {
    if (!this.isConnected || this.lastCfg?.persona === 'P0') return;
    // 费曼受限模式禁止自由转述，强制切换至逐字受控播报
    if (this.lastCfg?.pinnedState.homeMode === 'feynman') {
      this.speakVerbatim(sanitizeFeynmanResponse(summary));
      return;
    }
    this.sendJson({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [
          {
            type: 'input_text',
            text: `【系统已验证结果，请用原音色 1-2 句温暖精炼转述给小导演，勿虚构未验证成功】${summary}`,
          },
        ],
      },
    });
    this.sendJson({ type: 'response.create' });
  }

  speakVerbatim(sanitizedText: string): void {
    const clean = sanitizeFeynmanResponse(sanitizedText).trim();
    if (!clean || !this.isConnected || this.lastCfg?.persona === 'P0') return;
    this.sendJson({
      type: 'response.create',
      response: {
        modalities: ['audio', 'text'],
        tools: [],
        instructions: `你是少儿朗读播音员。请严格逐字朗读下面括号内的中文句子，严禁自由发挥、严禁补充算式或公布任何题目答案：【${clean}】`,
      },
    });
  }

  cancelResponse(): void {
    this.turnInvalidated = true;
    this.pendingTurnTools = [];
    if (this.isConnected && this.hasActiveResponse) {
      this.hasActiveResponse = false;
      this.sendJson({ type: 'response.cancel' });
    }
  }

  forceReconnectClean(reason: string, nextCfg: RtUpstreamSessionConfig): void {
    this._reconnectCount += 1;
    this.pendingUserTexts = [];
    this.pendingTurnTools = [];
    this.turnInvalidated = true;
    this.currentTextAcc = '';
    this.teardownSocketOnly();
    this.callbacks.onStatus(false, `强制重建上游连接洗忆（${reason}）`);
    this.connect(nextCfg);
  }

  close(): void {
    this.disposed = true;
    if (this.maxLifetimeTimer) clearTimeout(this.maxLifetimeTimer);
    this.teardownSocketOnly();
  }

  private scheduleLifetimeGuard(): void {
    if (this.maxLifetimeTimer) clearTimeout(this.maxLifetimeTimer);
    // V2 第 4.2 节：临近 120 分钟百炼会话硬寿命前（112 分钟）主动换连，绝不机械每 200s 重连
    const ttlMs = 112 * 60 * 1000;
    this.maxLifetimeTimer = setTimeout(() => {
      if (!this.disposed && this.lastCfg && Date.now() - this.sessionOpenedAtMs >= ttlMs - 1000) {
        this.forceReconnectClean('session_120m_lifetime_guard', this.lastCfg);
      }
    }, ttlMs);
  }

  private sendSessionUpdate(cfg: RtUpstreamSessionConfig): void {
    const modalities = cfg.persona === 'P0' ? ['text'] : ['text', 'audio'];
    const session: Record<string, unknown> = {
      modalities,
      input_audio_format: 'pcm16',
      output_audio_format: 'pcm16',
      instructions: buildSystemInstructions(cfg),
      tools: toDashScopeTools(cfg.capabilities),
      turn_detection: cfg.captureMode === 'ptt' ? null : { type: 'server_vad' },
    };
    // M0 实测避坑：qwen-audio-3.1-realtime-flash 需要 long*_v3.6/v3.1 音色；qwen3.8-omni 省略 voice 用服务端默认音色
    if (!this.opts.model.includes('omni') && this.opts.voice) {
      session.voice = this.opts.voice;
    }
    this.sendJson({ type: 'session.update', session });
  }

  private handleUpstreamMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type ?? '');

    if (type === 'session.updated') {
      this.sessionUpdatedReady = true;
      if (this.pendingUserTexts.length > 0) {
        const queued = this.pendingUserTexts.shift();
        if (queued) this.dispatchUserTextNow(queued);
      }
      return;
    }

    if (type === 'response.created') {
      this.hasActiveResponse = true;
      this.turnInvalidated = false;
      this.pendingTurnTools = [];
      this.currentTextAcc = '';
      return;
    }

    if (type === 'turn_invalid' || type === 'input_audio_buffer.speech_started') {
      if (type === 'turn_invalid') {
        this.turnInvalidated = true;
        this.pendingTurnTools = [];
        this.callbacks.onTurnInvalid?.('upstream_turn_invalid');
      }
      return;
    }

    if (type === 'conversation.item.input_audio_transcription.completed') {
      const transcript = typeof msg.transcript === 'string' ? msg.transcript.trim() : '';
      if (transcript) {
        this.callbacks.onUserTranscript?.(transcript);
      }
      return;
    }

    if (type === 'response.audio.delta' && typeof msg.delta === 'string') {
      const bytes = Uint8Array.from(Buffer.from(msg.delta, 'base64'));
      this.callbacks.onAudioDeltaPcm24k(bytes);
      return;
    }

    if (
      (type === 'response.audio_transcript.delta' || type === 'response.text.delta') &&
      typeof msg.delta === 'string'
    ) {
      this.currentTextAcc += msg.delta;
      this.callbacks.onTextDelta(msg.delta);
      return;
    }

    // 有效工具准入：等待 response.output_item.done（而非仅 arguments.done）
    if (type === 'response.output_item.done') {
      const item = msg.item as Record<string, unknown> | undefined;
      if (item?.type === 'function_call' && !this.turnInvalidated) {
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(String(item.arguments ?? '{}')) as Record<string, unknown>;
        } catch {
          parsedArgs = { prompt: String(item.arguments ?? '') };
        }
        this.pendingTurnTools.push({
          callId: String(item.call_id ?? `call_${Date.now()}`),
          name: decodeToolName(String(item.name ?? '')),
          args: parsedArgs,
        });
      }
      return;
    }

    if (type === 'response.done') {
      this.hasActiveResponse = false;
      const resp = msg.response as Record<string, unknown> | undefined;
      const usageRaw = resp?.usage as Record<string, unknown> | undefined;
      const inputTokens = Number(usageRaw?.input_tokens ?? 0);
      const outputTokens = Number(usageRaw?.output_tokens ?? 0);
      const inDetails = usageRaw?.input_tokens_details as Record<string, unknown> | undefined;
      const audioInputTokens = Number(inDetails?.audio_tokens ?? 0);
      const outDetails = usageRaw?.output_tokens_details as Record<string, unknown> | undefined;
      const audioOutputTokens = Number(outDetails?.audio_tokens ?? 0);
      const usage: RtUpstreamUsage | undefined =
        inputTokens + outputTokens > 0
          ? {
              inputTokens,
              outputTokens,
              audioOutputTokens,
              estimatedCostCents: estimateUsageCostCents(
                this.opts.model,
                inputTokens,
                outputTokens,
                audioOutputTokens,
                audioInputTokens
              ),
            }
          : undefined;

      if (!this.turnInvalidated && this.pendingTurnTools.length > 0) {
        const calls = [...this.pendingTurnTools];
        this.pendingTurnTools = [];
        this.callbacks.onToolCallsReady(calls);
      }

      if (this.currentTextAcc.trim()) {
        const clean = sanitizeFeynmanResponse(this.currentTextAcc.trim());
        this.currentTextAcc = '';
        this.callbacks.onTextDone(clean, usage);
      } else if (usage) {
        this.callbacks.onTextDone('', usage);
      }
      return;
    }

    if (type === 'error') {
      this.hasActiveResponse = false;
      const errObj = msg.error as Record<string, unknown> | undefined;
      const errMsg = String(errObj?.message ?? '百炼上游报错');
      if (/no active response/i.test(errMsg)) return;
      this.callbacks.onError(String(errObj?.code ?? 'UPSTREAM_ERROR'), errMsg);
    }
  }

  private teardownSocketOnly(): void {
    this.connecting = false;
    this.connected = false;
    this.sessionUpdatedReady = false;
    this.hasActiveResponse = false;
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  private sendJson(payload: Record<string, unknown>): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(payload));
  }
}

/**
 * V2 兼容双脑引擎（复用 sub2api DeepSeek V4.1 / MockModelAdapter）
 * - 零百炼 Key 或纯文本/故障注入测试时无缝工作，100% 遵循 V2 正交仲裁、工具调用与删敏换连语义
 */
export class CompatDualBrainEngine implements RtUpstreamEngine {
  readonly kind = 'compat-dual-brain' as const;
  readonly voice = 'browser-fallback';
  private connected = false;
  private cfg: RtUpstreamSessionConfig | null = null;
  private _reconnectCount = 0;
  private abortedTurn = false;
  private history: Array<{ role: 'user' | 'assistant'; text: string }> = [];

  constructor(
    private readonly adapter: ModelAdapter,
    private readonly callbacks: RtUpstreamCallbacks
  ) {}

  get model(): string {
    return this.adapter.llmModel;
  }

  get isConnected(): boolean {
    return this.connected;
  }

  get reconnectCount(): number {
    return this._reconnectCount;
  }

  connect(cfg: RtUpstreamSessionConfig): void {
    this.cfg = cfg;
    this.connected = true;
    this.callbacks.onStatus(true, `V2 兼容双脑引擎就绪 (${this.adapter.llmModel})`);
  }

  updateSession(cfg: RtUpstreamSessionConfig): void {
    this.cfg = cfg;
  }

  sendAudioPcm16k(_pcm16k: Uint8Array): void {
    // 兼容双脑模式下接收音频帧计数但不外发云端音频流
  }

  commitAudio(): void {
    // 客户端以 utterance.text 或按键提交触发推理
  }

  clearInputAudio(): void {
    this.abortedTurn = true;
  }

  sendUserText(text: string): void {
    if (!this.connected || !this.cfg) return;
    this.abortedTurn = false;
    void this.processTurn(text, this.cfg);
  }

  submitToolQueuedAck(_callId: string, _payload: Record<string, unknown>, _triggerReply: boolean): void {
    // 本地兼容引擎由协调器直接推送已验证结果
  }

  requestSpeakSummary(summary: string): void {
    if (!this.connected || this.cfg?.persona === 'P0') return;
    this.callbacks.onTextDone(sanitizeFeynmanResponse(summary));
  }

  speakVerbatim(sanitizedText: string): void {
    if (!this.connected || this.cfg?.persona === 'P0') return;
    this.callbacks.onTextDone(sanitizeFeynmanResponse(sanitizedText));
  }

  cancelResponse(): void {
    this.abortedTurn = true;
  }

  forceReconnectClean(reason: string, nextCfg: RtUpstreamSessionConfig): void {
    this._reconnectCount += 1;
    this.history = [];
    this.abortedTurn = true;
    this.cfg = nextCfg;
    this.connected = true;
    this.callbacks.onStatus(true, `V2 兼容引擎已完成上下文洗忆重建（${reason}）`);
  }

  close(): void {
    this.connected = false;
    this.history = [];
  }

  private async processTurn(text: string, cfg: RtUpstreamSessionConfig): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.history.push({ role: 'user', text: trimmed });
    if (this.history.length > 12) this.history = this.history.slice(-12);

    // 1. 确定性快脑意图路由：高置信匹配当前视图已声明的第一方 Capability
    const matchedCalls = this.matchDeclaredCapabilities(trimmed, cfg.capabilities);
    if (matchedCalls.length > 0) {
      if (!this.abortedTurn) {
        this.callbacks.onToolCallsReady(matchedCalls);
      }
      return;
    }

    // 2. 无确定性控页动作时，走既有 ModelAdapter（DeepSeek V4.1 或 Mock）生成温暖精炼回应
    try {
      const mode = cfg.pinnedState.homeMode === 'feynman' ? 'feynman' : 'create';
      const rawReply = this.adapter.generateCompanionReply
        ? (
            await this.adapter.generateCompanionReply({
              mode,
              userMessage: trimmed,
              matchedMemories: cfg.pinnedState.interestMemories ?? [],
              feynmanTopic: cfg.pinnedState.feynmanTopicTitle,
              feynmanStep:
                cfg.pinnedState.feynmanStep === 1 ||
                cfg.pinnedState.feynmanStep === 2 ||
                cfg.pinnedState.feynmanStep === 3
                  ? cfg.pinnedState.feynmanStep
                  : undefined,
            })
          ).replyText
        : `收到你的创意啦：「${trimmed.slice(0, 48)}」。你可以继续补充细节，或者直接让我帮你切换步骤或派发安全创作工具。`;
      if (this.abortedTurn) return;
      const clean = sanitizeFeynmanResponse(rawReply);
      this.history.push({ role: 'assistant', text: clean });
      this.callbacks.onTextDone(clean, {
        inputTokens: Math.max(40, trimmed.length * 2),
        outputTokens: Math.max(30, clean.length * 2),
        audioOutputTokens: 0,
        estimatedCostCents: 0.2,
      });
    } catch (err) {
      this.callbacks.onError('COMPAT_ENGINE_ERROR', err instanceof Error ? err.message : '兼容引擎响应失败');
    }
  }

  private matchDeclaredCapabilities(text: string, caps: RtCapabilityManifest[]): RtUpstreamToolCall[] {
    const hasCap = (id: string) => caps.some((c) => c.id === id);
    const call = (name: string, args: Record<string, unknown>): RtUpstreamToolCall => ({
      callId: `compat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      args,
    });

    // 学生画室能力匹配
    if (hasCap('studio.switch_step')) {
      const m = text.match(/第?\s*([1-4一二三四])\s*步|切到(草图|语音|对比|打磨|复盘|发布)/);
      if (m) {
        const map: Record<string, number> = {
          '1': 1, 一: 1, 草图: 1,
          '2': 2, 二: 2, 语音: 2,
          '3': 3, 三: 3, 对比: 3, 打磨: 3,
          '4': 4, 四: 4, 复盘: 4, 发布: 4,
        };
        const step = map[m[1] || m[2] || ''] ?? 3;
        return [call('studio.switch_step', { step })];
      }
    }
    if (hasCap('studio.switch_compare_layout')) {
      if (text.includes('并排')) return [call('studio.switch_compare_layout', { layout: 'side' })];
      if (text.includes('幕布') || text.includes('滑动')) return [call('studio.switch_compare_layout', { layout: 'curtain' })];
    }
    if (hasCap('studio.request_inspiration') && /(灵感|小灯塔|没思路|帮我想)/.test(text)) {
      return [call('studio.request_inspiration', { hint: text })];
    }
    if (hasCap('studio.capture_sketch_c1') && /(拍草图|拍照|拍纸面)/.test(text)) {
      return [call('studio.capture_sketch_c1', { reason: text })];
    }

    // 居家伴学能力匹配
    if (hasCap('home.switch_mode')) {
      if (/(费曼|讲题|数学题|应用题|作业)/.test(text) && !/(鸡兔|串联|并联|春风|行程|相遇)/.test(text)) {
        return [call('home.switch_mode', { mode: 'feynman' })];
      }
      if (/(创意|画画|造网页|猜灯谜模式)/.test(text) && !/(派发|生成|做个|做一个)/.test(text)) {
        return [call('home.switch_mode', { mode: 'create' })];
      }
    }
    if (hasCap('home.select_feynman_topic')) {
      if (text.includes('鸡兔')) return [call('home.select_feynman_topic', { topicId: 'math_chicken_rabbit' })];
      if (text.includes('串联') || text.includes('并联') || text.includes('电路')) {
        return [call('home.select_feynman_topic', { topicId: 'science_circuit' })];
      }
      if (text.includes('春风') || text.includes('古诗') || text.includes('语文')) {
        return [call('home.select_feynman_topic', { topicId: 'chinese_spring_wind' })];
      }
      if (text.includes('行程') || text.includes('相遇')) {
        return [call('home.select_feynman_topic', { topicId: 'math_meeting' })];
      }
    }
    if (hasCap('home.dispatch_tool') && /(猜灯谜|小网页|互动网页|做个网页|帮我画|生成作品)/.test(text)) {
      const toolName = /(网页|灯谜|游戏)/.test(text) ? 'generate_sandbox_webapp' : 'create_or_revise_artwork';
      return [call('home.dispatch_tool', { toolName, prompt: text })];
    }
    if (hasCap('home.capture_sketch_c1') && /(拍草图|拍纸面|拍画)/.test(text)) {
      return [call('home.capture_sketch_c1', { reason: text })];
    }

    return [];
  }
}
