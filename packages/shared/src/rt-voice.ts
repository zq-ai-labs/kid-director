import type { BoardActionCue, CoachTurnEnvelope } from './home.js';
import type { ProductSource, TemplateCode } from './types.js';

/** V2.3 跨系统实时语音协议版本与子协议名 */
export const RT_VOICE_PROTOCOL_VERSION = 'v1' as const;
export const RT_VOICE_SUBPROTOCOL = 'voice.v1' as const;
export const RT_AUDIO_HEADER_BYTES = 12 as const;
export const RT_TIMELINE_MAX_ENTRIES = 200 as const;
export const RT_BATCH_MAX_STEPS = 5 as const;

export const RT_AUDIO_FRAME_KIND = {
  UPLINK_PCM16_16K: 1,
  DOWNLINK_PCM16_24K: 2,
} as const;

export const RT_AUDIO_FLAG_IS_LAST = 0x01;

/** 七维智能化能力开关类型（V2 第 2.1 节） */
export type RtIntelligenceTier = 'I0' | 'I1' | 'I2' | 'I3' | 'I4';
export type RtControlMode = 'auto' | 'guide_only' | 'hand_off';
export type RtCameraCapability = 'C1' | 'C2' | 'C3';
export type RtPageImageMode = 'off' | 'authorized_single';
export type RtPersonaMode = 'P0' | 'P1' | 'P2';
export type RtCaptureMode = 'ptt' | 'single_turn_15s' | 'duplex_60s';
export type RtEngineMode = 'audio' | 'omni' | 'compat_dual_brain';
export type RtPrivacyMode = 'minor_hard_lock' | 'cloud_authorized' | 'strict_local';

/** 6 大核心正交纪元 + 隐私版本（V2 第 5.1 节） */
export interface RtVoiceEpochs {
  connectionEpoch: number;
  principalEpoch: number;
  policyRev: number;
  audioEpoch: number;
  generation: number;
  privacyRev: number;
}

/** 业务期望的七维配置（desired） */
export interface RtVoiceProfileConfig {
  tier: RtIntelligenceTier;
  control: RtControlMode;
  camera: RtCameraCapability[];
  pageImage: RtPageImageMode;
  persona: RtPersonaMode;
  capture: RtCaptureMode;
  engine: RtEngineMode;
  privacy: RtPrivacyMode;
}

export interface RtPolicyDenial {
  dimension: keyof RtVoiceProfileConfig;
  requested: string;
  effective: string;
  reason: string;
}

export interface RtPolicyNegotiationResult {
  desired: RtVoiceProfileConfig;
  effective: RtVoiceProfileConfig;
  pending: string[];
  denied: RtPolicyDenial[];
  policyRev: number;
}

export type RtBudgetTier = 'normal' | 'warn_80' | 'degrade_95' | 'halt_100';

export interface RtBudgetState {
  capCents: number;
  spentCents: number;
  reservedCents: number;
  ratio: number;
  tier: RtBudgetTier;
  l2DiagnosisDisabled: boolean;
  message?: string;
}

export interface RtPolicyResolveContext {
  product: ProductSource;
  hasDashScopeRealtime: boolean;
  dashScopeSupportsOmni?: boolean;
  sessionPaused?: boolean;
  userHandOffLocked?: boolean;
  budgetTier?: RtBudgetTier;
  minorHardLock?: boolean;
}

/** 少儿场景不可突破的硬合规红线 */
export const MINOR_HARD_COMPLIANCE_RULES = {
  blockI4ExternalActions: true,
  blockC3VideoUpload: true,
  blockC2FaceEmbeddings: true,
  blockFaceInferenceAndVoiceprint: true,
  requireLocalFaceRejectOnC1: true,
  requireClassroomPttOnly: true,
  zeroRawMediaDiskPersistence: true,
} as const;

const TIER_ORDER: Record<RtIntelligenceTier, number> = {
  I0: 0,
  I1: 1,
  I2: 2,
  I3: 3,
  I4: 4,
};

export function tierAtLeast(actual: RtIntelligenceTier, minTier: RtIntelligenceTier): boolean {
  return TIER_ORDER[actual] >= TIER_ORDER[minTier];
}

