'use client';

import { ArrowDown, ArrowLeftRight, ArrowRight, Sparkles } from 'lucide-react';
import type { BugPin } from '@kid-director/shared';
import { resolveMediaUrl } from '@/lib/api';

export function BugPinsOverlay({
  pins,
  visible,
  compact = false,
}: {
  pins: BugPin[];
  visible: boolean;
  compact?: boolean;
}) {
  if (!visible || pins.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {pins.map((pin) => {
        const style: React.CSSProperties = {};
        if (pin.bottomPercent !== undefined) {
          style.bottom = `${pin.bottomPercent}%`;
        } else {
          style.top = `${pin.topPercent}%`;
        }
        if (pin.rightPercent !== undefined) {
          style.right = `${pin.rightPercent}%`;
        } else if (pin.leftPercent !== undefined) {
          style.left = `${pin.leftPercent}%`;
        }
        // 紧凑三联展下将 2 号标点向左展开，彻底避免与右侧 3 号标点重叠
        const flipLeft = compact && pin.id === 2;
        return (
          <div
            key={pin.id}
            className={`absolute flex items-center gap-1 ${
              flipLeft ? 'flex-row-reverse -translate-x-full' : ''
            }`}
            style={style}
          >
            <span
              className={`${
                compact ? 'w-5 h-5 text-[10px]' : 'w-7 h-7 text-sm'
              } rounded-full bg-gradient-to-br from-orange-400 to-orange-600 text-white font-black flex items-center justify-center shadow-lg border-2 border-white anim-beacon shrink-0`}
            >
              {pin.id}
            </span>
            <span
              className={`${
                compact ? 'px-2 py-0.5 text-[10px]' : 'px-3.5 py-1.5 text-sm'
              } rounded-full bg-slate-900/90 backdrop-blur-md border border-white/30 text-white font-extrabold shadow-xl whitespace-nowrap`}
            >
              {pin.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

interface CompareCurtainProps {
  leftImage: string;
  rightImage: string;
  leftLabel: string;
  rightLabel: string;
  position: number;
  onPositionChange: (v: number) => void;
  layout?: 'curtain' | 'side';
  bugPins?: BugPin[];
  showPinsOnLeft?: boolean;
  showPinsOnRight?: boolean;
  isGenerating?: boolean;
  generatingNote?: string;
  compact?: boolean;
  changeNote?: string;
}

export function CompareCurtain({
  leftImage,
  rightImage,
  leftLabel,
  rightLabel,
  position,
  onPositionChange,
  layout = 'side',
  bugPins = [],
  showPinsOnLeft = false,
  showPinsOnRight = false,
  isGenerating = false,
  generatingNote = '保留主角创意 · 正在按你的导演指令施展魔法...',
  compact = false,
  changeNote,
}: CompareCurtainProps) {
  const leftSrc = resolveMediaUrl(leftImage);
  const rightSrc = resolveMediaUrl(rightImage);

  if (layout === 'side') {
    return (
      <div className={compact ? 'space-y-2.5' : 'space-y-2.5'}>
        <div className={compact ? 'grid grid-cols-1 gap-2.5' : 'relative grid grid-cols-1 md:grid-cols-2 gap-3.5'}>
          <div className={`relative aspect-[16/9] ${compact ? '' : 'md:max-h-[172px] xl:max-h-[255px] w-full'} rounded-[22px] overflow-hidden bg-slate-100 border-[3px] border-sky-200 shadow-[0_8px_20px_rgba(14,165,233,0.12)]`}>
            <img src={leftSrc} alt={leftLabel} className="w-full h-full object-cover" decoding="async" />
            <BugPinsOverlay pins={bugPins} visible={showPinsOnLeft} compact={!compact} />
            <div
              className={`absolute ${
                compact ? 'bottom-2 left-2 px-2.5 py-0.5 text-[11px]' : 'bottom-2.5 left-2.5 px-3 py-1 text-xs'
              } rounded-full bg-slate-900/80 backdrop-blur-md border border-white/20 text-white font-bold`}
            >
              {leftLabel}
            </div>
          </div>

          {compact ? (
            <div className="flex items-center justify-center gap-1.5 text-[11px] text-orange-600 font-extrabold py-0.5">
              <span className="w-5 h-5 rounded-full bg-orange-100 flex items-center justify-center">
                <ArrowDown className="w-3.5 h-3.5" />
              </span>
              <span>小导演抓出破绽，指挥 AI 变身！</span>
            </div>
          ) : (
            <div className="hidden md:flex pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-[0_4px_0_#c2410c,0_10px_20px_rgba(249,115,22,0.35)] border-2 border-white items-center justify-center">
              <ArrowRight className="w-4 h-4 stroke-[2.6]" />
            </div>
          )}

          <div className={`relative aspect-[16/9] ${compact ? '' : 'md:max-h-[172px] xl:max-h-[255px] w-full'} rounded-[22px] overflow-hidden bg-slate-100 border-[3px] border-orange-300 shadow-[0_10px_26px_rgba(249,115,22,0.18)]`}>
            <img src={rightSrc} alt={rightLabel} className="w-full h-full object-cover" decoding="async" />
            <BugPinsOverlay pins={bugPins} visible={showPinsOnRight} compact={!compact} />
            <span className="pointer-events-none absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-black/50 backdrop-blur-xs text-[10px] font-medium text-white/90">
              内容由 AI 生成 · 人类导演把关
            </span>
            <div
              className={`absolute ${
                compact ? 'bottom-2 left-2 px-2.5 py-0.5 text-[11px]' : 'bottom-2.5 left-2.5 px-3 py-1 text-xs'
              } rounded-full bg-slate-900/80 backdrop-blur-md border border-white/20 text-white font-bold flex items-center gap-1.5`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>{rightLabel}</span>
            </div>
            {isGenerating && (
              <div className="absolute inset-0 z-20 glass-dark flex flex-col items-center justify-center text-white gap-3 p-4 text-center">
                <div className="w-40 h-2 rounded-full bg-white/15 overflow-hidden">
                  <div className="h-full w-full shimmer-bar" />
                </div>
                <div className="text-xs font-bold">{generatingNote}</div>
              </div>
            )}
          </div>
        </div>

        {changeNote && (
          <div
            className={`rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 border-2 border-amber-200 ${
              compact ? 'px-3 py-2 text-[11px]' : 'px-3.5 py-2 text-xs'
            } flex items-start gap-2 text-slate-700 leading-relaxed shadow-[0_3px_0_#fde68a]`}
          >
            <Sparkles className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
            <div>
              <span className="font-extrabold text-orange-900">小导演修改指令：</span>
              <span className="font-medium">{changeNote}</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-[16/9] ${
        compact ? 'w-full' : 'max-h-[320px] w-full mx-auto'
      } rounded-[24px] overflow-hidden bg-slate-100 border-[3px] border-white shadow-[0_12px_28px_rgba(30,58,108,0.14)] select-none`}
    >
      <img src={rightSrc} alt={rightLabel} className="absolute inset-0 w-full h-full object-cover" decoding="async" />

      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
        <img src={leftSrc} alt={leftLabel} className="w-full h-full object-cover" decoding="async" />
      </div>

      <span className="pointer-events-none absolute top-2.5 right-2.5 z-20 px-2.5 py-0.5 rounded-full bg-black/50 backdrop-blur-xs text-[10px] font-medium text-white/90">
        内容由 AI 生成 · 人类导演把关
      </span>

      <div
        className="pointer-events-none absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_16px_rgba(0,0,0,0.45)] z-20"
        style={{ left: `${position}%` }}
      >
        <div
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-[0_4px_14px_rgba(249,115,22,0.5)] flex items-center justify-center border-2 border-white ${
            compact ? 'w-8 h-8' : 'w-11 h-11'
          }`}
        >
          <ArrowLeftRight className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
        </div>
      </div>

      <input
        type="range"
        min={4}
        max={96}
        value={position}
        onChange={(e) => onPositionChange(Number(e.target.value))}
        aria-label="左右拖动对比作品前后变化"
        className="clean-slider absolute inset-0 w-full h-full opacity-0 z-30"
      />

      <div
        className={`pointer-events-none absolute ${
          compact ? 'bottom-2 left-2 px-2.5 py-0.5 text-[11px]' : 'bottom-3.5 left-3.5 px-3.5 py-1.5 text-xs'
        } rounded-full bg-slate-900/80 backdrop-blur-md border border-white/20 text-white font-bold z-20`}
      >
        {leftLabel}
      </div>
      <div
        className={`pointer-events-none absolute ${
          compact ? 'bottom-2 right-2 px-2.5 py-0.5 text-[11px]' : 'bottom-3.5 right-3.5 px-3.5 py-1.5 text-xs'
        } rounded-full bg-slate-900/80 backdrop-blur-md border border-white/20 text-white font-bold z-20 flex items-center gap-1.5`}
      >
        <span className="w-2 h-2 rounded-full bg-emerald-400" />
        <span>{rightLabel}</span>
      </div>

      {isGenerating && (
        <div className="absolute inset-0 z-40 glass-dark flex flex-col items-center justify-center text-white gap-3 p-4 text-center">
          <div className="w-40 h-2 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full w-full shimmer-bar" />
          </div>
          <div className="text-sm font-bold tracking-wide">正在按你的导演指令重绘作品...</div>
          <div className="text-xs text-white/75">{generatingNote}</div>
        </div>
      )}
    </div>
  );
}
