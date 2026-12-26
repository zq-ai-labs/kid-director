'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Home,
  LayoutGrid,
  Monitor,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
} from 'lucide-react';
import {
  COURSE_TEMPLATES,
  type ClassSession,
  type SafeReviewMode,
  type TemplateCode,
} from '@kid-director/shared';
import { api, type HealthInfo } from '@/lib/api';
import { ToastBanner, useToast } from '@/components/Toast';

const PORTALS = [
  {
    key: 'student',
    route: '/s/8429',
    product: 'Product A · Class',
    title: '学生沉浸创作端',
    desc: 'iPadOS 极简画室 · 纸面草图 → 语音核对 → 滑动幕布双版修改 → 三问复盘',
    icon: Tablet,
  },
  {
    key: 'teacher',
    route: '/t/sess_demo',
    product: 'Product A · Class',
    title: '教师中控指挥台',
    desc: '一键冻结全场平板 · 严审拦截重绘 · 助教远程代打字 · 实时验收指标',
    icon: LayoutGrid,
  },
  {
    key: 'screen',
    route: '/screen/sess_demo',
    product: 'Product A · Class',
    title: '教室大屏展厅',
    desc: '暗夜美术馆三联进化展 · 破冰翻车找茬 · 单路 Qwen Live 识草图彩蛋',
    icon: Monitor,
  },
  {
    key: 'home',
    route: '/home',
    product: 'Product B · Home',
    title: '居家 1对1 Live 伴学端',
    desc: '基于 qwen-live-harness 安全裁剪 · 书桌摄像头识草图 · 费曼禁报答案白板',
    icon: Home,
  },
  {
    key: 'parent',
    route: '/p/SZ-028',
    product: 'Unified Archive',
    title: '家长微信成长档案',
    desc: '零注册零人脸隐私 · 滑动对比铁证 · 教室与居家双轨统一作品时间线',
    icon: Smartphone,
  },
] as const;

