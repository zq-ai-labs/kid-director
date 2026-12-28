'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool, RotateCcw, Trash2 } from 'lucide-react';

interface SketchPadProps {
  saving?: boolean;
  onSaveSketch: (dataUrl: string) => Promise<void> | void;
}

const PEN_COLORS = [
  { id: 'ink', label: '炭黑', hex: '#18181B' },
  { id: 'terracotta', label: '暖陶橙', hex: '#E06D3B' },
  { id: 'crimson', label: '醒狮红', hex: '#DC2626' },
  { id: 'emerald', label: '竹青绿', hex: '#059669' },
  { id: 'cobalt', label: '深圳蓝', hex: '#2563EB' },
] as const;

const PEN_SIZES = [
  { label: '细', value: 3 },
  { label: '中', value: 6 },
  { label: '粗', value: 11 },
] as const;

/**
 * 内置轻量手绘草图涂鸦板：
 * 支持鼠标与平板手指/手写笔直接绘草图，让没有纸笔或摄像头受限时也能完成 Step 1 原创构思
 */
export function SketchPad({ saving = false, onSaveSketch }: SketchPadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);

  const [color, setColor] = useState<string>('#18181B');
  const [brushSize, setBrushSize] = useState<number>(6);
  const [isEraser, setIsEraser] = useState(false);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  const fillWarmPaper = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#FCFBF8';
    ctx.fillRect(0, 0, w, h);
    // 淡淡的点阵引导底纸，方便小朋友构图
    ctx.fillStyle = '#E5E3DC';
    for (let x = 28; x < w; x += 32) {
      for (let y = 28; y < h; y += 32) {
        ctx.beginPath();
        ctx.arc(x, y, 1.1, 0, Math.PI * 2);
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
    historyRef.current = [...historyRef.current.slice(-14), snap];
    setCanUndo(true);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    pushSnapshot();
    const pt = getPoint(e);
    drawingRef.current = true;
    lastPointRef.current = pt;

    ctx.beginPath();
    ctx.fillStyle = isEraser ? '#FCFBF8' : color;
    ctx.arc(pt.x, pt.y, (isEraser ? brushSize * 2 : brushSize) / 2, 0, Math.PI * 2);
    ctx.fill();
    setHasStrokes(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const prev = lastPointRef.current;
    if (!canvas || !ctx || !prev) return;

    const next = getPoint(e);
    ctx.beginPath();
    ctx.strokeStyle = isEraser ? '#FCFBF8' : color;
    ctx.lineWidth = isEraser ? brushSize * 2.2 : brushSize;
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
    const last = historyRef.current.pop()!;
    ctx.putImageData(last, 0, 0);
    setCanUndo(historyRef.current.length > 0);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    pushSnapshot();
    fillWarmPaper(ctx, canvas.width, canvas.height);
    setHasStrokes(false);
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    await onSaveSketch(dataUrl);
  };

  return (
    <div className="flex flex-col h-full gap-3">
      {/* 工具栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[var(--bg)] border border-[var(--border)]">
        <div className="flex items-center gap-1.5">
          {PEN_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setColor(c.hex);
                setIsEraser(false);
              }}
              title={c.label}
              className={`w-6 h-6 rounded-full border-2 transition flex items-center justify-center ${
                !isEraser && color === c.hex
                  ? 'border-[#E06D3B] scale-110 shadow-sm'
                  : 'border-white hover:scale-105'
              }`}
              style={{ backgroundColor: c.hex }}
            />
          ))}
          <span className="h-4 w-px bg-[var(--border)] mx-1" />
          {PEN_SIZES.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => {
                setBrushSize(s.value);
                setIsEraser(false);
              }}
              className={`px-2 py-0.5 rounded-lg text-[11px] font-medium transition ${
                !isEraser && brushSize === s.value
                  ? 'bg-[#18181B] text-white'
                  : 'bg-white border border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsEraser((v) => !v)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition ${
              isEraser
                ? 'bg-[#E06D3B] text-white'
                : 'bg-white border border-[var(--border)] text-[var(--ink)] hover:border-zinc-400'
            }`}
          >
            {isEraser ? <PenTool className="w-3.5 h-3.5" /> : <Eraser className="w-3.5 h-3.5" />}
            <span>{isEraser ? '切回画笔' : '橡皮擦'}</span>
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={handleUndo}
            className="p-1.5 rounded-lg bg-white border border-[var(--border)] text-[var(--ink)] disabled:opacity-40 hover:border-zinc-400 transition"
            title="撤销一笔"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="p-1.5 rounded-lg bg-white border border-[var(--border)] text-[var(--ink)] hover:border-rose-300 hover:text-rose-600 transition"
            title="清空画纸"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 手绘画纸区 */}
      <div className="relative flex-1 min-h-[290px] rounded-2xl overflow-hidden border border-[var(--border)] bg-[#FCFBF8]">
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
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="px-3.5 py-1.5 rounded-full bg-white/85 border border-[var(--border)] text-xs text-[var(--muted)]">
              直接用手指、手写笔或鼠标在这里画出你的原始草图
            </span>
          </div>
        )}
      </div>

      {/* 底部保存栏 */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[var(--muted)]">保存后将同步作为你的草图基准，用于对比抓出 AI 破绽</span>
        <button
          type="button"
          disabled={saving || !hasStrokes}
          onClick={handleSave}
          className="px-4 py-2 rounded-xl bg-[#E06D3B] hover:bg-[#cf5e2e] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 shadow-sm transition shrink-0"
        >
          <Check className="w-3.5 h-3.5" />
          <span>{saving ? '保存草图中...' : '保存为我的手绘草图'}</span>
        </button>
      </div>
    </div>
  );
}