export function createDefaultRtProfile(product: ProductSource, hasDashScopeRealtime: boolean): RtVoiceProfileConfig {
  if (product === 'class') {
    return {
      tier: 'I2',
      control: 'guide_only',
      camera: ['C1'],
      pageImage: 'authorized_single',
      persona: 'P1',
      capture: 'ptt',
      engine: hasDashScopeRealtime ? 'audio' : 'compat_dual_brain',
      privacy: 'minor_hard_lock',
    };
  }
  return {
    tier: 'I3',
    control: 'auto',
    camera: ['C1'],
    pageImage: 'authorized_single',
    persona: 'P2',
    capture: 'single_turn_15s',
    engine: hasDashScopeRealtime ? 'audio' : 'compat_dual_brain',
    privacy: 'minor_hard_lock',
  };
}

/**
 * 计算 desired 与安全/部署硬限的交集，生成服务端权威 effective 配置
 * 严格遵循 V2 第 2.1 / 5.2 / 6.1 节：少儿硬熔断 > 预算熔断 > 教室锁屏 > 用户接管 > 期望配置
 */
export function resolveEffectiveProfile(
  desiredInput: RtVoiceProfileConfig,
  ctx: RtPolicyResolveContext
): Omit<RtPolicyNegotiationResult, 'policyRev'> {
  const desired: RtVoiceProfileConfig = {
    ...desiredInput,
    camera: [...new Set(desiredInput.camera)],
  };
  const effective: RtVoiceProfileConfig = {
    ...desired,
    camera: [...desired.camera],
  };
  const denied: RtPolicyDenial[] = [];
  const pending: string[] = [];
  const minorLocked = ctx.minorHardLock ?? true;

  // 1. 少儿模式硬合规熔断
  if (minorLocked) {
    if (effective.privacy !== 'minor_hard_lock' && effective.privacy !== 'strict_local') {
      denied.push({
        dimension: 'privacy',
        requested: effective.privacy,
        effective: 'minor_hard_lock',
        reason: '少儿模式强制启用未成年人隐私硬熔断（零原媒体留存、禁人脸/声纹）',
      });
      effective.privacy = 'minor_hard_lock';
    }

    if (effective.tier === 'I4') {
      denied.push({
        dimension: 'tier',
        requested: 'I4',
        effective: 'I3',
        reason: '少儿模式物理禁用 I4 受控外部动作，最高允许 I3',
      });
      effective.tier = 'I3';
    }

    if (effective.camera.includes('C3')) {
      denied.push({
        dimension: 'camera',
        requested: 'C3',
        effective: effective.camera.filter((c) => c !== 'C3').join(',') || 'C0',
        reason: '少儿模式硬禁 C3 实时摄像头视频流上云（仅允许 C1 纸面作品高清拍照）',
      });
      effective.camera = effective.camera.filter((c) => c !== 'C3');
    }

    if (effective.camera.includes('C2')) {
      denied.push({
        dimension: 'camera',
        requested: 'C2',
        effective: effective.camera.filter((c) => c !== 'C2').join(',') || 'C0',
        reason: '少儿模式默认禁用 C2 人脸在场追踪，换席由教师/家长操作与匿名超时保障',
      });
      effective.camera = effective.camera.filter((c) => c !== 'C2');
    }

    if (ctx.product === 'class' && effective.capture !== 'ptt') {
      denied.push({
        dimension: 'capture',
        requested: effective.capture,
        effective: 'ptt',
        reason: '线下多人教室硬锁 PTT（按住说话）以杜绝多平板串音',
      });
      effective.capture = 'ptt';
    }
  }

  // 2. 引擎可用性校验
  if (effective.privacy === 'strict_local') {
    if (effective.engine !== 'compat_dual_brain') {
      denied.push({
        dimension: 'engine',
        requested: effective.engine,
        effective: 'compat_dual_brain',
        reason: '严格本地隐私模式下禁止音频上云，已切本地兼容双脑',
      });
      effective.engine = 'compat_dual_brain';
    }
  } else if (!ctx.hasDashScopeRealtime && effective.engine !== 'compat_dual_brain') {
    denied.push({
      dimension: 'engine',
      requested: effective.engine,
      effective: 'compat_dual_brain',
      reason: '当前未配置 DASHSCOPE_API_KEY，已无缝运行 V2 兼容双脑引擎（填入 Key 后即刻切真全双工）',
    });
    effective.engine = 'compat_dual_brain';
  } else if (effective.engine === 'omni' && ctx.dashScopeSupportsOmni === false) {
    denied.push({
      dimension: 'engine',
      requested: 'omni',
      effective: 'audio',
      reason: '当前配置为纯语音实时模型，已自动使用 Audio 全双工引擎',
    });
    effective.engine = 'audio';
  }

  // 3. 教室一键锁屏硬降权
  if (ctx.sessionPaused) {
    if (effective.tier !== 'I0') {
      denied.push({
        dimension: 'tier',
        requested: effective.tier,
        effective: 'I0',
        reason: '教师已冻结全场平板（423），实时语音与自动执行已立即收权停用',
      });
      effective.tier = 'I0';
    }
    effective.control = 'hand_off';
    effective.camera = [];
  }

  // 4. 预留制三级预算熔断（80% 警告 / 95% 自动降档 / 100% 停新云调用）
  if (ctx.budgetTier === 'halt_100') {
    if (effective.tier !== 'I0') {
      denied.push({
        dimension: 'tier',
        requested: effective.tier,
        effective: 'I0',
        reason: '当日预算已达 100% 硬熔断线，已停止新增云端调用并保留本地手动操作',
      });
      effective.tier = 'I0';
    }
    effective.control = 'hand_off';
    effective.camera = [];
  } else if (ctx.budgetTier === 'degrade_95') {
    if (TIER_ORDER[effective.tier] > TIER_ORDER.I1) {
      denied.push({
        dimension: 'tier',
        requested: effective.tier,
        effective: 'I1',
        reason: '当日预算达 95% 预警线，自动降档至 I1（仅保留轻控页，关闭慢脑与视觉）',
      });
      effective.tier = 'I1';
    }
    effective.camera = [];
  }

  // 5. 用户手势接管锁：绝不自动抢回控制权
  if (ctx.userHandOffLocked && effective.control !== 'hand_off') {
    denied.push({
      dimension: 'control',
      requested: effective.control,
      effective: 'hand_off',
      reason: '用户已手动接管页面，在用户显式点击恢复前绝不自动夺回控制权',
    });
    effective.control = 'hand_off';
  }

  // 6. I0 停用时释放摄像头与切为人工控制
  if (effective.tier === 'I0') {
    effective.camera = [];
    if (effective.control === 'auto') {
      effective.control = 'hand_off';
    }
  }

  return { desired, effective, pending, denied };
}

