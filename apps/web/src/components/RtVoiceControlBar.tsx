'use client';

import { useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  History,
  Mic,
  MicOff,
  Radio,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  RtAsyncJobState,
  RtBudgetState,
  RtCaptureResponse,
  RtControlMode,
  RtIntelligenceTier,
  RtPersonaMode,
  RtPolicyNegotiationResult,
  RtTimelineEntry,
  RtVoiceEpochs,
  RtVoiceProfileConfig,
} from '@kid-director/shared';
import type { MicCapabilityMode } from '@/lib/rt-voice/audio-engine';
import { sharedCameraHub } from '@/lib/rt-voice/camera-hub';

interface RtVoiceControlBarProps {
  product: 'class' | 'home';
  connected: boolean;
  connecting: boolean;
  epochs: RtVoiceEpochs | null;
  negotiation: RtPolicyNegotiationResult | null;
  budget: RtBudgetState | null;
  engineRuntime: {
    activeEngine: 'dashscope-realtime' | 'compat-dual-brain';
    model: string;
    voice: string;
    upstreamConnected: boolean;
  } | null;
  micMode: MicCapabilityMode;
  micActive: boolean;
  vadSpeaking: boolean;
  timeline: RtTimelineEntry[];
  jobs: RtAsyncJobState[];
  lastNotice: string | null;
  onClearNotice: () => void;
  onPatchProfile: (patch: Partial<RtVoiceProfileConfig>, explicitResume?: boolean) => Promise<unknown>;
  onResumeControl: (mode: Exclude<RtControlMode, 'hand_off'>) => void;
  onStartMic: () => Promise<{ ok: boolean; reason?: string }>;
  onStopMic: (commit?: boolean) => void;
  onSendUtterance: (text: string) => void;
  onBargeIn: () => void;
  onRecallTimeline: () => void;
  onPurgePrivacy: (switchPrincipal?: boolean) => Promise<void>;
  onUploadCaptureC1: (payload: {
    imageDataUrl?: string;
    qualityScore: number;
    faceDetectedLocal: boolean;
  }) => Promise<RtCaptureResponse | null>;
  onCapturedImageAccepted?: (resp: RtCaptureResponse) => void;
}

const CONTROL_LABELS: Record<RtControlMode, string> = {
  auto: 'Auto 自动协作',
  guide_only: 'Guide-Only 仅引导',
  hand_off: 'HandOff 人工接管',
};

const TIER_OPTIONS: Array<{ value: RtIntelligenceTier; label: string }> = [
  { value: 'I0', label: 'I0 停用' },
  { value: 'I1', label: 'I1 控页' },
  { value: 'I2', label: 'I2 问答' },
  { value: 'I3', label: 'I3 双脑' },
];

const PERSONA_OPTIONS: Array<{ value: RtPersonaMode; label: string }> = [
  { value: 'P0', label: 'P0 静默' },
  { value: 'P1', label: 'P1 精炼' },
  { value: 'P2', label: 'P2 陪伴' },
];

/**
 * 跨系统 V2.3 流式多模态控制条（极简温润画布风格）
 * - 显式标注 data-rt-voice-control="true"，点击本条控件不会误触发业务区 HandOff
 * - 集成：三态控制权、七维开关热切换、AudioWorklet 麦克风（含非 HTTPS 优雅降级）、C1 按需拍照（端侧人脸拒拍）、预算熔断条与时间线回溯
 */
