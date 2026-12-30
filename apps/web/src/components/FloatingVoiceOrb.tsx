'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, Ear, Mic, ShieldAlert, SlidersHorizontal, Square, X } from 'lucide-react';
import type { RtCaptureMode } from '@kid-director/shared';
import type { MicCapabilityMode } from '@/lib/rt-voice/audio-engine';

interface FloatingVoiceOrbProps {
  product: 'class' | 'home';
  connected: boolean;
  connecting: boolean;
  micMode: MicCapabilityMode;
  micActive: boolean;
  vadSpeaking: boolean;
  aiSpeaking?: boolean;
  thinking?: boolean;
  rmsLevel?: number;
  captureMode: RtCaptureMode;
  voiceDrawerOpen: boolean;
  latestReply: string | null;
  lastNotice: string | null;
  onToggleDrawer: () => void;
  onStartMic: () => Promise<{ ok: boolean; reason?: string }>;
  onStopMic: (commit?: boolean) => void;
  onCancelMic?: () => void;
  onBargeIn: () => void;
  onDismissReply: () => void;
  onDismissNotice: () => void;
}

/**
 * 右下角悬浮「闪电猫实时语音球」（Game-Craft 全场景常驻伴随组件）
 * - 零侵占顶部 56px 单行 HUD，在「大厅 / 创作关卡 / 同伴画廊 / 居家营地 / 伴学台」所有场景随时呼出
 * - 严格遵守声学正交视觉规范：倾听态独占暖陶橙 #E06D3B；播报打断态采用沉稳墨黑，绝无误导性绿光/四周呼吸晕
 * - 标注 data-rt-voice-control="true" 防止点击交互误触发 HandOff
 */
