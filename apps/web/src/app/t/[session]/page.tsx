'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Lock,
  Monitor,
  MoreHorizontal,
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
  Wand2,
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
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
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

  useEffect(() => {
    if (!showQrModal && !privateQrSeat && !showResetConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowQrModal(false);
        setPrivateQrSeat(null);
        setShowResetConfirm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showQrModal, privateQrSeat, showResetConfirm]);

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
      <div className="min-h-screen game-world-teacher flex items-center justify-center p-6">
        <div className="game-card px-8 py-6 flex flex-col items-center gap-3 text-center">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-white shadow-md bg-sky-50 anim-float-slow">
            <img src="/mascots/director-hero.jpg" alt="闪电猫" className="w-full h-full object-cover" />
          </div>
          <div className="text-sm font-black text-slate-700">正在连接教师导演中控台...</div>
        </div>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="min-h-screen game-world-teacher flex flex-col items-center justify-center p-6 text-center">
        <div className="game-card p-7 max-w-md w-full space-y-5">
          <div className="w-20 h-20 mx-auto rounded-3xl overflow-hidden border-4 border-white shadow-lg bg-sky-50">
            <img src="/mascots/director-listening.jpg" alt="课堂不存在" className="w-full h-full object-cover" />
          </div>
          <div className="space-y-1.5">
            <div className="text-xl font-black text-slate-800">{error || '该课堂场次不存在或已归档'}</div>
            <p className="text-xs font-medium text-slate-500">
              您可以返回管理台新建课堂，或打开 8429 标准演示场中控台。
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <a
              href={buildPortalUrl('admin', '/admin')}
              className="btn-game btn-game-orange h-11 px-4 rounded-2xl text-xs font-black inline-flex items-center justify-center"
            >
              返回系统管理台
            </a>
            <a
              href={buildPortalUrl('teacher', '/t/sess_demo')}
              className="btn-game btn-game-sky h-11 px-4 rounded-2xl text-xs font-black inline-flex items-center justify-center"
            >
              打开 8429 演示场
            </a>
          </div>
        </div>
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
      showToast('AI 课中教学洞察已刷新！');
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
      setShowResetConfirm(false);
      showToast('已一键还原 8429 演示课堂到标准初始排练状态！');
    } catch {
      showToast('重置演示场失败');
    } finally {
      setResettingDemo(false);
    }
  };

  // 词级快捷纠偏映射：与后端少儿口语同音词表保持同步，命中后老师一点即可替换
  const getWordQuickFixes = (draft: string): Array<{ from: string; to: string }> => {
    const pairs: Array<{ from: string; to: string }> = [
      { from: '星师', to: '醒狮' },
      { from: '醒师', to: '醒狮' },
      { from: '马莲', to: '马年' },
      { from: '深正弯', to: '深圳湾' },
      { from: '深圳弯', to: '深圳湾' },
      { from: '白鹿', to: '白鹭' },
      { from: '橘帽', to: '橘猫' },
      { from: '恐容', to: '恐龙' },
      { from: '公夫茶', to: '功夫茶' },
      { from: '红树零', to: '红树林' },
      { from: '机器仁', to: '机器人' },
    ];
    return pairs.filter((p) => draft.includes(p.from));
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
            className="max-w-[162px] sm:max-w-[280px] truncate px-2.5 py-1.5 rounded-xl bg-sky-50/90 border border-sky-200 text-xs font-bold text-slate-700 focus:outline-none focus:border-orange-400"
          >
            {COURSE_TEMPLATES.map((t) => (
              <option key={t.code} value={t.code}>
                模块 {t.code} · {t.title}
              </option>
            ))}
          </select>
        }
      />

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 space-y-4 game-scene-enter">
        {/* 精简 1 行课堂导播指挥栏（释放 75%+ 首屏空间给学生监视网格） */}
        <section className="game-card-soft px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2.5 py-1 rounded-xl bg-orange-100 text-orange-800 font-mono text-xs font-black whitespace-nowrap shrink-0">
                教室 {session.joinCode}
              </span>
              <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-800 truncate">
                {session.title}
              </h1>
            </div>
            <select
              value={session.classroomMode || 'guided'}
              onChange={(e) => void handleChangeClassroomMode(e.target.value as ClassroomMode)}
              aria-label="切换课堂模式"
              className="h-8 px-2.5 rounded-xl bg-sky-50/80 border border-sky-200 text-xs font-bold text-sky-900 focus:outline-none focus:border-orange-400"
            >
              <option value="guided">正式引导课</option>
              <option value="challenge">深度挑战课</option>
              <option value="rehearsal">排练演示课</option>
            </select>
            {isStrict && (
              <span className="px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-[11px] font-extrabold text-orange-700 inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>严审先审后显</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSwitchTurn(session.activeTurn === 'B' ? 'A' : 'B')}
              className={`btn-game h-9 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 ${
                session.activeTurn === 'B' ? 'btn-game-sky' : 'btn-game-white'
              }`}
              title="切换全班 A/B 轮搭档接力"
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>{session.activeTurn === 'B' ? 'B 轮接力中' : '切 B 轮接力'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleTogglePeerGallery()}
              className="btn-game btn-game-white h-9 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  session.peerGalleryOpen ? 'bg-amber-500' : 'bg-slate-300'
                }`}
              />
              <Users className="w-3.5 h-3.5 text-amber-600" />
              <span>{session.peerGalleryOpen ? '画廊已开' : '开同伴画廊'}</span>
            </button>

            <a
              href={buildPortalUrl('screen', `/screen/${session.id}`)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-game btn-game-white h-9 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Monitor className="w-3.5 h-3.5 text-sky-600" />
              <span>开大屏</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>

            <button
              type="button"
              disabled={insightsLoading}
              onClick={handleFetchAiInsights}
              className="btn-game btn-game-white h-9 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5 text-orange-500" />
              <span>{insightsLoading ? '分析中...' : 'AI 洞察'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleLock}
              className={`btn-game h-9 px-3.5 rounded-xl text-xs font-black inline-flex items-center gap-1.5 ${
                isPausedAll ? 'btn-game-mint' : 'btn-game-orange'
              }`}
            >
              {isPausedAll ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{isPausedAll ? '解除锁屏' : '冻结全场'}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                aria-label="更多课堂工具"
                className="btn-game btn-game-white h-9 px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1"
              >
                <MoreHorizontal className="w-4 h-4" />
                <span className="hidden sm:inline">更多</span>
                <ChevronDown className="w-3 h-3 opacity-60" />
              </button>

              {showMoreMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowMoreMenu(false)} />
                  <div className="absolute right-0 mt-2 w-52 z-40 rounded-2xl bg-white border-2 border-sky-100 shadow-xl p-1.5 space-y-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowQrModal(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-sky-50 text-left font-bold text-slate-700 flex items-center gap-2"
                    >
                      <QrCode className="w-3.5 h-3.5 text-orange-500" />
                      <span>扫码入座 / 家长码</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        void handleToggleSafeMode();
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-sky-50 text-left font-bold text-slate-700 flex items-center gap-2"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{isStrict ? '切回标准自动审核' : '开启严审先审后显'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        void handleSwapAllRoles();
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-sky-50 text-left font-bold text-slate-700 flex items-center gap-2"
                    >
                      <Repeat className="w-3.5 h-3.5 text-sky-600" />
                      <span>广播全班互换角色</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        void handleExportReport();
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-sky-50 text-left font-bold text-slate-700 flex items-center gap-2"
                    >
                      <Download className="w-3.5 h-3.5 text-indigo-600" />
                      <span>导出脱敏复盘报告</span>
                    </button>
                    {session.id === 'sess_demo' && (
                      <div className="pt-1 mt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            setShowResetConfirm(true);
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-rose-50 text-left font-bold text-rose-600 flex items-center gap-2"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>重置 8429 演示场...</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {isPausedAll && (
          <div className="px-4 py-2.5 rounded-2xl bg-orange-50 border-2 border-orange-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-orange-800 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              全班 {seats.length} 个席位已进入「请抬头看教室大屏」锁屏态，服务端已同步阻止生成调用
            </span>
            <button
              type="button"
              onClick={handleToggleLock}
              className="px-3 py-1 rounded-full bg-orange-500 text-white font-bold"
            >
              立即解锁
            </button>
          </div>
        )}

        {/* 单行合并实时遥测 + 进度 + 待办置顶筛选条 */}
        <section className="game-card-soft px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <div className="inline-flex items-baseline gap-1.5">
              <span className="text-slate-500 font-semibold">有效改稿</span>
              <span className="font-mono font-black text-slate-800">
                {metrics.revisedSeatsCount}/{metrics.totalSeats}
              </span>
              <span
                className={`text-[11px] font-extrabold ${
                  metrics.revisedRatePercent >= 75 ? 'text-emerald-600' : 'text-orange-600'
                }`}
              >
                ({metrics.revisedRatePercent}%)
              </span>
            </div>
            <span className="hidden sm:inline text-slate-200">|</span>
            <div className="inline-flex items-baseline gap-1.5">
              <span className="text-slate-500 font-semibold">同音纠偏</span>
              <span className="font-mono font-black text-slate-800">{metrics.asrCorrectionCount} 次</span>
            </div>
            <span className="hidden sm:inline text-slate-200">|</span>
            <div className="inline-flex items-baseline gap-1.5">
              <span className="text-slate-500 font-semibold">护栏拦截</span>
              <span className="font-mono font-black text-slate-800">{metrics.safetyBlockCount} 次</span>
            </div>
            <span className="hidden sm:inline text-slate-200">|</span>
            <div className="inline-flex items-baseline gap-1.5">
              <span className="text-slate-500 font-semibold">估算费用</span>
              <span className="font-mono font-black text-slate-800">
                ¥{(metrics.apiCostCents / 100).toFixed(2)}
              </span>
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-1.5 text-[11px] font-bold">
            {stepDistribution.map((s) => (
              <span
                key={s.step}
                className="px-2 py-0.5 rounded-lg bg-sky-50 border border-sky-100 text-slate-600"
              >
                {s.label.slice(3)} <strong className="text-sky-700 font-mono">{s.count}</strong>
              </span>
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
            ).map((tab) => {
              const isAlertTab = tab.key === 'alerts' && metrics.pendingAlertsCount > 0;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setSeatFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${
                    seatFilter === tab.key
                      ? isAlertTab
                        ? 'bg-orange-500 text-white shadow-xs'
                        : 'bg-slate-800 text-white shadow-xs'
                      : isAlertTab
                        ? 'bg-orange-50 border border-orange-300 text-orange-700 hover:bg-orange-100'
                        : 'bg-white border border-slate-200 text-slate-600 hover:border-sky-300'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* AI 课中教学洞察卡片（脱敏实时学情分析） */}
        {insights && (
          <section className="game-card p-5 border-orange-200/90 space-y-4 anim-pop">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100 text-orange-800 text-xs font-black">
                  <Sparkles className="w-3.5 h-3.5" />
                  AI 课中教学洞察 · 实时学情助教
                </span>
                <span className="text-sm font-black text-slate-800">{insights.headline}</span>
              </div>
              <button
                type="button"
                onClick={() => setInsights(null)}
                className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-600 transition"
              >
                收起
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
              <div className="lg:col-span-5 rounded-2xl bg-sky-50/75 border border-sky-200/80 p-3.5 space-y-2">
                <div className="font-black text-sky-900">优先巡场辅导建议</div>
                {insights.priorityGroups.map((pg, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-white border border-sky-100 space-y-0.5 shadow-2xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-orange-600">{pg.groupLabel}</span>
                      <span className="text-[11px] font-bold text-slate-500">{pg.issue}</span>
                    </div>
                    <p className="text-[11px] font-medium text-slate-700 leading-relaxed">{pg.actionTip}</p>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-4 rounded-2xl bg-amber-50/75 border border-amber-200/80 p-3.5 flex flex-col justify-between gap-2.5">
                <div className="space-y-1.5">
                  <div className="font-black text-amber-900">下一环节主讲口播参考话术</div>
                  <p className="text-xs font-medium text-slate-700 leading-relaxed">“{insights.nextTalkTrack}”</p>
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
                  className="btn-game btn-game-cream self-start px-3 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  <span>复制话术</span>
                </button>
              </div>

              <div className="lg:col-span-3 rounded-2xl bg-emerald-50/75 border border-emerald-200/80 p-3.5 space-y-1.5">
                <div className="font-black text-emerald-900">推荐大屏对比示范</div>
                <p className="text-xs font-medium text-slate-700 leading-relaxed">{insights.showcaseHighlight}</p>
              </div>
            </div>
          </section>
        )}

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
            const draftVal = helperDrafts[seat.id] ?? seat.helperRequestText ?? '';
            const wordFixes = seat.status === 'help' ? getWordQuickFixes(draftVal) : [];

            const stageText =
              seat.status === 'review'
                ? '待人工放行'
                : seat.status === 'help'
                  ? '呼叫助教纠偏'
                  : seat.status === 'done'
                    ? '已登台定稿'
                    : `第 ${seat.step} 关 · 第 ${creation?.versions.length ?? 0} 版`;

            return (
              <div
                key={seat.id}
                className={`game-card overflow-hidden flex flex-col ${
                  seat.status === 'review'
                    ? 'ring-2 ring-orange-400/80'
                    : seat.status === 'help'
                      ? 'ring-2 ring-sky-400/80'
                      : ''
                }`}
              >
                <div className="relative aspect-[16/9] w-full bg-slate-200 overflow-hidden">
                  <img
                    src={resolveMediaUrl(coverImg)}
                    alt={seat.workTitle}
                    loading="eager"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent" />
                  <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-full glass-dark text-white text-xs font-bold">
                      {String(seat.stationNo || seat.groupNo).padStart(2, '0')}号工位·{seat.turnSlot}轮 · {seat.nickname} & {seat.partnerNickname}
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-extrabold shadow-sm ${
                        seat.status === 'review'
                          ? 'bg-orange-500 text-white'
                          : seat.status === 'help'
                            ? 'bg-sky-500 text-white'
                            : seat.status === 'done'
                              ? 'bg-emerald-500 text-white'
                              : 'glass-dark text-white'
                      }`}
                    >
                      {stageText}
                    </span>
                  </div>
                  <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between text-white">
                    <div className="min-w-0">
                      <div className="text-sm font-black truncate">{seat.workTitle}</div>
                      <div className="text-xs text-white/80 truncate">
                        {seat.status === 'review' ? '已拦截未公开，等待老师复核放行' : seat.statusNote}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddQuota(item)}
                      className="shrink-0 ml-2 px-2.5 py-1 rounded-full glass-dark text-xs font-bold hover:bg-white/25 transition inline-flex items-center gap-1"
                      title="为该工位增加 2 次创作配额"
                    >
                      <span>
                        配额 {seat.quotaUsed}/{totalQuota}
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
                          className="btn-game btn-game-orange px-3.5 py-1.5 rounded-xl text-xs font-extrabold disabled:opacity-50"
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
                      <div className="flex items-start gap-2">
                        <textarea
                          rows={2}
                          value={draftVal}
                          onChange={(e) =>
                            setHelperDrafts((prev) => ({ ...prev, [seat.id]: e.target.value }))
                          }
                          placeholder="输入修正后的清晰中文描述..."
                          className="flex-1 px-3 py-2 rounded-xl bg-sky-50/70 border-2 border-sky-200 text-xs font-medium focus:outline-none focus:bg-white focus:border-sky-400 resize-none leading-relaxed"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePushHelper(item)}
                          className="btn-game btn-game-sky px-3.5 py-2.5 rounded-xl text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 shrink-0"
                        >
                          <Send className="w-3 h-3" />
                          <span>推送核对</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {wordFixes.map((fix) => (
                          <button
                            key={fix.from}
                            type="button"
                            onClick={() =>
                              setHelperDrafts((prev) => ({
                                ...prev,
                                [seat.id]: draftVal.replaceAll(fix.from, fix.to),
                              }))
                            }
                            className="px-2.5 py-0.5 rounded-full bg-orange-100 border border-orange-300 text-orange-800 font-extrabold inline-flex items-center gap-1 hover:bg-orange-200 transition"
                          >
                            <Wand2 className="w-3 h-3" />
                            <span>一键改词：「{fix.from}」→「{fix.to}」</span>
                          </button>
                        ))}
                        <span className="text-slate-400 font-semibold">快捷模板：</span>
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

      {showResetConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowResetConfirm(false)}
        >
          <div
            className="game-card max-w-sm w-full p-6 space-y-4 anim-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 text-rose-600">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="text-base font-black text-slate-800">确认重置 8429 演示课堂？</h3>
            </div>
            <p className="text-xs font-medium text-slate-600 leading-relaxed">
              该操作会将演示课堂恢复为标准初始排练状态（清空本次体验期间的新增修改与贴纸）。为防止课中误触，请确认后再执行。
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="btn-game btn-game-white px-4 py-2 rounded-xl text-xs font-bold"
              >
                取消
              </button>
              <button
                type="button"
                disabled={resettingDemo}
                onClick={() => void handleResetDemo()}
                className="btn-game btn-game-orange px-4 py-2 rounded-xl text-xs font-black disabled:opacity-50"
              >
                {resettingDemo ? '重置中...' : '确认重置演示场'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastBanner message={message} />

      {/* 逐家一对一私密家长画册二维码弹窗（严禁在大屏混晒全班档案码） */}
      {privateQrSeat && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="一对一私密家长画册码"
          className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPrivateQrSeat(null)}
        >
          <div
            className="game-card w-full max-w-sm overflow-hidden anim-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-2 bg-gradient-to-r from-emerald-400 via-teal-400 to-sky-400" />
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                    一对一私密领取 · 严守儿童隐私
                  </span>
                  <h3 className="text-base font-black text-slate-800 mt-1">
                    {privateQrSeat.seat.nickname}（{privateQrSeat.seat.anonCode}）专属画册码
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPrivateQrSeat(null)}
                  aria-label="关闭私密画册码"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center shrink-0 transition"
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
        </div>
      )}

      {/* 局域网扫码入座 & 家长画册二维码弹窗 */}
      {showQrModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="学生入座码与家长画册码"
          className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowQrModal(false)}
        >
          <div
            className="game-card w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col anim-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-2.5 bg-gradient-to-r from-orange-400 via-amber-400 to-sky-400 shrink-0" />
            <div className="p-6 space-y-5 overflow-y-auto">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[10px] font-black">
                    线下教室一键扫码直连
                  </span>
                  <h3 className="text-lg font-black text-slate-800 mt-1">
                    教室码 {session.joinCode} · 学生入座码与家长画册码
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQrModal(false)}
                  aria-label="关闭扫码弹窗"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center shrink-0 transition"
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

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleCopyDistributionBundle}
                  className="btn-game btn-game-cream px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  {copiedBundle ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedBundle ? '已复制本场分发链接包' : '一键复制全套分发链接包'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowQrModal(false)}
                  className="btn-game btn-game-white px-5 py-2 rounded-xl text-xs font-extrabold"
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
