'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool, RotateCcw, RotateCw, Trash2 } from 'lucide-react';

interface SketchPadProps {
  saving?: boolean;
  onSaveSketch: (dataUrl: string) => Promise<void> | void;
}

const PEN_COLORS = [
  { id: 'ink', label: '炭黑', hex: '#1E293B' },
  { id: 'terracotta', label: '暖陶橙', hex: '#F97316' },
  { id: 'crimson', label: '醒狮红', hex: '#EF4444' },
  { id: 'sunflower', label: '太阳黄', hex: '#F59E0B' },
  { id: 'emerald', label: '竹青绿', hex: '#10B981' },
  { id: 'cobalt', label: '深圳蓝', hex: '#2563EB' },
  { id: 'violet', label: '魔法紫', hex: '#8B5CF6' },
] as const;

const PEN_SIZES = [
  { label: '细笔', value: 3, dotClass: 'w-2 h-2' },
  { label: '中笔', value: 6, dotClass: 'w-3 h-3' },
  { label: '粗笔', value: 12, dotClass: 'w-4 h-4' },
] as const;

/**
 * 绘本轻游戏化儿童手绘涂鸦板（Game-Craft）：
 * - 7 色蜡笔调色盘 + 渐进圆点笔触 + 撤销/重做 + 两步防误触清空 + 绘本边角构图框
 */
