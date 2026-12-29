'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, ShieldCheck, Sparkles, Star, Tablet, Wand2 } from 'lucide-react';
import { ToastBanner, useToast } from '@/components/Toast';

/**
 * 根路径游戏化冒险大门：
 * 保留纯净学生端 4 位教室码匿名入座边界（不混排后台/教师入口），
 * 升级为绘本光感天空背景 + 3D 闪电猫小导演迎宾 + 果冻立体输入按钮。
 */
export default function StudentQuickJoinPage() {
  const router = useRouter();
  const { message, showToast } = useToast();
  const [joinCode, setJoinCode] = useState('8429');

  const handleJoinClass = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim();
    if (!cleaned) {
      showToast('请输入 4 位教室码');
      return;
    }
    router.push(`/s/${encodeURIComponent(cleaned)}`);
  };

  return (
    <main className="min-h-screen game-world-studio text-slate-800 flex flex-col items-center justify-center px-4 py-10 relative overflow-hidden">
      {/* 柔和云朵光球装饰 */}
      <div className="pointer-events-none absolute top-12 left-10 w-48 h-48 rounded-full bg-sky-300/20 blur-3xl" />
      <div className="pointer-events-none absolute bottom-12 right-10 w-56 h-56 rounded-full bg-orange-300/20 blur-3xl" />

      <div className="relative w-full max-w-md game-card p-7 sm:p-8 space-y-6">
        {/* 顶部 3D 闪电猫迎宾舞台 */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="relative">
            <div className="w-28 h-28 rounded-[28px] overflow-hidden border-[3px] border-white shadow-[0_14px_28px_rgba(30,58,108,0.16)] bg-sky-50 anim-float-slow">
              <img
                src="/mascots/director-hero.jpg"
                alt="闪电猫小导演"
                className="w-full h-full object-cover"
              />
            </div>
            <span className="absolute -top-2 -right-3 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 text-white text-[10px] font-black shadow-md flex items-center gap-0.5 border border-white">
              <Star className="w-2.5 h-2.5 fill-current" />
              <span>小导演报到</span>
            </span>
          </div>

          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-xs font-extrabold text-sky-700">
              <Sparkles className="w-3.5 h-3.5 text-orange-500" />
              <span>KidDirector · 少儿 AI 创造力俱乐部</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-slate-800 pt-1">
              输入黑板上的 4 位教室码
            </h1>
            <p className="text-xs font-medium text-slate-500 leading-relaxed max-w-xs mx-auto">
              无需注册账号，不拍小朋友人脸！双人接力当导演、给 AI 挑刺把关，还能逛全班画廊向小伙伴提问。
            </p>
          </div>
        </div>

        <form onSubmit={handleJoinClass} className="space-y-4">
          <div className="rounded-[22px] bg-sky-50/75 border-2 border-sky-200 p-2 shadow-[inset_0_2px_6px_rgba(14,165,233,0.08)]">
            <input
              type="text"
              maxLength={6}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="例如 8429"
              className="w-full h-14 px-4 rounded-2xl bg-white border-2 border-transparent focus:border-orange-400 font-mono text-3xl font-black tracking-[0.28em] text-center text-slate-800 focus:outline-none shadow-xs transition"
            />
          </div>
          <button
            type="submit"
            className="btn-game btn-game-orange w-full h-13 rounded-2xl text-base font-extrabold inline-flex items-center justify-center gap-2"
          >
            <Wand2 className="w-4 h-4" />
            <span>开启小导演创作冒险</span>
            <ArrowRight className="w-4 h-4 stroke-[2.5]" />
          </button>
        </form>

        {/* 三大核心乐趣标签 */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          {[
            { label: '01 双人接力创作', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
            { label: '02 质检官抓破绽', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
            { label: '03 逛展提问合展', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
          ].map((tag) => (
            <div
              key={tag.label}
              className={`py-1.5 px-2 rounded-xl border text-center text-[11px] font-bold ${tag.cls}`}
            >
              {tag.label}
            </div>
          ))}
        </div>

        <div className="pt-3 border-t-2 border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            儿童安全护栏与端口隔离生效中
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 font-mono font-bold">
            <Tablet className="w-3 h-3" />
            演示码 8429
          </span>
        </div>
      </div>

      <ToastBanner message={message} />
    </main>
  );
}
