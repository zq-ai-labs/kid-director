'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Lock,
  Monitor,
  Plus,
  QrCode,
  Repeat,
  RotateCcw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  COURSE_TEMPLATES,
  type ClassroomInsightsResponse,
  type ClassroomMode,
  type SeatDetail,
  type SessionOverview,
  type TemplateCode,
  type TurnSlot,
  type WsEvent,
} from '@kid-director/shared';
import { api, resolveMediaUrl } from '@/lib/api';
import { buildDedicatedPortUrl, buildPortalUrl } from '@/lib/portals';
import { useClassroomWs } from '@/lib/useClassroomWs';
import { AppHeader } from '@/components/AppHeader';
import { QrCodeCard } from '@/components/QrCodeCard';
import { ToastBanner, useToast } from '@/components/Toast';

export default function TeacherConsolePage() {
  const params = useParams<{ session: string }>();
  const sessionParam = params.session || 'sess_demo';
  const { message, showToast } = useToast();

  const [overview, setOverview] = useState<SessionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [privateQrSeat, setPrivateQrSeat] = useState<SeatDetail | null>(null);
  const wsDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [helperDrafts, setHelperDrafts] = useState<Record<string, string>>({});
  const [busySeatId, setBusySeatId] = useState<string | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);

  // 迭代 M4：AI 课中教学洞察、分组筛选与一键复制分发包
  const [insights, setInsights] = useState<ClassroomInsightsResponse | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [seatFilter, setSeatFilter] = useState<'all' | 'alerts' | 'active' | 'done'>('all');
  const [copiedBundle, setCopiedBundle] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const data = await api.getSessionOverview(sessionParam, 'teacher');
      setOverview(data);
      setError(null);
      setHelperDrafts((prev) => {
        const next = { ...prev };
        for (const item of data.seats) {
          if (item.seat.helperRequestText && next[item.seat.id] === undefined) {
            next[item.seat.id] = item.seat.helperRequestText;
          }
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载课堂中控台失败');
    } finally {
      setLoading(false);
    }
  }, [sessionParam]);

  const scheduleLoadOverview = useCallback(() => {
    if (wsDebounceRef.current) clearTimeout(wsDebounceRef.current);
    wsDebounceRef.current = setTimeout(() => {
      void loadOverview();
    }, 250);
  }, [loadOverview]);

  useEffect(() => {
    loadOverview();
    return () => {
      if (wsDebounceRef.current) clearTimeout(wsDebounceRef.current);
    };
  }, [loadOverview]);

  const handleWsEvent = useCallback(
    (ev: WsEvent) => {
      if (ev.type === 'helper:requested') {
        setHelperDrafts((prev) => ({ ...prev, [ev.seatId]: ev.draftText }));
        showToast(`${String(ev.groupNo).padStart(2, '0')} 组发来「请助教帮打字」请求`);
        scheduleLoadOverview();
      } else if (ev.type === 'audit:pending') {
        showToast(`${String(ev.groupNo).padStart(2, '0')} 组有新作品等待严审决策`);
        scheduleLoadOverview();
      } else if (
        ev.type === 'seat:updated' ||
        ev.type === 'session:updated' ||
        ev.type === 'session:lock_changed' ||
        ev.type === 'audit:resolved' ||
        ev.type === 'peer:feedback_added'
      ) {
        scheduleLoadOverview();
      }
    },
    [scheduleLoadOverview, showToast]
  );

  const { connected } = useClassroomWs(overview?.session.id, handleWsEvent, 'teacher');

  const handleSwitchTurn = async (turn: TurnSlot) => {
    if (!overview) return;
    try {
      await api.switchSessionTurn(overview.session.id, turn);
      await loadOverview();
      showToast(
        turn === 'B'
          ? '已开启下半场（B 轮）接力：所有物理工位搭档均拥有独立席位与独立成长档案！'
          : '已切换回上半场（A 轮）视角'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换轮次失败');
    }
  };

  const handleTogglePeerGallery = async () => {
    if (!overview) return;
    try {
      const next = !overview.session.peerGalleryOpen;
      const res = await api.updateSession(overview.session.id, { peerGalleryOpen: next });
      setOverview(res.overview);
      showToast(next ? '已开放同伴画廊！小朋友现在可以互相欣赏并送出好奇提问啦' : '已暂停同伴画廊，请大家专注创作');
    } catch {
      showToast('切换同伴画廊状态失败');
    }
  };

  const handleChangeClassroomMode = async (mode: ClassroomMode) => {
    if (!overview) return;
    try {
      const res = await api.updateSession(overview.session.id, { classroomMode: mode });
      setOverview(res.overview);
      showToast(
        mode === 'rehearsal'
          ? '已切为排练演示模式（学生端开放快捷演示按钮）'
          : mode === 'challenge'
            ? '已切为深度挑战模式（隐藏作弊键，强化自主质检）'
            : '已切为正式引导课模式（隐藏作弊键，空白起笔）'
      );
    } catch {
      showToast('切换课堂模式失败');
    }
  };

  const sortedAndFilteredSeats = useMemo(() => {
    const raw = overview?.seats ?? [];
    const priorityScore = (status: string) =>
      status === 'review' ? 0 : status === 'help' ? 1 : status === 'active' ? 2 : 3;
    const sorted = [...raw].sort((a, b) => {
      const diff = priorityScore(a.seat.status) - priorityScore(b.seat.status);
      return diff !== 0 ? diff : a.seat.groupNo - b.seat.groupNo;
    });
    if (seatFilter === 'alerts') {
      return sorted.filter((i) => i.seat.status === 'review' || i.seat.status === 'help');
    }
    if (seatFilter === 'active') {
      return sorted.filter((i) => i.seat.status === 'active');
    }
    if (seatFilter === 'done') {
      return sorted.filter((i) => i.seat.status === 'done');
    }
    return sorted;
  }, [overview?.seats, seatFilter]);

  const stepDistribution = useMemo(() => {
    const raw = overview?.seats ?? [];
    const total = Math.max(1, raw.length);
    return [
      { step: 1, label: '01 手绘草图', count: raw.filter((i) => i.seat.step === 1).length },
      { step: 2, label: '02 表达核对', count: raw.filter((i) => i.seat.step === 2).length },
      { step: 3, label: '03 挑错改稿', count: raw.filter((i) => i.seat.step === 3).length },
      { step: 4, label: '04 复盘定稿', count: raw.filter((i) => i.seat.step === 4).length },
    ].map((item) => ({ ...item, percent: Math.round((item.count / total) * 100) }));
  }, [overview?.seats]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--muted)]">
        正在连接教师中控指挥台...
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="text-lg font-semibold">{error || '课堂不存在'}</div>
        <a
          href={buildPortalUrl('admin', '/admin')}
          className="px-4 py-2 rounded-xl bg-[#E06D3B] text-white text-xs font-medium"
        >
          返回管理台
        </a>
      </div>
    );
  }

  const { session, seats, metrics } = overview;
  const isPausedAll = session.status === 'paused';
  const isStrict = session.safeMode === 'strict_pre_approve';

  const handleToggleLock = async () => {
    try {
      const nextStatus = isPausedAll ? 'active' : 'paused';
      const res = await api.updateSession(session.id, { status: nextStatus });
      setOverview(res.overview);
      showToast(
        nextStatus === 'paused'
          ? '已冻结全场学生平板，所有学生端已同步锁屏'
          : '已解除全场锁屏，学生可继续创作'
      );
    } catch {
      showToast('操作失败');
    }
  };

  const handleToggleSafeMode = async () => {
    try {
      const nextMode = isStrict ? 'standard' : 'strict_pre_approve';
      const res = await api.updateSession(session.id, { safeMode: nextMode });
      setOverview(res.overview);
      showToast(
        nextMode === 'strict_pre_approve'
          ? '已开启严审模式：学生新作品须经教师放行后才展示'
          : '已切回标准自动审核 + 实时巡检模式'
      );
    } catch {
      showToast('切换审核模式失败');
    }
  };

  const handleSwapAllRoles = async () => {
    try {
      await api.swapAllRoles(session.id);
      await loadOverview();
      showToast('已向全班所有学生平板广播角色互换通知！');
    } catch {
      showToast('广播失败');
    }
  };

  const handleChangeTemplate = async (templateCode: TemplateCode) => {
    try {
      const res = await api.updateSession(session.id, { templateCode });
      setOverview(res.overview);
      showToast(`已将本场课堂主题切换为模块 ${templateCode}`);
    } catch {
      showToast('切换主题失败');
    }
  };

  const handleAddQuota = async (item: SeatDetail) => {
    try {
      await api.updateSeat(item.seat.id, { addQuota: 2 });
      await loadOverview();
      showToast(`已为 ${String(item.seat.groupNo).padStart(2, '0')} 组增加 2 次创作配额`);
    } catch {
      showToast('加配额失败');
    }
  };

  const handleReviewDecision = async (item: SeatDetail, approved: boolean) => {
    const latestVer = item.creation?.versions[item.creation.versions.length - 1];
    if (!latestVer) return;
    setBusySeatId(item.seat.id);
    try {
      await api.reviewVersion(item.seat.id, latestVer.versionNo, { approved });
      await loadOverview();
      showToast(
        approved
          ? `已放行 ${String(item.seat.groupNo).padStart(2, '0')} 组作品`
          : `已拦截异常画面并为 ${String(item.seat.groupNo).padStart(2, '0')} 组自动安全重绘`
      );
    } catch {
      showToast('审核操作失败');
    } finally {
      setBusySeatId(null);
    }
  };

  const handlePushHelper = async (item: SeatDetail) => {
    const text = (helperDrafts[item.seat.id] ?? item.seat.helperRequestText ?? '').trim();
    if (!text) {
      showToast('请先填写需要推送给学生的核对文字');
      return;
    }
    setBusySeatId(item.seat.id);
    try {
      await api.updateSeat(item.seat.id, { pushHelperText: text });
      await loadOverview();
      showToast(`已将修正文字推送到 ${String(item.seat.groupNo).padStart(2, '0')} 组学生屏幕！`);
    } catch {
      showToast('推送失败');
    } finally {
      setBusySeatId(null);
    }
  };

  const handleProjectToScreen = async (item: SeatDetail) => {
    try {
      const res = await api.updateSession(session.id, {
        screenMode: 'triptych',
        activeShowcaseSeatId: item.seat.id,
      });
      setOverview(res.overview);
      showToast(
        `已实时推送 ${String(item.seat.groupNo).padStart(2, '0')} 组至大屏三联展厅（大屏端同步刷新）`
      );
    } catch {
      showToast('投屏失败');
    }
  };

  const handleFetchAiInsights = async () => {
    if (insightsLoading) return;
    setInsightsLoading(true);
    try {
      const data = await api.getSessionAiInsights(session.id);
      setInsights(data);
      showToast(`AI 课中教学洞察已更新（${data.llmModel}）`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '生成 AI 教学洞察失败');
    } finally {
      setInsightsLoading(false);
    }
  };

  const handleCopyDistributionBundle = async () => {
    const studentPath = `/s/${session.joinCode}`;
    const screenPath = `/screen/${session.id}`;
    const parentPath = `/p/${seats[1]?.seat.anonCode || seats[0]?.seat.anonCode || 'SZ-028'}`;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const lines = [
      `【KidDirector 课堂分发清单】`,
      `课堂：${session.title}`,
      `4 位教室码：${session.joinCode}`,
      `- 学生创作端：${origin ? `${origin.replace(/:3102$/, ':3101')}${studentPath}` : buildDedicatedPortUrl('student', studentPath)}`,
      `- 教室大屏展厅：${origin ? `${origin.replace(/:3102$/, ':3103')}${screenPath}` : buildDedicatedPortUrl('screen', screenPath)}`,
      `- 家长成长档案示例：${origin ? `${origin.replace(/:3102$/, ':3104')}${parentPath}` : buildDedicatedPortUrl('parent', parentPath)}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(lines);
      setCopiedBundle(true);
      showToast('已复制本场课堂全套分发链接包，可直接发给助教与大屏电脑');
      setTimeout(() => setCopiedBundle(false), 1800);
    } catch {
      showToast('复制失败，请手动复制弹窗内二维码链接');
    }
  };

  const handleExportReport = async () => {
    try {
      const report = await api.getSessionReport(session.id);
      const mdLines = [
        `# KidDirector 课堂脱敏教学复盘报告`,
        ``,
        `- **课堂名称**：${report.session.title}`,
        `- **教室码**：${report.session.joinCode}`,
        `- **主题模块**：${report.templateTitle}`,
        `- **导出时间**：${new Date(report.exportedAt).toLocaleString('zh-CN')}`,
        `- **隐私声明**：${report.privacyStatement}`,
        ``,
        `## 核心教学验收指标`,
        `- 独立完成有效修改 ≥1 次：${report.metrics.revisedSeatsCount} / ${report.metrics.totalSeats} (${report.metrics.revisedRatePercent}%)`,
        `- 儿童口语同音纠偏次数：${report.metrics.asrCorrectionCount} 次`,
        `- 内容安全护栏拦截次数：${report.metrics.safetyBlockCount} 次`,
        `- 本场估算 API 费用：¥${(report.metrics.apiCostCents / 100).toFixed(2)}`,
        ``,
        `## 各匿名小组创作与把关摘要`,
        ...report.groups.map(
          (g) =>
            `### ${String(g.groupNo).padStart(2, '0')} 组 · ${g.members}（档案 ${g.anonCode}）\n- 作品：《${g.workTitle}》\n- 迭代版本：${g.versionsCount} 版（定向修改 ${g.revisionsCount} 次） · 同伴金点子 ${g.stickersCount} 枚 · 徽章：${g.teacherBadge}\n- 原始创意：${g.ideaText || '（未填写）'}\n- 抓错与修改：${g.myChangeText || '（未填写）'}\n`
        ),
      ];
      const blob = new Blob([mdLines.join('\n')], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `KidDirector-${report.session.joinCode}-复盘报告.md`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`已导出脱敏教学复盘报告（KidDirector-${report.session.joinCode}-复盘报告.md）`);
    } catch {
      showToast('导出复盘报告失败');
    }
  };

  const handleResetDemo = async () => {
    if (resettingDemo) return;
    setResettingDemo(true);
    try {
      const res = await api.resetDemoSession();
      setOverview(res.overview);
      setHelperDrafts({});
      showToast('已一键还原 8429 演示课堂到标准 4 组初始排练状态！');
    } catch {
      showToast('重置演示场失败');
    } finally {
      setResettingDemo(false);
    }
  };

  return (
    <div className="min-h-screen game-world-teacher flex flex-col">
      <AppHeader
        active="teacher"
        joinCode={session.joinCode}
        sessionId={session.id}
        alertCount={metrics.pendingAlertsCount}
        wsConnected={connected}
        rightSlot={
          <select
            value={session.templateCode}
            onChange={(e) => handleChangeTemplate(e.target.value as TemplateCode)}
            aria-label="切换本场课程主题"
            className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs font-medium focus:outline-none focus:border-[#E06D3B]"
          >
            {COURSE_TEMPLATES.map((t) => (
              <option key={t.code} value={t.code}>
                模块 {t.code} · {t.title.length > 8 ? `${t.title.slice(0, 8)}…` : t.title}
              </option>
            ))}
          </select>
        }
      />

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* 顶部主控操作栏 */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>
                实时课中监控 · 教室码{' '}
                <strong className="font-mono text-[var(--ink)]">{session.joinCode}</strong> · {session.title}
              </span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight mt-1">教师中控指挥台</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={insightsLoading}
              onClick={handleFetchAiInsights}
              className="btn-game btn-game-gold px-3.5 py-2 rounded-2xl text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{insightsLoading ? 'AI 分析全班学情中...' : 'AI 课中教学洞察'}</span>
            </button>

            <a
              href={buildPortalUrl('screen', `/screen/${session.id}`)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-game btn-game-sky px-3.5 py-2 rounded-2xl text-xs font-extrabold flex items-center gap-1.5"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>独立窗口开大屏</span>
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>

            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="btn-game btn-game-white px-3.5 py-2 rounded-2xl text-xs font-bold flex items-center gap-1.5"
            >
              <QrCode className="w-3.5 h-3.5 text-orange-500" />
              <span>扫码入座 / 家长码</span>
            </button>

            <button
              type="button"
              onClick={handleExportReport}
              className="px-3.5 py-2 rounded-xl bg-white border border-[var(--border)] text-xs font-medium flex items-center gap-1.5 hover:border-zinc-400 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出复盘报告</span>
            </button>

            {session.id === 'sess_demo' && (
              <button
                type="button"
                disabled={resettingDemo}
                onClick={handleResetDemo}
                className="px-3.5 py-2 rounded-xl bg-white border border-[var(--border)] text-xs font-medium flex items-center gap-1.5 hover:border-zinc-400 disabled:opacity-50 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{resettingDemo ? '还原中...' : '重置演示场'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleSafeMode}
              className={`px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition ${
                isStrict
                  ? 'bg-[#E06D3B]/10 border-[#E06D3B]/40 text-[#E06D3B]'
                  : 'bg-white border-[var(--border)] hover:border-zinc-400'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{isStrict ? '严审先审后显：已开启' : '自动审核 + 实时巡检'}</span>
            </button>

            <select
              value={session.classroomMode || 'guided'}
              onChange={(e) => void handleChangeClassroomMode(e.target.value as ClassroomMode)}
              className="px-3 py-2 rounded-xl bg-white border border-[var(--border)] text-xs font-medium focus:outline-none focus:border-[#E06D3B]"
              title="切换课堂防作弊脚手架模式"
            >
              <option value="guided">正式引导课（去作弊）</option>
              <option value="challenge">深度挑战课（严自主）</option>
              <option value="rehearsal">排练演示课（含快捷）</option>
            </select>

            <button
              type="button"
              onClick={() => void handleSwitchTurn(session.activeTurn === 'B' ? 'A' : 'B')}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition ${
                session.activeTurn === 'B'
                  ? 'bg-sky-50 border-sky-300 text-sky-700'
                  : 'bg-white border-[var(--border)] hover:border-sky-400'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>{session.activeTurn === 'B' ? '当前下半场 B 轮（点回 A 轮）' : '开启下半场 B 轮独立接力'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleTogglePeerGallery()}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition ${
                session.peerGalleryOpen
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-[var(--border)] hover:border-amber-400'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{session.peerGalleryOpen ? '同伴画廊：已开放' : '开启同伴画廊互赏'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleLock}
              className={`btn-game px-4 py-2 rounded-2xl text-xs font-extrabold flex items-center gap-1.5 ${
                isPausedAll ? 'btn-game-mint' : 'btn-game-orange'
              }`}
            >
              {isPausedAll ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{isPausedAll ? '解除全场平板锁屏' : '一键冻结全场平板'}</span>
            </button>
          </div>
        </div>

        {/* 锁屏提示横幅 */}
        {isPausedAll && (
          <div className="px-4 py-3 rounded-2xl bg-[#E06D3B]/10 border border-[#E06D3B]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#E06D3B] flex items-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              全班 {seats.length} 组学生平板已进入【请抬头看教室大屏】锁定状态，服务端已同步阻止生成调用
            </span>
            <button
              type="button"
              onClick={handleToggleLock}
              className="font-semibold underline text-[#E06D3B]"
            >
              立即解锁
            </button>
          </div>
        )}

        {/* 单条扁平核心验收指标条 */}
        <div className="bg-white border border-[var(--border)] rounded-2xl grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[var(--border)]">
          <div className="p-4">
            <div className="text-xs text-[var(--muted)]">独立完成有效修改 ≥1 次</div>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-semibold font-mono tabular-nums">
                {metrics.revisedSeatsCount} / {metrics.totalSeats}
              </span>
              <span
                className={`text-xs font-medium ${
                  metrics.revisedRatePercent >= 75 ? 'text-emerald-600' : 'text-[#E06D3B]'
                }`}
              >
                {metrics.revisedRatePercent}%
              </span>
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-[var(--muted)]">儿童口语同音纠偏</div>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-semibold font-mono tabular-nums">
                {metrics.asrCorrectionCount} 次
              </span>
              <span className="text-xs text-[var(--muted)]">保留原意零篡改</span>
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-[var(--muted)]">内容安全护栏拦截</div>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-semibold font-mono tabular-nums">
                {metrics.safetyBlockCount} 次
              </span>
              <span className="text-xs text-[var(--muted)]">待处理警报 {metrics.pendingAlertsCount}</span>
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-[var(--muted)]">本场 API 实时估算</div>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-semibold font-mono tabular-nums">
                ¥{(metrics.apiCostCents / 100).toFixed(2)}
              </span>
              <span className="text-xs text-[var(--muted)]">T+7 自动清理</span>
            </div>
          </div>
        </div>

        {/* AI 课中教学洞察卡片（DeepSeek V4.1 脱敏实时学情分析） */}
        {insights && (
          <section className="rounded-3xl bg-white border border-[#E06D3B]/35 p-5 shadow-[0_8px_28px_rgb(0,0,0,0.04)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E06D3B]/10 text-[#E06D3B] text-xs font-semibold">
                  <Sparkles className="w-3.5 h-3.5" />
                  AI 课中教学洞察 · {insights.llmModel}
                </span>
                <span className="text-xs font-semibold text-[var(--ink)]">{insights.headline}</span>
              </div>
              <button
                type="button"
                onClick={() => setInsights(null)}
                className="text-xs text-[var(--muted)] hover:text-[var(--ink)]"
              >
                收起
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
              <div className="lg:col-span-5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-3.5 space-y-2">
                <div className="font-semibold text-[var(--ink)]">优先巡场辅导建议</div>
                {insights.priorityGroups.map((pg, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-white border border-[var(--border)] space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#E06D3B]">{pg.groupLabel}</span>
                      <span className="text-[11px] text-[var(--muted)]">{pg.issue}</span>
                    </div>
                    <p className="text-[11px] text-[var(--ink)] leading-relaxed">{pg.actionTip}</p>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-4 rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-3.5 flex flex-col justify-between gap-2">
                <div className="space-y-1.5">
                  <div className="font-semibold text-[var(--ink)]">下一环节主讲口播参考话术</div>
                  <p className="text-xs text-[var(--ink)] leading-relaxed">“{insights.nextTalkTrack}”</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(insights.nextTalkTrack);
                      showToast('已复制引导话术');
                    } catch {
                      showToast('复制失败');
                    }
                  }}
                  className="self-start px-2.5 py-1 rounded-lg bg-white border border-[var(--border)] hover:border-[#E06D3B] text-[11px] font-medium inline-flex items-center gap-1 transition"
                >
                  <Copy className="w-3 h-3" />
                  <span>复制话术</span>
                </button>
              </div>

              <div className="lg:col-span-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-3.5 space-y-1.5">
                <div className="font-semibold text-[var(--ink)]">推荐大屏对比示范</div>
                <p className="text-xs text-[var(--muted)] leading-relaxed">{insights.showcaseHighlight}</p>
              </div>
            </div>
          </section>
        )}

        {/* 全班 4 步进度漏斗 + 智能待办置顶筛选条 */}
        <section className="rounded-2xl bg-white border border-[var(--border)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
            {stepDistribution.map((s) => (
              <div key={s.step} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--muted)] font-medium">{s.label}</span>
                  <span className="font-mono font-semibold text-[var(--ink)]">{s.count} 组</span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#E06D3B] transition-all duration-300"
                    style={{ width: `${s.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {(
              [
                { key: 'all', label: `全部 (${seats.length})` },
                { key: 'alerts', label: `待处理 (${metrics.pendingAlertsCount})` },
                {
                  key: 'active',
                  label: `创作中 (${seats.filter((i) => i.seat.status === 'active').length})`,
                },
                {
                  key: 'done',
                  label: `已定稿 (${seats.filter((i) => i.seat.status === 'done').length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSeatFilter(tab.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                  seatFilter === tab.key
                    ? 'bg-[#18181B] text-white'
                    : 'bg-[var(--bg)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </section>

        {/* 高画质导演监视器网格（待严审与求助自动置顶） */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {sortedAndFilteredSeats.length === 0 ? (
            <div className="md:col-span-2 rounded-3xl bg-white border border-[var(--border)] p-10 text-center text-xs text-[var(--muted)]">
              当前筛选条件下暂无小组，可切换回「全部」查看实时画面。
            </div>
          ) : (
            sortedAndFilteredSeats.map((item) => {
            const { seat, creation } = item;
            const latestVer = creation?.versions[creation.versions.length - 1];
            const coverImg = latestVer?.outputUrl || creation?.sketchUrl || '/demo/v2.jpg';
            const totalQuota = session.maxQuotaPerSeat + seat.extraQuota;
            const revisions = Math.max(0, (creation?.versions.length ?? 0) - 1);
            const isBusy = busySeatId === seat.id;

            const stageText =
              seat.status === 'review'
                ? '待教师决策'
                : seat.status === 'help'
                  ? '请求助教打字'
                  : seat.status === 'done'
                    ? '已定稿提交'
                    : `Step 0${seat.step} · V${creation?.versions.length ?? 0}`;

            return (
              <div
                key={seat.id}
                className={`bg-white border rounded-3xl overflow-hidden shadow-[0_8px_30px_rgb(0,0,0,0.03)] flex flex-col ${
                  seat.status === 'review'
                    ? 'border-[#E06D3B]/65'
                    : seat.status === 'help'
                      ? 'border-sky-500/55'
                      : 'border-[var(--border)]'
                }`}
              >
                <div className="relative aspect-[16/9] bg-black/5 overflow-hidden">
                  <img
                    src={resolveMediaUrl(coverImg)}
                    alt={seat.workTitle}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                  <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full glass-dark text-white text-xs font-medium">
                      {String(seat.groupNo).padStart(2, '0')} 组 · {seat.nickname} & {seat.partnerNickname}
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                        seat.status === 'review'
                          ? 'bg-[#E06D3B] text-white'
                          : seat.status === 'help'
                            ? 'bg-sky-600 text-white'
                            : seat.status === 'done'
                              ? 'bg-emerald-600/90 text-white'
                              : 'glass-dark text-white'
                      }`}
                    >
                      {stageText}
                    </span>
                  </div>
                  <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between text-white">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{seat.workTitle}</div>
                      <div className="text-xs text-white/75 truncate">{seat.statusNote}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddQuota(item)}
                      className="shrink-0 ml-2 px-2.5 py-1 rounded-full glass-dark text-xs hover:bg-white/20 transition inline-flex items-center gap-1"
                      title="为该组增加 2 次创作配额"
                    >
                      <span>
                        已用 {seat.quotaUsed}/{totalQuota}
                      </span>
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* 底部极简干预条 */}
                <div className="p-4 flex flex-wrap items-center justify-between gap-2.5">
                  {seat.status === 'review' ? (
                    <>
                      <div className="text-xs font-medium text-[#E06D3B] flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{latestVer?.auditNote || '严审等待教师人工决策'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReviewDecision(item, false)}
                          className="px-3.5 py-1.5 rounded-xl bg-[#E06D3B] text-white text-xs font-medium hover:bg-[#cf5e2e] disabled:opacity-50 transition"
                        >
                          拦截并安全重绘
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReviewDecision(item, true)}
                          className="px-3 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs font-medium hover:border-zinc-400"
                        >
                          放行
                        </button>
                      </div>
                    </>
                  ) : seat.status === 'help' ? (
                    <div className="w-full space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={helperDrafts[seat.id] ?? seat.helperRequestText ?? ''}
                          onChange={(e) =>
                            setHelperDrafts((prev) => ({ ...prev, [seat.id]: e.target.value }))
                          }
                          placeholder="输入修正后的清晰中文描述..."
                          className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-sky-500"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePushHelper(item)}
                          className="px-3.5 py-2 rounded-xl bg-[#18181B] text-white text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5"
                        >
                          <Send className="w-3 h-3" />
                          <span>推送到 {String(seat.groupNo).padStart(2, '0')} 组核对</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-[var(--muted)]">助教快捷短语：</span>
                        {[
                          '保留主角造型不变，把背景换成温暖灯笼和深圳湾夜景',
                          '保留草图主体，修正手部与道具细节，改为柔和温暖绘本风',
                          overview.template.defaultPrompt,
                        ].map((preset, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              setHelperDrafts((prev) => ({ ...prev, [seat.id]: preset }))
                            }
                            className="px-2 py-0.5 rounded-full bg-[var(--bg)] border border-[var(--border)] hover:border-sky-500 text-[var(--ink)] transition"
                          >
                            {['+ 调暖背景', '+ 修正细节', '+ 填入本课示范'][idx]}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      <span className="text-xs text-[var(--muted)]">
                        工位 {String(seat.stationNo || seat.groupNo).padStart(2, '0')}·{seat.turnSlot} 轮 · 改稿{' '}
                        <strong className="text-[var(--ink)]">{revisions}</strong> 次 · 档案{' '}
                        <span className="font-mono">{seat.anonCode}</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleProjectToScreen(item)}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition ${
                            session.activeShowcaseSeatId === seat.id
                              ? 'bg-[#E06D3B]/10 border-[#E06D3B]/40 text-[#E06D3B]'
                              : 'bg-[var(--bg)] border-[var(--border)] hover:border-zinc-400'
                          }`}
                        >
                          <Monitor className="w-3.5 h-3.5" />
                          <span>{session.activeShowcaseSeatId === seat.id ? '大屏展示中' : '投至大屏'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrivateQrSeat(item)}
                          className="px-2.5 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B] text-xs font-medium flex items-center gap-1 transition"
                          title="一对一出示该孩子的私密家长领取二维码"
                        >
                          <QrCode className="w-3.5 h-3.5 text-[#E06D3B]" />
                          <span>发家长码</span>
                        </button>
                        <a
                          href={buildPortalUrl('parent', `/p/${seat.anonCode || 'SZ-028'}`)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] hover:border-zinc-400 text-xs font-medium flex items-center gap-1.5 transition"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>画册</span>
                        </a>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })
          )}
        </div>
      </main>

      <ToastBanner message={message} />

      {/* 逐家一对一私密家长画册二维码弹窗（严禁在大屏混晒全班档案码） */}
      {privateQrSeat && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-[var(--border)] rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-emerald-700">一对一私密领取 · 严守儿童隐私</div>
                <h3 className="text-base font-bold mt-0.5">
                  {privateQrSeat.seat.nickname}（{privateQrSeat.seat.anonCode}）专属画册码
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPrivateQrSeat(null)}
                className="w-8 h-8 rounded-full bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <QrCodeCard
              path={`/p/${privateQrSeat.seat.anonCode}`}
              portal="parent"
              title={`${privateQrSeat.seat.nickname} 的独立成长画册`}
              subtitle={`仅含已审核作品 · 工位 ${String(privateQrSeat.seat.stationNo || privateQrSeat.seat.groupNo).padStart(2, '0')} (${privateQrSeat.seat.turnSlot} 轮)`}
            />
          </div>
        </div>
      )}

      {/* 局域网扫码入座 & 家长画册二维码弹窗 */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white border border-[var(--border)] rounded-3xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-[#E06D3B]">线下教室同 Wi-Fi 一键扫码直连</div>
                <h3 className="text-lg font-semibold mt-0.5">
                  教室码 {session.joinCode} · 学生入座码与家长画册码
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="w-8 h-8 rounded-full bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <QrCodeCard
                path={`/s/${session.joinCode}`}
                portal="student"
                title="学生平板扫码入座"
                subtitle={`iPad 相机扫一扫直达 ${session.joinCode} 号教室`}
              />
              <QrCodeCard
                path={`/p/${seats[1]?.seat.anonCode || seats[0]?.seat.anonCode || 'SZ-028'}`}
                portal="parent"
                title="家长微信扫码看成长档案"
                subtitle="零注册零正脸 · 课后即扫即领艺术画册"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={handleCopyDistributionBundle}
                className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B] text-xs font-medium inline-flex items-center gap-1.5 transition"
              >
                {copiedBundle ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedBundle ? '已复制本场分发链接包' : '一键复制全套分发链接包'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="px-4 py-2 rounded-xl bg-[#18181B] text-white text-xs font-medium"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