/** 12 字节小端二进制音频帧（V2 第 5.1 节） */
export interface RtAudioFrame {
  kind: 1 | 2;
  isLast: boolean;
  audioEpoch: number;
  frameSeq: number;
  payload: Uint8Array;
}

export function encodeRtAudioFrame(frame: RtAudioFrame): Uint8Array {
  const out = new Uint8Array(RT_AUDIO_HEADER_BYTES + frame.payload.byteLength);
  const view = new DataView(out.buffer, out.byteOffset, RT_AUDIO_HEADER_BYTES);
  view.setUint8(0, frame.kind);
  view.setUint8(1, frame.isLast ? RT_AUDIO_FLAG_IS_LAST : 0);
  view.setUint16(2, 0, true);
  view.setUint32(4, frame.audioEpoch >>> 0, true);
  view.setUint32(8, frame.frameSeq >>> 0, true);
  out.set(frame.payload, RT_AUDIO_HEADER_BYTES);
  return out;
}

export function decodeRtAudioFrame(raw: Uint8Array): RtAudioFrame | null {
  if (raw.byteLength < RT_AUDIO_HEADER_BYTES) return null;
  const view = new DataView(raw.buffer, raw.byteOffset, RT_AUDIO_HEADER_BYTES);
  const kind = view.getUint8(0);
  if (kind !== RT_AUDIO_FRAME_KIND.UPLINK_PCM16_16K && kind !== RT_AUDIO_FRAME_KIND.DOWNLINK_PCM16_24K) {
    return null;
  }
  const flags = view.getUint8(1);
  const audioEpoch = view.getUint32(4, true);
  const frameSeq = view.getUint32(8, true);
  const payload = raw.subarray(RT_AUDIO_HEADER_BYTES);
  return {
    kind,
    isLast: (flags & RT_AUDIO_FLAG_IS_LAST) !== 0,
    audioEpoch,
    frameSeq,
    payload,
  };
}

/** 第一方 Web 能力清单（V2 第 3.1 节） */
export type RtCapabilityEffect = 'ui' | 'read' | 'local_write' | 'server_write';

export interface RtCapabilityManifest {
  id: string;
  version: number;
  source: 'ui' | 'openapi' | 'tool';
  title: string;
  description: string;
  minTier: RtIntelligenceTier;
  effects: RtCapabilityEffect[];
  modes: Array<'auto' | 'guide_only'>;
  requires?: string[];
  scope: string;
  anchor: string;
  parentAnchor?: string;
  verify: string;
  timeoutMs: number;
  retry?: 'same_operation' | 'none';
  undo?: string;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; enum?: (string | number)[]; description?: string }>;
    required?: string[];
    additionalProperties?: false;
  };
}

