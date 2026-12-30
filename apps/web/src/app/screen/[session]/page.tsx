'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  Award,
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  Keyboard,
  LayoutGrid,
  Maximize2,
  MessageCircleHeart,
  Mic,
  Minimize2,
  Pause,
  Play,
  QrCode,
  ShieldCheck,
  Sparkles,
  Star,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import {
  HONOR_BADGES,
  getCourseTemplate,
  type LiveEasterEggResponse,
  type ScreenMode,
  type SeatDetail,
  type SessionOverview,
  type WsEvent,
} from '@kid-director/shared';
import { api, resolveMediaUrl } from '@/lib/api';
import { buildPortalUrl } from '@/lib/portals';
import { useClassroomWs } from '@/lib/useClassroomWs';
import { AppHeader } from '@/components/AppHeader';
import { BugPinsOverlay } from '@/components/CompareCurtain';
import { QrCodeCard } from '@/components/QrCodeCard';
import { ToastBanner, useToast } from '@/components/Toast';

export default function ScreenShowcasePage() {
  const params = useParams<{ session: string }>();
  const sessionParam = params.session || 'sess_demo';
  const { message, showToast } = useToast();

  const [overview, setOverview] = useState<SessionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 单路摄像头识草图与 AI 现场彩蛋状态
  const [camActive, setCamActive] = useState(false);
  const [liveQuestion, setLiveQuestion] = useState(
    '小导演你看我举起来的手绘醒狮草图！请夸夸亮点并给我一个防翻车提醒'
  );
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveReply, setLiveReply] = useState<LiveEasterEggResponse | null>(null);
  const [activePresetLabel, setActivePresetLabel] = useState<string | null>(null);
  const [showParentQr, setShowParentQr] = useState(false);
  const [showBadgeMenu, setShowBadgeMenu] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showShortcutBar, setShowShortcutBar] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const data = await api.getSessionOverview(sessionParam, 'screen');
      setOverview(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载大屏展厅失败');
    } finally {
      setLoading(false);
    }
  }, [sessionParam]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const onFsChange = () => {
      if (typeof document !== 'undefined') {
        setIsFullscreen(Boolean(document.fullscreenElement));
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleWsEvent = useCallback(
    (ev: WsEvent) => {
      if (
        ev.type === 'showcase:updated' ||
        ev.type === 'sticker:added' ||
        ev.type === 'seat:updated' ||
        ev.type === 'session:updated' ||
        ev.type === 'peer:feedback_added'
      ) {
        loadOverview();
      }
    },
    [loadOverview]
  );

  const { connected } = useClassroomWs(overview?.session.id, handleWsEvent, 'screen');

  // 严格按物理工位号 → A/B 轮次 → 组号升序排布，彻底杜绝大屏展席顺序跳号
  const sortedSeats = useMemo<SeatDetail[]>(() => {
    if (!overview) return [];
    return [...overview.seats].sort((a, b) => {
      const stationDiff = (a.seat.stationNo || a.seat.groupNo) - (b.seat.stationNo || b.seat.groupNo);
      if (stationDiff !== 0) return stationDiff;
      const turnA = a.seat.turnSlot === 'B' ? 1 : 0;
      const turnB = b.seat.turnSlot === 'B' ? 1 : 0;
      if (turnA !== turnB) return turnA - turnB;
      return a.seat.groupNo - b.seat.groupNo;
    });
  }, [overview]);

  const hasMultiTurnPerStation = useMemo(() => {
    const counts = new Map<number, number>();
    for (const s of sortedSeats) {
      const st = s.seat.stationNo || s.seat.groupNo;
      counts.set(st, (counts.get(st) ?? 0) + 1);
    }
    return Array.from(counts.values()).some((c) => c > 1);
  }, [sortedSeats]);

  const activeSeatDetail: SeatDetail | null = useMemo(() => {
    if (!sortedSeats.length) return null;
    if (overview?.session.activeShowcaseSeatId) {
      const found = sortedSeats.find((s) => s.seat.id === overview.session.activeShowcaseSeatId);
      if (found) return found;
    }
    return sortedSeats.find((s) => s.seat.id === 'seat_demo_02') ?? sortedSeats[0] ?? null;
  }, [overview, sortedSeats]);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      document.documentElement.requestFullscreen().catch(() => {
        showToast('当前浏览器环境不支持自动全屏，可手动按系统全屏键');
      });
    }
  }, [showToast]);

  const stepSeat = useCallback(
    async (delta: 1 | -1) => {
      if (!overview || sortedSeats.length <= 1) return;
      const list = sortedSeats;
      const curIdx = Math.max(
        0,
        list.findIndex((s) => s.seat.id === activeSeatDetail?.seat.id)
      );
      const nextSeat = list[(curIdx + delta + list.length) % list.length];
      if (!nextSeat) return;
      try {
        const res = await api.updateSession(overview.session.id, {
          activeShowcaseSeatId: nextSeat.seat.id,
        });
        setOverview(res.overview);
      } catch {
        // 忽略偶发切换抖动
      }
    },
    [overview, sortedSeats, activeSeatDetail]
  );

  // 自动美术馆轮播（仅在三联展且未打开扫码浮层时每 8 秒轮播下一组）
  useEffect(() => {
    if (!autoPlay || !overview || overview.session.screenMode !== 'triptych' || showParentQr) {
      return;
    }
    const timer = setInterval(() => {
      void stepSeat(1);
    }, 8000);
    return () => clearInterval(timer);
  }, [autoPlay, overview, showParentQr, stepSeat]);

  // 演播级键盘快捷键（输入框聚焦时自动忽略）
  useEffect(() => {
    if (!overview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        void stepSeat(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        void stepSeat(-1);
      } else if (e.key === ' ') {
        e.preventDefault();
        setAutoPlay((prev) => {
          const next = !prev;
          showToast(next ? '已开启美术馆自动轮播（每 8 秒切换）' : '已暂停自动轮播');
          return next;
        });
      } else if (e.key === '1') {
        api.updateSession(overview.session.id, { screenMode: 'triptych' }).then((r) => setOverview(r.overview)).catch(() => {});
      } else if (e.key === '2') {
        api.updateSession(overview.session.id, { screenMode: 'spot_bug', showBugPins: false }).then((r) => setOverview(r.overview)).catch(() => {});
      } else if (e.key === '3') {
        api.updateSession(overview.session.id, { screenMode: 'live_easter_egg' }).then((r) => setOverview(r.overview)).catch(() => {});
      } else if (e.key === '4') {
        api.updateSession(overview.session.id, { screenMode: 'club_mosaic' }).then((r) => setOverview(r.overview)).catch(() => {});
      } else if (e.key.toLowerCase() === 'b') {
        api
          .updateSession(overview.session.id, { showBugPins: !overview.session.showBugPins })
          .then((r) => setOverview(r.overview))
          .catch(() => {});
      } else if (e.key.toLowerCase() === 'q') {
        setShowParentQr((v) => !v);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key === '?' || e.key === '/') {
        setShowShortcutBar((v) => !v);
      } else if (e.key === 'Escape') {
        setShowParentQr(false);
        setShowBadgeMenu(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [overview, showToast, stepSeat, toggleFullscreen]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamActive(false);
  };

  const toggleCamera = async () => {
    if (camActive) {
      stopCamera();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: 960, height: 540 },
        audio: false,
      });
      streamRef.current = stream;
      setCamActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      showToast('未检测到摄像头权限，可直接使用下方手绘草图演示帧体验单路 Live 点评');
      setCamActive(false);
    }
  };

  const handleAskLiveSketch = async (overrideQuestion?: string) => {
    if (!overview || liveLoading) return;
    const questionToAsk = (overrideQuestion ?? liveQuestion).trim();
    if (!questionToAsk) return;
    if (overrideQuestion) {
      setLiveQuestion(overrideQuestion);
    }
    setLiveLoading(true);
    let snapshotDataUrl: string | undefined;

    if (camActive && videoRef.current && videoRef.current.videoWidth > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        snapshotDataUrl = canvas.toDataURL('image/jpeg', 0.78);
      }
    }

    try {
      const res = await api.liveEasterEgg(overview.session.id, {
        questionText: questionToAsk,
        sketchDataUrl: snapshotDataUrl,
        studentNickname: activeSeatDetail?.seat.nickname ?? '闪电猫',
      });
      setLiveReply(res);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(`${res.replyText} ${res.followUpQuestion}`);
        u.lang = 'zh-CN';
        window.speechSynthesis.speak(u);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '单路 Live 识图调用失败');
    } finally {
      setLiveLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen game-world-cinema text-white/80 flex items-center justify-center p-6">
        <div className="rounded-3xl bg-white/8 border border-white/15 px-8 py-6 flex flex-col items-center gap-3 text-center">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-white/60 shadow-lg">
            <img src="/mascots/director-cheering.jpg" alt="闪电猫" className="w-full h-full object-cover" />
          </div>
          <div className="text-sm font-bold">正在点亮暗夜美术馆星光大屏...</div>
        </div>
      </div>
    );
  }

  if (error || !overview || !activeSeatDetail) {
    return (
      <div className="min-h-screen game-world-cinema text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full rounded-3xl bg-white/8 border border-white/15 p-7 space-y-5">
          <div className="w-20 h-20 mx-auto rounded-3xl overflow-hidden border-2 border-white/60 shadow-lg">
            <img src="/mascots/director-listening.jpg" alt="大屏未找到" className="w-full h-full object-cover" />
          </div>
          <div className="space-y-1.5">
            <div className="text-lg font-black">{error || '该场次星光展厅不存在或已归档'}</div>
            <p className="text-xs text-white/65">
              可返回管理台选择活跃课堂，或直接切回 8429 标准演示展厅。
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <a
              href={buildPortalUrl('admin', '/admin')}
              className="btn-game btn-game-orange h-11 px-4 rounded-2xl text-xs font-black inline-flex items-center justify-center"
            >
              返回管理台
            </a>
            <a
              href={buildPortalUrl('screen', '/screen/sess_demo')}
              className="btn-game btn-game-sky h-11 px-4 rounded-2xl text-xs font-black inline-flex items-center justify-center"
            >
              打开 8429 展厅
            </a>
          </div>
        </div>
      </div>
    );
  }

  const { session, template } = overview;
  const { seat, creation, reflection } = activeSeatDetail;
  const workTemplate = getCourseTemplate(creation?.templateCode ?? template.code) ?? template;
  const versions = creation?.versions ?? [];
  const v1 = versions[0];
  const latest = versions[versions.length - 1];
  const screenMode = session.screenMode;
  const showPins = session.showBugPins;
  const v1ImgUrl = v1?.outputUrl || workTemplate.demoDraftUrl;
  const canShowWorkBugPins =
    workTemplate.bugPins.length > 0 && v1ImgUrl === workTemplate.demoDraftUrl;
  const resolvedSketchUrl =
    creation?.sketchUrl ||
    (workTemplate.code === 'S' || workTemplate.code === 'A' || workTemplate.code === 'D'
      ? workTemplate.demoSketchUrl
      : null);

  const setScreenMode = async (mode: ScreenMode) => {
    try {
      // 切入「破冰找茬」时默认先隐藏答案标注，避免投屏瞬间直接剧透
      const patch =
        mode === 'spot_bug'
          ? { screenMode: mode, showBugPins: false }
          : { screenMode: mode };
      const res = await api.updateSession(session.id, patch);
      setOverview(res.overview);
    } catch {
      showToast('切换大屏模式失败');
    }
  };

  const togglePins = async () => {
    try {
      const res = await api.updateSession(session.id, { showBugPins: !showPins });
      setOverview(res.overview);
    } catch {
      showToast('更新标注显示失败');
    }
  };

  const selectShowcaseSeat = async (seatId: string) => {
    try {
      const res = await api.updateSession(session.id, { activeShowcaseSeatId: seatId });
      setOverview(res.overview);
    } catch {
      showToast('切换展品失败');
    }
  };

  const handleAddSticker = async () => {
    try {
      await api.addSticker(seat.id);
      await loadOverview();
      showToast('收到 1 枚同伴送出的金点子贴纸！');
    } catch {
      showToast('贴纸发送失败');
    }
  };

  const handleChangeBadge = async (badge: string) => {
    try {
      await api.updateAward(seat.id, { teacherBadge: badge });
      await loadOverview();
      showToast(`已颁发荣誉徽章：${badge}`);
    } catch {
      showToast('徽章更新失败');
    }
  };

  const handlePlayVoice = () => {
    if (reflection?.voiceAudioUrl) {
      const audio = new Audio(resolveMediaUrl(reflection.voiceAudioUrl));
      audio.play().catch(() => showToast('音频播放被浏览器拦截，请点击页面后重试'));
      showToast(`正在通过教室音响播放 ${seat.nickname} 的真实童声宣言`);
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const text = `${reflection?.ideaText || seat.workTitle}。${reflection?.myChangeText || ''}`;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      window.speechSynthesis.speak(u);
      showToast(`正在播报 ${seat.nickname} 的设计复盘宣言`);
    }
  };

  return (
    <div className="min-h-screen game-world-cinema text-[#F4F6FB] flex flex-col">
      <AppHeader
        active="screen"
        joinCode={session.joinCode}
        sessionId={session.id}
        profileCode={seat.anonCode || 'SZ-028'}
        alertCount={overview.metrics.pendingAlertsCount}
        wsConnected={connected}
        dark
        rightSlot={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAutoPlay((prev) => {
                  const next = !prev;
                  showToast(next ? '已开启自动美术馆轮播（每 8 秒）' : '已暂停自动轮播');
                  return next;
                });
              }}
              className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition ${
                autoPlay
                  ? 'bg-[#E06D3B] border-[#E06D3B] text-white'
                  : 'bg-white/5 border-white/15 text-white/80 hover:text-white'
              }`}
              title="空格键开启或暂停自动轮播"
            >
              {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{autoPlay ? '轮播中' : '自动轮播'}</span>
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-1.5 rounded-lg bg-white/5 border border-white/15 text-white/80 hover:text-white transition"
              title="F 键切换全屏沉浸"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setShowShortcutBar((v) => !v)}
              className={`p-1.5 rounded-lg border transition ${
                showShortcutBar
                  ? 'bg-white/15 border-white/25 text-white'
                  : 'bg-white/5 border-white/15 text-white/60 hover:text-white'
              }`}
              title="显示或隐藏演播快捷键提示"
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>
          </div>
        }
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-4 xl:py-6 space-y-4 xl:space-y-6">
        {/* 美术馆抬头与模式切换 */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 xl:pb-4 border-b border-white/10">
          <div>
            <div className="text-[11px] tracking-[0.14em] text-[#E06D3B] font-extrabold flex flex-wrap items-center gap-2">
              <span>少儿 AI 创造力俱乐部 · 现场成果发布会</span>
              <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-semibold tracking-normal text-white/75">
                内容由 AI 生成 · 人类导演把关
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl xl:text-3xl font-semibold tracking-tight mt-0.5">
              {screenMode === 'triptych'
                ? '小小产品发布会 · 作品进化三联展'
                : screenMode === 'spot_bug'
                  ? '破冰热身 · AI 翻车大找茬'
                  : screenMode === 'live_easter_egg'
                    ? '压轴彩蛋 · 举起草图和 AI 实时聊'
                    : '小小产品发布会 · 全班共创星光画卷'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center p-1.5 rounded-2xl bg-white/8 border border-white/15 text-xs gap-1">
            <button
              type="button"
              onClick={() => setScreenMode('triptych')}
              className={`btn-game px-4 py-2 rounded-xl font-extrabold ${
                screenMode === 'triptych' ? 'btn-game-gold' : 'text-white/70 hover:text-white'
              }`}
            >
              作品进化三联展
            </button>
            <button
              type="button"
              onClick={() => setScreenMode('spot_bug')}
              className={`btn-game px-4 py-2 rounded-xl font-extrabold ${
                screenMode === 'spot_bug' ? 'btn-game-orange' : 'text-white/70 hover:text-white'
              }`}
            >
              破冰：AI 翻车找茬
            </button>
            <button
              type="button"
              onClick={() => setScreenMode('live_easter_egg')}
              className={`btn-game px-4 py-2 rounded-xl font-extrabold flex items-center gap-1.5 ${
                screenMode === 'live_easter_egg'
                  ? 'btn-game-violet'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>现场识草图彩蛋</span>
            </button>
            <button
              type="button"
              onClick={() => setScreenMode('club_mosaic')}
              className={`btn-game px-4 py-2 rounded-xl font-extrabold flex items-center gap-1.5 ${
                screenMode === 'club_mosaic'
                  ? 'btn-game-mint'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>全班共创星光画卷</span>
            </button>
          </div>
        </div>

        {/* 模式 D（Club v1）：全班共创星光画卷（按物理工位固定排布，零排行榜，含金色同伴提问气泡） */}
        {screenMode === 'club_mosaic' && (
          <div className="space-y-4 xl:space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl xl:text-2xl font-black tracking-tight">{template.clubWorldTitle}</h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-400/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-extrabold">
                  <LayoutGrid className="w-3 h-3" />
                  点击任意作品切入三联特写首映
                </span>
              </div>
              <div className="text-xs xl:text-sm text-white/75 bg-white/8 border border-white/15 px-3.5 py-1.5 rounded-2xl">
                全班{' '}
                <strong className="text-sky-300 font-mono text-sm xl:text-base">{sortedSeats.length}</strong>{' '}
                组展位 · 已参展{' '}
                <strong className="text-amber-300 font-mono text-sm xl:text-base">
                  {overview.seats.filter((d) => (d.creation?.versions ?? []).some((v) => v.auditStatus === 'approved')).length}
                </strong>{' '}
                件 · 同伴提问{' '}
                <strong className="text-emerald-300 font-mono text-sm xl:text-base">
                  {overview.seats.reduce((sum, d) => sum + (d.peerFeedbacks?.length ?? 0), 0)}
                </strong>{' '}
                条
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 xl:gap-5 items-stretch">
              {sortedSeats.map((d) => {
                const approvedVers = (d.creation?.versions ?? []).filter((v) => v.auditStatus === 'approved');
                const hasApproved = approvedVers.length > 0;
                const finalV = approvedVers[approvedVers.length - 1];
                const isPendingReview =
                  !hasApproved && (d.creation?.versions ?? []).some((v) => v.auditStatus === 'pending');
                const cardTemplate = getCourseTemplate(d.creation?.templateCode ?? template.code) ?? template;
                const firstFeedback = d.peerFeedbacks?.[0];
                const feedbackCount = d.peerFeedbacks?.length ?? 0;
                return (
                  <button
                    key={d.seat.id}
                    type="button"
                    onClick={async () => {
                      const res = await api.updateSession(session.id, {
                        activeShowcaseSeatId: d.seat.id,
                        screenMode: 'triptych',
                      });
                      setOverview(res.overview);
                    }}
                    className="group h-full flex flex-col justify-between text-left rounded-3xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/15 hover:border-amber-400/70 p-4 gap-3.5 transition shadow-xl"
                  >
                    <div className="space-y-3">
                      <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-slate-900">
                        {hasApproved ? (
                          <img
                            src={resolveMediaUrl(finalV?.outputUrl || cardTemplate.demoFinalUrl)}
                            alt={d.seat.workTitle}
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
                          />
                        ) : (
                          <>
                            <img
                              src={resolveMediaUrl(d.creation?.sketchUrl || cardTemplate.demoSketchUrl)}
                              alt="原始手绘脑洞"
                              className="w-full h-full object-cover opacity-85 group-hover:scale-[1.03] transition duration-300"
                            />
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent p-2.5 flex items-end">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/95 text-slate-950 text-[11px] font-black shadow-md whitespace-nowrap">
                                <ShieldCheck className="w-3 h-3 shrink-0" />
                                <span>{isPendingReview ? '老师安全把关中 · 抢先看手绘' : '创意构思进行中'}</span>
                              </span>
                            </div>
                          </>
                        )}
                        {hasApproved &&
                          d.creation?.sketchUrl &&
                          (d.creation.sketchUrl.startsWith('/uploads/') ||
                            d.creation.templateCode === 'S' ||
                            d.creation.templateCode === 'A' ||
                            d.creation.templateCode === 'D') && (
                            <div className="absolute bottom-2 left-2 w-14 h-10 rounded-lg overflow-hidden border-2 border-white/80 shadow-md bg-white">
                              <img
                                src={resolveMediaUrl(d.creation.sketchUrl)}
                                alt="手绘草图"
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                        <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-slate-950/80 text-amber-300 text-xs font-black">
                          工位 {String(d.seat.stationNo || d.seat.groupNo).padStart(2, '0')} · {d.seat.turnSlot}轮
                        </span>
                        <span
                          className={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full text-xs font-black ${
                            hasApproved
                              ? 'bg-emerald-500/90 text-white'
                              : 'bg-amber-500/90 text-slate-950'
                          }`}
                        >
                          {hasApproved ? `第 ${approvedVers.length} 版` : '审核中'}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-base font-black text-white truncate">{d.seat.nickname}</span>
                          <span className="text-xs font-extrabold text-sky-200 shrink-0">
                            质检 {d.seat.partnerNickname}
                          </span>
                        </div>
                        <div className="text-base sm:text-[17px] font-extrabold text-white/95 line-clamp-2 min-h-[2.7em] leading-snug">
                          {d.seat.workTitle}
                        </div>
                        {d.creation?.reviewVerdict === 'keep_v1' && (
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 text-xs font-bold">
                            独立判断：决定保留初稿
                          </span>
                        )}
                      </div>
                    </div>

                    {firstFeedback ? (
                      <div className="h-[78px] p-3 rounded-2xl bg-amber-400/18 border border-amber-300/45 text-sm text-amber-50 flex flex-col justify-center space-y-1">
                        <div className="flex items-center justify-between gap-1 font-extrabold text-amber-300 text-xs">
                          <span className="inline-flex items-center gap-1 truncate">
                            <MessageCircleHeart className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {firstFeedback.fromNickname} · {firstFeedback.reactionLabel}
                            </span>
                          </span>
                          {feedbackCount > 1 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-300/25 text-[10px] shrink-0">
                              共 {feedbackCount} 条
                            </span>
                          )}
                        </div>
                        {firstFeedback.questionText && (
                          <p className="text-white line-clamp-2 leading-snug font-medium">
                            “{firstFeedback.questionText}”
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="h-[78px] p-3 rounded-2xl bg-white/[0.05] border border-white/15 text-xs font-bold text-sky-200/90 flex items-center justify-between gap-2">
                        <span className="leading-snug">
                          {isPendingReview ? '老师审核放行后，即刻点亮三联首映大屏' : '好奇提问征集中 · 点击放大展演'}
                        </span>
                        <span className="text-amber-300 shrink-0">→</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 模式 A：破冰找茬（默认先隐藏答案防剧透，大字面向全班孩子提问） */}
        {screenMode === 'spot_bug' && (
          <div className="max-w-4xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  全班来找茬：找出 AI 画错的 3 个穿帮细节
                </h2>
                <p className="text-sm sm:text-base font-semibold text-amber-200/95 mt-1">
                  火眼金睛大挑战：仔细看画面，举手大声说出你发现的破绽，再一起揭晓答案！
                </p>
              </div>
              <button
                type="button"
                onClick={togglePins}
                className="btn-game btn-game-gold px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-black flex items-center gap-1.5"
              >
                <Eye className="w-4 h-4" />
                <span>{showPins ? '隐藏找茬标注' : '揭晓 3 处翻车答案！'}</span>
              </button>
            </div>
            <div className="relative aspect-[16/9] rounded-3xl overflow-hidden ring-1 ring-white/15 shadow-2xl">
              <img
                src={resolveMediaUrl(template.demoDraftUrl)}
                alt="AI 翻车示范"
                className="w-full h-full object-cover"
              />
              <BugPinsOverlay pins={template.bugPins} visible={showPins} />
            </div>
            <p className="text-center text-base font-medium text-white/90 tracking-wide pt-1">
              “AI 可能会一本正经地犯错，真正厉害的小导演，知道什么时候敢对 AI 说 ‘不’。”
            </p>
          </div>
        )}

        {/* 模式 B：压轴现场识草图彩蛋舞台（去后台表单感与工程黑话，强化大屏公开课互动仪式感） */}
        {screenMode === 'live_easter_egg' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between gap-4">
              <div className="relative aspect-[16/10] rounded-3xl overflow-hidden bg-black ring-1 ring-white/20 shadow-2xl">
                {camActive ? (
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src="/demo/home-cam.jpg"
                    alt="手绘草图示例取景"
                    className="w-full h-full object-cover"
                  />
                )}
                <div className="absolute top-3.5 left-3.5 px-3 py-1 rounded-full glass-dark text-white text-xs font-bold flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      camActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                    }`}
                  />
                  <span>
                    {camActive ? '单麦聚焦现场镜头 · 互动中' : '示例草图取景 · 点击右下角开启现场镜头'}
                  </span>
                </div>
                <div className="absolute bottom-3.5 right-3.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleCamera}
                    className="px-3.5 py-1.5 rounded-full glass-dark text-white text-xs font-bold hover:bg-black/80 flex items-center gap-1.5 transition border border-white/20"
                  >
                    {camActive ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                    <span>{camActive ? '切回示例画面' : '开启现场镜头'}</span>
                  </button>
                </div>
              </div>

              <div className="px-4 py-3 rounded-2xl bg-emerald-500/12 border border-emerald-400/25 text-xs sm:text-sm text-emerald-200 font-medium flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>
                  隐私保护承诺：画面仅用于现场即时互动识别，绝不存储或留存任何照片、视频与儿童人脸。
                </span>
              </div>
            </div>

            <div className="lg:col-span-6 bg-white/[0.06] border border-white/15 rounded-3xl p-6 flex flex-col justify-between gap-4 shadow-2xl">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/25 border border-orange-400/40 text-xs font-extrabold text-amber-200">
                    <Sparkles className="w-3.5 h-3.5" />
                    压轴魔法时刻 · 闪电猫现场点评
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-xs font-bold text-sky-200">
                    <Mic className="w-3.5 h-3.5 text-amber-300" />
                    单麦聚焦安全互动
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-black text-white leading-snug">
                  举起你的纸面画作，听听闪电猫的夸奖与挑战！
                </h2>

                {/* 闪电猫大屏点评承接舞台（无论点击前后都饱满有仪式感，绝不留底部大块空白） */}
                {liveReply ? (
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-orange-500/20 via-amber-500/12 to-indigo-500/15 border border-amber-300/45 space-y-3 anim-pop">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-amber-200 font-extrabold inline-flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        闪电猫现场点评
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-white/12 text-white/85 text-[11px] font-bold">
                        {liveReply.provider === 'mock' ? '示例点评' : '实时亮点点评'}
                      </span>
                    </div>
                    <p className="text-sm sm:text-base text-white font-medium leading-relaxed">
                      {liveReply.replyText}
                    </p>
                    <ul className="space-y-1 text-xs sm:text-sm text-white/90">
                      {liveReply.detectedHighlights.map((hl, i) => (
                        <li key={i}>• {hl}</li>
                      ))}
                    </ul>
                    <div className="pt-2 border-t border-white/15 text-xs sm:text-sm font-bold text-amber-200">
                      互动小追问：{liveReply.followUpQuestion}
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-white/[0.06] border border-white/15 flex items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-amber-300/60 shadow-lg shrink-0">
                      <img
                        src="/mascots/director-listening.jpg"
                        alt="闪电猫侧耳倾听"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="text-sm font-extrabold text-amber-200">
                        闪电猫已就位，正期待欣赏小导演的纸面草图！
                      </div>
                      <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                        选一个下方互动主题，或说说画作里的奇妙想法，大屏立刻亮出专属亮点表扬与趣味追问。
                      </p>
                    </div>
                  </div>
                )}

                {/* 多视角一键点评快捷胶囊 */}
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    {
                      label: '夸夸创意构图',
                      prompt: `请看看 ${seat.nickname} 围绕《${seat.workTitle}》画的手绘草图，夸夸最有想象力和生活温度的 2 个构图亮点！`,
                    },
                    {
                      label: '追问故事彩蛋',
                      prompt: `听了 ${seat.nickname} 讲的《${seat.workTitle}》，请顺着这个创意提一个特别好玩的故事追问，让全班一起猜！`,
                    },
                    {
                      label: '防翻车小挑战',
                      prompt: `${seat.nickname} 准备指挥 AI 生成《${seat.workTitle}》，请给他一个防止 AI 画翻车的关键细节提醒并反问他怎么把关！`,
                    },
                  ].map((preset) => {
                    const isSelected = activePresetLabel === preset.label;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        disabled={liveLoading}
                        onClick={() => {
                          setActivePresetLabel(preset.label);
                          void handleAskLiveSketch(preset.prompt);
                        }}
                        className={`px-3.5 py-1.5 rounded-full border text-xs sm:text-sm font-bold transition disabled:opacity-50 ${
                          isSelected
                            ? 'bg-orange-500/30 border-orange-300 text-amber-100 shadow-[0_0_16px_rgba(249,115,22,0.28)]'
                            : 'bg-white/10 hover:bg-[#E06D3B]/30 border-white/20 hover:border-[#E06D3B]/60 text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs sm:text-sm font-bold text-white/85">
                    小导演举起草图想对闪电猫说：
                  </label>
                  <textarea
                    value={liveQuestion}
                    onChange={(e) => setLiveQuestion(e.target.value)}
                    rows={2}
                    className="w-full rounded-2xl p-3 text-sm bg-black/45 border border-white/20 text-white focus:outline-none focus:border-amber-400 resize-none"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={liveLoading}
                onClick={() => handleAskLiveSketch()}
                className="btn-game btn-game-orange w-full h-12 rounded-2xl disabled:opacity-50 text-sm font-black flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" />
                <span>{liveLoading ? '闪电猫正在欣赏草图...' : '请闪电猫送上现场亮点点评'}</span>
              </button>
            </div>
          </div>
        )}

        {/* 模式 C：暗夜美术馆作品进化三联展 */}
        {screenMode === 'triptych' && (
          <>
            {/* 展品小组选择器（按工位与轮次严格升序 + 左右快切） */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {sortedSeats.map((s) => {
                  const stLabel = String(s.seat.stationNo || s.seat.groupNo).padStart(2, '0');
                  return (
                    <button
                      key={s.seat.id}
                      type="button"
                      onClick={() => selectShowcaseSeat(s.seat.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition border ${
                        s.seat.id === seat.id
                          ? 'bg-gradient-to-b from-orange-400 to-orange-500 border-orange-300 text-white shadow-[0_3px_12px_rgba(249,115,22,0.4)]'
                          : 'bg-white/6 border-white/15 text-white/75 hover:text-white hover:border-white/30'
                      }`}
                    >
                      {hasMultiTurnPerStation ? `${stLabel}工位·${s.seat.turnSlot}轮` : `${stLabel} 组`} ·{' '}
                      {s.seat.nickname}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stepSeat(-1)}
                  className="p-1.5 rounded-full bg-white/5 border border-white/10 text-white/80 hover:text-white hover:border-white/25 transition"
                  title="上一组 (←)"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepSeat(1)}
                  className="p-1.5 rounded-full bg-white/5 border border-white/10 text-white/80 hover:text-white hover:border-white/25 transition"
                  title="下一组 (→)"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 小作者展签与互动控制 */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-[#E06D3B]/20 border border-[#E06D3B]/40 text-[#E06D3B] font-semibold flex items-center justify-center">
                  {String(seat.groupNo).padStart(2, '0')}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-lg font-semibold">
                      {seat.nickname} & {seat.partnerNickname}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-amber-300 text-xs font-medium">
                      <Award className="w-3.5 h-3.5" />
                      <span>{reflection?.teacherBadge || HONOR_BADGES[0]}</span>
                    </span>
                  </div>
                  <div className="text-xs text-white/55 mt-0.5">
                    《{seat.workTitle}》 · {workTemplate.tag} · 档案 {seat.anonCode}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleAddSticker}
                  className="btn-game btn-game-orange px-4 py-2 rounded-2xl text-xs font-extrabold flex items-center gap-1.5"
                >
                  <Star className="w-4 h-4 fill-amber-200" />
                  <span>金点子贴纸</span>
                  <span className="font-mono font-black ml-0.5">{reflection?.stickersCount ?? 0}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePlayVoice}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>播放童声宣言</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowParentQr(true)}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <QrCode className="w-3.5 h-3.5 text-[#E06D3B]" />
                  <span>家长扫码领画册</span>
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowBadgeMenu((v) => !v)}
                    className="px-3.5 py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/35 text-amber-200 text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <Award className="w-3.5 h-3.5 text-amber-300" />
                    <span>颁发荣誉徽章</span>
                  </button>
                  {showBadgeMenu && (
                    <>
                      <div className="fixed inset-0 z-30" onClick={() => setShowBadgeMenu(false)} />
                      <div className="absolute right-0 mt-2 w-52 z-40 rounded-2xl bg-[#181B24] border border-white/15 shadow-2xl p-1.5 space-y-1 text-xs">
                        <div className="px-2.5 py-1 text-[10px] font-bold text-white/45 uppercase tracking-wider">
                          选择并颁发荣誉徽章
                        </div>
                        {HONOR_BADGES.map((badge) => {
                          const current = (reflection?.teacherBadge || HONOR_BADGES[0]) === badge;
                          return (
                            <button
                              key={badge}
                              type="button"
                              onClick={() => {
                                setShowBadgeMenu(false);
                                void handleChangeBadge(badge);
                              }}
                              className={`w-full px-3 py-2 rounded-xl text-left font-bold flex items-center justify-between gap-2 transition ${
                                current
                                  ? 'bg-amber-400/20 text-amber-200'
                                  : 'text-white/80 hover:bg-white/10 hover:text-white'
                              }`}
                            >
                              <span>{badge}</span>
                              {current && <span className="text-[10px] text-amber-300">当前</span>}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* 博物馆三联画廊（自动兼容模块 B 三格连环画、模块 E 互动小网页与常规作品进化三联展） */}
            {latest?.comicPanels && latest.comicPanels.length === 3 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {latest.comicPanels.map((panel) => (
                  <figure key={panel.panelNo} className="space-y-3">
                    <div className="relative aspect-[16/9] rounded-2xl overflow-hidden ring-1 ring-[#E06D3B]/45 shadow-2xl">
                      <img
                        src={resolveMediaUrl(panel.imageUrl)}
                        alt={panel.stageLabel}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <figcaption className="space-y-1 px-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">{panel.stageLabel}</span>
                        <span className="text-[#E06D3B]">三格故事</span>
                      </div>
                      <p className="text-xs text-white/65 leading-relaxed">{panel.caption}</p>
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : latest?.htmlCode ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/35 text-emerald-300 font-extrabold">
                    <Sparkles className="w-3.5 h-3.5" />
                    互动小网页现场试玩舞台 · 零联网安全沙箱
                  </span>
                  <span className="text-white/65">
                    由 {seat.nickname} 指挥 AI 共创，主讲可在大屏直接点按示范试玩！
                  </span>
                </div>
                <div className="rounded-3xl overflow-hidden ring-2 ring-[#E06D3B]/70 shadow-[0_0_40px_rgba(224,109,59,0.22)] bg-white">
                  <iframe
                    title={seat.workTitle || '学生互动小网页展演'}
                    sandbox="allow-scripts"
                    srcDoc={latest.htmlCode}
                    className="w-full h-[460px] bg-white"
                  />
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <figure className="space-y-3">
                <div className="relative aspect-[16/9] rounded-2xl overflow-hidden ring-1 ring-white/15 shadow-2xl">
                  {resolvedSketchUrl ? (
                    <img
                      src={resolveMediaUrl(resolvedSketchUrl)}
                      alt="手绘草图"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#FFFDF7] to-[#F3ECD9] text-slate-800 p-5 flex flex-col justify-between">
                      <div className="text-[11px] font-black text-amber-700 tracking-wide">
                        小导演原始语音构思手稿
                      </div>
                      <p className="text-sm font-bold text-slate-700 leading-relaxed line-clamp-4">
                        “{reflection?.ideaText || v1?.confirmedText || seat.workTitle}”
                      </p>
                      <div className="text-[11px] font-semibold text-slate-500">
                        {workTemplate.tag} · {seat.nickname}
                      </div>
                    </div>
                  )}
                </div>
                <figcaption className="flex items-center justify-between text-xs px-1">
                  <span className="font-semibold text-white">
                    {resolvedSketchUrl ? '01 · 纸面手绘草图' : '01 · 原始语音构思'}
                  </span>
                  <span className="text-sky-200/85 font-medium">100% 人类原始脑洞</span>
                </figcaption>
              </figure>

              <figure className="space-y-3">
                <div className="relative aspect-[16/9] rounded-2xl overflow-hidden ring-1 ring-white/15 shadow-2xl">
                  <img
                    src={resolveMediaUrl(v1ImgUrl)}
                    alt="AI 初稿"
                    className="w-full h-full object-cover"
                  />
                  {canShowWorkBugPins && (
                    <BugPinsOverlay pins={workTemplate.bugPins} visible={showPins} compact />
                  )}
                </div>
                <figcaption className="flex items-center justify-between text-xs px-1">
                  <span className="font-semibold text-white/90">02 · AI 初稿（抓错对比基准）</span>
                  {canShowWorkBugPins ? (
                    <button type="button" onClick={togglePins} className="text-amber-300 font-bold hover:underline">
                      {showPins ? '隐藏找茬标注' : '显示找茬标注'}
                    </button>
                  ) : (
                    <span className="text-white/70">AI 首次直出</span>
                  )}
                </figcaption>
              </figure>

              <figure className="space-y-3">
                <div className="relative aspect-[16/9] rounded-2xl overflow-hidden ring-2 ring-[#E06D3B]/80 shadow-[0_0_40px_rgba(224,109,59,0.22)]">
                  <img
                    src={resolveMediaUrl(latest?.outputUrl || workTemplate.demoFinalUrl)}
                    alt="最终定稿"
                    className="w-full h-full object-cover"
                  />
                </div>
                  <figcaption className="flex items-center justify-between text-xs px-1">
                    <span className="font-semibold text-white">
                      {(latest?.versionNo ?? 2) >= 2
                        ? `03 · 小导演修改定稿（第 ${latest?.versionNo ?? 2} 版）`
                        : '03 · 小导演选定终稿'}
                    </span>
                    <span
                      className={`font-semibold ${
                        creation?.reviewVerdict === 'keep_v1' ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {creation?.reviewVerdict === 'keep_v1'
                        ? '独立判断 · 决定保留初稿'
                        : creation?.reviewVerdict === 'met'
                          ? '质检官验收达标'
                          : '已完成自主迭代'}
                    </span>
                  </figcaption>
                </figure>
              </div>
            )}

            {/* Club v1：同伴真实赞赏与好奇提问上墙 */}
            {(activeSeatDetail.peerFeedbacks?.length ?? 0) > 0 && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-amber-300">
                  <MessageCircleHeart className="w-4 h-4" />
                  小伙伴的好奇提问：
                </span>
                {(activeSeatDetail.peerFeedbacks ?? []).slice(0, 3).map((fb) => (
                  <div
                    key={fb.id}
                    className="px-4 py-2 rounded-2xl bg-amber-400/15 border border-amber-300/35 text-sm text-amber-50 shadow-sm"
                  >
                    <strong className="text-amber-300">{fb.fromNickname}</strong>（{fb.reactionLabel}）
                    {fb.questionText ? `：${fb.questionText}` : ''}
                  </div>
                ))}
              </div>
            )}

            {/* 底部教室后排高可读三栏复盘展签 */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5 border-t border-white/15">
              <div className="rounded-2xl bg-white/[0.08] border border-white/15 p-4 space-y-2">
                <div className="text-xs font-extrabold tracking-wide text-sky-300">
                  01 · 孩子的原始脑洞
                </div>
                <p className="text-base sm:text-[17px] text-white font-medium leading-relaxed">
                  {reflection?.ideaText || '先在纸上画出原始脑洞，把最重要的细节讲给 AI 听。'}
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.08] border border-white/15 p-4 space-y-2">
                <div className="text-xs font-extrabold tracking-wide text-violet-300">
                  02 · AI 的协同辅助
                </div>
                <p className="text-base sm:text-[17px] text-white font-medium leading-relaxed">
                  {reflection?.aiHelpText || 'AI 把草图和想法快速变成了电影级 3D 视觉初稿。'}
                </p>
              </div>
              <div className="rounded-2xl bg-gradient-to-br from-orange-500/22 to-amber-500/15 border border-orange-400/50 p-4 space-y-2 shadow-[0_8px_24px_rgba(249,115,22,0.16)]">
                <div className="text-xs font-extrabold tracking-wide text-amber-300">
                  03 · 我的抓错与把关（人类主导铁证）
                </div>
                <p className="text-base sm:text-[17px] text-white font-semibold leading-relaxed">
                  {reflection?.myChangeText ||
                    latest?.critiqueReason ||
                    '拒绝照单全收，主动指出画面破绽并指挥 AI 定向修改。'}
                </p>
              </div>
            </div>
          </>
        )}
      </main>

      {/* 可折叠底部演播快捷键提示条 */}
      {showShortcutBar && (
        <footer className="border-t border-white/10 bg-white/[0.02] px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/55">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">← / →</kbd> 切换小组
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">Space</kbd> 自动轮播
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">1 / 2 / 3 / 4</kbd> 切换展厅/共创画卷
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">B</kbd> 翻车标点
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">Q</kbd> 家长画册码
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">F</kbd> 全屏沉浸
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowShortcutBar(false)}
              className="text-white/45 hover:text-white transition"
            >
              收起提示
            </button>
          </div>
        </footer>
      )}

      <ToastBanner message={message} />

      {/* 大屏现场家长扫码领画册浮层 */}
      {showParentQr && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="扫码领取数字成长画册"
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setShowParentQr(false)}
        >
          <div
            className="w-full max-w-sm bg-[#16181F] border border-white/15 rounded-3xl p-6 shadow-2xl space-y-4 anim-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-extrabold text-amber-300">微信免登录 · 零真名零人脸</div>
                <h3 className="text-base font-black text-white mt-0.5">
                  扫码领取 {seat.nickname} 的数字成长画册
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowParentQr(false)}
                aria-label="关闭家长画册码"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <QrCodeCard
              path={`/p/${seat.anonCode || 'SZ-028'}`}
              portal="parent"
              title={`成长档案 ${seat.anonCode}`}
              subtitle="可滑动对比草图与终版 · 含原声童音与老师评语"
              size={188}
              dark
            />
          </div>
        </div>
      )}
    </div>
  );
}
