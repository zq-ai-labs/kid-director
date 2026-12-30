'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Ear,
  History,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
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
import { sharedCameraHub, type LivePreviewInspection } from '@/lib/rt-voice/camera-hub';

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
  aiSpeaking?: boolean;
  thinking?: boolean;
  rmsLevel?: number;
  timeline: RtTimelineEntry[];
  jobs: RtAsyncJobState[];
  lastNotice: string | null;
  quickChips?: Array<{ label: string; text: string; mode?: 'send' | 'draft' }>;
  showCaptureC1?: boolean;
  onClose?: () => void;
  onClearNotice: () => void;
  onPatchProfile: (patch: Partial<RtVoiceProfileConfig>, explicitResume?: boolean) => Promise<unknown>;
  onResumeControl: (mode: Exclude<RtControlMode, 'hand_off'>) => void;
  onStartMic: () => Promise<{ ok: boolean; reason?: string }>;
  onStopMic: (commit?: boolean) => void;
  onCancelMic?: () => void;
  onSendUtterance: (text: string) => void;
  onDraftChipClick?: (text: string) => void;
  onBargeIn: () => void;
  onRecallTimeline: () => void;
  onPurgePrivacy: (switchPrincipal?: boolean) => Promise<void>;
  onUploadCaptureC1: (payload: {
    imageDataUrl?: string;
    qualityScore: number;
    faceDetectedLocal: boolean;
    allowFaintOverride?: boolean;
  }) => Promise<RtCaptureResponse | null>;
  onCapturedImageAccepted?: (resp: RtCaptureResponse) => void;
}

const CHILD_CONTROL_LABELS: Record<RtControlMode, string> = {
  auto: '全程陪聊',
  guide_only: '指路模式',
  hand_off: '安静画画',
};

const TIER_OPTIONS: Array<{ value: RtIntelligenceTier; label: string }> = [
  { value: 'I0', label: '暂停助手' },
  { value: 'I1', label: '仅控页面' },
  { value: 'I2', label: '问答引导' },
  { value: 'I3', label: '全能陪伴' },
];

const PERSONA_OPTIONS: Array<{ value: RtPersonaMode; label: string }> = [
  { value: 'P0', label: '纯字静音' },
  { value: 'P1', label: '简洁播报' },
  { value: 'P2', label: '温柔陪伴' },
];