/** 符号化延迟绑定（V2 第 3.2 节） */
export interface RtDeferredSelectRef {
  $select: {
    fromStep: number;
    rank: number;
    expectedResultSetId?: string;
  };
}

export interface RtActionStep {
  stepIndex: number;
  operationId: string;
  capabilityId: string;
  scope: string;
  generation: number;
  args: Record<string, unknown>;
  deferredBindings?: Record<string, RtDeferredSelectRef>;
  hasSideEffect: boolean;
  anchor: string;
  parentAnchor?: string;
  guideHint: string;
  expectedEditRev?: number;
}

export interface RtActionBatch {
  batchId: string;
  scope: string;
  generation: number;
  policyRev: number;
  mode: 'auto' | 'guide_only';
  steps: RtActionStep[];
}

export type RtActionReceiptStatus =
  | 'verified'
  | 'applied'
  | 'loading'
  | 'validation_error'
  | 'conflict'
  | 'blocked'
  | 'unknown';

export interface RtActionReceipt {
  operationId: string;
  batchId?: string;
  capabilityId: string;
  status: RtActionReceiptStatus;
  scope: string;
  generation: number;
  policyRev: number;
  editRev?: number;
  resultSetId?: string;
  resultHandles?: string[];
  validationErrors?: string[];
  message?: string;
  data?: Record<string, unknown>;
  verifiedBy: 'L0' | 'L1' | 'L2';
  timestamp: string;
}

/** 页面第一方语义快照（绝不走网页录屏） */
export interface RtPageSemanticSnapshot {
  route: string;
  product: ProductSource;
  viewState: string;
  editRev: number;
  listOrderHash?: string;
  activeResultSetId?: string;
  activeHandles?: string[];
  pinnedDomainState: RtPinnedDomainState;
  capabilities: RtCapabilityManifest[];
  timestamp: string;
}

/** 三层记忆 - Layer 1：业务权威托管态 */
export interface RtPinnedDomainState {
  product: ProductSource;
  profileCode?: string;
  sessionCode?: string;
  seatId?: string;
  step?: number;
  templateCode?: TemplateCode;
  compareLayout?: 'side' | 'curtain';
  latestVersionNo?: number;
  quotaRemaining?: number;
  homeMode?: 'create' | 'feynman';
  feynmanTopicTitle?: string;
  feynmanStep?: number;
  activeJobRef?: string;
  interestMemories?: string[];
}

/** 三层记忆 - Layer 3：有界时间线条目（上限 200 条） */
export interface RtTimelineEntry {
  id: string;
  sessionId: string;
  profileId: string;
  principalEpoch: number;
  privacyRev: number;
  scope: string;
  entryType: 'utterance' | 'action' | 'job' | 'capture' | 'version_anchor' | 'system';
  summary: string;
  sourceEntityIds: string[];
  snapshotRef?: string;
  createdAt: string;
}