export function SketchPad({ saving = false, onSaveSketch }: SketchPadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const redoRef = useRef<ImageData[]>([]);

  const [color, setColor] = useState<string>('#1E293B');
  const [brushSize, setBrushSize] = useState<number>(6);
  const [isEraser, setIsEraser] = useState(false);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const fillWarmPaper = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#FFFDF9';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#E2E8F0';
    for (let x = 32; x < w; x += 36) {
      for (let y = 32; y < h; y += 36) {
        ctx.beginPath();
        ctx.arc(x, y, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    fillWarmPaper(ctx, canvas.width, canvas.height);
  }, []);

  useEffect(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), 3000);
    return () => clearTimeout(t);
  }, [confirmClear]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const pushSnapshot = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    historyRef.current = [...historyRef.current.slice(-19), snap];
    redoRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    setConfirmClear(false);
    pushSnapshot();
    const pt = getPoint(e);
    drawingRef.current = true;
    lastPointRef.current = pt;

    ctx.beginPath();
    ctx.fillStyle = isEraser ? '#FFFDF9' : color;
    ctx.arc(pt.x, pt.y, (isEraser ? brushSize * 2.2 : brushSize) / 2, 0, Math.PI * 2);
    ctx.fill();
    setHasStrokes(true);
    setSavedOnce(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const prev = lastPointRef.current;
    if (!canvas || !ctx || !prev) return;

    const next = getPoint(e);
    ctx.beginPath();
    ctx.strokeStyle = isEraser ? '#FFFDF9' : color;
    ctx.lineWidth = isEraser ? brushSize * 2.4 : brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    lastPointRef.current = next;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || historyRef.current.length === 0) return;
    const currentSnap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    redoRef.current = [...redoRef.current.slice(-19), currentSnap];
    const last = historyRef.current.pop()!;
    ctx.putImageData(last, 0, 0);
    setCanUndo(historyRef.current.length > 0);
    setCanRedo(true);
  };

  const handleRedo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || redoRef.current.length === 0) return;
    const currentSnap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    historyRef.current = [...historyRef.current.slice(-19), currentSnap];
    const next = redoRef.current.pop()!;
    ctx.putImageData(next, 0, 0);
    setCanUndo(true);
    setCanRedo(redoRef.current.length > 0);
  };

  const handleClear = () => {
    if (!hasStrokes) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    pushSnapshot();
    fillWarmPaper(ctx, canvas.width, canvas.height);
    setHasStrokes(false);
    setSavedOnce(false);
    setConfirmClear(false);
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    await onSaveSketch(dataUrl);
    setSavedOnce(true);
  };

  return (
    <div className="flex flex-col h-full gap-2.5">
      {/* 童趣蜡笔与笔触工具栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-2xl bg-sky-50/85 border-2 border-sky-100">
        <div className="flex items-center gap-1.5 flex-wrap">
          {PEN_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setColor(c.hex);
                setIsEraser(false);
              }}
              aria-label={c.label}
              title={c.label}
              className={`w-7 h-7 rounded-full border-2 transition flex items-center justify-center ${
                !isEraser && color === c.hex
                  ? 'border-orange-500 scale-110 ring-2 ring-orange-200 shadow-sm'
                  : 'border-white hover:scale-105 shadow-xs'
              }`}
              style={{ backgroundColor: c.hex }}
            />
          ))}

          <span className="h-5 w-px bg-sky-200 mx-1" />

          <div className="flex items-center gap-1">
            {PEN_SIZES.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => {
                  setBrushSize(s.value);
                  setIsEraser(false);
                }}
                aria-label={s.label}
                title={s.label}
                className={`w-8 h-8 rounded-xl border-2 flex items-center justify-center transition ${
                  !isEraser && brushSize === s.value
                    ? 'bg-orange-500 border-orange-600 text-white shadow-[0_2px_0_#c2410c]'
                    : 'bg-white border-sky-200 text-slate-600 hover:border-sky-400'
                }`}
              >
                <span
                  className={`${s.dotClass} rounded-full`}
                  style={{ backgroundColor: !isEraser && brushSize === s.value ? '#FFFFFF' : color }}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsEraser((v) => !v)}
            className={`btn-game px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 ${
              isEraser ? 'btn-game-orange' : 'btn-game-white'
            }`}
          >
            {isEraser ? <PenTool className="w-3.5 h-3.5" /> : <Eraser className="w-3.5 h-3.5 text-sky-600" />}
            <span>{isEraser ? '切回画笔' : '橡皮擦'}</span>
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={handleUndo}
            className="w-8 h-8 rounded-xl bg-white border-2 border-sky-200 text-slate-700 disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-400 hover:border-sky-400 flex items-center justify-center transition"
            title="撤销一笔"
            aria-label="撤销一笔"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={handleRedo}
            className="w-8 h-8 rounded-xl bg-white border-2 border-sky-200 text-slate-700 disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-400 hover:border-sky-400 flex items-center justify-center transition"
            title="重做一笔"
            aria-label="重做一笔"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!hasStrokes}
            onClick={handleClear}
            className={`h-8 px-2.5 rounded-xl border-2 text-xs font-extrabold inline-flex items-center gap-1 disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-400 transition ${
              confirmClear
                ? 'bg-rose-500 border-rose-600 text-white'
                : 'bg-white border-sky-200 text-slate-600 hover:border-rose-300 hover:text-rose-600'
            }`}
            title={confirmClear ? '再点一次确认清空画纸' : '清空画纸'}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {confirmClear && <span>点此确认清空</span>}
          </button>
        </div>
      </div>

      {/* 手绘画纸区（带温柔绘本四角取景线） */}
      <div className="relative flex-1 min-h-[290px] rounded-3xl overflow-hidden border-2 border-sky-200 bg-[#FFFDF9] shadow-inner">
        <span className="pointer-events-none absolute top-3 left-3 w-4 h-4 border-t-2 border-l-2 border-amber-300/80 rounded-tl-md" />
        <span className="pointer-events-none absolute top-3 right-3 w-4 h-4 border-t-2 border-r-2 border-amber-300/80 rounded-tr-md" />
        <span className="pointer-events-none absolute bottom-3 left-3 w-4 h-4 border-b-2 border-l-2 border-amber-300/80 rounded-bl-md" />
        <span className="pointer-events-none absolute bottom-3 right-3 w-4 h-4 border-b-2 border-r-2 border-amber-300/80 rounded-br-md" />
        <canvas
          ref={canvasRef}
          width={960}
          height={540}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full object-contain touch-none cursor-crosshair block"
        />
        {!hasStrokes && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <span className="px-4 py-2 rounded-full bg-white/90 border-2 border-sky-100 text-xs font-bold text-slate-500 shadow-xs">
              用手指、手写笔或鼠标，在这里画出你的原始脑洞草图吧！
            </span>
          </div>
        )}
      </div>

      {/* 底部保存栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-500">
          {savedOnce ? '草图已保存！快点左侧去第 2 关喊创意吧' : '画完记得点右侧保存，AI 会对照你的草图来变魔术'}
        </span>
        <button
          type="button"
          disabled={saving || !hasStrokes}
          onClick={handleSave}
          className={`px-5 py-2.5 rounded-2xl text-xs font-black inline-flex items-center gap-1.5 shrink-0 transition ${
            !hasStrokes
              ? 'bg-slate-200 border-2 border-slate-300 text-slate-600 cursor-not-allowed'
              : savedOnce
                ? 'btn-game btn-game-mint'
                : 'btn-game btn-game-orange'
          }`}
        >
          {hasStrokes ? (
            <Check className="w-4 h-4 stroke-[2.5]" />
          ) : (
            <PenTool className="w-3.5 h-3.5" />
          )}
          <span>
            {saving
              ? '保存草图中...'
              : !hasStrokes
                ? '先在上面画几笔再保存'
                : savedOnce
                  ? '已保存草图 · 再更新'
                  : '保存为我的手绘草图'}
          </span>
        </button>
      </div>
    </div>
  );
}
