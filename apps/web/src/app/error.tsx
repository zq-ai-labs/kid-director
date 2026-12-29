'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Home, RefreshCw, Sparkles } from 'lucide-react';

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // 仅在开发控制台记录，不向儿童暴露堆栈源码
    console.error('[KidDirector ErrorBoundary]', error?.message);
  }, [error]);

  return (
    <div className="min-h-screen game-world-studio flex items-center justify-center p-6 text-slate-800">
      <div className="game-card max-w-md w-full p-7 sm:p-8 text-center space-y-5 bg-gradient-to-b from-amber-50/85 via-white to-sky-50/85">
        <div className="w-24 h-24 mx-auto rounded-[28px] overflow-hidden border-4 border-white shadow-[0_14px_28px_rgba(30,58,108,0.16)] bg-sky-50">
          <img
            src="/mascots/director-hero.jpg"
            alt="闪电猫重启魔法台"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-black">
            <Sparkles className="w-3.5 h-3.5 text-orange-500" />
            魔法台短暂开了个小差
          </span>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-800">
            别担心，你的作品都安全保存着！
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 leading-relaxed">
            刚才网络或画面稍微卡了一下，点一下「重新点亮画面」就能马上接着玩啦。
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="btn-game btn-game-orange h-11 px-4 rounded-2xl text-xs font-black inline-flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>重新点亮画面</span>
          </button>
          <Link
            href="/"
            className="btn-game btn-game-white h-11 px-4 rounded-2xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
          >
            <Home className="w-3.5 h-3.5 text-sky-600" />
            <span>返回片场大门</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
