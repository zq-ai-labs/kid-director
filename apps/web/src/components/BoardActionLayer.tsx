'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { RotateCcw } from 'lucide-react';
import type { BoardActionCue } from '@kid-director/shared';

interface MeasuredCue {
  cue: BoardActionCue;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * V3-3 纯 SVG 轻矢量跨区高亮与板书层（<15KB）
 * - pointer-events: none 严禁抢焦点，位于 GuideOverlay 下层
 * - 280ms 暖黄荧光底纹 + 轻矢量指引光标，右下角提供零网络「重看本步板书」（data-rt-voice-control="true"）
 * - 监听 ResizeObserver / visualViewport / prefers-reduced-motion，390px 窄屏或软键盘弹起自动降级为原位静态描边
 */
export function BoardActionLayer({
  cues,
  containerRef,
  disabled = false,
}: {
  cues?: BoardActionCue[];
  containerRef: RefObject<HTMLDivElement | null>;
  disabled?: boolean;
}) {
  const [measured, setMeasured] = useState<MeasuredCue[]>([]);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [reducedMode, setReducedMode] = useState(false);
  const [replayEpoch, setReplayEpoch] = useState(0);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const safeCues = disabled || !cues ? [] : cues.slice(0, 5);
  const cueSignature = safeCues.map((c) => `${c.id}:${c.targetSelector}:${c.kind}`).join('|');

  // 检测窄屏、软键盘 visualViewport 缩小或系统减弱动态效果 -> 静态原位降级
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const check = () => {
      const narrow = window.innerWidth <= 480;
      const vv = window.visualViewport;
      const keyboardOpen = vv ? vv.height < window.innerHeight * 0.78 : false;
      setReducedMode(Boolean(mq?.matches) || narrow || keyboardOpen);
    };
    check();
    window.addEventListener('resize', check);
    window.visualViewport?.addEventListener('resize', check);
    mq?.addEventListener?.('change', check);
    return () => {
      window.removeEventListener('resize', check);
      window.visualViewport?.removeEventListener('resize', check);
      mq?.removeEventListener?.('change', check);
    };
  }, []);

  // 测量容器内 [data-cue-span] 相对坐标
  useEffect(() => {
    const container = containerRef.current;
    if (!container || safeCues.length === 0) {
      setMeasured([]);
      return;
    }

    const measure = () => {
      const hostRect = container.getBoundingClientRect();
      if (hostRect.width <= 0 || hostRect.height <= 0) {
        setMeasured([]);
        return;
      }
      setStageSize({ w: hostRect.width, h: hostRect.height });
      const next: MeasuredCue[] = [];
      for (const cue of safeCues) {
        const el = container.querySelector(cue.targetSelector);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        next.push({
          cue,
          x: r.left - hostRect.left,
          y: r.top - hostRect.top,
          w: r.width,
          h: r.height,
        });
      }
      setMeasured(next);
    };

    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(container);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cueSignature, containerRef, replayEpoch]);

  // 280ms 逐项温润点亮回放（零网络，静态降级时直接全亮原位描边）
  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (measured.length === 0) {
      setActiveIndex(-1);
      return;
    }
    if (reducedMode) {
      setActiveIndex(measured.length - 1);
      return;
    }

    let stepIdx = 0;
    setActiveIndex(0);
    timerRef.current = setInterval(() => {
      stepIdx += 1;
      if (stepIdx >= measured.length) {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = null;
        return;
      }
      setActiveIndex(stepIdx);
    }, 280);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [measured.length, cueSignature, replayEpoch, reducedMode]);

  if (measured.length === 0 || stageSize.w <= 0 || stageSize.h <= 0) {
    return null;
  }

  const activePointer =
    !reducedMode && activeIndex >= 0 ? measured[Math.min(activeIndex, measured.length - 1)] : null;

  return (
    <>
      <svg
        aria-hidden="true"
        width={stageSize.w}
        height={stageSize.h}
        viewBox={`0 0 ${stageSize.w} ${stageSize.h}`}
        className="pointer-events-none absolute inset-0 z-20 overflow-visible"
      >
        {measured.map((item, idx) => {
          const revealed = reducedMode || idx <= activeIndex;
          if (!revealed) return null;
          const pad = 3;
          const rx = Math.max(1, item.x - pad);
          const ry = Math.max(1, item.y - pad);
          const rw = item.w + pad * 2;
          const rh = item.h + pad * 2;

          return (
            <g
              key={`${item.cue.id}-${replayEpoch}`}
              style={{
                transition: reducedMode ? 'none' : 'opacity 280ms ease-out',
                opacity: 1,
              }}
            >
              <rect
                x={rx}
                y={ry}
                width={rw}
                height={rh}
                rx={10}
                fill={item.cue.kind === 'highlight' ? 'rgba(254, 240, 138, 0.28)' : 'rgba(253, 224, 71, 0.14)'}
                stroke={item.cue.kind === 'circle' ? '#10B981' : '#F59E0B'}
                strokeWidth={2}
                strokeDasharray={item.cue.kind === 'pointer' && !reducedMode ? '5 4' : undefined}
              />
            </g>
          );
        })}

        {/* 轻矢量指引光标（仅大屏且非减弱动效下显示） */}
        {activePointer && (
          <g
            style={{
              transform: `translate(${Math.round(activePointer.x + activePointer.w - 6)}px, ${Math.round(
                activePointer.y + activePointer.h - 4
              )}px)`,
              transition: 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <path
              d="M0 0 L13 6 L7 8 L5 14 Z"
              fill="#E06D3B"
              stroke="#FFFFFF"
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
          </g>
        )}
      </svg>

      {/* 零网络本地「重看本步板书」按钮（显式标 data-rt-voice-control="true" 防误触发 HandOff） */}
      <div className="flex justify-end mt-1.5 relative z-30">
        <button
          type="button"
          data-rt-voice-control="true"
          onClick={() => setReplayEpoch((v) => v + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 border border-amber-200 hover:border-orange-300 text-[11px] font-bold text-amber-800 shadow-xs transition"
          title="原地重放本步板书高亮（不消耗网络与额度）"
        >
          <RotateCcw className="w-3 h-3 text-[#E06D3B]" />
          <span>重看本步板书</span>
        </button>
      </div>
    </>
  );
}
