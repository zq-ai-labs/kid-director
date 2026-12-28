'use client';

import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';

export interface ActiveGuideHighlight {
  operationId: string;
  anchor: string;
  parentAnchor?: string;
  hint: string;
  verify: string;
  scope: string;
  generation: number;
}

interface HighlightBox {
  top: number;
  left: number;
  width: number;
  height: number;
  usingParent: boolean;
}

/**
 * Guide-Only 无焦点高亮引导光圈（V2 第 3.3 节）
 * - pointer-events: none 绝不抢焦点、不阻挡孩子真实点击
 * - 优先定位 data-rt-anchor="<anchor>"，若目标未展开/被遮挡则自动退回 parentAnchor 引导用户手动展开
 * - 仅由宿主业务后置条件达成后清除，不以原始 click 误核销
 */
export function GuideOverlay({
  highlight,
  onDismiss,
}: {
  highlight: ActiveGuideHighlight | null;
  onDismiss?: () => void;
}) {
  const [box, setBox] = useState<HighlightBox | null>(null);

  useEffect(() => {
    if (!highlight || typeof document === 'undefined') {
      setBox(null);
      return;
    }

    let rafId = 0;
    const measure = () => {
      const direct = document.querySelector(`[data-rt-anchor="${highlight.anchor}"]`);
      const fallback = highlight.parentAnchor
        ? document.querySelector(`[data-rt-anchor="${highlight.parentAnchor}"]`)
        : null;

      let target: Element | null = direct;
      let usingParent = false;

      if (!target || target.getBoundingClientRect().width === 0) {
        target = fallback;
        usingParent = Boolean(fallback);
      }

      if (!target) {
        setBox(null);
        return;
      }

      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        setBox(null);
        return;
      }

      setBox({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        usingParent,
      });
    };

    const schedule = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    const interval = window.setInterval(measure, 400);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      window.clearInterval(interval);
    };
  }, [highlight]);

  if (!highlight || !box) return null;

  const tooltipTop = box.top > 64 ? box.top - 48 : box.top + box.height + 10;
  const tooltipLeft = Math.max(12, Math.min(window.innerWidth - 290, box.left));

  return (
    <div className="fixed inset-0 z-[70] pointer-events-none" aria-hidden="true">
      {/* 无焦点暖陶橙引导光圈 */}
      <div
        className="fixed rounded-2xl border-2 border-[#E06D3B] shadow-[0_0_0_6px_rgba(224,109,59,0.20)] transition-all duration-200 animate-pulse"
        style={{
          top: Math.max(4, box.top - 5),
          left: Math.max(4, box.left - 5),
          width: box.width + 10,
          height: box.height + 10,
        }}
      />

      {/* 操作引导气泡（仅关闭按钮可点） */}
      <div
        data-rt-voice-control="true"
        className="fixed pointer-events-auto max-w-[280px] rounded-2xl bg-[#18181B] text-white px-3.5 py-2.5 shadow-xl border border-white/15 flex items-start gap-2 text-xs"
        style={{ top: tooltipTop, left: tooltipLeft }}
      >
        <Sparkles className="w-3.5 h-3.5 text-[#E06D3B] shrink-0 mt-0.5" />
        <div className="flex-1 leading-relaxed">
          <div className="font-medium text-[#F4B495] text-[10px] uppercase tracking-wider">
            Guide-Only · 仅高亮引导（你来亲手点）
          </div>
          <div className="mt-0.5">
            {box.usingParent ? `请先展开该区域，再${highlight.hint}` : highlight.hint}
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="关闭引导光圈"
            className="text-white/60 hover:text-white p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