export function FloatingVoiceOrb({
  product,
  connected,
  connecting,
  micMode,
  micActive,
  vadSpeaking,
  aiSpeaking = false,
  thinking = false,
  rmsLevel = 0,
  captureMode,
  voiceDrawerOpen,
  latestReply,
  lastNotice,
  onToggleDrawer,
  onStartMic,
  onStopMic,
  onCancelMic,
  onBargeIn,
  onDismissReply,
  onDismissNotice,
}: FloatingVoiceOrbProps) {
  const [httpHintDismissed, setHttpHintDismissed] = useState(false);

  useEffect(() => {
    if (!voiceDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onToggleDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [voiceDrawerOpen, onToggleDrawer]);

  const isPlainHttpRemote =
    micMode === 'http_insecure_fallback' &&
    typeof window !== 'undefined' &&
    window.location.protocol === 'http:' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1';

  const handleSwitchHttps = () => {
    if (typeof window === 'undefined') return;
    const nextUrl = `https://${window.location.hostname}${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.location.href = nextUrl;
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

  // 语音抽屉已展开时自带完整麦克风与顶部内嵌关闭钮，隐藏底部悬浮胶囊消除重叠与双关闭冲突
  if (voiceDrawerOpen) {
    return null;
  }

  return (
    <div
      data-rt-voice-control="true"
      className="no-print fixed bottom-3 right-3 sm:bottom-4 sm:right-4 z-40 flex flex-col items-end gap-2 pointer-events-none max-w-[calc(100vw-1.5rem)]"
    >
      {/* 1. 纯 HTTP 环境诚实提示（在 HTTPS 下自动消失） */}
      {isPlainHttpRemote && !httpHintDismissed && !voiceDrawerOpen && (
        <div className="pointer-events-auto max-w-[320px] rounded-2xl bg-amber-50/95 backdrop-blur-md border-2 border-amber-200 shadow-[0_10px_24px_rgba(30,58,108,0.12)] px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1.5">
            <div className="font-bold text-amber-950 leading-snug">
              当前为 HTTP 连接，切换 HTTPS 即可直接点麦克风和闪电猫实时对话
            </div>
            <button
              type="button"
              onClick={handleSwitchHttps}
              className="btn-game btn-game-orange px-3 py-1 rounded-xl text-[11px] font-extrabold"
            >
              一键切换 HTTPS 安全连接
            </button>
          </div>
          <button
            type="button"
            onClick={() => setHttpHintDismissed(true)}
            aria-label="关闭 HTTPS 提示"
            className="text-amber-700/60 hover:text-amber-900"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. 闪电猫实时语音回复气泡（支持一键墨黑停播打断） */}
      {latestReply && !voiceDrawerOpen && (
        <div className="pointer-events-auto max-w-[320px] sm:max-w-[360px] rounded-2xl bg-white/95 backdrop-blur-xl border-2 border-sky-200 shadow-[0_14px_30px_rgba(30,58,108,0.16)] px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black text-orange-600">闪电猫实时回复</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onBargeIn}
                className="px-2 py-0.5 rounded-lg bg-slate-900 text-white text-[10px] font-bold inline-flex items-center gap-1 hover:bg-slate-700"
                title="立即停播打断"
              >
                <Square className="w-2 h-2 fill-current" />
                <span>停播</span>
              </button>
              <button
                type="button"
                onClick={onDismissReply}
                aria-label="收起回复气泡"
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <p className="text-xs font-semibold text-slate-700 leading-relaxed">{latestReply}</p>
        </div>
      )}

      {/* 3. 系统提示气泡（如麦克风权限/护栏拦截） */}
      {!latestReply && lastNotice && !voiceDrawerOpen && (
        <div className="pointer-events-auto max-w-[320px] rounded-2xl bg-orange-50/95 backdrop-blur-md border-2 border-orange-200 shadow-lg px-3.5 py-2 flex items-start gap-2 text-xs text-orange-950 font-semibold">
          <span className="flex-1 leading-relaxed">{lastNotice}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="关闭提示"
            className="text-orange-700/60 hover:text-orange-900 mt-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4. 主悬浮闪电猫实时语音胶囊（精致紧凑宽度，1440px 宽屏严丝合缝落于右侧留白走廊零压盖） */}
      <div className="pointer-events-auto flex items-center gap-1.5 p-1 pr-1.5 rounded-full bg-gradient-to-r from-white/95 via-[#fffdf8]/95 to-[#fff6ea]/95 backdrop-blur-xl border-2 border-amber-200/80 shadow-[0_14px_34px_rgba(234,88,12,0.16),0_4px_0_rgba(253,186,116,0.45)]">
        {/* 3D 闪电猫头像 + 实时连线绿点 */}
        <button
          type="button"
          onClick={onToggleDrawer}
          aria-label="展开或收起闪电猫语音面板"
          title="点击展开或收起闪电猫语音面板"
          className="relative w-9 h-9 rounded-full overflow-hidden border-2 border-white shadow-sm bg-sky-50 shrink-0 hover:scale-105 transition"
        >
          <img
            src={micActive ? '/mascots/director-listening.jpg' : '/mascots/director-hero.jpg'}
            alt="闪电猫实时语音"
            className="w-full h-full object-cover"
          />
          <span
            className={`absolute bottom-0.5 right-0.5 w-3 h-3 rounded-full border-2 border-white ${
              connected
                ? 'bg-emerald-500'
                : connecting
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-slate-300'
            }`}
          />
        </button>

        {voiceDrawerOpen ? (
          <button
            type="button"
            onClick={onToggleDrawer}
            className="px-2.5 py-1 text-xs font-extrabold text-slate-700 hover:text-orange-600 transition"
          >
            收起语音面板
          </button>
        ) : (
          <>
            {/* 主语音按键：教室按住说话（防串音），居家点击切换；播报态独占沉稳墨黑+打断键 */}
            {aiSpeaking && !micActive ? (
              <button
                type="button"
                onClick={onBargeIn}
                className="btn-game h-9 px-3 rounded-full bg-[#18181B] text-white text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shadow-[0_3px_0_#09090b]"
                title="正在播报，点击立即打断"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>播报中 · 打断</span>
              </button>
            ) : captureMode === 'ptt' ? (
              <button
                type="button"
                onPointerDown={() => void onStartMic()}
                onPointerUp={() => onStopMic(true)}
                onPointerCancel={() => handleCancelMic()}
                onPointerLeave={() => {
                  if (micActive) onStopMic(true);
                }}
                className={`btn-game h-9 px-2.5 sm:px-3 rounded-full text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap select-none touch-none ${
                  micActive ? 'btn-game-orange' : 'btn-game-cream'
                }`}
                title="按住说话，松开发送给闪电猫"
              >
                {micActive ? (
                  <Ear className="w-4 h-4" />
                ) : (
                  <Mic className="w-3.5 h-3.5 text-[#E06D3B]" />
                )}
                <span>{micActive ? '松开发送' : thinking ? '思考中...' : '问闪电猫'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleToggleMic()}
                className={`btn-game h-9 px-2.5 sm:px-3 rounded-full text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap ${
                  micActive ? 'btn-game-orange' : 'btn-game-cream'
                }`}
                title={micActive ? '点击结束收音并发送' : '点击开始和闪电猫实时语音对话'}
              >
                {micActive ? (
                  <Ear className="w-4 h-4" />
                ) : (
                  <Mic className="w-3.5 h-3.5 text-[#E06D3B]" />
                )}
                <span>
                  {micActive
                    ? vadSpeaking
                      ? '倾听中...'
                      : '点我发送'
                    : thinking
                      ? '思考中...'
                      : '问闪电猫'}
                </span>
              </button>
            )}

            {/* 收音中：真实 RMS 音浪 + 按模式诚实取消按钮 */}
            {micActive && (
              <div className="flex items-center gap-1.5 pl-1.5 pr-1.5 py-1 rounded-full bg-orange-50 border border-orange-200">
                <div className="flex items-end gap-0.5 h-3.5">
                  {[0.5, 0.9, 1, 0.65].map((w, idx) => {
                    const h = Math.max(3, Math.round(Math.min(1, rmsLevel * w + (vadSpeaking ? 0.25 : 0.08)) * 14));
                    return (
                      <span
                        key={idx}
                        className="w-1 rounded-full bg-[#E06D3B] transition-all duration-75"
                        style={{ height: `${h}px` }}
                      />
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleCancelMic}
                  aria-label={captureMode === 'ptt' ? '取消本次语音' : '停止本轮对话'}
                  className="w-5 h-5 rounded-full bg-white border border-orange-300 text-[#C85A28] hover:bg-orange-100 flex items-center justify-center"
                  title={captureMode === 'ptt' ? '取消这句（不发送）' : '停止本轮'}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </>
        )}

        {/* 展开/收起完整实时语音控制台（快捷指令 / 拍纸面草图 / 模式切换） */}
        <button
          type="button"
          onClick={onToggleDrawer}
          aria-label={voiceDrawerOpen ? '收起语音控制台' : '展开语音控制台'}
          title={voiceDrawerOpen ? '收起语音控制台' : '展开快捷指令、拍照与控制台'}
          className={`w-8 h-8 rounded-full border flex items-center justify-center transition shrink-0 ${
            voiceDrawerOpen
              ? 'bg-sky-500 border-sky-600 text-white'
              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-sky-50 hover:text-sky-700 hover:border-sky-300'
          }`}
        >
          {voiceDrawerOpen ? (
            <ChevronDown className="w-4 h-4 stroke-[2.5]" />
          ) : (
            <SlidersHorizontal className="w-4 h-4" />
          )}
        </button>
      </div>
    </div>
  );
}
