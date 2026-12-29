'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  CopyPlus,
  ExternalLink,
  Home,
  LayoutGrid,
  Mic,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  X,
} from 'lucide-react';
import {
  COURSE_TEMPLATES,
  type AdminSystemSummary,
  type ClassSession,
  type ClassroomMode,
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
    return '星智创作推理引擎 · 在线';
  }
  if (health.provider === 'dashscope') {
    return '星智百炼推理引擎 · 在线';
  }
  return '离线体验引擎（零费用）';
}

export default function AdminHubPage() {
  const { message, showToast } = useToast();

  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [summary, setSummary] = useState<AdminSystemSummary | null>(null);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [mounted, setMounted] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [refreshing, setRefreshing] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTemplate, setNewTemplate] = useState<TemplateCode>('S');
  const [newSafeMode, setNewSafeMode] = useState<SafeReviewMode>('standard');
  const [newClassroomMode, setNewClassroomMode] = useState<ClassroomMode>('guided');
  const [newClubStations, setNewClubStations] = useState<number>(4);
  const [newQuota, setNewQuota] = useState(6);

  const loadDashboard = useCallback(async () => {
    setRefreshing(true);
    try {
      const [h, s, sum] = await Promise.all([
        api.getHealth().catch(() => null),
        api.listSessions().catch(() => ({ sessions: [] as ClassSession[] })),
        api.getAdminSummary().catch(() => null),
      ]);
      setHealth(h);
      setSessions(s.sessions);
      setSummary(sum);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!showCreateModal && !showResetConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCreateModal(false);
        setShowResetConfirm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showCreateModal, showResetConfirm]);

  const handleCopy = async (key: string, text: string, label?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(label ? `已复制${label}` : `已复制地址：${text}`);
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
        classroomMode: newClassroomMode,
        clubStations: newClubStations > 0 ? newClubStations : undefined,
        maxQuotaPerSeat: newQuota,
      });
      setSessions((prev) => [res.session, ...prev]);
      setShowCreateModal(false);
      setNewTitle('');
      showToast(
        `已创建俱乐部新课堂，教室码：${res.session.joinCode}（${
          newClubStations > 0
            ? `${newClubStations} 工位 · ${newClubStations * 2} 位小导演独立档案`
            : '单组体验席'
        }）`
      );
      void loadDashboard();
      const teacherUrl = buildPortalUrl('teacher', `/t/${res.session.id}`);
      window.open(teacherUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '建课失败，请确认后端服务已启动');
    } finally {
      setCreating(false);
    }
  };

  const handleCopySessionBundle = async (s: ClassSession) => {
    const stu = buildGatewayEntryUrl('student', `/s/${s.joinCode}`);
    const tch = buildGatewayEntryUrl('teacher', `/t/${s.id}`);
    const scr = buildGatewayEntryUrl('screen', `/screen/${s.id}`);
    const bundle = [
      `【KidDirector 课堂分发清单】${s.title}`,
      `教室码：${s.joinCode}（模块 ${s.templateCode}）`,
      `- 学生端：${stu}`,
      `- 中控台：${tch}`,
      `- 教室大屏：${scr}`,
    ].join('\n');
    await handleCopy(`bundle-${s.id}`, bundle, '本场课堂分发清单');
  };

  const handleCloneToForm = (s: ClassSession) => {
    setNewTitle(`${s.title.replace(/（复用）$/, '')}（复用）`);
    setNewTemplate(s.templateCode);
    setNewSafeMode(s.safeMode);
    setNewQuota(s.maxQuotaPerSeat);
    setShowCreateModal(true);
    showToast(`已载入「${s.title}」的模板配置，确认后即可生成新教室码`);
  };

  const handleResetDemo = async () => {
    if (resettingDemo) return;
    setResettingDemo(true);
    try {
      await api.resetDemoSession();
      await loadDashboard();
      setShowResetConfirm(false);
      showToast('演示课堂 8429 已一键还原为标准初始状态');
    } catch {
      showToast('还原演示课堂失败');
    } finally {
      setResettingDemo(false);
    }
  };

  const handleDeleteSession = async (s: ClassSession) => {
    if (deletingId) return;
    setDeletingId(s.id);
    try {
      await api.deleteSession(s.id);
      await loadDashboard();
      showToast(`已归档清理测试课堂：${s.title} (${s.joinCode})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeletingId(null);
    }
  };

  const renderCreateFormFields = () => (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {COURSE_TEMPLATES.map((tpl) => (
          <button
            key={tpl.code}
            type="button"
            onClick={() => setNewTemplate(tpl.code)}
            className={`text-left p-3 rounded-2xl border-2 transition ${
              newTemplate === tpl.code
                ? 'border-orange-400 bg-orange-50/80 shadow-xs'
                : 'border-sky-100 bg-sky-50/40 hover:border-sky-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-black text-orange-600">模块 {tpl.code}</span>
              <span className="text-[11px] font-bold text-slate-500">{tpl.targetAge}</span>
            </div>
            <div className="text-[12px] font-black text-slate-800 mt-1 leading-snug line-clamp-2 text-balance">{tpl.title}</div>
            <div className="text-[11px] text-slate-500 mt-0.5 leading-snug line-clamp-2">{tpl.subtitle}</div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <label className="block text-xs font-bold text-slate-600 mb-1">课堂名称（可选）</label>
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="例如：南山周末创造力体验课"
            className="w-full h-10 px-3 rounded-xl bg-sky-50/50 border-2 border-sky-100 text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-400"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">俱乐部课堂模式</label>
          <select
            value={newClassroomMode}
            onChange={(e) => setNewClassroomMode(e.target.value as ClassroomMode)}
            className="w-full h-10 px-3 rounded-xl bg-sky-50/50 border-2 border-sky-100 text-xs font-bold text-slate-700 focus:outline-none focus:border-orange-400"
          >
            <option value="guided">正式引导课 · 多约束质检</option>
            <option value="challenge">深度挑战课 · 自主表达验收</option>
            <option value="rehearsal">排练演示课 · 含快捷演示键</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">工位与小导演席位规模</label>
          <select
            value={newClubStations}
            onChange={(e) => setNewClubStations(Number(e.target.value))}
            className="w-full h-10 px-3 rounded-xl bg-sky-50/50 border-2 border-sky-100 text-xs font-bold text-slate-700 focus:outline-none focus:border-orange-400"
          >
            <option value={4}>4 工位 · 8 人双轮接力（推荐）</option>
            <option value={2}>2 工位 · 4 人精品试讲</option>
            <option value={6}>6 工位 · 12 人进校社团</option>
            <option value={0}>1 席 · 个人快速试演</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">安全审核模式</label>
          <select
            value={newSafeMode}
            onChange={(e) => setNewSafeMode(e.target.value as SafeReviewMode)}
            className="w-full h-10 px-3 rounded-xl bg-sky-50/50 border-2 border-sky-100 text-xs font-bold text-slate-700 focus:outline-none focus:border-orange-400"
          >
            <option value="standard">自动内容安检 + 教师实时巡检</option>
            <option value="strict_pre_approve">严审模式（先审后显）</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">每人生成配额上限</label>
          <div className="relative">
            <input
              type="number"
              min={2}
              max={20}
              value={newQuota}
              onChange={(e) => setNewQuota(Number(e.target.value))}
              className="w-full h-10 pl-3 pr-14 rounded-xl bg-sky-50/50 border-2 border-sky-100 text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-orange-400"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
              次 / 人
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
        <span className="text-xs font-medium text-slate-500">
          临时课堂数据将在 {health?.retentionDays ?? 7} 天后自动安全清理
        </span>
        <button
          type="submit"
          disabled={creating}
          className="btn-game btn-game-orange px-5 py-2.5 rounded-2xl disabled:opacity-50 text-xs font-black inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>{creating ? '正在创建...' : '创建课堂并打开中控台'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen game-world-teacher text-slate-800">
      <AppHeader
        active="admin"
        rightSlot={
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${
              health?.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-amber-50 border-amber-200 text-amber-700'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${health?.ok ? 'bg-emerald-500' : 'bg-amber-500'}`}
            />
            {health?.ok ? formatProviderLabel(health) : '连接核心服务中...'}
          </span>
        }
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5 game-scene-enter">
        {/* 顶部指挥舱抬头 + 核心主 CTA */}
        <section className="game-card p-5 bg-gradient-to-r from-amber-50/85 via-white to-sky-50/85 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black bg-orange-100 text-orange-800">
                <Server className="w-3.5 h-3.5" />
                6 端隔离架构 · 教务总控中心
              </span>
              {health?.ok && (
                <span
                  title={health.llmModel ? `底层模型标识：${health.llmModel}` : undefined}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-white border border-sky-200 text-slate-600"
                >
                  <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                  <span>{formatProviderLabel(health)}</span>
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-[26px] font-black tracking-tight text-slate-800">
              KidDirector 系统管理台与独立入口矩阵
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-3xl leading-relaxed">
              一站式快速建课、分发 6 大隔离端入口，并实时巡检大模型、实时语音与少儿安全护栏。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="btn-game btn-game-orange h-10 px-4 rounded-2xl text-xs font-black inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>新建俱乐部课堂</span>
            </button>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadDashboard()}
              className="btn-game btn-game-white h-10 px-3.5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-600 ${refreshing ? 'animate-spin' : ''}`} />
              <span>刷新数据</span>
            </button>
            <button
              type="button"
              disabled={resettingDemo}
              onClick={() => setShowResetConfirm(true)}
              className="btn-game btn-game-cream h-10 px-3.5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5 text-orange-600" />
              <span>重置 8429 体验场</span>
            </button>
          </div>
        </section>

        {/* 全局运营数据条 + 系统能力通道 3 卡片（紧凑两行尽收眼底） */}
        {summary && (
          <section className="game-card-soft grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-sky-100">
            <div className="p-4">
              <div className="text-xs font-bold text-slate-500">活跃 / 累计课堂</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black font-mono tabular-nums text-slate-800">
                  {summary.activeSessions} / {summary.totalSessions}
                </span>
                <span className="text-xs text-emerald-600 font-extrabold">实时在线</span>
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs font-bold text-slate-500">匿名席位 / 成长档案</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black font-mono tabular-nums text-slate-800">
                  {summary.totalSeats} / {summary.totalProfiles}
                </span>
                <span className="text-xs text-slate-500 font-semibold">零隐私代号</span>
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs font-bold text-slate-500">创作版本 / 同音纠偏</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black font-mono tabular-nums text-slate-800">
                  {summary.totalVersions} / {summary.totalAsrCorrections}
                </span>
                <span className="text-xs text-slate-500 font-semibold">人机迭代沉淀</span>
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs font-bold text-slate-500">护栏拦截 / 估算费用</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black font-mono tabular-nums text-slate-800">
                  {summary.totalSafetyBlocks} 次
                </span>
                <span className="text-xs text-orange-600 font-mono font-black">
                  ¥{(summary.totalApiCostCents / 100).toFixed(2)}
                </span>
              </div>
            </div>
          </section>
        )}

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="game-card-soft p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-black text-slate-800">
                <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                智能推理大模型通道
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {health?.capabilities?.llm.status === 'active' ? '在线运行中' : '演示模式'}
              </span>
            </div>
            <div
              className="text-xs font-bold text-slate-700"
              title={health?.llmModel ? `底层模型标识：${health.llmModel}` : undefined}
            >
              {formatProviderLabel(health)}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              驱动儿童口语同音纠偏、灵感小灯塔、改稿向导、互动沙箱与费曼启发伴学。
            </p>
          </div>

          <div className="game-card-soft p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-black text-slate-800">
                <Mic className="w-3.5 h-3.5 text-orange-500" />
                流式实时语音伴学通道
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                  health?.capabilities?.rtVoiceV2?.dashScopeConfigured
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    health?.capabilities?.rtVoiceV2?.dashScopeConfigured ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {health?.capabilities?.rtVoiceV2?.dashScopeConfigured ? '全双工在线' : '兼容伴学模式'}
              </span>
            </div>
            <div className="text-xs font-bold text-slate-700">
              {health?.capabilities?.rtVoiceV2?.dashScopeConfigured
                ? `百炼全双工实时语音 · 泡泡童声（已就绪）`
                : '实时语音底座已就绪'}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {health?.capabilities?.rtVoiceV2
                ? `当前在线语音 ${health.capabilities.rtVoiceV2.activeSessions} 路 · 支持随时打断与防重复扣费保护，全站加密直连。`
                : '支持教室按键说话防串音与居家免提实时对话。'}
            </p>
          </div>

          <div className="game-card-soft p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-black text-slate-800">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                端口隔离与少儿安全护栏
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-700">
                全项生效
              </span>
            </div>
            <div className="text-xs font-bold text-slate-700">
              6 端独立权限隔离 · 零真名 / 零人脸 / 零声纹
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              教室强制按住说话防串音、本地人脸拒拍、换席自动清空记忆与敏感内容双层拦截全部生效。
            </p>
          </div>
        </section>

        {/* 核心管理操作置顶：活跃课堂分发 + 10 秒快速建新课（items-start 避免单课堂拉伸留白） */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="game-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-black text-orange-600">活跃课堂调度</span>
                  <h2 className="text-base font-black text-slate-800 mt-0.5">按课堂分发独立入口</h2>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-[11px] font-extrabold text-sky-700">
                  共 {sessions.length} 场
                </span>
              </div>

              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {sessions.length === 0 ? (
                  <div className="text-xs text-slate-500 py-6 text-center">正在加载课堂列表...</div>
                ) : (
                  sessions.map((s) => (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-2xl bg-sky-50/45 border-2 border-sky-100 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-black text-slate-800 truncate">{s.title}</div>
                          <div className="text-slate-500 mt-0.5 font-medium">
                            教室码{' '}
                            <span className="font-mono font-black text-orange-600">{s.joinCode}</span> ·
                            模块 {s.templateCode} ·{' '}
                            <span className={s.status === 'paused' ? 'text-amber-600 font-bold' : 'text-emerald-600 font-bold'}>
                              {s.status === 'paused' ? '已锁屏' : '进行中'}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={mounted ? buildPortalUrl('student', `/s/${s.joinCode}`) : `/s/${s.joinCode}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-xl bg-white border border-sky-200 hover:border-orange-400 font-bold text-slate-700 transition"
                          >
                            学生端
                          </a>
                          <a
                            href={mounted ? buildPortalUrl('teacher', `/t/${s.id}`) : `/t/${s.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold transition"
                          >
                            中控台
                          </a>
                          <a
                            href={mounted ? buildPortalUrl('screen', `/screen/${s.id}`) : `/screen/${s.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-xl bg-white border border-sky-200 hover:border-orange-400 font-bold text-slate-700 transition"
                          >
                            教室大屏
                          </a>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleCopySessionBundle(s)}
                            className="p-1.5 rounded-lg bg-white border border-sky-200 hover:border-orange-400 text-slate-500 hover:text-slate-800 transition"
                            title="一键复制本场全套分发清单"
                          >
                            {copiedKey === `bundle-${s.id}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCloneToForm(s)}
                            className="p-1.5 rounded-lg bg-white border border-sky-200 hover:border-orange-400 text-slate-500 hover:text-slate-800 transition"
                            title="复用配置并新建课堂"
                          >
                            <CopyPlus className="w-3.5 h-3.5" />
                          </button>
                          {s.id !== 'sess_demo' && (
                            <button
                              type="button"
                              disabled={deletingId === s.id}
                              onClick={() => void handleDeleteSession(s)}
                              className="p-1.5 rounded-lg bg-white border border-sky-200 hover:border-rose-300 text-slate-500 hover:text-rose-600 disabled:opacity-50 transition"
                              title="归档清理测试课堂"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
              <span>体验默认教室码</span>
              <span className="font-mono font-black text-slate-700">8429（标准体验场）</span>
            </div>
            </div>

            {/* 课前 3 步快速准备清单（补齐左栏实用信息，消除单场活跃课堂时的留白失衡） */}
            <div className="game-card-soft p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-black text-slate-800 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  主讲老师课前 3 步快速检查
                </span>
                <span className="text-[11px] font-bold text-sky-600">开课前 2 分钟</span>
              </div>
              <ol className="space-y-1.5 text-xs text-slate-600 font-medium">
                <li className="flex items-start gap-2">
                  <span className="w-4 h-4 rounded-full bg-orange-100 text-orange-700 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">1</span>
                  <span>在上方打开目标课堂的「星光大屏」，将 4 位教室码投屏展示在教室前方。</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-4 h-4 rounded-full bg-sky-100 text-sky-700 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">2</span>
                  <span>为各组学生平板连接耳麦，提醒孩子使用「按住问闪电猫」防教室串音。</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">3</span>
                  <span>讲师手机或笔记本常驻「教师中控台」，随时把关严审作品并一键控场冻结。</span>
                </li>
              </ol>
            </div>
          </div>

          <form onSubmit={handleCreateSession} className="lg:col-span-7 game-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-black text-orange-600">主讲教师课前 10 秒建课</span>
                <h2 className="text-base font-black text-slate-800 mt-0.5">
                  选择主题模板并生成全新 4 位教室码
                </h2>
              </div>
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            </div>
            {renderCreateFormFields()}
          </form>
        </section>

        {/* 6 大独立业务入口矩阵（精简清爽卡面，避免裸露长地址堆叠） */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-black text-slate-800">6 大独立模块直达入口</h2>
            <span className="text-xs font-medium text-slate-500">
              主站安全隔离路径开箱即用，亦支持独立物理端口部署（:3100–:3105）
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
                  className="game-card-soft p-4 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-orange-600">
                        <Icon className="w-3.5 h-3.5" />
                        {portal.productTag}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-sky-50 border border-sky-200 font-mono text-[11px] font-extrabold text-sky-800">
                        :{portal.port}
                      </span>
                    </div>
                    <h3 className="text-base font-black text-slate-800">{portal.title}</h3>
                    <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">{portal.desc}</p>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopy(`path-${portal.key}`, pathUrl, `${portal.title}链接`)}
                        className="px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 transition"
                        title={`复制隔离路径：${pathUrl}`}
                      >
                        {copiedKey === `path-${portal.key}` ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>复制链接</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`port-${portal.key}`, portUrl, `${portal.title}端口地址`)}
                        className="px-2 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[11px] font-mono font-bold text-slate-500 transition"
                        title={`复制独立端口地址：${portUrl}`}
                      >
                        {copiedKey === `port-${portal.key}` ? '已复制' : `:${portal.port}`}
                      </button>
                    </div>

                    {portal.key === 'admin' ? (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-extrabold">
                        当前运行中
                      </span>
                    ) : (
                      <a
                        href={openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-game btn-game-sky px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1"
                      >
                        <span>打开</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 近期脱敏安全审计日志 */}
        {summary && summary.recentAuditEvents.length > 0 && (
          <section className="game-card-soft p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-black text-slate-800 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                近期脱敏安全护栏与运维审计动态
              </span>
              <span className="text-slate-500 font-medium">仅记录脱敏事件 · 不含学生个人隐私</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {summary.recentAuditEvents.map((ev, idx) => (
                <div
                  key={idx}
                  className="px-3 py-2 rounded-xl bg-sky-50/50 border border-sky-100 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-mono text-[11px] font-black text-orange-600 mr-1.5">
                      [{ev.layer}]
                    </span>
                    <span className="text-slate-700 font-medium">{ev.detail}</span>
                  </div>
                  <span className="text-[11px] text-slate-500 shrink-0 font-mono font-bold">
                    {ev.action}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* 快速新建课堂弹窗（首屏一键建课无需滚动） */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateSession}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto game-card p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-black text-orange-600">主讲教师 10 秒极速建课</div>
                <h3 className="text-lg font-black text-slate-800 mt-0.5">
                  新建俱乐部课堂并生成 4 位教室码
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="关闭新建课堂弹窗"
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderCreateFormFields()}
          </form>
        </div>
      )}

      {/* 还原 8429 演示场二次确认弹窗 */}
      {showResetConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowResetConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm game-card p-6 space-y-4"
          >
            <div className="space-y-1.5">
              <div className="text-xs font-black text-rose-600">二次防误触确认</div>
              <h3 className="text-base font-black text-slate-800">确认还原 8429 标准演示场？</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                将把 8429 演示课堂的所有学生席位、审核队列与同伴提问重置为标准课前排练初始状态（不会删除其他新建课堂）。
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="btn-game btn-game-white px-4 py-2 rounded-xl text-xs font-bold"
              >
                先不还原
              </button>
              <button
                type="button"
                disabled={resettingDemo}
                onClick={() => void handleResetDemo()}
                className="btn-game btn-game-orange px-4 py-2 rounded-xl text-xs font-black disabled:opacity-50"
              >
                {resettingDemo ? '还原中...' : '确认一键还原'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastBanner message={message} />
    </div>
  );
}
