'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, Sparkles, X } from 'lucide-react';

/**
 * V3-4 20-20-20 非强制护眼微休息提醒卡
 * - 连续前台活跃满 20 分钟后温和弹出，邀请孩子远眺窗外 20 秒
 * - 严格非强制：可随时点「稍后再休息」跳过，绝不强锁或惩罚
 */
export function EyeCareBreakModal({
  open,
  onComplete,
  onSnooze,
}: {
  open: boolean;
  onComplete: () => void;
  onSnooze: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(20);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setSecondsLeft(20);
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSnooze();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onSnooze]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="20-20-20 护眼远眺小憩"
      className="fixed inset-0 z-[85] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onSnooze}
    >
      <div
        className="game-card max-w-md w-full overflow-hidden anim-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-2 bg-gradient-to-r from-emerald-400 via-sky-400 to-amber-400" />
        <div className="p-6 text-center space-y-4">
          <div className="flex justify-end -mt-2 -mr-2">
            <button
              type="button"
              onClick={onSnooze}
              aria-label="关闭护眼提示"
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="w-16 h-16 mx-auto rounded-3xl bg-emerald-50 border-2 border-emerald-200 flex items-center justify-center shadow-sm">
            <Eye className="w-8 h-8 text-emerald-600" />
          </div>
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
              <Sparkles className="w-3 h-3" />
              <span>20-20-20 护眼小憩（已专注创作 20 分钟）</span>
            </span>
            <h3 className="text-lg font-black text-slate-800">
              抬头看看窗外远处，给眼睛充充电吧！
            </h3>
            <p className="text-xs font-medium text-slate-500 leading-relaxed">
              看 6 米以外的绿色或天空 20 秒，回来灵感会更棒哦。这项提醒是非强制的，你可以随时继续创作。
            </p>
          </div>

          <div className="py-2">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-emerald-50 to-sky-50 border-2 border-emerald-300 text-2xl font-black font-mono text-emerald-700">
              {secondsLeft}s
            </div>
          </div>

          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onSnooze}
              className="btn-game btn-game-white px-4 py-2 rounded-2xl text-xs font-bold text-slate-600"
            >
              稍后再休息
            </button>
            <button
              type="button"
              onClick={onComplete}
              className="btn-game btn-game-mint px-5 py-2 rounded-2xl text-xs font-extrabold"
            >
              {secondsLeft === 0 ? '远眺 20 秒完成啦！' : '我看完远方啦'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
