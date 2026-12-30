'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowRight, Check, EyeOff, RotateCcw, Sparkles, X } from 'lucide-react';
import type { BugPin } from '@kid-director/shared';
import { resolveMediaUrl } from '@/lib/api';

type PinVerdict = 'rebutted' | 'fixed' | 'unfixed';

/**
 * V3-3 归一化原图坐标 (u, v) + object-cover 精确投影：
 * k = max(W/w, H/h)，确保在 1440 / 1024 / 390 与任意图片宽高比下标点零偏移。
 */
function projectCoverPin(
  pin: BugPin,
  boxW: number,
  boxH: number,
  natW: number,
  natH: number
): { leftPct: number; topPct: number; flipRight: boolean } {
  const u =
    pin.u !== undefined
      ? pin.u
      : pin.leftPercent !== undefined
        ? pin.leftPercent / 100
        : pin.rightPercent !== undefined
          ? 1 - pin.rightPercent / 100
          : 0.5;
  const v =
    pin.v !== undefined
      ? pin.v
      : pin.bottomPercent !== undefined
        ? 1 - pin.bottomPercent / 100
        : pin.topPercent / 100;

  if (boxW <= 0 || boxH <= 0 || natW <= 0 || natH <= 0) {
    return {
      leftPct: Math.max(6, Math.min(92, u * 100)),
      topPct: Math.max(8, Math.min(90, v * 100)),
      flipRight: u > 0.68,
    };
  }

  const k = Math.max(boxW / natW, boxH / natH);
  const renderedW = natW * k;
  const renderedH = natH * k;
  const offsetX = (boxW - renderedW) / 2;
  const offsetY = (boxH - renderedH) / 2;

  const px = u * renderedW + offsetX;
  const py = v * renderedH + offsetY;

  const leftPct = Math.max(6, Math.min(92, (px / boxW) * 100));
  const topPct = Math.max(8, Math.min(88, (py / boxH) * 100));
  return { leftPct, topPct, flipRight: leftPct > 68 };
}

