'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Compass,
  Home,
  Monitor,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Tablet,
  Users,
  Wand2,
} from 'lucide-react';
import { FeatureWorldHub } from '@/components/FeatureWorldHub';
import { ToastBanner, useToast } from '@/components/Toast';

const PORTAL_SHORTCUTS = [
  {
    href: '/home',
    title: '闪电猫居家冒险岛',
    desc: '1 对 1 语音伴学 · 创意魔法台 & 费曼小老师',
    badge: '居家伴学',
    icon: Home,
    tone: 'from-sky-50 to-indigo-50 border-sky-200 text-sky-700',
    iconBg: 'bg-sky-500 text-white',
  },
  {
    href: '/p/SZ-028',
    title: '家长成长画册',
    desc: '看孩子怎样抓住 AI 破绽 · 回家提问指南',
    badge: '成长档案',
    icon: BookOpen,
    tone: 'from-amber-50 to-orange-50 border-amber-200 text-amber-800',
    iconBg: 'bg-orange-500 text-white',
  },
  {
    href: '/t/sess_demo',
    title: '教师指挥中控台',
    desc: '控场审核 · A/B 搭档接力 · 课堂简报',
    badge: '助教/老师',
    icon: Users,
    tone: 'from-emerald-50 to-teal-50 border-emerald-200 text-emerald-700',
    iconBg: 'bg-emerald-500 text-white',
  },
  {
    href: '/screen/sess_demo',
    title: '星光教室大屏',
    desc: '全班作品墙 · 发布会展演 · 同伴好奇气泡',
    badge: '投屏展示',
    icon: Monitor,
    tone: 'from-violet-50 to-sky-50 border-violet-200 text-violet-700',
    iconBg: 'bg-indigo-500 text-white',
  },
];

/**
 * 根路径「魔法片场报到门 + 冒险生态世界」：
 * - 首屏黄金 C 位专注「4 位教室码拟物积木输入」与 3D 闪电猫迎宾舞台，绝不干扰线下平板快速入座
 * - 主站入口下自然延展「已解锁 4 大场景直达桥」与「6 大未来锁定预告世界」；独立学生端口 (:3101) 自动隐藏非学生端入口
 */
