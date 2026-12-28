'use client';

import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Home,
  LayoutGrid,
  Mic,
  Monitor,
  Plus,
  Server,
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
import { AppHeader } from '@/components/AppHeader';
import { ToastBanner, useToast } from '@/components/Toast';
import { api, type HealthInfo } from '@/lib/api';
import {
  PORTAL_DEFINITIONS,
  buildDedicatedPortUrl,
  buildGatewayEntryUrl,
  buildPortalUrl,
  type ModulePortalKey,
} from '@/lib/portals';

const PORTAL_ICONS: Record<ModulePortalKey, typeof Tablet> = {
  admin: ShieldCheck,
  student: Tablet,
  teacher: LayoutGrid,
  screen: Monitor,
  parent: Smartphone,
  home: Home,
};

function formatProviderLabel(health: HealthInfo | null): string {
  if (!health?.ok) return '正在探测核心服务...';
  if (health.provider === 'sub2api') {
    return `sub2api 代理在线 · 模型：${health.llmModel || 'deepseek-v4.1-flash-1017'}`;
  }
  if (health.provider === 'dashscope') {
    return `阿里云百炼在线 · 模型：${health.llmModel || 'qwen-plus'}`;
  }
  return 'Mock 零费用离线演示模式';
}

export default function AdminHubPage() {
  const { message, showToast } = useToast();

  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [mounted, setMounted] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string>('');

  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTemplate, setNewTemplate] = useState<TemplateCode>('S');
  const [newSafeMode, setNewSafeMode] = useState<SafeReviewMode>('standard');
  const [newQuota, setNewQuota] = useState(6);

  useEffect(() => {
    setMounted(true);
    api.getHealth().then(setHealth).catch(() => setHealth(null));
    api
      .listSessions()
      .then((res) => setSessions(res.sessions))
      .catch(() => {});
  }, []);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(`已复制地址：${text}`);
      setTimeout(() => setCopiedKey(''), 1600);
    } catch {
      showToast('复制失败，请手动选中复制');
    }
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
      setSessions((prev) => [res.session, ...prev]);
      showToast(`已创建新课堂，教室码：${res.session.joinCode}`);
      const teacherUrl = buildPortalUrl('teacher', `/t/${res.session.id}`);
      window.open(teacherUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '建课失败，请确认后端服务已启动');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <AppHeader
        active="admin"
        rightSlot={
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
              health?.ok
                ? 'bg-emerald-500/8 border-emerald-500/20 text-emerald-700'
                : 'bg-amber-500/10 border-amber-500/20 text-amber-700'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${health?.ok ? 'bg-emerald-500' : 'bg-amber-500'}`}
            />
            {health?.ok ? formatProviderLabel(health) : '连接核心服务中...'}
          </span>
        }
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* 顶部概览与运行态 */}
        <section className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#E06D3B]/10 text-[#E06D3B]">
                <Server className="w-3.5 h-3.5" />
                独立模块端口隔离架构 · 6 端彻底解耦
              </span>
              {health?.ok && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-white border border-[var(--border)] text-[var(--muted)]">
                  <Sparkles className="w-3.5 h-3.5 text-[#E06D3B]" />
                  LLM: <code className="font-mono text-[var(--ink)]">{health.llmModel || health.provider}</code>
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              KidDirector 系统管理台与独立入口矩阵
            </h1>
            <p className="text-xs sm:text-sm text-[var(--muted)] max-w-2xl leading-relaxed">
              每个业务模块均分配独立端口（<code className="font-mono">:3100–:3105</code>，启用 403 跨模块物理隔离）以及主端口专属隔离路径，页面之间互不混杂、互不跳转。
            </p>
          </div>
        </section>

        {/* 系统能力通道就绪矩阵（清晰展示大模型在线态、语音预留态、端口隔离态） */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-2 shadow-[0_6px_24px_rgb(0,0,0,0.03)]">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-[#E06D3B]" />
                智能推理大模型通道
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {health?.capabilities?.llm.status === 'active' ? '已接入在线' : '演示模式'}
              </span>
            </div>
            <div className="text-xs font-medium text-[var(--ink)]">
              {health?.capabilities?.llm.label || formatProviderLabel(health)}
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed">
              {health?.capabilities?.llm.detail || '驱动口语纠偏、灵感小灯塔、改稿向导、互动沙箱与苏格拉底伴学'}
            </p>
          </div>

          <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-2 shadow-[0_6px_24px_rgb(0,0,0,0.03)]">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Mic className="w-3.5 h-3.5 text-[#E06D3B]" />
                语音 ASR / TTS / 实时音轨
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                  health?.capabilities?.speechAsr.status === 'active'
                    ? 'bg-emerald-500/10 text-emerald-700'
                    : 'bg-amber-500/10 text-amber-700'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    health?.capabilities?.speechAsr.status === 'active' ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {health?.capabilities?.speechAsr.status === 'active' ? '已接入' : '界面与接口已预留'}
              </span>
            </div>
            <div className="text-xs font-medium text-[var(--ink)]">
              {health?.capabilities?.speechAsr.label || '语音识别与播报已预留界面与契约'}
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed">
              {health?.capabilities?.speechAsr.detail ||
                '暂不依赖外部语音模型，已预留耳麦/播报交互槽位，支持文本与快捷灵感直出'}
            </p>
          </div>

          <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-2 shadow-[0_6px_24px_rgb(0,0,0,0.03)]">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                隔离与安全护栏状态
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700">
                生效中
              </span>
            </div>
            <div className="text-xs font-medium text-[var(--ink)]">
              6 独立端口 403 物理隔离 · 免注册匿名创作
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed">
              微信扫码 / 电脑微信一键登录 / 密码账号架构设计稿已归档（v1.0，当前保持零阻力免登录模式）。
            </p>
          </div>
        </section>

        {/* 6 大独立入口地址矩阵 */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">各模块独立访问地址</h2>
            <span className="text-xs text-[var(--muted)]">
              独立端口需在云安全组放通 TCP 3100–3105；80 端口独立路径开箱即用
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {PORTAL_DEFINITIONS.map((portal) => {
              const Icon = PORTAL_ICONS[portal.key];
              const portUrl = mounted ? buildDedicatedPortUrl(portal.key) : `:${portal.port}`;
              const pathUrl = mounted ? buildGatewayEntryUrl(portal.key) : portal.entryPath;
              const openUrl = mounted ? buildPortalUrl(portal.key) : portal.defaultRoute;

              return (
                <div
                  key={portal.key}
                  className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-4 shadow-[0_6px_24px_rgb(0,0,0,0.03)] flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#E06D3B]">
                        <Icon className="w-3.5 h-3.5" />
                        {portal.productTag}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[var(--bg)] border border-[var(--border)] font-mono text-[11px] font-semibold">
                        :{portal.port}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold">{portal.title}</h3>
                    <p className="text-xs text-[var(--muted)] leading-relaxed">{portal.desc}</p>

                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-[11px]">
                        <div className="min-w-0">
                          <span className="text-[var(--muted)] mr-1.5">独立端口</span>
                          <code className="font-mono text-[var(--ink)] break-all">{portUrl}</code>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(`port-${portal.key}`, portUrl)}
                          className="p-1 rounded-md hover:bg-white text-[var(--muted)] hover:text-[var(--ink)] shrink-0"
                          title="复制独立端口地址"
                        >
                          {copiedKey === `port-${portal.key}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-[11px]">
                        <div className="min-w-0">
                          <span className="text-[var(--muted)] mr-1.5">隔离入口</span>
                          <code className="font-mono text-[var(--ink)] break-all">{pathUrl}</code>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(`path-${portal.key}`, pathUrl)}
                          className="p-1 rounded-md hover:bg-white text-[var(--muted)] hover:text-[var(--ink)] shrink-0"
                          title="复制 80 端口隔离入口地址"
                        >
                          {copiedKey === `path-${portal.key}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between">
                    <span className="text-[11px] text-[var(--muted)]">
                      {portal.key === 'admin' ? '当前所在模块' : '独立新窗口打开'}
                    </span>
                    {portal.key === 'admin' ? (
                      <span className="text-xs font-medium text-emerald-700">运行中</span>
                    ) : (
                      <a
                        href={openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#18181B] hover:opacity-90 text-white text-xs font-medium transition"
                      >
                        <span>打开模块</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 双栏核心管理操作：活跃课堂分发 + 主讲教师 10 秒建新课 */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* 当前活跃课堂列表 */}
          <div className="lg:col-span-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 flex flex-col justify-between gap-4 shadow-[0_6px_24px_rgb(0,0,0,0.03)]">
            <div className="space-y-3">
              <div>
                <span className="text-xs font-medium text-[#E06D3B]">活跃课堂调度</span>
                <h2 className="text-lg font-semibold mt-1">按课堂分发独立入口</h2>
                <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                  点击下方按钮将在新标签页打开该场课堂对应的学生端、中控台或大屏。
                </p>
              </div>

              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {sessions.length === 0 ? (
                  <div className="text-xs text-[var(--muted)] py-4">正在加载课堂列表...</div>
                ) : (
                  sessions.map((s) => (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{s.title}</div>
                          <div className="text-[var(--muted)] mt-0.5">
                            教室码{' '}
                            <span className="font-mono font-semibold text-[var(--ink)]">{s.joinCode}</span> ·
                            模块 {s.templateCode} · {s.status === 'paused' ? '已锁屏' : '进行中'}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={mounted ? buildPortalUrl('student', `/s/${s.joinCode}`) : `/s/${s.joinCode}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-white border border-[var(--border)] hover:border-[#E06D3B] font-medium"
                        >
                          学生端
                        </a>
                        <a
                          href={mounted ? buildPortalUrl('teacher', `/t/${s.id}`) : `/t/${s.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-[#18181B] text-white font-medium"
                        >
                          中控台
                        </a>
                        <a
                          href={mounted ? buildPortalUrl('screen', `/screen/${s.id}`) : `/screen/${s.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-white border border-[var(--border)] hover:border-[#E06D3B] font-medium"
                        >
                          教室大屏
                        </a>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border)] text-[11px] text-[var(--muted)] flex items-center justify-between">
              <span>演示默认教室码</span>
              <span className="font-mono font-semibold text-[var(--ink)]">8429 (sess_demo)</span>
            </div>
          </div>

          {/* 主讲教师一键建新课 */}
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
              <span className="text-xs text-[var(--muted)]">
                临时课堂数据 T+{health?.retentionDays ?? 7} 天自动清理
              </span>
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2.5 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4" />
                <span>{creating ? '正在创建...' : '创建课堂并打开中控台'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </section>
      </main>

      <ToastBanner message={message} />
    </div>
  );
}
