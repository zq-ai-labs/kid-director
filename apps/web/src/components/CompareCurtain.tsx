'use client';

import { ArrowLeftRight } from 'lucide-react';
import type { BugPin } from '@kid-director/shared';
import { resolveMediaUrl } from '@/lib/api';

export function BugPinsOverlay({ pins, visible }: { pins: BugPin[]; visible: boolean }) {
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
        return (
          <div key={pin.id} className="absolute flex items-center gap-1.5" style={style}>
            <span className="w-5 h-5 rounded-full bg-[#E06D3B] text-white text-xs font-bold flex items-center justify-center shadow-lg ring-4 ring-[#E06D3B]/30">
              {pin.id}
            </span>
            <span className="px-2.5 py-0.5 rounded-full glass-dark text-white text-xs font-medium shadow-md whitespace-nowrap">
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
}

export function CompareCurtain({
  leftImage,
  rightImage,
  leftLabel,
  rightLabel,
  position,
  onPositionChange,
  layout = 'curtain',
  bugPins = [],
  showPinsOnLeft = false,
  showPinsOnRight = false,
  isGenerating = false,
  generatingNote = '保留主体创意 · 按你的导演指令定向重绘中...',
  compact = false,
}: CompareCurtainProps) {
  const leftSrc = resolveMediaUrl(leftImage);
  const rightSrc = resolveMediaUrl(rightImage);

  if (layout === 'side') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-black/5">
          <img src={leftSrc} alt={leftLabel} className="w-full h-full object-cover" />
          <BugPinsOverlay pins={bugPins} visible={showPinsOnLeft} />
          <div className="absolute bottom-3 left-3 px-3 py-1 rounded-full glass-dark text-white text-xs font-medium">
            {leftLabel}
          </div>
        </div>
        <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-black/5">
          <img src={rightSrc} alt={rightLabel} className="w-full h-full object-cover" />
          <BugPinsOverlay pins={bugPins} visible={showPinsOnRight} />
          <div className="absolute bottom-3 left-3 px-3 py-1 rounded-full glass-dark text-white text-xs font-medium flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{rightLabel}</span>
          </div>
          {isGenerating && (
            <div className="absolute inset-0 z-20 glass-dark flex flex-col items-center justify-center text-white gap-2.5 p-4 text-center">
              <div className="w-36 h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div className="h-full w-full shimmer-bar" />
              </div>
              <div className="text-xs font-medium">{generatingNote}</div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-[16/9] ${
        compact ? 'w-full' : 'max-h-[460px] w-full mx-auto'
      } rounded-2xl overflow-hidden bg-black/5 select-none`}
    >
      {/* 底层右侧：最新修改版 */}
      <img src={rightSrc} alt={rightLabel} className="absolute inset-0 w-full h-full object-cover" />
      <BugPinsOverlay pins={bugPins} visible={showPinsOnRight} />

      {/* 顶层左侧裁剪：草图或初稿 */}
      <div
        className="absolute inset-0"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        <img src={leftSrc} alt={leftLabel} className="w-full h-full object-cover" />
        <BugPinsOverlay pins={bugPins} visible={showPinsOnLeft} />
      </div>

      {/* 极简分界线与手柄 */}
      <div
        className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white/90 shadow-[0_0_12px_rgba(0,0,0,0.45)] z-20"
        style={{ left: `${position}%` }}
      >
        <div
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white text-zinc-900 shadow-lg flex items-center justify-center border border-zinc-200 ${
            compact ? 'w-7 h-7' : 'w-9 h-9'
          }`}
        >
          <ArrowLeftRight className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        </div>
      </div>

      {/* 透明全画幅滑块交互层 */}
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
          compact ? 'bottom-2 left-2 px-2 py-0.5 text-[11px]' : 'bottom-3.5 left-3.5 px-3 py-1.5 text-xs'
        } rounded-full glass-dark text-white font-medium z-20`}
      >
        {leftLabel}
      </div>
      <div
        className={`pointer-events-none absolute ${
          compact ? 'bottom-2 right-2 px-2 py-0.5 text-[11px]' : 'bottom-3.5 right-3.5 px-3 py-1.5 text-xs'
        } rounded-full glass-dark text-white font-medium z-20 flex items-center gap-1.5`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        <span>{rightLabel}</span>
      </div>

      {isGenerating && (
        <div className="absolute inset-0 z-40 glass-dark flex flex-col items-center justify-center text-white gap-3 p-4 text-center">
          <div className="w-40 h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full w-full shimmer-bar" />
          </div>
          <div className="text-sm font-medium tracking-wide">正在按你的修改意见重绘作品...</div>
          <div className="text-xs text-white/65">{generatingNote}</div>
        </div>
      )}
    </div>
  );
}