export default function StudentQuickJoinPage() {
  const router = useRouter();
  const { message, showToast } = useToast();
  const [digits, setDigits] = useState<string[]>(['8', '4', '2', '9']);
  const [isIsolatedStudentPort, setIsIsolatedStudentPort] = useState(false);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.port === '3101') {
      setIsIsolatedStudentPort(true);
    }
  }, []);

  const joinCode = digits.join('');

  const handleDigitChange = (idx: number, raw: string) => {
    const cleaned = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[idx] = '';
        return next;
      });
      return;
    }
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, 4).split('');
      setDigits((prev) => {
        const next = [...prev];
        chars.forEach((c, offset) => {
          if (idx + offset < 4) next[idx + offset] = c;
        });
        return next;
      });
      const focusIdx = Math.min(3, idx + chars.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }
    setDigits((prev) => {
      const next = [...prev];
      next[idx] = cleaned;
      return next;
    });
    if (idx < 3) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 3) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleJoinClass = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim();
    if (cleaned.length < 4) {
      showToast('请填满黑板上的 4 位教室码哦');
      const firstEmpty = digits.findIndex((d) => !d);
      if (firstEmpty >= 0) inputRefs.current[firstEmpty]?.focus();
      return;
    }
    router.push(`/s/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="min-h-screen game-world-studio text-slate-800 relative overflow-x-hidden">
      {/* 柔和云朵光球装饰 */}
      <div className="pointer-events-none fixed top-10 left-8 w-64 h-64 rounded-full bg-sky-300/20 blur-3xl" />
      <div className="pointer-events-none fixed bottom-16 right-8 w-72 h-72 rounded-full bg-orange-300/20 blur-3xl" />

      {/* 极简轻浮顶部品牌条 */}
      <header className="sticky top-0 z-30 min-h-14 py-2 bg-white/80 backdrop-blur-xl border-b border-white/80 shadow-[0_4px_18px_rgba(30,58,108,0.05)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white flex items-center justify-center shadow-[0_3px_0_#c2410c] shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="leading-tight min-w-0">
              <div className="text-sm font-black tracking-tight text-slate-800 truncate">
                <span>KidDirector</span>
                <span className="hidden sm:inline"> · 少儿 AI 创造力俱乐部</span>
              </div>
              <div className="text-[11px] font-bold text-slate-400 truncate">
                <span className="sm:hidden">少儿 AI 创造力俱乐部</span>
                <span className="hidden sm:inline">让孩子成为 AI 的小导演，而不是答案搬运工</span>
              </div>
            </div>
          </div>

          {!isIsolatedStudentPort && (
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/home"
                className="btn-game btn-game-cream h-9 px-3.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Home className="w-3.5 h-3.5 text-orange-600" />
                <span className="hidden sm:inline">居家冒险岛</span>
              </Link>
              <Link
                href="/admin"
                className="btn-game btn-game-white h-9 px-3 rounded-full text-xs font-bold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
              >
                <Settings className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">管理台</span>
              </Link>
            </div>
          )}
        </div>
      </header>

      <main className="relative max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-9 space-y-5 sm:space-y-8 game-scene-enter">
        {/* 首屏黄金 C 位：魔法片场报到门（双栏平衡画幅，手机首屏紧致留出下方世界入口引导） */}
        <section className="game-card p-4 sm:p-8 lg:p-9 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-7 lg:gap-8 items-center">
          {/* 左：3D 闪电猫迎宾主视觉 + 对话气泡 */}
          <div className="lg:col-span-6 flex flex-col items-center lg:items-start text-center lg:text-left space-y-3.5 sm:space-y-5">
            <div className="flex flex-col sm:flex-row items-center gap-3.5 sm:gap-5">
              <div className="relative shrink-0">
                <div className="w-24 h-24 sm:w-36 sm:h-36 rounded-[26px] sm:rounded-[32px] overflow-hidden border-4 border-white shadow-[0_18px_36px_rgba(30,58,108,0.18)] bg-sky-50 anim-float-slow">
                  <img
                    src="/mascots/director-hero.jpg"
                    alt="闪电猫小导演"
                    className="w-full h-full object-cover"
                  />
                </div>
                <span className="absolute -top-2 -right-2 sm:-top-2.5 sm:-right-2.5 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 text-white text-[10px] sm:text-[11px] font-black shadow-md flex items-center gap-1 border-2 border-white">
                  <Star className="w-3 h-3 fill-current" />
                  <span>闪电猫报到官</span>
                </span>
              </div>

              <div className="space-y-2 sm:space-y-2.5 max-w-sm">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-xs font-extrabold text-sky-700">
                  <Compass className="w-3.5 h-3.5 text-orange-500" />
                  <span>线下创意教室 · 零账号匿名入座</span>
                </div>
                <h1 className="text-xl sm:text-[26px] xl:text-3xl font-black tracking-tight text-slate-800 leading-tight text-balance">
                  准备好指挥 AI 拍出你的第一件大作了吗？
                </h1>
                <div className="hidden sm:block relative rounded-2xl bg-amber-50/90 border-2 border-amber-200/90 px-3.5 py-2.5 text-xs font-bold text-amber-950 leading-relaxed shadow-xs">
                  “先画纸面草图，再让 AI 变初稿，和搭档质检官一起抓出破绽改出终稿，就能登上全班星光大屏啦！”
                </div>
              </div>
            </div>

            {/* 三大核心玩法亮点胶囊 */}
            <div className="grid grid-cols-3 gap-2 w-full pt-0.5 sm:pt-1">
              {[
                { step: '01', short: '接力导演', label: '双人接力导演', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
                { step: '02', short: '抓出破绽', label: '质检官抓破绽', cls: 'bg-orange-50 text-orange-800 border-orange-200' },
                { step: '03', short: '画廊提问', label: '同伴画廊提问', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
              ].map((tag) => (
                <div
                  key={tag.step}
                  className={`py-2 sm:py-2.5 px-2 rounded-2xl border-2 text-center ${tag.cls}`}
                >
                  <div className="text-[10px] font-mono font-black opacity-70">STEP {tag.step}</div>
                  <div className="text-xs font-black mt-0.5 whitespace-nowrap">
                    <span className="sm:hidden">{tag.short}</span>
                    <span className="hidden sm:inline">{tag.label}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 右：4 格独立拟物数字积木检票口 */}
          <div className="lg:col-span-6">
            <form
              onSubmit={handleJoinClass}
              className="rounded-[24px] sm:rounded-[26px] bg-gradient-to-b from-sky-50/90 to-white border-2 border-sky-200/90 p-4 sm:p-6 shadow-[inset_0_2px_8px_rgba(14,165,233,0.08)] space-y-3.5 sm:space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-orange-600">片场检票口</div>
                  <h2 className="text-base sm:text-lg font-black text-slate-800">输入黑板上的 4 位教室码</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (digits.join('') === '8429') {
                      setDigits(['', '', '', '']);
                      inputRefs.current[0]?.focus();
                    } else {
                      setDigits(['8', '4', '2', '9']);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200/80 text-amber-900 text-[11px] font-extrabold inline-flex items-center gap-1 transition shrink-0 whitespace-nowrap"
                >
                  <Tablet className="w-3 h-3 shrink-0" />
                  <span>{digits.join('') === '8429' ? '清空重输' : '填入体验码 8429'}</span>
                </button>
              </div>

              {/* 4 颗独立大号触屏积木格 */}
              <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
                {digits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    aria-label={`教室码第 ${idx + 1} 位`}
                    value={digit}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                    className="h-14 sm:h-20 w-full rounded-2xl bg-white border-2 border-sky-200 focus:border-orange-400 focus:ring-4 focus:ring-orange-200/50 font-mono text-2xl sm:text-4xl font-black text-center text-slate-800 shadow-[0_4px_0_#cbd9ef] focus:outline-none transition"
                  />
                ))}
              </div>

              <button
                type="submit"
                className="btn-game btn-game-orange w-full h-12 sm:h-14 rounded-2xl text-sm sm:text-base font-black inline-flex items-center justify-center gap-2"
              >
                <Wand2 className="w-4 h-4 sm:w-5 sm:h-5" />
                <span>开启小导演创作冒险</span>
                <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
              </button>

              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-semibold text-slate-500 pt-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>无需注册 · 不拍人脸 · 全程匿名代号保护</span>
                </span>
                <span className="text-sky-700 font-bold whitespace-nowrap">安全语音通道已就绪</span>
              </div>
            </form>
          </div>
        </section>

        {/* 手机首屏轻量向下探索锚点条（让首屏一眼看见下方已解锁场景与 8 大未来星球） */}
        {!isIsolatedStudentPort && (
          <div className="sm:hidden flex items-center justify-center">
            <a
              href="#portal-worlds"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/90 border border-sky-200 shadow-xs text-xs font-extrabold text-sky-700"
            >
              <Sparkles className="w-3.5 h-3.5 text-orange-500" />
              <span>下滑探索 4 大场景与 8 个未来星球</span>
              <ArrowDown className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {/* 已解锁全场景入口导航桥（主站展示；独立学生端口 :3101 自动隐藏） */}
        {!isIsolatedStudentPort && (
          <section id="portal-worlds" className="space-y-3.5 scroll-mt-16">
            <div className="flex items-center justify-between px-1">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-black text-slate-700">
                  <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                  <span>已点亮的俱乐部世界 · 一键直达</span>
                </div>
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  除线下教室端外，居家伴学、家长画册、教师控场与星光大屏已全部打通
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {PORTAL_SHORTCUTS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`game-card-soft p-4 bg-gradient-to-br ${item.tone} hover:-translate-y-1 transition flex flex-col justify-between gap-3 group`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div
                          className={`w-10 h-10 rounded-2xl ${item.iconBg} flex items-center justify-center shadow-sm group-hover:scale-105 transition`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-white/85 text-[10px] font-black">
                          {item.badge}
                        </span>
                      </div>
                      <div>
                        <div className="text-sm font-black text-slate-800">{item.title}</div>
                        <p className="text-[11px] font-medium text-slate-600 mt-1 leading-relaxed text-balance">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1 text-xs font-black text-slate-800 group-hover:text-orange-600 transition">
                      <span>立即进入</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* 未来锁定预告功能生态矩阵（已锁定不开发，点击看绘本预告与点亮想玩心愿） */}
        <FeatureWorldHub preset="portal" />
      </main>

      <ToastBanner message={message} />
    </div>
  );
}