export interface RtOperationRecord {
  operationId: string;
  sessionId: string;
  profileId: string;
  principalEpoch: number;
  scope: string;
  generation: number;
  capabilityId: string;
  argsHash: string;
  status: 'pending' | 'applied' | 'verified' | 'rejected' | 'unknown';
  result?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface RtAsyncJobState {
  jobId: string;
  operationId: string;
  sessionId: string;
  scope: string;
  generation: number;
  toolName: string;
  status: 'queued' | 'running' | 'completed' | 'interrupted' | 'cancelled' | 'failed';
  preambleText: string;
  progressPercent: number;
  progressLabel: string;
  summary?: string;
  uiPatch?: Record<string, unknown>;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RtSessionCreateRequest {
  product: ProductSource;
  profileCode?: string;
  sessionIdOrCode?: string;
  seatId?: string;
  desiredProfile?: Partial<RtVoiceProfileConfig>;
  capabilities?: RtCapabilityManifest[];
}

export interface RtSessionCreateResponse {
  sessionId: string;
  leaseId: string;
  protocol: typeof RT_VOICE_PROTOCOL_VERSION;
  subprotocol: typeof RT_VOICE_SUBPROTOCOL;
  wsPath: string;
  wsTicket: string;
  ticketExpiresAt: string;
  epochs: RtVoiceEpochs;
  negotiation: RtPolicyNegotiationResult;
  budget: RtBudgetState;
  engineRuntime: {
    activeEngine: 'dashscope-realtime' | 'compat-dual-brain';
    model: string;
    voice: string;
    upstreamReady: boolean;
  };
  compliance: typeof MINOR_HARD_COMPLIANCE_RULES;
}

export interface RtCaptureResponse {
  captureId: string;
  status: 'accepted' | 'rejected_face_detected' | 'rejected_low_quality' | 'rejected_policy';
  summary: string;
  suggestedFields: Record<string, { value: string; confidence: number; needsConfirm: boolean }>;
  imageUrl?: string;
  qualityScore: number;
  faceCheckPassed: boolean;
  privacyNotice: string;
}

/** 上行控制帧（Browser -> Gateway, /api/rt-voice/v1/stream/rt） */
export type RtClientControlMessage =
  | { type: 'ping'; monoMs: number }
  | { type: 'snapshot.sync'; snapshot: RtPageSemanticSnapshot }
  | { type: 'utterance.text'; text: string; scope?: string; editRev?: number; operationId?: string }
  | { type: 'vad.state'; speaking: boolean; durationMs?: number; scope?: string; editRev?: number }
  | {
      type: 'barge_in';
      audioEpoch: number;
      playedMs: number;
      bargeInId?: string;
      scope?: string;
      reason?: string;
    }
  | {
      type: 'control.handoff';
      controlRev: number;
      trigger: 'pointerdown' | 'touchstart' | 'keydown' | 'escape' | 'wheel' | 'manual' | 'voice_control';
      editRev?: number;
    }
  | { type: 'control.resume'; controlRev: number; targetMode: 'auto' | 'guide_only'; snapshot: RtPageSemanticSnapshot }
  | { type: 'action.receipt'; receipt: RtActionReceipt }
  | { type: 'job.steer'; jobId?: string; scope: string; expectedGeneration: number; steeringText: string }
  | { type: 'timeline.recall'; query?: string; scope?: string; limit?: number }
  | { type: 'audio.commit'; audioEpoch: number; captureSeq?: number }
  | { type: 'audio.abort'; audioEpoch: number; captureSeq?: number; reason?: string };

/** 下行控制帧（Gateway -> Browser, /api/rt-voice/v1/stream/rt） */
export type RtServerControlMessage =
  | { type: 'pong'; monoMs: number; serverTs: number }
  | {
      type: 'session.ready';
      sessionId: string;
      leaseId: string;
      epochs: RtVoiceEpochs;
      negotiation: RtPolicyNegotiationResult;
      budget: RtBudgetState;
      engineRuntime: {
        activeEngine: 'dashscope-realtime' | 'compat-dual-brain';
        model: string;
        voice: string;
        upstreamConnected: boolean;
      };
    }
  | { type: 'policy.updated'; epochs: RtVoiceEpochs; negotiation: RtPolicyNegotiationResult; reason: string }
  | { type: 'budget.updated'; budget: RtBudgetState }
  | { type: 'epochs.updated'; epochs: RtVoiceEpochs; reason: string }
  | {
      type: 'assistant.text';
      turnId: string;
      delta?: string;
      text: string;
      final: boolean;
      persona: RtPersonaMode;
      audioEpoch: number;
      scope: string;
      generation: number;
      tag?: string;
      matchedMemories?: string[];
      boardCues?: BoardActionCue[];
      coach?: CoachTurnEnvelope;
    }
  | { type: 'action.batch'; batch: RtActionBatch }
  | {
      type: 'guide.highlight';
      stepIndex: number;
      operationId: string;
      anchor: string;
      parentAnchor?: string;
      hint: string;
      verify: string;
      scope: string;
      generation: number;
    }
  | { type: 'guide.clear'; reason: string }
  | { type: 'job.update'; job: RtAsyncJobState }
  | { type: 'timeline.entries'; entries: RtTimelineEntry[]; privacyRev: number }
  | { type: 'audio.stop'; audioEpoch: number; reason: string }
  | { type: 'privacy.purged'; privacyRev: number; principalEpoch: number; clearedScopes: string[]; reconnectedUpstream: boolean }
  | { type: 'guardrail.blocked'; layer: string; code: string; message: string }
  | { type: 'error'; code: string; message: string };

export interface RtVoiceHealthSummary {
  protocol: typeof RT_VOICE_PROTOCOL_VERSION;
  wsPath: string;
  activeEngine: 'dashscope-realtime' | 'compat-dual-brain';
  realtimeModel: string;
  realtimeVoice: string;
  dashScopeConfigured: boolean;
  activeSessions: number;
  operationsRecorded: number;
  compliance: typeof MINOR_HARD_COMPLIANCE_RULES;
}
