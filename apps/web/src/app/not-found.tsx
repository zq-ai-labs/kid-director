import Link from 'next/link';
import { ArrowLeft, Compass, Home, Sparkles } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen game-world-studio flex items-center justify-center p-6 text-slate-800">
      <div className="game-card max-w-md w-full p-7 sm:p-8 text-center space-y-5 bg-gradient-to-b from-amber-50/85 via-white to-sky-50/85">
        <div className="w-24 h-24 mx-auto rounded-[28px] overflow-hidden border-4 border-white shadow-[0_14px_28px_rgba(30,58,108,0.16)] bg-sky-50 anim-float-slow">
          <img
            src="/mascots/director-listening.jpg"
            alt="闪电猫迷路啦"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100 text-orange-700 text-xs font-black font-mono">
            <Compass className="w-3.5 h-3.5" />
            404 · 神秘星云
          </span>
          <h1 className="text-2xl font-black tracking-tight text-slate-800">
            哎呀，闪电猫没找到这扇传送门！
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 leading-relaxed text-balance">
            可能是链接少打了一个字母，或者这间临时创作教室已经圆满结课啦。选下面任意一扇大门立刻出发吧！
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <Link
            href="/"
            className="btn-game btn-game-orange h-11 px-4 rounded-2xl text-xs font-black inline-flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>回片场大厅</span>
          </Link>
          <Link
            href="/home"
            className="btn-game btn-game-white h-11 px-4 rounded-2xl text-xs font-extrabold text-sky-700 inline-flex items-center justify-center gap-1.5"
          >
            <Home className="w-3.5 h-3.5" />
            <span>去居家冒险岛</span>
          </Link>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <Link
            href="/s/8429"
            className="inline-flex items-center gap-1 text-xs font-extrabold text-orange-600 hover:underline"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>直接体验 8429 示范创作教室 →</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