export function BugPinsOverlay({
  pins,
  visible,
  compact = false,
  imageNaturalSize,
  containerRef,
  verdicts = {},
}: {
  pins: BugPin[];
  visible: boolean;
  compact?: boolean;
  imageNaturalSize?: { w: number; h: number };
  containerRef?: React.RefObject<HTMLDivElement | null>;
  verdicts?: Record<number, PinVerdict>;
}) {
  const localRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    const el = containerRef?.current ?? localRef.current;
    if (!el || !visible) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setBoxSize({ w: r.width, h: r.height });
      }
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [containerRef, visible]);

  if (!visible || pins.length === 0) return null;

  return (
    <div ref={localRef} className="pointer-events-none absolute inset-0 z-10">
      {pins.map((pin) => {
        const verdict = verdicts[pin.id];
        const hasNatural = Boolean(imageNaturalSize && imageNaturalSize.w > 0 && imageNaturalSize.h > 0);
        const projected = hasNatural
          ? projectCoverPin(pin, boxSize.w, boxSize.h, imageNaturalSize!.w, imageNaturalSize!.h)
          : null;

        const style: React.CSSProperties = projected
          ? {
              left: `${projected.leftPct}%`,
              top: `${projected.topPct}%`,
              transform: projected.flipRight ? 'translate(-100%, -50%)' : 'translate(0, -50%)',
            }
          : (() => {
              const s: React.CSSProperties = {};
              if (pin.bottomPercent !== undefined) s.bottom = `${pin.bottomPercent}%`;
              else s.top = `${pin.topPercent}%`;
              if (pin.rightPercent !== undefined) s.right = `${pin.rightPercent}%`;
              else if (pin.leftPercent !== undefined) s.left = `${pin.leftPercent}%`;
              return s;
            })();

        const flipLeft = projected ? projected.flipRight : compact && pin.id === 2;
        const isRebutted = verdict === 'rebutted';
        const isFixed = verdict === 'fixed';

        return (
          <div
            key={pin.id}
            className={`absolute flex items-center gap-1 transition-opacity ${
              !projected && flipLeft ? 'flex-row-reverse -translate-x-full' : projected && flipLeft ? 'flex-row-reverse' : ''
            } ${isRebutted ? 'opacity-45' : ''}`}
            style={style}
          >
            <span
              className={`${
                compact ? 'w-5 h-5 text-[10px]' : 'w-7 h-7 text-sm'
              } rounded-full ${
                isFixed
                  ? 'bg-emerald-500'
                  : isRebutted
                    ? 'bg-slate-500'
                    : 'bg-gradient-to-br from-orange-400 to-orange-600'
              } text-white font-black flex items-center justify-center shadow-lg border-2 border-white ${
                isRebutted || isFixed ? '' : 'anim-beacon'
              } shrink-0`}
            >
              {isFixed ? '✓' : pin.id}
            </span>
            <span
              className={`${
                compact ? 'px-2 py-0.5 text-[10px]' : 'px-3.5 py-1.5 text-sm'
              } rounded-full bg-slate-900/90 backdrop-blur-md border border-white/30 text-white font-extrabold shadow-xl whitespace-nowrap ${
                isRebutted ? 'line-through decoration-white/70' : ''
              }`}
            >
              {pin.label}
              {isRebutted ? ' · 你判没错' : isFixed ? ' · 已改到' : ''}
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
  /** V3-3 开启学生端可反驳质检线索（「这里没错」推翻提示 + 改稿后「改到了 / 没改到」验收闭环） */
  interactivePins?: boolean;
  hasRevision?: boolean;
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
  interactivePins = false,
  hasRevision = false,
}: CompareCurtainProps) {
  const leftSrc = resolveMediaUrl(leftImage);
  const rightSrc = resolveMediaUrl(rightImage);

  const leftBoxRef = useRef<HTMLDivElement | null>(null);
  const rightBoxRef = useRef<HTMLDivElement | null>(null);
  const [leftNat, setLeftNat] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [rightNat, setRightNat] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [verdicts, setVerdicts] = useState<Record<number, PinVerdict>>({});

  // 切换底图时清空旧判词
  useEffect(() => {
    setVerdicts({});
  }, [leftImage, rightImage]);

  const setPinVerdict = (pinId: number, next: PinVerdict | null) => {
    setVerdicts((prev) => {
      const copy = { ...prev };
      if (next === null) delete copy[pinId];
      else copy[pinId] = next;
      return copy;
    });
  };

  // 幕布模式下检测被幕布裁切遮挡的线索数
  const occludedPinCount =
    layout === 'curtain' && (showPinsOnLeft || showPinsOnRight) && bugPins.length > 0
      ? bugPins.filter((pin) => {
          const uPct =
            pin.u !== undefined
              ? pin.u * 100
              : pin.leftPercent !== undefined
                ? pin.leftPercent
                : pin.rightPercent !== undefined
                  ? 100 - pin.rightPercent
                  : 50;
          return showPinsOnLeft ? uPct > position - 4 : uPct < position + 4;
        }).length
      : 0;

  const showRebutStrip = interactivePins && bugPins.length > 0 && (showPinsOnLeft || showPinsOnRight);

  const renderInteractiveStrip = () => {
    if (!showRebutStrip) return null;
    return (
      <div className="rounded-2xl bg-sky-50/70 border border-sky-200/80 px-3 py-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="font-extrabold text-sky-900 whitespace-nowrap">
          待验证线索（你当裁判）：
        </span>
        {bugPins.map((pin) => {
          const v = verdicts[pin.id];
          return (
            <div
              key={pin.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-sky-200 shadow-2xs"
            >
              <span className="font-bold text-slate-700">
                #{pin.id} {pin.label}
              </span>
              {hasRevision ? (
                <>
                  <button
                    type="button"
                    onClick={() => setPinVerdict(pin.id, v === 'fixed' ? null : 'fixed')}
                    className={`px-1.5 py-0.5 rounded-full font-extrabold transition ${
                      v === 'fixed'
                        ? 'bg-emerald-500 text-white'
                        : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    <Check className="w-2.5 h-2.5 inline -mt-0.5 mr-0.5" />
                    改到了
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinVerdict(pin.id, v === 'unfixed' ? null : 'unfixed')}
                    className={`px-1.5 py-0.5 rounded-full font-extrabold transition ${
                      v === 'unfixed'
                        ? 'bg-amber-500 text-white'
                        : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                    }`}
                  >
                    <X className="w-2.5 h-2.5 inline -mt-0.5 mr-0.5" />
                    没改到
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setPinVerdict(pin.id, v === 'rebutted' ? null : 'rebutted')}
                  className={`px-1.5 py-0.5 rounded-full font-extrabold transition ${
                    v === 'rebutted'
                      ? 'bg-slate-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                  title="觉得这里其实没画错？大胆推翻 AI 提示！"
                >
                  {v === 'rebutted' ? (
                    <>
                      <RotateCcw className="w-2.5 h-2.5 inline -mt-0.5 mr-0.5" />
                      已判没错
                    </>
                  ) : (
                    '这里没错'
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  if (layout === 'side') {
    return (
      <div className="space-y-2.5">
        <div className={compact ? 'grid grid-cols-1 gap-2.5' : 'relative grid grid-cols-1 md:grid-cols-2 gap-3.5'}>
          <div
            ref={leftBoxRef}
            className={`relative aspect-[16/9] ${
              compact ? '' : 'md:max-h-[172px] xl:max-h-[255px] w-full'
            } rounded-[22px] overflow-hidden bg-slate-100 border-[3px] border-sky-200 shadow-[0_8px_20px_rgba(14,165,233,0.12)]`}
          >
            <img
              src={leftSrc}
              alt={leftLabel}
              className="w-full h-full object-cover"
              decoding="async"
              onLoad={(e) => setLeftNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            />
            <BugPinsOverlay
              pins={bugPins}
              visible={showPinsOnLeft}
              compact={!compact}
              imageNaturalSize={leftNat}
              containerRef={leftBoxRef}
              verdicts={verdicts}
            />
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

          <div
            ref={rightBoxRef}
            className={`relative aspect-[16/9] ${
              compact ? '' : 'md:max-h-[172px] xl:max-h-[255px] w-full'
            } rounded-[22px] overflow-hidden bg-slate-100 border-[3px] border-orange-300 shadow-[0_10px_26px_rgba(249,115,22,0.18)]`}
          >
            <img
              src={rightSrc}
              alt={rightLabel}
              className="w-full h-full object-cover"
              decoding="async"
              onLoad={(e) => setRightNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            />
            <BugPinsOverlay
              pins={bugPins}
              visible={showPinsOnRight}
              compact={!compact}
              imageNaturalSize={rightNat}
              containerRef={rightBoxRef}
              verdicts={verdicts}
            />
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

        {renderInteractiveStrip()}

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
    <div className="space-y-2">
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

        {occludedPinCount > 0 && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 px-2.5 py-1 rounded-full bg-amber-950/80 backdrop-blur-xs text-[10px] font-bold text-amber-100 inline-flex items-center gap-1">
            <EyeOff className="w-3 h-3 text-amber-300" />
            <span>有 {occludedPinCount} 处线索被幕布遮住，拉开幕布或切「左右并排」查看</span>
          </div>
        )}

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

      {renderInteractiveStrip()}
    </div>
  );
}
