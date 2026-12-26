'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, ShieldCheck, Sparkles, Tablet } from 'lucide-react';
import { ToastBanner, useToast } from '@/components/Toast';

/**
 * 根路径极简入口：
 * 仅提供学生平板 4 位教室码入座，绝不混排教师中控台、教室大屏或系统管理台入口。
 * 管理台 / 中控台 / 大屏 / 家长端 / 居家端均通过各自独立端口或独立入口路径访问。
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
    <main className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-8 shadow-[0_12px_36px_rgb(0,0,0,0.05)] space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#E06D3B] text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">KidDirector · 小导演教室</h1>
            <p className="text-xs text-[var(--muted)]">少儿 AI 创造力互动创作平台</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E06D3B]">
            <Tablet className="w-3.5 h-3.5" />
            <span>学生平板匿名入座</span>
          </div>
          <h2 className="text-xl font-semibold tracking-tight">输入黑板上的 4 位教室码</h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            无需注册账号，不采集真实姓名与正脸照片，输入教室码即可开启今日小导演创作任务。
          </p>
        </div>

        <form onSubmit={handleJoinClass} className="space-y-3">
          <input
            type="text"
            maxLength={6}
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="例如 8429"
            className="w-full h-14 px-4 rounded-2xl bg-[var(--bg)] border border-[var(--border)] font-mono text-2xl font-semibold tracking-[0.25em] text-center focus:outline-none focus:border-[#E06D3B]"
          />
          <button
            type="submit"
            className="w-full h-12 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-sm font-medium shadow-sm transition inline-flex items-center justify-center gap-2"
          >
            <span>进入学生创作端</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between text-[11px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            儿童安全护栏与端口隔离生效中
          </span>
          <span>演示码 8429</span>
        </div>
      </div>

      <p className="mt-6 text-[11px] text-[var(--muted)] text-center">
        管理台、教师中控台、教室大屏、家长档案与居家伴学端已独立拆分为专属地址与端口，互不混用。
      </p>

      <ToastBanner message={message} />
    </main>
  );
}