export default function HubPage() {
  const router = useRouter();
  const { message, showToast } = useToast();

  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [joinCode, setJoinCode] = useState('8429');

  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTemplate, setNewTemplate] = useState<TemplateCode>('S');
  const [newSafeMode, setNewSafeMode] = useState<SafeReviewMode>('standard');
  const [newQuota, setNewQuota] = useState(6);

  useEffect(() => {
    api.getHealth().then(setHealth).catch(() => setHealth(null));
    api
      .listSessions()
      .then((res) => setSessions(res.sessions))
      .catch(() => {});
  }, []);

  const handleJoinClass = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim();
    if (!cleaned) {
      showToast('请输入 4 位教室码');
      return;
    }
    router.push(`/s/${encodeURIComponent(cleaned)}`);
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const res = await api.createSession({
        title: newTitle.trim() || undefined,
        templateCode: newTemplate,
        safeMode: newSafeMode,
        maxQuotaPerSeat: newQuota,
      });
      showToast(`已创建新课堂，教室码：${res.session.joinCode}`);
      router.push(`/t/${res.session.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '建课失败，请确认后端服务已启动');
    } finally {
      setCreating(false);
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      {/* 顶栏与系统运行状态 */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#E06D3B]/10 text-[#E06D3B]">
              <Sparkles className="w-3.5 h-3.5" />
              Stage 1 MVP · 双产品线共享核心底座
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                health?.ok
                  ? 'bg-emerald-500/8 border-emerald-500/20 text-emerald-700'
                  : 'bg-amber-500/10 border-amber-500/20 text-amber-700'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${health?.ok ? 'bg-emerald-500' : 'bg-amber-500'}`}
              />
              {health?.ok
                ? `核心服务在线 · 通道：${health.provider === 'dashscope' ? '阿里云百炼实时链路' : 'Mock 零费用离线演示'}`
                : '正在连接核心服务 (localhost:3001)...'}
            </span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">KidDirector · 小导演 AI 创造力互动教室</h1>
          <p className="text-sm text-[var(--muted)] max-w-2xl leading-relaxed">
            面向 6–12 岁少儿的「人机协同、人类主导」互动课堂系统。默认已预置深圳公益试点演示场（教室码{' '}
            <code className="font-mono font-semibold text-[var(--ink)]">8429</code>
            ），零配置即可体验五端实时联动。
          </p>
        </div>

        <Link
          href="/s/8429"
          className="px-5 py-2.5 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-sm font-medium shadow-sm transition inline-flex items-center gap-2"
        >
          <span>直接进入 8429 演示教室</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </header>

      {/* 五端直达入口 */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {PORTALS.map((p) => {
          const Icon = p.icon;
          return (
            <Link
              key={p.key}
              href={p.route}
              className="group rounded-3xl bg-[var(--surface)] border border-[var(--border)] hover:border-[#E06D3B]/50 p-6 space-y-3 shadow-[0_6px_24px_rgb(0,0,0,0.03)] transition flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#E06D3B]">
                    <Icon className="w-3.5 h-3.5" />
                    {p.product}
                  </span>
                  <code className="text-[var(--muted)] font-mono">{p.route}</code>
                </div>
                <h2 className="text-base font-semibold group-hover:text-[#E06D3B] transition">{p.title}</h2>
                <p className="text-xs text-[var(--muted)] leading-relaxed">{p.desc}</p>
              </div>
              <div className="pt-2 flex items-center text-xs font-medium text-[var(--ink)]">
                <span>进入工作台</span>
                <ArrowRight className="w-3.5 h-3.5 ml-1 group-hover:translate-x-0.5 transition" />
              </div>
            </Link>
          );
        })}
      </section>

      {/* 双栏核心操作：学生输入教室码入座 + 教师一键建新课 */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* 学生扫码/输码入座 */}
        <div className="lg:col-span-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 flex flex-col justify-between gap-6 shadow-[0_6px_24px_rgb(0,0,0,0.03)]">
          <div className="space-y-4">
            <div>
              <span className="text-xs font-medium text-[#E06D3B]">零注册匿名入座</span>
              <h2 className="text-lg font-semibold mt-1">学生平板输入 4 位教室码进入</h2>
              <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                全程不采集真实姓名、手机号与正脸，系统自动分配匿名代号并与长期成长档案绑定。
              </p>
            </div>

            <form onSubmit={handleJoinClass} className="flex items-center gap-2.5">
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="输入 4 位教室码"
                className="flex-1 h-12 px-4 rounded-2xl bg-[var(--bg)] border border-[var(--border)] font-mono text-lg font-semibold tracking-[0.2em] text-center focus:outline-none focus:border-[#E06D3B]"
              />
              <button
                type="submit"
                className="h-12 px-5 rounded-2xl bg-[#18181B] hover:opacity-90 text-white text-sm font-medium transition shrink-0"
              >
                入座
              </button>
            </form>
          </div>

          {/* 已有活跃课堂列表 */}
          <div className="space-y-2.5 pt-4 border-t border-[var(--border)]">
            <div className="text-xs font-medium text-[var(--muted)]">当前活跃课堂（点击快速进入教师端或学生端）</div>
            <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
              {sessions.length === 0 ? (
                <div className="text-xs text-[var(--muted)] py-2">正在加载课堂列表...</div>
              ) : (
                sessions.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{s.title}</div>
                      <div className="text-[var(--muted)] mt-0.5">
                        教室码 <span className="font-mono font-semibold text-[var(--ink)]">{s.joinCode}</span> · 主题{' '}
                        {s.templateCode} · {s.status === 'paused' ? '已锁屏' : '进行中'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link
                        href={`/s/${s.joinCode}`}
                        className="px-2.5 py-1 rounded-lg bg-white border border-[var(--border)] hover:border-[#E06D3B] font-medium"
                      >
                        学生端
                      </Link>
                      <Link
                        href={`/t/${s.id}`}
                        className="px-2.5 py-1 rounded-lg bg-[#18181B] text-white font-medium"
                      >
                        中控台
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* 教师一键建课 */}
        <form
          onSubmit={handleCreateSession}
          className="lg:col-span-7 rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 space-y-5 shadow-[0_6px_24px_rgb(0,0,0,0.03)]"
        >
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-medium text-[#E06D3B]">主讲教师课前 10 秒建课</span>
              <h2 className="text-lg font-semibold mt-1">选择主题模板并生成全新 4 位教室码</h2>
            </div>
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {COURSE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.code}
                type="button"
                onClick={() => setNewTemplate(tpl.code)}
                className={`text-left p-3 rounded-2xl border transition ${
                  newTemplate === tpl.code
                    ? 'border-[#E06D3B] bg-[#E06D3B]/6'
                    : 'border-[var(--border)] bg-[var(--bg)] hover:border-zinc-400'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-[#E06D3B]">模块 {tpl.code}</span>
                  <span className="text-[11px] text-[var(--muted)]">{tpl.targetAge}</span>
                </div>
                <div className="text-xs font-semibold mt-1 line-clamp-1">{tpl.title}</div>
                <div className="text-[11px] text-[var(--muted)] mt-0.5 line-clamp-1">{tpl.subtitle}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--muted)] mb-1">课堂名称（可选）</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="例如：南山社区公益课"
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[#E06D3B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--muted)] mb-1">安全审核模式</label>
              <select
                value={newSafeMode}
                onChange={(e) => setNewSafeMode(e.target.value as SafeReviewMode)}
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[#E06D3B]"
              >
                <option value="standard">标准自动护栏 + 实时巡检</option>
                <option value="strict_pre_approve">严审模式（先审后显）</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--muted)] mb-1">每组生成配额上限</label>
              <input
                type="number"
                min={2}
                max={20}
                value={newQuota}
                onChange={(e) => setNewQuota(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs font-mono focus:outline-none focus:border-[#E06D3B]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
            <span className="text-xs text-[var(--muted)]">临时课堂数据 T+{health?.retentionDays ?? 7} 天自动清理</span>
            <button
              type="submit"
              disabled={creating}
              className="px-5 py-2.5 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4" />
              <span>{creating ? '正在创建...' : '创建课堂并进入中控台'}</span>
            </button>
          </div>
        </form>
      </section>

      <ToastBanner message={message} />
    </main>
  );
}