/**
 * 儿童友好型游戏化实时语音胶囊（去工程化 + 零误导声学态 + 折叠家长/助教控制台）
 * - 默认儿童首屏仅呈现：立体麦克风按钮、实时音浪/取消键、三态白话切换、拍纸面草图与快捷胶囊
 * - 所有工程指标（pol/aud/I0-I3/P0-P2/预算%/时间线回溯/换席洗忆）收纳进「家长/助教控制台」
 * - 显式标注 data-rt-voice-control="true" 防止误触发 HandOff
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
    aiSpeaking = false,
    thinking = false,
    rmsLevel = 0,
    timeline,
    lastNotice,
    quickChips = [],
    showCaptureC1 = true,
    onClose,
    onClearNotice,
    onPatchProfile,
    onResumeControl,
    onStartMic,
    onStopMic,
    onCancelMic,
    onSendUtterance,
    onDraftChipClick,
    onBargeIn,
    onRecallTimeline,
    onPurgePrivacy,
    onUploadCaptureC1,
    onCapturedImageAccepted,
  } = props;

  const [showConsole, setShowConsole] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [showTimeline, setShowTimeline] = useState(false);
  const [showC1Modal, setShowC1Modal] = useState(false);
  const [c1PreviewError, setC1PreviewError] = useState<string | null>(null);
  const [c1LiveHint, setC1LiveHint] = useState<LivePreviewInspection | null>(null);
  const [c1FaceDetectorAvailable, setC1FaceDetectorAvailable] = useState(true);
  const [c1ManualPaperConfirmed, setC1ManualPaperConfirmed] = useState(false);
  const [c1CanFaintOverride, setC1CanFaintOverride] = useState(false);
  const [c1Busy, setC1Busy] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastPickedFileRef = useRef<File | null>(null);

  const effective = negotiation?.effective;
  const controlMode: RtControlMode = effective?.control ?? (product === 'class' ? 'guide_only' : 'auto');
  const tier: RtIntelligenceTier = effective?.tier ?? (product === 'class' ? 'I2' : 'I3');
  const persona: RtPersonaMode = effective?.persona ?? (product === 'class' ? 'P1' : 'P2');
  const captureMode = effective?.capture ?? (product === 'class' ? 'ptt' : 'single_turn_15s');
  const c1Allowed = effective?.camera.includes('C1') ?? false;
  const budgetPct = Math.min(100, Math.round((budget?.ratio ?? 0) * 100));

  const closeC1Modal = () => {
    sharedCameraHub.releaseAll();
    setShowC1Modal(false);
    setC1PreviewError(null);
    setC1LiveHint(null);
    setC1CanFaintOverride(false);
    setC1ManualPaperConfirmed(false);
    lastPickedFileRef.current = null;
  };

  // V3-4 预览期 500ms 复用 160×120 画布软体检 + 切页/失焦/Esc/卸载强制关镜零泄轨
  useEffect(() => {
    if (!showC1Modal) return;
    const timer = window.setInterval(() => {
      if (videoRef.current && sharedCameraHub.isCameraActive) {
        const live = sharedCameraHub.inspectPreviewFrame(videoRef.current);
        if (live) setC1LiveHint(live);
      }
    }, 500);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') closeC1Modal();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeC1Modal();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onKeyDown);
      sharedCameraHub.releaseAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showC1Modal]);

  const openC1Modal = async () => {
    setC1PreviewError(null);
    setC1LiveHint(null);
    setC1CanFaintOverride(false);
    setC1ManualPaperConfirmed(false);
    setC1FaceDetectorAvailable(sharedCameraHub.isLocalFaceDetectorAvailable());
    setShowC1Modal(true);
    const acquired = await sharedCameraHub.acquireForC1Preview();
    if ('error' in acquired) {
      setC1PreviewError(acquired.error);
      return;
    }
    setC1FaceDetectorAvailable(acquired.faceDetectorAvailable);
    requestAnimationFrame(() => {
      if (videoRef.current) {
        videoRef.current.srcObject = acquired.stream;
        void videoRef.current.play().catch(() => {});
      }
    });
  };

  const handleC1TakePhoto = async (allowFaintOverride = false) => {
    if (!videoRef.current || c1Busy) return;
    if (!c1FaceDetectorAvailable && !c1ManualPaperConfirmed) {
      setC1PreviewError('当前浏览器暂不支持自动人脸检测，请先勾选下方「确认仅拍纸面草图」。');
      return;
    }
    setC1Busy(true);
    setC1CanFaintOverride(false);
    try {
      const inspection = await sharedCameraHub.captureAndInspect(videoRef.current, { allowFaintOverride });
      if (!inspection.ok) {
        await onUploadCaptureC1({
          qualityScore: inspection.qualityScore,
          faceDetectedLocal: inspection.faceDetected,
          allowFaintOverride,
        });
        setC1CanFaintOverride(Boolean(inspection.canFaintOverride));
        setC1PreviewError(inspection.reason || '拍摄未通过质量或安全初筛');
        return;
      }
      const resp = await onUploadCaptureC1({
        imageDataUrl: inspection.imageDataUrl,
        qualityScore: inspection.qualityScore,
        faceDetectedLocal: false,
        allowFaintOverride,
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

  const handleC1FilePicked = async (file: File, allowFaintOverride = false) => {
    if (!c1FaceDetectorAvailable && !c1ManualPaperConfirmed) {
      setC1PreviewError('请先勾选下方「确认画面仅含纸面草图（无人物入镜）」再上传照片。');
      return;
    }
    lastPickedFileRef.current = file;
    setC1Busy(true);
    setC1CanFaintOverride(false);
    try {
      const imgUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('图片读取失败'));
          el.src = imgUrl;
        });
        const inspection = await sharedCameraHub.captureAndInspect(img, { allowFaintOverride });
        if (!inspection.ok) {
          await onUploadCaptureC1({
            qualityScore: inspection.qualityScore,
            faceDetectedLocal: inspection.faceDetected,
            allowFaintOverride,
          });
          setC1CanFaintOverride(Boolean(inspection.canFaintOverride));
          setC1PreviewError(inspection.reason || '图片未通过质量或人脸安全初筛');
          return;
        }
        const resp = await onUploadCaptureC1({
          imageDataUrl: inspection.imageDataUrl,
          qualityScore: inspection.qualityScore,
          faceDetectedLocal: false,
          allowFaintOverride,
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

  const handleCancelMic = () => {
    if (onCancelMic) {
      onCancelMic();
    } else {
      onStopMic(false);
      onBargeIn();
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
      className="bg-white border-2 border-sky-200/95 rounded-3xl shadow-[0_22px_54px_rgba(15,23,42,0.24)] overflow-hidden"
    >
      {/* 内嵌顶栏（抽屉模式提供干净单一关闭钮与连接态，彻底告别贴边悬空叉号） */}
      {onClose && (
        <div className="px-4 py-2.5 bg-gradient-to-r from-sky-50 via-white to-orange-50/70 border-b border-sky-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                connected ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.55)]' : 'bg-slate-300'
              }`}
            />
            <span className="text-xs font-black text-slate-800 truncate">
              闪电猫实时语音助手
            </span>
            <span className="text-[11px] font-bold text-slate-400 hidden sm:inline whitespace-nowrap">
              · {engineRuntime?.activeEngine === 'dashscope-realtime' ? '实时通道在线' : '安全伴学就绪'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="收起闪电猫语音面板"
            className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 主儿童极简游戏胶囊栏（纯白不透明底座，窄屏整齐双行绝不出现孤立第 3 行） */}
      <div className="px-3.5 py-2.5 space-y-2.5 bg-white">
        {/* 第一行：大触控立体麦克风 + 倾听声浪/物理取消 + 墨黑停播 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {captureMode === 'ptt' ? (
              <button
                type="button"
                onPointerDown={() => void onStartMic()}
                onPointerUp={() => onStopMic(true)}
                onPointerCancel={() => handleCancelMic()}
                onPointerLeave={() => {
                  if (micActive) onStopMic(true);
                }}
                className={`btn-game px-4 py-2 rounded-2xl text-xs font-extrabold inline-flex items-center gap-2 ${
                  micActive ? 'btn-game-orange' : 'btn-game-ink'
                }`}
                title={
                  micMode === 'http_insecure_fallback'
                    ? '纯 HTTP 下浏览器限制了麦克风，可点下方快捷指令或展开控制台输入'
                    : '按住说话，松开发送（教室防串音）'
                }
              >
                {micActive ? <Ear className="w-5 h-5" /> : <Mic className="w-4 h-4" />}
                <span>{micActive ? '正在听，松开发送...' : '按住和闪电猫说'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleToggleMic()}
                className={`btn-game px-4 py-2 rounded-2xl text-xs font-extrabold inline-flex items-center gap-2 ${
                  micActive ? 'btn-game-orange' : 'btn-game-ink'
                }`}
              >
                {micActive ? <Ear className="w-5 h-5" /> : <Mic className="w-4 h-4" />}
                <span>{micActive ? (vadSpeaking ? '侧耳倾听中...' : '语音通话中') : '开始语音对话'}</span>
              </button>
            )}

            {/* V3-1 收音中：真实 RMS 音浪 + 按模式诚实取消键（PTT 取消这句清缓冲 / server_vad 停止本轮） */}
            {micActive && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-orange-50 border border-orange-200">
                <div className="flex items-end gap-0.5 h-4" aria-label="实时麦克风音量">
                  {[0.45, 0.85, 1, 0.72, 0.5].map((weight, idx) => {
                    const level = Math.max(0.18, Math.min(1, rmsLevel * weight + (vadSpeaking ? 0.25 : 0.08)));
                    return (
                      <span
                        key={idx}
                        className="w-1 rounded-full bg-[#E06D3B] transition-all duration-75"
                        style={{ height: `${Math.round(level * 16)}px` }}
                      />
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleCancelMic}
                  className="px-2 py-0.5 rounded-full bg-white border border-orange-300 text-[11px] font-bold text-[#C85A28] hover:bg-orange-100 whitespace-nowrap"
                >
                  {captureMode === 'ptt' ? '× 取消这句（不发送）' : '■ 停止本轮'}
                </button>
              </div>
            )}

            {/* 正交思考态微标 */}
            {!micActive && !aiSpeaking && thinking && (
              <span className="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-700 whitespace-nowrap">
                正在想点子...
              </span>
            )}
          </div>

          {/* V3-1 正交播报态：墨黑 #18181B 白字 + 显性打断键（绝不用森林绿或呼吸光晕） */}
          <button
            type="button"
            onClick={onBargeIn}
            className={`btn-game px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 ${
              aiSpeaking
                ? 'bg-[#18181B] text-white shadow-[0_3px_0_#09090b] ring-2 ring-zinc-300'
                : 'bg-[#18181B] text-white/90 shadow-[0_3px_0_#09090b]'
            }`}
            title="立即打断当前播报"
          >
            <Square className="w-2.5 h-2.5 fill-current" />
            <span>{aiSpeaking ? '播报中 · 点此打断' : '停播打断'}</span>
          </button>
        </div>

        {/* 第二行：三态白话切换 + 拍草图（按场景）+ 设置齿轮单行齐平不孤立折行 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex p-1 rounded-2xl bg-slate-100 border border-slate-200/80 text-[11px] min-w-0">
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
                className={`px-2 sm:px-2.5 py-1 rounded-xl font-bold transition whitespace-nowrap ${
                  controlMode === mode
                    ? mode === 'hand_off'
                      ? 'bg-slate-800 text-white shadow-xs'
                      : 'bg-gradient-to-b from-orange-400 to-orange-500 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {CHILD_CONTROL_LABELS[mode]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {showCaptureC1 && (
              <button
                type="button"
                disabled={!c1Allowed}
                onClick={() => void openC1Modal()}
                className="btn-game btn-game-white px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-45 whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span>拍草图</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowConsole((v) => !v)}
              aria-label="展开或收起家长与助教控制台"
              title="家长/助教调试设置"
              className={`btn-game p-1.5 rounded-xl text-[11px] font-bold inline-flex items-center justify-center border shrink-0 ${
                showConsole
                  ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                  : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 快捷指令破冰胶囊条（语音 + 胶囊双通道，纯色不透底） */}
      {quickChips.length > 0 && (
        <div className="px-3.5 py-2.5 bg-sky-50 border-t border-sky-100 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-sky-700 inline-flex items-center gap-1 mr-1">
            <Sparkles className="w-3 h-3 text-amber-500" />
            <span>试试直接点：</span>
          </span>
          {quickChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              data-rt-voice-control="true"
              onClick={() => {
                if (chip.mode === 'draft' && onDraftChipClick) {
                  onDraftChipClick(chip.text);
                } else {
                  onSendUtterance(chip.text);
                }
              }}
              className="btn-game px-3 py-1 rounded-full bg-white border-2 border-sky-200 hover:border-orange-300 text-[11px] font-bold text-slate-700 shadow-[0_2px_0_#bae6fd]"
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {/* 手势让权 / 合规拦截 / 降级通知条 */}
      {lastNotice && (
        <div className="px-4 py-2 bg-gradient-to-r from-amber-50 to-orange-50 border-t border-orange-200 text-xs text-orange-900 font-semibold flex items-center justify-between gap-2">
          <span className="leading-relaxed">{lastNotice}</span>
          <div className="flex items-center gap-2 shrink-0">
            {controlMode === 'hand_off' && (
              <button
                type="button"
                onClick={() => onResumeControl(product === 'class' ? 'guide_only' : 'auto')}
                className="btn-game btn-game-orange px-3 py-1 rounded-full text-[11px] font-bold"
              >
                恢复协作
              </button>
            )}
            <button type="button" onClick={onClearNotice} className="text-orange-700/70 hover:text-orange-900">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 折叠区：家长 / 助教专业控制台（所有工程指标与调试功能收口于此，不打扰儿童主视觉） */}
      {showConsole && (
        <div className="p-3.5 bg-slate-50/90 border-t border-slate-200/80 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  {engineRuntime?.activeEngine === 'dashscope-realtime'
                    ? '安全实时语音通道在线'
                    : '兼容语音伴学通道就绪'}
                </span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                少儿安全防越权保护已生效
              </span>
            </div>

            <div className="flex items-center gap-2 px-3 py-1 rounded-xl bg-white border border-slate-200">
              <div className="w-20 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    budgetPct >= 95 ? 'bg-rose-500' : budgetPct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
              <span className="text-[11px] font-bold text-slate-600">
                今日用量 {budgetPct}%
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 font-semibold">档位:</span>
              {TIER_OPTIONS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => void onPatchProfile({ tier: t.value })}
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold transition ${
                    tier === t.value
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 font-semibold">播报:</span>
              {PERSONA_OPTIONS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => void onPatchProfile({ persona: p.value })}
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition ${
                    persona === p.value
                      ? 'bg-orange-50 text-orange-700 border-orange-300'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {p.value === 'P0' ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  <span>{p.label}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !showTimeline;
                  setShowTimeline(next);
                  if (next) onRecallTimeline();
                }}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-sky-400 text-[11px] font-bold inline-flex items-center gap-1"
              >
                <History className="w-3 h-3 text-sky-500" />
                <span>对话记录</span>
              </button>
              <button
                type="button"
                onClick={() => void onPurgePrivacy(true)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-400 text-[11px] font-bold inline-flex items-center gap-1"
                title="换人使用或一键清空对话隐私记忆"
              >
                <RotateCcw className="w-3 h-3 text-rose-500" />
                <span>换人清记录</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmitQuickText} className="flex items-center gap-2">
            <input
              type="text"
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder={
                product === 'class'
                  ? '输入语音指令测试（如：切到第3步 / 左右并排 / 给我灵感小灯塔）...'
                  : '输入语音指令测试（如：切到费曼讲题 / 切鸡兔同笼 / 帮我做猜灯谜小网页）...'
              }
              className="flex-1 h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:border-orange-400"
            />
            <button
              type="submit"
              className="btn-game btn-game-orange h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 shrink-0"
            >
              <Send className="w-3 h-3" />
              <span>发送指令</span>
            </button>
          </form>

          {micMode === 'http_insecure_fallback' && (
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <MicOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>
                当前为纯 HTTP 地址，浏览器限制了真麦采集；点击上方快捷胶囊或文字框仍走同一条实时协议，且可正常收听童声回复。
              </span>
            </div>
          )}

          {showTimeline && (
            <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-700">近期对话记录（清空后不再记住）</span>
                <button type="button" onClick={onRecallTimeline} className="text-orange-600 font-bold hover:underline">
                  刷新
                </button>
              </div>
              {timeline.length === 0 ? (
                <div className="text-[11px] text-slate-400">暂无记录，或已安全清空。</div>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {timeline.map((item) => (
                    <div
                      key={item.id}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="truncate text-slate-700">{item.summary}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* C1 纸面草图安全拍照弹窗 */}
      {showC1Modal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="拍下你的纸面手绘草图"
          className="fixed inset-0 z-[80] bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={closeC1Modal}
        >
          <div
            className="game-card max-w-md w-full overflow-hidden anim-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-2 bg-gradient-to-r from-sky-400 via-orange-400 to-amber-400" />
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-black text-slate-800">拍下你的纸面手绘草图</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    仅对准纸面画作 · 自动拒拍人脸并清除隐私信息 · 拍完即关镜
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeC1Modal}
                  aria-label="关闭草图拍照"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

            <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-slate-950 border-2 border-sky-200 flex items-center justify-center">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-dashed border-amber-400/85" />
              {c1LiveHint?.hint && !c1PreviewError && (
                <div className="pointer-events-none absolute bottom-2.5 inset-x-3 px-3 py-1 rounded-full bg-slate-900/80 text-[11px] font-bold text-amber-200 text-center">
                  {c1LiveHint.hint}
                </div>
              )}
            </div>

            {/* V3-4 iPad Safari 等无 FaceDetector 时诚实提示人工纸面确认（绝不谎称自动人脸检测通过） */}
            {!c1FaceDetectorAvailable && (
              <label className="flex items-start gap-2 px-3 py-2 rounded-2xl bg-sky-50 border border-sky-200 text-xs font-semibold text-sky-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={c1ManualPaperConfirmed}
                  onChange={(e) => {
                    setC1ManualPaperConfirmed(e.target.checked);
                    if (e.target.checked) setC1PreviewError(null);
                  }}
                  className="mt-0.5 rounded border-sky-300 text-orange-500 focus:ring-orange-400"
                />
                <span>当前浏览器不支持自动人脸识别：我确认镜头/照片中仅含纸面草图，不含儿童正脸。</span>
              </label>
            )}

            {c1PreviewError && (
              <div className="px-3.5 py-2.5 rounded-2xl bg-amber-50 border-2 border-amber-200 text-xs font-semibold text-amber-800 space-y-2">
                <div>{c1PreviewError}</div>
                {c1CanFaintOverride && (
                  <button
                    type="button"
                    disabled={c1Busy}
                    onClick={() => {
                      if (lastPickedFileRef.current) {
                        void handleC1FilePicked(lastPickedFileRef.current, true);
                      } else {
                        void handleC1TakePhoto(true);
                      }
                    }}
                    className="btn-game btn-game-white px-3 py-1 rounded-xl text-[11px] font-extrabold text-amber-900"
                  >
                    线条较淡，确认使用这张草图
                  </button>
                )}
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
                className="btn-game btn-game-white px-3.5 py-2 rounded-xl text-xs font-bold"
              >
                选本地照片
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeC1Modal}
                  className="px-3 py-2 rounded-xl text-xs font-bold text-slate-500"
                >
                  取消关镜
                </button>
                <button
                  type="button"
                  disabled={c1Busy || Boolean(c1PreviewError && !c1CanFaintOverride) || (!c1FaceDetectorAvailable && !c1ManualPaperConfirmed)}
                  onClick={() => void handleC1TakePhoto(false)}
                  className="btn-game btn-game-orange px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  {c1Busy ? '核验中...' : '咔嚓拍草图'}
                </button>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