export function RtVoiceControlBar(props: RtVoiceControlBarProps) {
  const {
    product,
    connected,
    epochs,
    negotiation,
    budget,
    engineRuntime,
    micMode,
    micActive,
    vadSpeaking,
    timeline,
    lastNotice,
    onClearNotice,
    onPatchProfile,
    onResumeControl,
    onStartMic,
    onStopMic,
    onSendUtterance,
    onBargeIn,
    onRecallTimeline,
    onPurgePrivacy,
    onUploadCaptureC1,
    onCapturedImageAccepted,
  } = props;

  const [expanded, setExpanded] = useState(product === 'home');
  const [quickText, setQuickText] = useState('');
  const [showTimeline, setShowTimeline] = useState(false);
  const [showC1Modal, setShowC1Modal] = useState(false);
  const [c1PreviewError, setC1PreviewError] = useState<string | null>(null);
  const [c1Busy, setC1Busy] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effective = negotiation?.effective;
  const controlMode: RtControlMode = effective?.control ?? (product === 'class' ? 'guide_only' : 'auto');
  const tier: RtIntelligenceTier = effective?.tier ?? (product === 'class' ? 'I2' : 'I3');
  const persona: RtPersonaMode = effective?.persona ?? (product === 'class' ? 'P1' : 'P2');
  const captureMode = effective?.capture ?? (product === 'class' ? 'ptt' : 'single_turn_15s');
  const c1Allowed = effective?.camera.includes('C1') ?? false;
  const budgetPct = Math.min(100, Math.round((budget?.ratio ?? 0) * 100));

  const openC1Modal = async () => {
    setC1PreviewError(null);
    setShowC1Modal(true);
    const acquired = await sharedCameraHub.acquireForC1Preview();
    if ('error' in acquired) {
      setC1PreviewError(acquired.error);
      return;
    }
    requestAnimationFrame(() => {
      if (videoRef.current) {
        videoRef.current.srcObject = acquired.stream;
        void videoRef.current.play().catch(() => {});
      }
    });
  };

  const closeC1Modal = () => {
    sharedCameraHub.releaseAll();
    setShowC1Modal(false);
    setC1PreviewError(null);
  };

  const handleC1TakePhoto = async () => {
    if (!videoRef.current || c1Busy) return;
    setC1Busy(true);
    try {
      const inspection = await sharedCameraHub.captureAndInspect(videoRef.current);
      if (!inspection.ok) {
        await onUploadCaptureC1({
          qualityScore: inspection.qualityScore,
          faceDetectedLocal: inspection.faceDetected,
        });
        setC1PreviewError(inspection.reason || '拍摄未通过质量或安全初筛');
        return;
      }
      const resp = await onUploadCaptureC1({
        imageDataUrl: inspection.imageDataUrl,
        qualityScore: inspection.qualityScore,
        faceDetectedLocal: false,
      });
      if (resp?.status === 'accepted') {
        onCapturedImageAccepted?.(resp);
        closeC1Modal();
      } else {
        setC1PreviewError(resp?.summary || '上传失败');
      }
    } finally {
      setC1Busy(false);
    }
  };

  const handleC1FilePicked = async (file: File) => {
    setC1Busy(true);
    try {
      const imgUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('图片读取失败'));
          el.src = imgUrl;
        });
        const inspection = await sharedCameraHub.captureAndInspect(img);
        if (!inspection.ok) {
          await onUploadCaptureC1({
            qualityScore: inspection.qualityScore,
            faceDetectedLocal: inspection.faceDetected,
          });
          setC1PreviewError(inspection.reason || '图片未通过质量或人脸安全初筛');
          return;
        }
        const resp = await onUploadCaptureC1({
          imageDataUrl: inspection.imageDataUrl,
          qualityScore: inspection.qualityScore,
          faceDetectedLocal: false,
        });
        if (resp?.status === 'accepted') {
          onCapturedImageAccepted?.(resp);
          closeC1Modal();
        }
      } finally {
        URL.revokeObjectURL(imgUrl);
      }
    } finally {
      setC1Busy(false);
    }
  };

  const handleToggleMic = async () => {
    if (micActive) {
      onStopMic(true);
    } else {
      await onStartMic();
    }
  };

  const handleSubmitQuickText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickText.trim()) return;
    onSendUtterance(quickText);
    setQuickText('');
  };

  return (
    <div
      data-rt-voice-control="true"
      className="rounded-3xl bg-white border border-[var(--border)] shadow-[0_8px_28px_rgb(0,0,0,0.04)] overflow-hidden"
    >
      {/* 顶行：连接态、引擎名、控制权三态、快速收音与折叠开关 */}
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 bg-[var(--bg)]/60 border-b border-[var(--border)]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
            <Radio className={`w-3.5 h-3.5 ${connected ? 'text-emerald-600' : 'text-[var(--muted)]'}`} />
            <span>V2 流式多模态底座</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
              engineRuntime?.activeEngine === 'dashscope-realtime'
                ? 'bg-emerald-500/10 text-emerald-700'
                : 'bg-[#E06D3B]/10 text-[#E06D3B]'
            }`}
          >
            {engineRuntime?.activeEngine === 'dashscope-realtime'
              ? `百炼全双工 · ${engineRuntime.model}`
              : `兼容双脑 · ${engineRuntime?.model || 'connecting'}`}
          </span>
          <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[var(--border)] text-[10px] font-mono text-[var(--muted)]">
            <ShieldCheck className="w-3 h-3 text-emerald-600" />
            <span>禁C3/I4 · pol:{epochs?.policyRev ?? 1} · aud:{epochs?.audioEpoch ?? 1}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 三态人机控制权 */}
          <div className="flex p-0.5 rounded-xl bg-white border border-[var(--border)] text-[11px]">
            {(['auto', 'guide_only', 'hand_off'] as RtControlMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  if (mode === 'hand_off') {
                    void onPatchProfile({ control: 'hand_off' });
                  } else if (controlMode === 'hand_off') {
                    onResumeControl(mode);
                  } else {
                    void onPatchProfile({ control: mode }, true);
                  }
                }}
                className={`px-2 py-1 rounded-[9px] font-medium transition ${
                  controlMode === mode
                    ? mode === 'hand_off'
                      ? 'bg-[#18181B] text-white'
                      : 'bg-[#E06D3B] text-white'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {CONTROL_LABELS[mode]}
              </button>
            ))}
          </div>

          {/* 麦克风按钮（教室强制 PTT 按住说 / 居家可点击开关） */}
          {captureMode === 'ptt' ? (
            <button
              type="button"
              onPointerDown={() => void onStartMic()}
              onPointerUp={() => onStopMic(true)}
              onPointerLeave={() => {
                if (micActive) onStopMic(true);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition select-none ${
                micActive
                  ? 'bg-[#E06D3B] text-white shadow-sm'
                  : 'bg-[#18181B] hover:bg-zinc-800 text-white'
              }`}
              title={
                micMode === 'http_insecure_fallback'
                  ? '纯 HTTP 下浏览器禁用麦克风，点击查看降级说明'
                  : '按住说话（教室防串音 PTT）'
              }
            >
              {micActive ? <Mic className="w-3.5 h-3.5 animate-pulse" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>{micActive ? '松开发送...' : '按住说话 (PTT)'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleToggleMic()}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition ${
                micActive
                  ? 'bg-[#E06D3B] text-white shadow-sm'
                  : 'bg-[#18181B] hover:bg-zinc-800 text-white'
              }`}
            >
              {micActive ? <Mic className="w-3.5 h-3.5 animate-pulse" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>{micActive ? (vadSpeaking ? '聆听中...' : '全双工开麦中') : '开启语音通话'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label="展开或收起 V2 七维开关面板"
            className="p-1.5 rounded-xl bg-white border border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)] transition"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* 手势让权 / 合规拦截 / 降级通知条 */}
      {lastNotice && (
        <div className="px-4 py-2 bg-[#E06D3B]/8 border-b border-[#E06D3B]/20 text-xs text-[#9C3E18] flex items-center justify-between gap-2">
          <span className="leading-relaxed">{lastNotice}</span>
          <div className="flex items-center gap-2 shrink-0">
            {controlMode === 'hand_off' && (
              <button
                type="button"
                onClick={() => onResumeControl(product === 'class' ? 'guide_only' : 'auto')}
                className="px-2.5 py-0.5 rounded-full bg-[#E06D3B] text-white text-[11px] font-medium"
              >
                恢复协作
              </button>
            )}
            <button type="button" onClick={onClearNotice} className="text-[#9C3E18]/70 hover:text-[#9C3E18]">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 展开区：七维开关 + 快捷指令 + 预算条 + C1 拍照 + 时间线回溯 */}
      {expanded && (
        <div className="p-3.5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* 档位 I0-I3 */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[var(--muted)]">档位:</span>
              {TIER_OPTIONS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => void onPatchProfile({ tier: t.value })}
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium transition ${
                    tier === t.value
                      ? 'bg-[#18181B] text-white border-[#18181B]'
                      : 'bg-[var(--bg)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* 播报人格 P0-P2 */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[var(--muted)]">播报:</span>
              {PERSONA_OPTIONS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => void onPatchProfile({ persona: p.value })}
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition ${
                    persona === p.value
                      ? 'bg-[#E06D3B]/12 text-[#E06D3B] border-[#E06D3B]/40'
                      : 'bg-[var(--bg)] text-[var(--muted)] border-[var(--border)]'
                  }`}
                >
                  {p.value === 'P0' ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  <span>{p.label}</span>
                </button>
              ))}
            </div>

            {/* 工具按钮：C1 拍照 / 时间线回溯 / 打断停播 / 换席洗忆 */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!c1Allowed}
                onClick={() => void openC1Modal()}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B]/60 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-45"
              >
                <Camera className="w-3 h-3 text-[#E06D3B]" />
                <span>C1 拍纸面草图</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !showTimeline;
                  setShowTimeline(next);
                  if (next) onRecallTimeline();
                }}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B]/60 text-[11px] font-medium inline-flex items-center gap-1"
              >
                <History className="w-3 h-3" />
                <span>时间线回溯</span>
              </button>
              <button
                type="button"
                onClick={onBargeIn}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B]/60 text-[11px] font-medium"
              >
                打断停播
              </button>
              <button
                type="button"
                onClick={() => void onPurgePrivacy(true)}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] hover:border-red-400 text-[11px] font-medium inline-flex items-center gap-1"
                title="换席或删敏：清时间线并强制重建上游实时连接洗忆"
              >
                <RotateCcw className="w-3 h-3" />
                <span>换席洗忆</span>
              </button>
            </div>
          </div>

          {/* 同协议语音指令入口（纯 HTTP 降级与桌面快捷操作共用） + 预算水位条 */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <form onSubmit={handleSubmitQuickText} className="flex-1 flex items-center gap-1.5">
              <input
                type="text"
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder={
                  product === 'class'
                    ? 'V2 语音指令（如：切到第3步 / 左右并排 / 给我灵感小灯塔）...'
                    : 'V2 语音指令（如：切到费曼讲题 / 切鸡兔同笼 / 帮我做猜灯谜小网页）...'
                }
                className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[#E06D3B]"
              />
              <button
                type="submit"
                className="h-9 px-3.5 rounded-xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium inline-flex items-center gap-1 shrink-0"
              >
                <Send className="w-3 h-3" />
                <span>发送指令</span>
              </button>
            </form>

            {/* 预留制成本三级熔断条 */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-[#E06D3B]" />
              <div className="w-20 h-1.5 rounded-full bg-zinc-200 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    budgetPct >= 95 ? 'bg-red-500' : budgetPct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-[var(--muted)]">
                预算 {budgetPct}% ({budget?.tier ?? 'normal'})
              </span>
            </div>
          </div>

          {micMode === 'http_insecure_fallback' && (
            <div className="text-[11px] text-[var(--muted)]">
              提示：当前为纯 HTTP 裸 IP 地址，浏览器限制了 `AudioWorklet` 真麦克风采集；上方语音指令框走同一条 V2 `/api/rt-voice/v1/stream/rt` 协议，在本机 `localhost` 或后续绑定 HTTPS 域名后将自动激活真麦克风全双工语音。
            </div>
          )}

          {/* 时间线回溯抽屉 */}
          {showTimeline && (
            <div className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[var(--ink)]">
                  会话时间线记忆（上限 200 条 · 删敏后召回 = 0）
                </span>
                <button type="button" onClick={onRecallTimeline} className="text-[#E06D3B] hover:underline">
                  刷新
                </button>
              </div>
              {timeline.length === 0 ? (
                <div className="text-[11px] text-[var(--muted)]">暂无记录或刚刚已清空洗忆。</div>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {timeline.map((item) => (
                    <div
                      key={item.id}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-[var(--border)] flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="truncate">
                        <strong className="text-[#E06D3B] mr-1.5">[{item.entryType}]</strong>
                        {item.summary}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--muted)] shrink-0">
                        p{item.privacyRev}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* C1 纸面草图安全拍照弹窗（按需短租，关窗即 track.stop() 熄灯释放） */}
      {showC1Modal && (
        <div className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl bg-white border border-[var(--border)] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-[var(--ink)]">C1 纸面草图高清拍照（少儿合规短租）</div>
                <div className="text-[11px] text-[var(--muted)] mt-0.5">
                  仅对准纸面画作 · 端侧自动检测人脸拒拍 · 清除 EXIF · 拍完即关闭镜头
                </div>
              </div>
              <button type="button" onClick={closeC1Modal} className="p-1 text-[var(--muted)] hover:text-[var(--ink)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-zinc-950 border border-[var(--border)] flex items-center justify-center">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-dashed border-[#E06D3B]/75" />
            </div>

            {c1PreviewError && (
              <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                {c1PreviewError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleC1FilePicked(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={c1Busy}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs font-medium hover:border-[#E06D3B]"
              >
                选本地纸面照片
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeC1Modal}
                  className="px-3.5 py-2 rounded-xl text-xs text-[var(--muted)]"
                >
                  取消并关镜
                </button>
                <button
                  type="button"
                  disabled={c1Busy || Boolean(c1PreviewError)}
                  onClick={() => void handleC1TakePhoto()}
                  className="px-4 py-2 rounded-xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium disabled:opacity-50"
                >
                  {c1Busy ? '质量与安全核验中...' : '拍摄纸面草图'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
