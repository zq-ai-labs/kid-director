'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Columns2,
  Eye,
  HelpCircle,
  Lightbulb,
  Lock,
  Maximize2,
  PenTool,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import {
  COURSE_TEMPLATES,
  type AgeBand,
  type ConstraintCheckState,
  type CritiqueHelperResponse,
  type InspirationResponse,
  type PeerQuestionCode,
  type PeerReactionCode,
  type ReviewVerdict,
  type RtCapabilityManifest,
  type SeatDetail,
  type SessionOverview,
  type TemplateCode,
  type WsEvent,
} from '@kid-director/shared';
import { ApiError, api, resolveMediaUrl } from '@/lib/api';
import { useRtVoice } from '@/lib/rt-voice/useRtVoice';
import { useClassroomWs } from '@/lib/useClassroomWs';
import { CompareCurtain } from '@/components/CompareCurtain';
import { PraiseSticker } from '@/components/GameUi';
import { GuideOverlay } from '@/components/GuideOverlay';
import { RtVoiceControlBar } from '@/components/RtVoiceControlBar';
import { FloatingVoiceOrb } from '@/components/FloatingVoiceOrb';
import { SketchPad } from '@/components/SketchPad';
import { ToastBanner, useToast } from '@/components/Toast';
import { SpeakButton, VoiceDeclarationBar, VoiceDictationDisc } from '@/components/VoiceControls';
import { StudioHud, type StudioScene } from '@/components/studio/StudioHud';
import { StudioLobby } from '@/components/studio/StudioLobby';
import { StudioPeerGallery } from '@/components/studio/StudioPeerGallery';
import { StudioVictory } from '@/components/studio/StudioVictory';

const STUDIO_RT_CAPABILITIES: RtCapabilityManifest[] = [
  {
    id: 'studio.switch_step',
    version: 1,
    source: 'ui',
    title: '切换创作关卡',
    description: '在 1 拍草图、2 喊创意、3 抓破绽、4 登舞台之间切换',
    minTier: 'I1',
    effects: ['ui'],
    modes: ['auto', 'guide_only'],
    scope: 'studio_nav',
    anchor: 'studio.stepBar',
    verify: 'stepSwitched',
    timeoutMs: 1500,
    parameters: {
      type: 'object',
      properties: { step: { type: 'number', enum: [1, 2, 3, 4] } },
      required: ['step'],
      additionalProperties: false,
    },
  },
  {
    id: 'studio.switch_compare_layout',
    version: 1,
    source: 'ui',
    title: '切换对比视图',
    description: '在左右并排与滑动幕布对照之间切换',
    minTier: 'I1',
    effects: ['ui'],
    modes: ['auto', 'guide_only'],
    scope: 'compare',
    anchor: 'studio.compareToggle',
    parentAnchor: 'studio.stepBar',
    verify: 'layoutSwitched',
    timeoutMs: 1500,
    parameters: {
      type: 'object',
      properties: { layout: { type: 'string', enum: ['side', 'curtain'] } },
      required: ['layout'],
      additionalProperties: false,
    },
  },
  {
    id: 'studio.request_inspiration',
    version: 1,
    source: 'tool',
    title: '点亮 AI 灵感小灯塔',
    description: '给出 3 个启发提问，只启发不代劳',
    minTier: 'I2',
    effects: ['read'],
    modes: ['auto', 'guide_only'],
    scope: 'inspiration',
    anchor: 'studio.inspirationBtn',
    parentAnchor: 'studio.stepBar',
    verify: 'inspirationLoaded',
    timeoutMs: 6000,
    parameters: {
      type: 'object',
      properties: { hint: { type: 'string' } },
      additionalProperties: false,
    },
  },
];

export default function StudentWorkspacePage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = params.code || '8429';
  const { message, showToast } = useToast();

  // 核心场景状态机：大厅 Lobby -> 沉浸舞台 Stage -> 同伴画廊 Gallery / 通关页 Victory
  const [scene, setScene] = useState<StudioScene>('lobby');
  const [voiceDrawerOpen, setVoiceDrawerOpen] = useState(false);

  useEffect(() => {
    if (!voiceDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVoiceDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [voiceDrawerOpen]);

  const [overview, setOverview] = useState<SessionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeSeatId, setActiveSeatId] = useState<string | null>(null);
  const [showSeatPicker, setShowSeatPicker] = useState(false);
  const [newNick, setNewNick] = useState('');
  const [newPartner, setNewPartner] = useState('');
  const [themeOverride, setThemeOverride] = useState<TemplateCode | null>(null);

  // 沉浸舞台 Step 1-4 状态
  const [step, setStep] = useState<1 | 2 | 3 | 4>(3);
  const [sketchMode, setSketchMode] = useState<'photo' | 'draw'>('photo');
  const [savingSketch, setSavingSketch] = useState(false);
  const [voiceReserved, setVoiceReserved] = useState(true);
  const [promptText, setPromptText] = useState('');
  const [rawAsrText, setRawAsrText] = useState('');
  const [corrections, setCorrections] = useState<Array<{ from: string; to: string }>>([]);
  const [inspirationLoading, setInspirationLoading] = useState(false);
  const [inspirationData, setInspirationData] = useState<InspirationResponse | null>(null);

  // Step 3 对比打磨与质检状态
  const [compareLayout, setCompareLayout] = useState<'curtain' | 'side'>('side');
  const [compareLeft, setCompareLeft] = useState<'v1' | 'sketch'>('v1');
  const [curtainPos, setCurtainPos] = useState(44);
  const [selectedVerNo, setSelectedVerNo] = useState<number>(2);
  const [showPins, setShowPins] = useState(true);
  const [critiqueInput, setCritiqueInput] = useState('');
  const [coachBubble, setCoachBubble] = useState<{ text: string; checklist?: string[] } | null>(null);
  const [critiqueHelperLoading, setCritiqueHelperLoading] = useState(false);
  const [critiqueHelperData, setCritiqueHelperData] = useState<CritiqueHelperResponse | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [editRev, setEditRev] = useState(0);
  const [latestVoiceReply, setLatestVoiceReply] = useState<string | null>(null);

  // 模块 B 三格故事草稿
  const [comicDrafts, setComicDrafts] = useState<[string, string, string]>([
    '第一格：怕黑的机器小橘猫戴着小红围巾，提着暖光灯笼在海边散步',
    '第二格：突然海风吹过停电了，小橘猫胸口的发光电池变暗并迷了路',
    '第三格：一群萤火虫飞进透明肚皮里帮它修好电路，照亮整个深圳湾夜路',
  ]);
  const [targetPanelNo, setTargetPanelNo] = useState<0 | 1 | 2 | 3>(0);
  const [sandboxFullscreen, setSandboxFullscreen] = useState(false);

  // Step 4 三问复盘与童声
  const [refIdea, setRefIdea] = useState('');
  const [refAiHelp, setRefAiHelp] = useState('');
  const [refMyChange, setRefMyChange] = useState('');
  const [voiceDataUrl, setVoiceDataUrl] = useState<string | undefined>(undefined);
  const [voiceDuration, setVoiceDuration] = useState(13);
  const [submittingRef, setSubmittingRef] = useState(false);

  // Club 接力 / 质检 / 同伴互动状态
  const [relaying, setRelaying] = useState(false);
  const [savingConstraint, setSavingConstraint] = useState(false);
  const [ageBand, setAgeBand] = useState<AgeBand>('senior');
  const [sendingFeedback, setSendingFeedback] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const initializedSeatRef = useRef<string | null>(null);
  const hasAutoPromptedSeatRef = useRef(false);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    if (scene !== 'lobby') {
      setShowSeatPicker(false);
    }
  }, [scene, step]);

  useEffect(() => {
    if (!showSeatPicker && !sandboxFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSeatPicker(false);
        setSandboxFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSeatPicker, sandboxFullscreen]);

  const persistSeatBinding = useCallback(
    (seatId: string) => {
      try {
        window.sessionStorage.setItem(`kd_seat_${code}`, seatId);
      } catch {
        // 忽略无痕模式存储限制
      }
    },
    [code]
  );

  const fetchOverview = useCallback(async () => {
    try {
      const data = await api.getSessionOverview(code, 'student');
      setOverview(data);
      setLoadError(null);
      setActiveSeatId((prev) => {
        if (prev && data.seats.some((s) => s.seat.id === prev)) return prev;

        let urlGroup = 0;
        let savedSeatId: string | null = null;
        if (typeof window !== 'undefined') {
          const sp = new URLSearchParams(window.location.search);
          urlGroup = Number(sp.get('group') || sp.get('station') || 0);
          try {
            savedSeatId = window.sessionStorage.getItem(`kd_seat_${code}`);
          } catch {
            savedSeatId = null;
          }
        }

        if (urlGroup > 0) {
          const matched =
            data.seats.find(
              (s) =>
                (s.seat.stationNo === urlGroup || s.seat.groupNo === urlGroup) &&
                s.seat.turnSlot === (data.session.activeTurn || 'A')
            ) ?? data.seats.find((s) => s.seat.stationNo === urlGroup || s.seat.groupNo === urlGroup);
          if (matched) return matched.seat.id;
        }

        if (savedSeatId && data.seats.some((s) => s.seat.id === savedSeatId)) {
          return savedSeatId;
        }

        if (
          data.session.id !== 'sess_demo' &&
          data.seats.length > 1 &&
          !hasAutoPromptedSeatRef.current
        ) {
          hasAutoPromptedSeatRef.current = true;
          setShowSeatPicker(true);
        }

        const preferred =
          data.seats.find((s) => s.seat.id === 'seat_demo_02') ??
          data.seats.find((s) => s.seat.turnSlot === (data.session.activeTurn || 'A')) ??
          data.seats[0] ??
          null;
        return preferred ? preferred.seat.id : null;
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '加载教室失败');
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    void fetchOverview();
    api
      .getHealth()
      .then((h) => setVoiceReserved(h.capabilities?.speechAsr.status !== 'active'))
      .catch(() => setVoiceReserved(true));
  }, [fetchOverview]);

  const activeSeatDetail: SeatDetail | null = useMemo(() => {
    if (!overview || !activeSeatId) return null;
    return overview.seats.find((s) => s.seat.id === activeSeatId) ?? overview.seats[0] ?? null;
  }, [overview, activeSeatId]);

  const activeTemplate = useMemo(() => {
    const tCode = themeOverride ?? overview?.session.templateCode ?? 'S';
    return COURSE_TEMPLATES.find((t) => t.code === tCode) ?? COURSE_TEMPLATES[0]!;
  }, [themeOverride, overview?.session.templateCode]);

  // 切换席位时彻底重置草稿、语音与复盘本地态，确保 A/B 搭档零串写
  useEffect(() => {
    if (!activeSeatDetail || !overview) return;
    if (initializedSeatRef.current === activeSeatDetail.seat.id) return;
    initializedSeatRef.current = activeSeatDetail.seat.id;
    persistSeatBinding(activeSeatDetail.seat.id);

    const isRehearsalMode = overview.session.classroomMode === 'rehearsal';
    setStep(activeSeatDetail.seat.step);
    const versions = activeSeatDetail.creation?.versions ?? [];
    const latest = versions[versions.length - 1];
    setPromptText(
      activeSeatDetail.seat.helperPushedText ||
        latest?.confirmedText ||
        (isRehearsalMode ? activeTemplate.defaultPrompt : '')
    );
    setRawAsrText('');
    setCorrections([]);
    setCritiqueInput('');
    setCoachBubble(null);
    setCritiqueHelperData(null);
    setInspirationData(null);
    setVoiceDataUrl(undefined);
    setSelectedVerNo(latest ? latest.versionNo : 1);

    setRefIdea(
      activeSeatDetail.reflection?.ideaText ||
        (isRehearsalMode
          ? '我想给爱喝茶的爷爷设计一台红色醒狮功夫茶机器人，在深圳过年时陪他自动控温泡茶。'
          : '')
    );
    setRefAiHelp(
      activeSeatDetail.reflection?.aiHelpText ||
        (isRehearsalMode
          ? 'AI 把我的想法和草图变成了很有电影感的 3D 画面，还做出了茶杯里冒热气的细节。'
          : '')
    );
    setRefMyChange(
      activeSeatDetail.reflection?.myChangeText ||
        (isRehearsalMode
          ? '第一版 AI 画在了冷暗的实验室里，还多画了第 3 只手、胸口文字乱码。我指挥它改回温暖原木茶桌与深圳湾烟花，并去掉多余的手臂。'
          : '')
    );
    setVoiceDuration(activeSeatDetail.reflection?.voiceDurationSec || 13);
  }, [activeSeatDetail, activeTemplate.defaultPrompt, overview, persistSeatBinding]);

  const handleWsEvent = useCallback(
    (ev: WsEvent) => {
      if (ev.type === 'session:lock_changed') {
        setOverview((prev) =>
          prev ? { ...prev, session: { ...prev.session, status: ev.status } } : prev
        );
        showToast(ev.locked ? '老师已暂停全班平板，请抬头看大屏' : '老师已解锁平板，继续冒险吧！');
      } else if (ev.type === 'session:updated') {
        setOverview((prev) => (prev ? { ...prev, session: ev.session } : prev));
      } else if (ev.type === 'session:roles_swapped') {
        showToast(ev.message);
        void fetchOverview();
      } else if (ev.type === 'seat:updated') {
        setOverview((prev) => {
          if (!prev) return prev;
          const exists = prev.seats.some((s) => s.seat.id === ev.seatDetail.seat.id);
          const nextSeats = exists
            ? prev.seats.map((s) => (s.seat.id === ev.seatDetail.seat.id ? ev.seatDetail : s))
            : [...prev.seats, ev.seatDetail];
          return { ...prev, seats: nextSeats };
        });
      } else if (ev.type === 'peer:feedback_added') {
        if (ev.targetSeatId === activeSeatId) {
          showToast(`收到「${ev.feedback.fromNickname}」送来的赞赏：${ev.feedback.reactionLabel}！`);
        }
        void fetchOverview();
      } else if (ev.type === 'helper:pushed' && ev.seatId === activeSeatId) {
        setPromptText(ev.pushedText);
        showToast('收到助教推送的核对文字，请和搭档一起读一遍！');
      } else if (ev.type === 'audit:resolved' && ev.seatId === activeSeatId) {
        showToast(ev.approved ? '老师已放行你的作品！' : '老师已完成安全审核处理，快查看最新状态！');
        void fetchOverview();
      } else if (ev.type === 'template:changed') {
        setThemeOverride(null);
        void fetchOverview();
      }
    },
    [activeSeatId, fetchOverview, showToast]
  );

  const { connected } = useClassroomWs(overview?.session.id, handleWsEvent, 'student');

  const syncSeatInOverview = useCallback((detail: SeatDetail) => {
    setOverview((prev) => {
      if (!prev) return prev;
      const exists = prev.seats.some((s) => s.seat.id === detail.seat.id);
      return {
        ...prev,
        seats: exists
          ? prev.seats.map((s) => (s.seat.id === detail.seat.id ? detail : s))
          : [...prev.seats, detail],
      };
    });
  }, []);

  const handleChangeStep = useCallback(
    async (nextStep: 1 | 2 | 3 | 4) => {
      setStep(nextStep);
      if (activeSeatDetail) {
        api.updateSeat(activeSeatDetail.seat.id, { step: nextStep }).catch(() => {});
      }
    },
    [activeSeatDetail]
  );

  const handleFetchInspiration = useCallback(async () => {
    if (inspirationLoading) return;
    setInspirationLoading(true);
    try {
      const res = await api.getAiInspiration({
        templateCode: activeTemplate.code,
        currentText: promptText,
      });
      setInspirationData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '灵感助手暂时开小差了');
    } finally {
      setInspirationLoading(false);
    }
  }, [activeTemplate.code, inspirationLoading, promptText, showToast]);

  const studioPinnedState = useMemo(
    () => ({
      product: 'class' as const,
      sessionCode: code,
      seatId: activeSeatDetail?.seat.id,
      scene,
      step,
      templateCode: activeTemplate.code,
      compareLayout,
      latestVersionNo: selectedVerNo,
    }),
    [code, activeSeatDetail?.seat.id, scene, step, activeTemplate.code, compareLayout, selectedVerNo]
  );

  const studioRtVoice = useRtVoice({
    product: 'class',
    sessionIdOrCode: code,
    seatId: activeSeatDetail?.seat.id,
    profileCode: activeSeatDetail?.seat.anonCode || 'SZ-028',
    route: `/s/${code}`,
    viewState: `${scene}_step_${step}`,
    pinnedDomainState: studioPinnedState,
    capabilities: STUDIO_RT_CAPABILITIES,
    editRev,
    executeCapability: async (act) => {
      if (act.capabilityId === 'studio.switch_step') {
        const targetStep = Number(act.args.step);
        if (targetStep >= 1 && targetStep <= 4) {
          setScene('stage');
          await handleChangeStep(targetStep as 1 | 2 | 3 | 4);
          return { ok: true, message: `已切到第 ${targetStep} 关` };
        }
      }
      if (act.capabilityId === 'studio.switch_compare_layout') {
        const nextLayout = act.args.layout === 'curtain' ? 'curtain' : 'side';
        setScene('stage');
        setCompareLayout(nextLayout);
        if (step !== 3) await handleChangeStep(3);
        return { ok: true, message: nextLayout === 'side' ? '已切到左右并排对照' : '已切到滑动幕布对照' };
      }
      if (act.capabilityId === 'studio.request_inspiration') {
        setScene('stage');
        if (step !== 2) await handleChangeStep(2);
        await handleFetchInspiration();
        return { ok: true, message: 'AI 灵感小灯塔已点亮！' };
      }
      return { ok: true, message: '请在当前画面中操作哦' };
    },
    onAssistantText: ({ text, final }) => {
      if (!text.trim()) return;
      if (final) setLatestVoiceReply(text.trim());
    },
    onGuardrailBlocked: (_c, msg) => showToast(msg),
  });

  // V3-5 按当前席位匿名档案同步跨端两档轻分龄偏好（必须位于早退分支之前遵守 React Hooks 规则）
  const activeAnonCode = activeSeatDetail?.seat.anonCode;
  useEffect(() => {
    if (!activeAnonCode) return;
    let cancelled = false;
    void api
      .getGrowthArchive(activeAnonCode)
      .then((arc) => {
        if (!cancelled && arc.profile.ageBand) {
          setAgeBand(arc.profile.ageBand);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeAnonCode]);

  if (loading) {
    return (
      <div className="min-h-screen game-world-studio flex items-center justify-center p-6">
        <div className="game-card px-8 py-6 flex flex-col items-center gap-3 text-center">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-white shadow-md bg-sky-50 anim-float-slow">
            <img src="/mascots/director-hero.jpg" alt="闪电猫" className="w-full h-full object-cover" />
          </div>
          <div className="text-sm font-black text-slate-700">闪电猫正在为你打开教室 {code}...</div>
        </div>
      </div>
    );
  }

  if (loadError || !overview || !activeSeatDetail) {
    return (
      <div className="min-h-screen game-world-studio flex flex-col items-center justify-center p-6 text-center">
        <div className="game-card p-7 max-w-md w-full space-y-5 bg-gradient-to-b from-amber-50/80 via-white to-sky-50/80">
          <div className="w-20 h-20 mx-auto rounded-3xl overflow-hidden border-4 border-white shadow-lg bg-sky-50">
            <img src="/mascots/director-listening.jpg" alt="未找到教室" className="w-full h-full object-cover" />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-black text-orange-600">教室码 {code}</div>
            <div className="text-xl font-black text-slate-800">还没找到这间教室哦</div>
            <p className="text-xs sm:text-sm font-medium text-slate-500 leading-relaxed text-balance">
              请核对黑板上的 4 位教室码再重新输入，也可以直接进入 8429 示范体验场玩一玩。
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Link
              href="/"
              className="btn-game btn-game-orange h-11 px-4 rounded-2xl text-xs font-black inline-flex items-center justify-center"
            >
              重新输入教室码
            </Link>
            <Link
              href="/s/8429"
              className="btn-game btn-game-white h-11 px-4 rounded-2xl text-xs font-extrabold text-sky-700 inline-flex items-center justify-center"
            >
              进入 8429 体验场
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { session } = overview;
  const { seat, creation, reflection } = activeSeatDetail;
  const isPausedAll = session.status === 'paused';
  const isRehearsal = session.classroomMode === 'rehearsal';
  const isGalleryAccessible = Boolean(session.peerGalleryOpen || session.status === 'showcase');
  const totalQuota = session.maxQuotaPerSeat + seat.extraQuota;
  const quotaLeft = Math.max(0, totalQuota - seat.quotaUsed);
  const stationNo = seat.stationNo || seat.groupNo;

  const peerWorks = [...overview.seats]
    .sort((a, b) => {
      const stDiff = (a.seat.stationNo || a.seat.groupNo) - (b.seat.stationNo || b.seat.groupNo);
      if (stDiff !== 0) return stDiff;
      return (a.seat.turnSlot === 'B' ? 1 : 0) - (b.seat.turnSlot === 'B' ? 1 : 0);
    })
    .filter((d) => {
      if (d.seat.id === seat.id) return false;
      if (d.seat.stationNo > 0 && d.seat.stationNo === seat.stationNo) return false;
      const approved = (d.creation?.versions ?? []).filter((v) => v.auditStatus === 'approved');
      return approved.length > 0;
    });

  const sortedAllSeats = [...overview.seats].sort((a, b) => {
    const stDiff = (a.seat.stationNo || a.seat.groupNo) - (b.seat.stationNo || b.seat.groupNo);
    if (stDiff !== 0) return stDiff;
    const turnDiff = (a.seat.turnSlot === 'B' ? 1 : 0) - (b.seat.turnSlot === 'B' ? 1 : 0);
    if (turnDiff !== 0) return turnDiff;
    return a.seat.groupNo - b.seat.groupNo;
  });

  const partnerSeatInStation = overview.seats.find(
    (d) => (d.seat.stationNo || d.seat.groupNo) === stationNo && d.seat.id !== seat.id
  );
  const constraintsState = creation?.constraintsState ?? {};
  const reviewVerdict = creation?.reviewVerdict ?? null;

  const versions = creation?.versions ?? [];
  const v1 = versions[0];
  const latestVer = versions[versions.length - 1];
  const currentVer = versions.find((v) => v.versionNo === selectedVerNo) ?? latestVer;
  const latestHtmlVer = [...versions]
    .reverse()
    .find((v) => v.auditStatus === 'approved' && Boolean(v.htmlCode));
  const latestComicVer = [...versions]
    .reverse()
    .find((v) => v.auditStatus === 'approved' && (v.comicPanels?.length ?? 0) === 3);

  const sketchSrc = creation?.sketchUrl || activeTemplate.demoSketchUrl;
  const hasMultiVersions = versions.length >= 2 && (currentVer?.versionNo ?? 1) >= 2;
  const effectiveCompareLeft: 'v1' | 'sketch' = hasMultiVersions ? compareLeft : 'sketch';
  const leftImg =
    effectiveCompareLeft === 'sketch'
      ? sketchSrc
      : v1?.auditStatus === 'approved' && v1.outputUrl
        ? v1.outputUrl
        : activeTemplate.demoDraftUrl;
  const leftLabel = effectiveCompareLeft === 'sketch' ? '我的手绘草图' : 'AI 初稿 V1（找破绽）';
  const isPendingAudit = currentVer?.auditStatus === 'pending';
  const isRejectedAudit = currentVer?.auditStatus === 'rejected';
  const rightImg =
    currentVer && currentVer.auditStatus === 'approved' && currentVer.outputUrl
      ? currentVer.outputUrl
      : activeTemplate.demoFinalUrl;
  const canShowLionBugPins =
    activeTemplate.bugPins.length > 0 &&
    ((effectiveCompareLeft === 'v1' && leftImg === activeTemplate.demoDraftUrl) ||
      (currentVer?.versionNo === 1 && rightImg === activeTemplate.demoDraftUrl));

  // ========= 交互动作处理 =========
  const handleSelectThemeInLobby = async (tCode: TemplateCode) => {
    setThemeOverride(tCode);
    const tpl = COURSE_TEMPLATES.find((t) => t.code === tCode);
    if (!tpl) return;
    if (isRehearsal) {
      setPromptText(tpl.defaultPrompt);
    }
    showToast(`已在大厅选定主题岛：${tpl.title}`);
  };

  const handleJoinNewSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.joinSeat(session.id, {
        nickname: newNick.trim() || undefined,
        partnerNickname: newPartner.trim() || undefined,
      });
      syncSeatInOverview(res.seatDetail);
      initializedSeatRef.current = null;
      setActiveSeatId(res.seatDetail.seat.id);
      persistSeatBinding(res.seatDetail.seat.id);
      setNewNick('');
      setNewPartner('');
      setShowSeatPicker(false);
      showToast(`欢迎入座：${res.seatDetail.seat.nickname} & ${res.seatDetail.seat.partnerNickname}！`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '创建席位失败');
    }
  };

  const handleRelayPartner = async () => {
    if (relaying) return;
    setRelaying(true);
    try {
      const res = await api.relayStationSeat(seat.id, 'student');
      syncSeatInOverview(res.partnerSeat);
      initializedSeatRef.current = null;
      setActiveSeatId(res.partnerSeat.seat.id);
      persistSeatBinding(res.partnerSeat.seat.id);
      setScene('lobby');
      showToast(
        res.created
          ? `接力成功！已为「${res.partnerSeat.seat.nickname}」建好专属档案 ${res.partnerSeat.seat.anonCode}`
          : `已切换至「${res.partnerSeat.seat.nickname}」的独立营地（${res.partnerSeat.seat.turnSlot} 轮）`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '接力切换失败');
    } finally {
      setRelaying(false);
    }
  };

  const handleUploadSketchFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSavingSketch(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxDim = 1280;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject(new Error('无法处理图片'));
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.86));
          };
          img.onerror = () => reject(new Error('图片读取失败'));
          img.src = String(reader.result);
        };
        reader.onerror = () => reject(new Error('文件读取失败'));
        reader.readAsDataURL(file);
      });
      const res = await api.uploadSketch(seat.id, { imageDataUrl: dataUrl });
      syncSeatInOverview(res.seatDetail);
      showToast('纸面草图已剥离隐私信息并保存成功！');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '草图上传失败');
    } finally {
      setSavingSketch(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveCanvasSketch = async (dataUrl: string) => {
    setSavingSketch(true);
    try {
      const res = await api.uploadSketch(seat.id, { imageDataUrl: dataUrl });
      syncSeatInOverview(res.seatDetail);
      setSketchMode('photo');
      showToast('手绘草图已保存！点下一步去喊出你的创意吧');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存草图失败');
    } finally {
      setSavingSketch(false);
    }
  };

  const handleVoiceRecognized = async (spoken: string) => {
    setRawAsrText(spoken);
    try {
      const res = await api.correctSpeech({
        rawText: spoken,
        templateCode: activeTemplate.code,
        sessionId: session.id,
      });
      setPromptText(res.correctedText);
      setCorrections(res.corrections);
      showToast(
        res.corrections.length > 0
          ? `已轻纠偏 ${res.corrections.length} 处同音字，请和质检官一起核对！`
          : '语音已转成文字，请和搭档核对后再生成！'
      );
    } catch {
      setPromptText(spoken);
      setCorrections([]);
    }
  };

  const handleRequestHelper = async () => {
    try {
      const res = await api.updateSeat(seat.id, {
        requestHelperDraft: promptText || rawAsrText || '需要助教帮忙打字核对',
      });
      syncSeatInOverview(res.seatDetail);
      showToast('已向主讲/助教发送协助请求，请稍等几秒！');
    } catch {
      showToast('发送助教请求失败');
    }
  };

  const handleGenerateFirstDraft = async () => {
    if (isGenerating) return;
    if (!promptText.trim()) {
      showToast('请先说出或写下你的创意想法，再请 AI 变魔法哦！');
      return;
    }
    setIsGenerating(true);
    setCoachBubble(null);
    try {
      const res = await api.generateArtworkOrWebapp(
        seat.id,
        {
          rawAsrText: rawAsrText || undefined,
          confirmedText: promptText,
          templateCode: activeTemplate.code,
          forceRevision: false,
          panelDrafts: activeTemplate.mode === 'comic_3panel' ? comicDrafts : undefined,
        },
        'student'
      );
      syncSeatInOverview(res.seatDetail);
      setSelectedVerNo(res.version.versionNo);
      setCompareLeft('sketch');
      setStep(3);
      showToast(
        res.version.auditStatus === 'pending'
          ? '严审模式：作品已生成，等待老师确认安全后展示'
          : '初稿 V1 来啦！快请质检官挑一挑破绽吧！'
      );
    } catch (err) {
      if (err instanceof ApiError && (err.status === 400 || err.status === 422)) {
        setCoachBubble({ text: err.coachPrompt || err.message, checklist: err.checklist });
        showToast(err.message);
      } else {
        showToast(err instanceof Error ? err.message : '生成初稿失败');
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFetchCritiqueHelper = async (vagueText?: string) => {
    if (critiqueHelperLoading) return;
    setCritiqueHelperLoading(true);
    try {
      const res = await api.getAiCritiqueHelper({
        templateCode: activeTemplate.code,
        currentPrompt: promptText,
        vagueCritique: vagueText || critiqueInput,
      });
      setCritiqueHelperData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '改稿向导暂时不可用');
    } finally {
      setCritiqueHelperLoading(false);
    }
  };

  const handleSubmitCritique = async (overrideText?: string) => {
    const reason = (overrideText ?? critiqueInput).trim();
    if (!reason || isGenerating) {
      showToast('先说清想保留什么、把哪里改成什么，再让 AI 重绘哦！');
      return;
    }
    setIsGenerating(true);
    setCoachBubble(null);
    try {
      const res = await api.generateArtworkOrWebapp(
        seat.id,
        {
          confirmedText: promptText,
          critiqueReason: reason,
          templateCode: activeTemplate.code,
          forceRevision: true,
          panelDrafts: activeTemplate.mode === 'comic_3panel' ? comicDrafts : undefined,
          targetPanelNo:
            activeTemplate.mode === 'comic_3panel' && targetPanelNo !== 0
              ? (targetPanelNo as 1 | 2 | 3)
              : undefined,
        },
        'student'
      );
      syncSeatInOverview(res.seatDetail);
      setSelectedVerNo(res.version.versionNo);
      setCompareLeft('v1');
      setCritiqueInput('');
      showToast(
        res.version.auditStatus === 'pending'
          ? '严审模式：新版本等待老师放行'
          : `V${res.version.versionNo} 修改稿已生成，快让质检官验收吧！`
      );
    } catch (err) {
      if (err instanceof ApiError && (err.status === 422 || err.status === 400)) {
        setCoachBubble({ text: err.coachPrompt || err.message, checklist: err.checklist });
      } else {
        showToast(err instanceof Error ? err.message : '修改重绘失败');
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleToggleConstraint = async (
    constraintId: string,
    nextState: ConstraintCheckState,
    fixStarter?: string
  ) => {
    if (savingConstraint) return;
    setSavingConstraint(true);
    try {
      const res = await api.updateSeatConstraints(
        seat.id,
        { constraintsState: { [constraintId]: nextState } },
        'student'
      );
      syncSeatInOverview(res.seatDetail);
      if (nextState === 'missing' && fixStarter) {
        setCritiqueInput(fixStarter);
        setCoachBubble(null);
        showToast('已把半句改稿支架填入输入框，把【】换成你的具体想法再重绘吧！');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存质检状态失败');
    } finally {
      setSavingConstraint(false);
    }
  };

  const handleToggleAgeBand = async (next: AgeBand) => {
    setAgeBand(next);
    if (!seat.anonCode) return;
    try {
      await api.updateProfileAgeBand(seat.anonCode, next);
      showToast(
        next === 'junior'
          ? '已切为低龄启蒙模式：更大字号与半句填空支架！'
          : '已切为标准挑战模式！'
      );
    } catch {
      // ignore
    }
  };

  const handleSetReviewVerdict = async (verdict: ReviewVerdict) => {
    if (savingConstraint) return;
    setSavingConstraint(true);
    try {
      const res = await api.updateSeatConstraints(seat.id, { reviewVerdict: verdict }, 'student');
      syncSeatInOverview(res.seatDetail);
      if (verdict === 'keep_v1') {
        setSelectedVerNo(1);
        showToast('超有主见！敢退回不满意的 V2、保留 V1 同样是超酷的小导演判断！');
      } else {
        showToast('质检官确认改稿达标，点下一步登台发布吧！');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存验收结论失败');
    } finally {
      setSavingConstraint(false);
    }
  };

  const handleSaveAndSubmitShowcase = async () => {
    if (submittingRef) return;
    setSubmittingRef(true);
    try {
      const res = await api.saveReflection(seat.id, {
        ideaText: refIdea,
        aiHelpText: refAiHelp,
        myChangeText: refMyChange,
        voiceDataUrl,
        voiceDurationSec: voiceDuration,
        submittedToShowcase: true,
      });
      syncSeatInOverview(res.seatDetail);
      setScene('victory');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '提交发布失败');
    } finally {
      setSubmittingRef(false);
    }
  };

  const handleSendPeerFeedback = async (
    targetSeatId: string,
    reactionCode: PeerReactionCode,
    questionCode: PeerQuestionCode
  ) => {
    if (sendingFeedback) return;
    setSendingFeedback(true);
    try {
      const res = await api.submitPeerFeedback(session.id, {
        targetSeatId,
        fromSeatId: seat.id,
        reactionCode,
        questionCode,
      });
      await fetchOverview();
      showToast(
        res.inserted
          ? `已送出「${res.feedback.reactionLabel}」和好奇提问！`
          : '已更新你送出的赞赏与好奇提问！'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '送出赞赏失败');
    } finally {
      setSendingFeedback(false);
    }
  };

  const studioQuickChips: Array<{ label: string; text: string; mode?: 'send' | 'draft' }> =
    scene === 'lobby'
      ? [
          { label: '小导演 4 关怎么玩？', text: '介绍一下小导演 4 关创作玩法' },
          { label: '今天主题有什么好点子？', text: `帮我想想「${activeTemplate.title}」的创意点子` },
        ]
      : scene === 'gallery'
        ? [
            { label: '怎么真诚夸同学？', text: '教我怎么用一句话真诚夸夸同学的作品' },
            { label: '怎么提好奇问题？', text: '帮我想一个既友善又有趣的画廊提问' },
          ]
        : step === 1
          ? [{ label: '草图怎么画最好看？', text: '纸面草图怎么画 AI 最容易看懂？' }]
          : step === 2
            ? [
                { label: '点亮 AI 灵感小灯塔', text: '给我 3 个创意灵感提问' },
                {
                  label: '填入创意描述骨架',
                  text: '我想设计一个【主角名称】，它有【特别本领】，背景是【温暖场景】……',
                  mode: 'draft',
                },
              ]
            : step === 3
              ? [
                  { label: '切左右并排对照', text: '切换成左右并排对照视图' },
                  { label: '切滑动幕布对照', text: '切换成滑动幕布对照视图' },
                  {
                    label: '填入三要素改稿骨架',
                    text: '保留主角可爱的样子，把【哪里的破绽】去掉，背景换成【什么颜色/场景】。',
                    mode: 'draft',
                  },
                ]
              : [{ label: '帮我想 10 秒登台宣言', text: '帮我想一句 10 秒酷酷的登台宣言' }];

  const allCoreConstraintsChecked = activeTemplate.challengeConstraints
    .filter((c) => c.level === 'core')
    .every((c) => constraintsState[c.id] === 'passed');
  const isReadyForStage4 = allCoreConstraintsChecked || reviewVerdict !== null;

  return (
    <div className="min-h-screen game-world-studio flex flex-col">
      {/* 唯一 1 行 56px 游戏顶栏 HUD */}
      <StudioHud
        scene={scene}
        joinCode={session.joinCode}
        connected={connected}
        seat={seat}
        step={step}
        quotaLeft={quotaLeft}
        totalQuota={totalQuota}
        onExitClassroom={() => router.push('/')}
        onBackToLobby={() => {
          setVoiceDrawerOpen(false);
          setScene('lobby');
        }}
        onSelectStep={(n) => {
          void handleChangeStep(n);
          studioRtVoice.notifyGuideStepVerified('studio.switch_step', `已切到第 ${n} 关`);
        }}
      />

      {/* 教师全局冻结锁屏遮罩 */}
      {isPausedAll && (
        <div className="fixed inset-0 z-50 bg-sky-50/95 backdrop-blur-xl flex flex-col items-center justify-center p-8 text-center">
          <div className="w-20 h-20 rounded-3xl overflow-hidden border-4 border-white shadow-xl mb-5">
            <img src="/mascots/director-listening.jpg" alt="请看大屏" className="w-full h-full object-cover" />
          </div>
          <h2 className="text-2xl font-black text-slate-800 mb-2">请抬头看教室大屏</h2>
          <p className="text-sm font-medium text-slate-500 max-w-md leading-relaxed mb-5">
            主讲老师正在讲解关键小技巧，你的草图与修改进度已自动保存，解锁后立刻继续！
          </p>
          <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white border border-sky-200 text-xs font-bold text-slate-600 shadow-xs">
            <Lock className="w-3.5 h-3.5 text-orange-500" />
            课堂控场保护生效中（仅主讲中控台可解除）
          </span>
        </div>
      )}

      {/* 按需从右下角展开的完整实时语音控制台（深色半透明遮罩隔绝底层干扰 + 顶部内嵌单一关闭钮） */}
      {voiceDrawerOpen && (
        <>
          <div
            className="fixed inset-0 z-30 bg-slate-900/35 backdrop-blur-[2px]"
            onClick={() => setVoiceDrawerOpen(false)}
          />
          <div className="fixed bottom-4 right-3 left-3 sm:left-auto sm:bottom-5 sm:right-5 sm:w-[460px] z-40">
            <RtVoiceControlBar
              product="class"
              connected={studioRtVoice.connected}
              connecting={studioRtVoice.connecting}
              epochs={studioRtVoice.epochs}
              negotiation={studioRtVoice.negotiation}
              budget={studioRtVoice.budget}
              engineRuntime={studioRtVoice.engineRuntime}
              micMode={studioRtVoice.micMode}
              micActive={studioRtVoice.micActive}
              vadSpeaking={studioRtVoice.vadSpeaking}
              aiSpeaking={studioRtVoice.aiSpeaking}
              thinking={studioRtVoice.thinking}
              rmsLevel={studioRtVoice.rmsLevel}
              timeline={studioRtVoice.timeline}
              jobs={studioRtVoice.jobs}
              lastNotice={studioRtVoice.lastNotice}
              quickChips={studioQuickChips}
              showCaptureC1={scene === 'stage'}
              onClose={() => setVoiceDrawerOpen(false)}
              onClearNotice={studioRtVoice.clearNotice}
              onPatchProfile={studioRtVoice.patchProfile}
              onResumeControl={studioRtVoice.resumeControl}
              onStartMic={studioRtVoice.startMic}
              onStopMic={studioRtVoice.stopMic}
              onCancelMic={studioRtVoice.cancelMic}
              onSendUtterance={(text) => studioRtVoice.sendUtterance(text)}
              onDraftChipClick={(draft) => {
                // V3-1 教室端双轨胶囊：仅填入草稿框供双人核对，绝不直发扣配额
                if (step === 2) {
                  setPromptText((prev) => (prev.trim() ? `${prev.trim()}，${draft}` : draft));
                } else if (step === 3) {
                  setCritiqueInput((prev) => (prev.trim() ? `${prev.trim()} ${draft}` : draft));
                }
                setEditRev((v) => v + 1);
                setVoiceDrawerOpen(false);
                showToast('已填入草稿框，和搭档一起核对修改后再变魔法吧！');
              }}
              onBargeIn={() => studioRtVoice.triggerBargeIn()}
              onRecallTimeline={() => studioRtVoice.recallTimeline()}
              onPurgePrivacy={studioRtVoice.purgePrivacy}
              onUploadCaptureC1={(payload) =>
                studioRtVoice.uploadCaptureC1({ ...payload, targetSeatId: seat.id })
              }
              onCapturedImageAccepted={() => {
                void fetchOverview();
                setVoiceDrawerOpen(false);
                showToast('纸面草图已安全保存！');
              }}
            />
          </div>
        </>
      )}
      <GuideOverlay highlight={studioRtVoice.activeGuide} onDismiss={studioRtVoice.clearGuide} />

      {/* 选工位 / 新建匿名小组弹窗（仅从大厅切换时打开，严格按工位升序） */}
      {showSeatPicker && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowSeatPicker(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md game-card p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-extrabold text-orange-600">教室 {session.joinCode} · 切换席位</div>
                <h3 className="text-lg font-black text-slate-800 mt-0.5">选定你的创作席位</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSeatPicker(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-[304px] overflow-y-auto pr-1 pb-2">
              {sortedAllSeats.map((d) => (
                <button
                  key={d.seat.id}
                  type="button"
                  onClick={() => {
                    initializedSeatRef.current = null;
                    setActiveSeatId(d.seat.id);
                    persistSeatBinding(d.seat.id);
                    setShowSeatPicker(false);
                    showToast(
                      `已切换到 ${String(d.seat.stationNo || d.seat.groupNo).padStart(2, '0')}号工位 · ${d.seat.nickname}`
                    );
                  }}
                  className={`w-full text-left p-3 rounded-2xl border-2 transition flex items-center justify-between text-xs ${
                    d.seat.id === seat.id
                      ? 'border-orange-400 bg-orange-50/70'
                      : 'border-sky-100 bg-white hover:border-sky-300'
                  }`}
                >
                  <div>
                    <div className="font-extrabold text-slate-800">
                      {String(d.seat.stationNo || d.seat.groupNo).padStart(2, '0')}号工位 ({d.seat.turnSlot}轮) ·{' '}
                      {d.seat.nickname} & {d.seat.partnerNickname}
                    </div>
                    <div className="text-slate-500 mt-0.5">{d.seat.workTitle}</div>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-slate-400">{d.seat.anonCode}</span>
                </button>
              ))}
            </div>

            <form onSubmit={handleJoinNewSeat} className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="text-xs font-bold text-slate-500">或新建匿名小组（禁止填真实姓名）</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newNick}
                  onChange={(e) => setNewNick(e.target.value)}
                  placeholder="导演代号（如极光狐）"
                  className="h-9 px-3 rounded-xl bg-sky-50/70 border border-sky-200 text-xs focus:outline-none focus:border-orange-400"
                />
                <input
                  type="text"
                  value={newPartner}
                  onChange={(e) => setNewPartner(e.target.value)}
                  placeholder="质检代号（如云朵鲸）"
                  className="h-9 px-3 rounded-xl bg-sky-50/70 border border-sky-200 text-xs focus:outline-none focus:border-orange-400"
                />
              </div>
              <button
                type="submit"
                className="btn-game btn-game-sky w-full py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>新建匿名席位并入座</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ========= 场景分发 ========= */}
      <main className="flex-1 flex flex-col pb-28">
        {/* 场景 1：俱乐部冒险大厅 */}
        {scene === 'lobby' && (
          <StudioLobby
            session={session}
            activeTemplate={activeTemplate}
            seatDetail={activeSeatDetail}
            partnerSeat={partnerSeatInStation}
            peerWorks={peerWorks}
            quotaLeft={quotaLeft}
            totalQuota={totalQuota}
            isRehearsal={isRehearsal}
            isGalleryAccessible={isGalleryAccessible}
            relaying={relaying}
            onEnterStage={() => setScene('stage')}
            onEnterGallery={() => {
              if (!isGalleryAccessible) {
                showToast('同伴画廊会在展示交流阶段由老师一键开放，先安心去创作舞台吧！');
                return;
              }
              setScene('gallery');
            }}
            onOpenSeatPicker={() => setShowSeatPicker(true)}
            onRelayPartner={handleRelayPartner}
            onSelectTheme={(c) => void handleSelectThemeInLobby(c)}
          />
        )}

        {/* 场景 3：全屏同伴画廊 */}
        {scene === 'gallery' && (
          <StudioPeerGallery
            mySeatId={seat.id}
            clubWorldTitle={activeTemplate.clubWorldTitle}
            peerWorks={peerWorks}
            sendingFeedback={sendingFeedback}
            onEnterStage={() => setScene('stage')}
            onSendFeedback={handleSendPeerFeedback}
          />
        )}

        {/* 场景 4：通关庆祝结算页 */}
        {scene === 'victory' && (
          <StudioVictory
            sessionId={session.id}
            seatDetail={activeSeatDetail}
            partnerSeat={partnerSeatInStation}
            peerWorksCount={peerWorks.length}
            isGalleryAccessible={isGalleryAccessible}
            relaying={relaying}
            fallbackCoverUrl={activeTemplate.demoFinalUrl}
            onRelayPartner={handleRelayPartner}
            onEnterGallery={() => {
              if (!isGalleryAccessible) {
                showToast('等待老师宣布进入互赏环节即可打开画廊哦！');
                return;
              }
              setScene('gallery');
            }}
            onBackToLobby={() => setScene('lobby')}
          />
        )}

        {/* 场景 2：沉浸创作舞台（首屏直接进入核心创作画布，无顶部杂物！） */}
        {scene === 'stage' && (
          <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
            {/* STEP 1: 拍草图 */}
            {step === 1 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <div className="lg:col-span-5 game-card p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-4">
                    <div className="flex items-center gap-3">
                      <img
                        src="/mascots/director-hero.jpg"
                        alt="闪电猫"
                        className="w-11 h-11 rounded-2xl border-2 border-white shadow-sm object-cover shrink-0"
                      />
                      <div>
                        <span className="text-[11px] font-extrabold text-orange-600">
                          {activeTemplate.tag}
                        </span>
                        <h1 className="text-lg font-black text-slate-800 leading-snug">
                          {activeTemplate.title}
                        </h1>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {activeTemplate.taskCardSteps.map((item) => (
                        <div
                          key={item.num}
                          className="flex gap-3 p-3 rounded-2xl bg-sky-50/75 border border-sky-200/70"
                        >
                          <span className="w-6 h-6 rounded-xl bg-gradient-to-b from-orange-400 to-orange-500 text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                            {item.num}
                          </span>
                          <div>
                            <div className="text-xs font-extrabold text-slate-800">{item.title}</div>
                            <div className="text-[11px] font-medium text-slate-600 mt-0.5 leading-relaxed">
                              {item.desc}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      本关目标：<strong className="text-slate-700">留下你的原始手绘草图</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleChangeStep(2)}
                      className={`btn-game px-5 py-2.5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5 ${
                        sketchMode === 'draw'
                          ? 'btn-game-white text-slate-700'
                          : 'btn-game-orange'
                      }`}
                    >
                      <span>去第 2 关喊创意</span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-7 game-card p-5 flex flex-col space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-black text-slate-800">
                      录入纸面草图（{String(stationNo).padStart(2, '0')}号工位 · {seat.nickname}）
                    </span>
                    <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-sky-50 border-2 border-sky-100 text-xs font-extrabold">
                      <button
                        type="button"
                        onClick={() => setSketchMode('photo')}
                        className={`px-3 py-1.5 rounded-xl inline-flex items-center gap-1 transition ${
                          sketchMode === 'photo'
                            ? 'bg-gradient-to-b from-orange-400 to-orange-500 text-white shadow-[0_2px_0_#c2410c]'
                            : 'text-slate-600 hover:text-slate-800'
                        }`}
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>拍照上传</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSketchMode('draw')}
                        className={`px-3 py-1.5 rounded-xl inline-flex items-center gap-1 transition ${
                          sketchMode === 'draw'
                            ? 'bg-gradient-to-b from-sky-400 to-sky-500 text-white shadow-[0_2px_0_#0284c7]'
                            : 'text-slate-600 hover:text-slate-800'
                        }`}
                      >
                        <PenTool className="w-3.5 h-3.5" />
                        <span>现场涂鸦</span>
                      </button>
                    </div>
                  </div>

                  {sketchMode === 'photo' ? (
                    <div className="flex-1 flex flex-col space-y-3">
                      <div className="relative aspect-[16/10] min-h-[320px] max-h-[420px] rounded-3xl overflow-hidden bg-slate-100 border-2 border-white shadow-inner">
                        <img
                          src={resolveMediaUrl(sketchSrc)}
                          alt="手绘草图"
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                        <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-slate-900/75 text-white text-xs font-bold inline-flex items-center gap-1.5">
                          <Camera className="w-3.5 h-3.5 text-amber-300" />
                          <span>
                            {String(stationNo).padStart(2, '0')}号工位 {seat.nickname}（{seat.turnSlot}轮）草图
                          </span>
                        </div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleUploadSketchFile}
                          className="hidden"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-500">
                          只拍纸面画稿，自动剥离相机定位与隐私元数据
                        </span>
                        <button
                          type="button"
                          disabled={savingSketch}
                          onClick={() => fileInputRef.current?.click()}
                          className="btn-game btn-game-sky px-4 py-2 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>
                            {savingSketch
                              ? '保存中...'
                              : creation?.sketchUrl
                                ? '重新拍照 / 换一张'
                                : '拍照或选择草图'}
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <SketchPad saving={savingSketch} onSaveSketch={handleSaveCanvasSketch} />
                  )}
                </div>
              </div>
            )}

            {/* STEP 2: 喊创意 + 双人核对 */}
            {step === 2 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-8 game-card p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <img
                        src="/mascots/director-listening.jpg"
                        alt="侧耳倾听"
                        className="w-10 h-10 rounded-2xl border-2 border-white shadow-sm object-cover"
                      />
                      <div>
                        <h2 className="text-base font-black text-slate-800">
                          把草图大声讲给 AI 听，再和质检官「{seat.partnerNickname}」核对文字
                        </h2>
                        <p className="text-[11px] font-medium text-slate-500">
                          说清送给谁、外形特点和场景；点右侧灵感词块或右上角小灯塔，都能激发好点子
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      data-rt-anchor="studio.inspirationBtn"
                      disabled={inspirationLoading}
                      onClick={handleFetchInspiration}
                      className="btn-game btn-game-gold px-3.5 py-2 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      <span>{inspirationLoading ? '思考中...' : 'AI 灵感小灯塔'}</span>
                    </button>
                  </div>

                  {/* 耳麦按住说 / 录音识别 */}
                  <VoiceDictationDisc
                    sampleText={activeTemplate.defaultPrompt}
                    templateCode={activeTemplate.code}
                    sessionId={session.id}
                    voiceReserved={voiceReserved}
                    onTranscript={(spoken) => void handleVoiceRecognized(spoken)}
                  />

                  {/* 同音纠偏标注 */}
                  {corrections.length > 0 && (
                    <div className="px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex flex-wrap items-center gap-2">
                      <span className="font-extrabold">已轻纠偏儿童同音字：</span>
                      {corrections.map((c, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded-full bg-white font-bold">
                          {c.from} → {c.to}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* 强制双人文字核对框 */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-extrabold text-slate-700">双人核对创意指令（确认无误再生成）</span>
                      <div className="flex items-center gap-2">
                        <SpeakButton text={promptText || '请先说出你的创意想法'} label="读给我听" />
                        <button
                          type="button"
                          onClick={handleRequestHelper}
                          className="btn-game btn-game-white px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <HelpCircle className="w-3 h-3 text-sky-600" />
                          <span>请助教帮打字</span>
                        </button>
                      </div>
                    </div>
                    <textarea
                      value={promptText}
                      onChange={(e) => {
                        setPromptText(e.target.value);
                        setEditRev((v) => v + 1);
                      }}
                      rows={3}
                      placeholder="例如：给爱喝茶的爷爷设计一台圆滚滚的红色醒狮控温泡茶机器人，两只小手端茶杯，背景是温暖的深圳湾烟花夜景..."
                      className="w-full rounded-2xl p-3.5 text-sm font-medium bg-sky-50/60 border-2 border-sky-200 focus:outline-none focus:bg-white focus:border-orange-400 resize-none"
                    />
                  </div>

                  {/* 模块 B 三格故事分镜框 */}
                  {activeTemplate.mode === 'comic_3panel' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
                      {[0, 1, 2].map((idx) => (
                        <div key={idx} className="space-y-1">
                          <label className="text-[11px] font-extrabold text-sky-700">
                            第 {idx + 1} 格剧情
                          </label>
                          <textarea
                            value={comicDrafts[idx]}
                            onChange={(e) => {
                              const next: [string, string, string] = [...comicDrafts];
                              next[idx] = e.target.value;
                              setComicDrafts(next);
                            }}
                            rows={2}
                            className="w-full rounded-xl p-2 text-xs bg-sky-50/60 border border-sky-200 focus:outline-none focus:border-orange-400 resize-none"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* AI 灵感小灯塔展开卡 */}
                  {inspirationData && (
                    <div className="p-4 rounded-2xl bg-amber-50/80 border-2 border-amber-200 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-extrabold text-amber-900">
                        <span>{inspirationData.coachTip}</span>
                        <button
                          type="button"
                          onClick={() => setInspirationData(null)}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          收起
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {inspirationData.suggestions.map((s, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              setPromptText((prev) =>
                                prev ? `${prev}，${s.appendSnippet}` : s.appendSnippet
                              )
                            }
                            className="text-left p-2.5 rounded-xl bg-white border border-amber-200 hover:border-orange-400 space-y-1 text-xs"
                          >
                            <div className="font-extrabold text-orange-600">{s.angle}</div>
                            <div className="text-[11px] text-slate-600">{s.question}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => void handleChangeStep(1)}
                      className="btn-game btn-game-white px-4 py-2.5 rounded-2xl text-xs font-bold inline-flex items-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>回看草图</span>
                    </button>
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={handleGenerateFirstDraft}
                      className="btn-game btn-game-orange px-6 py-3 rounded-2xl text-sm font-black inline-flex items-center gap-2 disabled:opacity-60"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{isGenerating ? '魔法绘制中...' : '确认核对无误 · 生成初稿 V1'}</span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>
                </div>

                {/* 右侧：手绘草图对照 + 灵感细节词块（消除右下留白，与标题「点右侧灵感词块」严丝合缝） */}
                <div className="lg:col-span-4 space-y-4">
                  <div className="game-card p-4 space-y-3">
                    <div className="text-xs font-extrabold text-slate-700">我的手绘草图对照</div>
                    <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
                      <img
                        src={resolveMediaUrl(sketchSrc)}
                        alt="手绘草图"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className="text-[11px] font-medium text-slate-500 leading-relaxed">
                      讲完创意后，记得把文字读给质检官 <strong className="text-sky-700">{seat.partnerNickname}</strong> 听一遍再点生成哦！
                    </p>
                  </div>

                  <div className="game-card-soft p-4 space-y-2.5">
                    <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                      <span>点词块加点小细节（点一下加进上方框里）</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeTemplate.guideChips.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => {
                            setPromptText((prev) => (prev ? `${prev}，${chip}` : chip));
                            showToast(`已加入灵感细节「${chip}」`);
                          }}
                          className="px-3 py-1.5 rounded-2xl bg-sky-50/80 border-2 border-sky-100 hover:border-orange-400 hover:bg-orange-50/60 text-xs font-bold text-slate-700 transition"
                        >
                          + {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: 抓破绽 + 定向修改（针对 iPad 1024×768 紧凑垂直优化，底部按钮零遮挡） */}
            {step === 3 && (
              <div className="space-y-2.5 xl:space-y-3">
                <div className="game-card p-3 xl:p-4 space-y-2.5 xl:space-y-3">
                  {/* 画布顶部极简单行工具条 */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-slate-800">
                        {activeTemplate.mode === 'mini_web_app'
                          ? '可玩互动小网页沙箱'
                          : activeTemplate.mode === 'comic_3panel'
                            ? '三格奇幻故事连环画'
                            : '作品对比打磨舞台'}
                      </span>

                      {activeTemplate.mode === 'image' && (
                        <>
                          <div
                            data-rt-anchor="studio.compareToggle"
                            className="flex items-center p-0.5 rounded-xl bg-sky-50 border border-sky-200 text-xs font-bold"
                          >
                            <button
                              type="button"
                              onClick={() => setCompareLayout('side')}
                              className={`px-2.5 py-1 rounded-lg inline-flex items-center gap-1 ${
                                compareLayout === 'side' ? 'bg-white text-orange-600 shadow-xs' : 'text-slate-500'
                              }`}
                            >
                              <Columns2 className="w-3 h-3" />
                              <span>并排</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setCompareLayout('curtain')}
                              className={`px-2.5 py-1 rounded-lg inline-flex items-center gap-1 ${
                                compareLayout === 'curtain' ? 'bg-white text-orange-600 shadow-xs' : 'text-slate-500'
                              }`}
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              <span>幕布</span>
                            </button>
                          </div>

                          {hasMultiVersions && (
                            <div className="flex items-center p-0.5 rounded-xl bg-slate-100 text-xs font-bold">
                              <button
                                type="button"
                                onClick={() => setCompareLeft('sketch')}
                                className={`px-2.5 py-1 rounded-lg ${
                                  effectiveCompareLeft === 'sketch' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500'
                                }`}
                              >
                                对照草图
                              </button>
                              <button
                                type="button"
                                onClick={() => setCompareLeft('v1')}
                                className={`px-2.5 py-1 rounded-lg ${
                                  effectiveCompareLeft === 'v1' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500'
                                }`}
                              >
                                对照 V1
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {canShowLionBugPins && compareLayout === 'side' && (
                        <button
                          type="button"
                          onClick={() => setShowPins((v) => !v)}
                          className="btn-game btn-game-white px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5 text-orange-500" />
                          <span>{showPins ? '隐藏破绽标点' : '显示破绽标点'}</span>
                        </button>
                      )}

                      {activeTemplate.mode === 'mini_web_app' && latestHtmlVer?.htmlCode && (
                        <button
                          type="button"
                          onClick={() => setSandboxFullscreen(true)}
                          className="btn-game btn-game-sky px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>全屏畅玩</span>
                        </button>
                      )}

                      {versions.length >= 2 && (
                        <div className="flex items-center p-0.5 rounded-xl bg-slate-100 text-xs font-bold">
                          {versions.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => setSelectedVerNo(v.versionNo)}
                              className={`px-2.5 py-1 rounded-lg transition ${
                                currentVer?.versionNo === v.versionNo
                                  ? 'bg-slate-800 text-white'
                                  : 'text-slate-500 hover:text-slate-800'
                              }`}
                            >
                              V{v.versionNo}
                              {v.auditStatus === 'pending' ? ' 审' : ''}
                            </button>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleChangeStep(4)}
                        className={`btn-game px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 ${
                          isReadyForStage4 ? 'btn-game-mint' : 'btn-game-white text-slate-600'
                        }`}
                      >
                        <span>{isReadyForStage4 ? '质检通过 · 去登台' : '满意了，去登台'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 核心作品渲染区（严审保护优先） */}
                  {isPendingAudit ? (
                    <div className="rounded-3xl bg-gradient-to-br from-amber-50/95 via-white to-sky-50/90 border-2 border-amber-300 p-8 text-center space-y-3 shadow-xs">
                      <div className="w-16 h-16 mx-auto rounded-2xl overflow-hidden border-2 border-white shadow-md">
                        <img
                          src="/mascots/director-listening.jpg"
                          alt="老师安全把关中"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-black">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>安全先审后显保护 · V{currentVer?.versionNo} 审核中</span>
                      </div>
                      <h3 className="text-base font-black text-slate-800">
                        老师正在帮你把关安全画面，放行后立刻亮出大作！
                      </h3>
                      <p className="text-xs font-medium text-slate-500 max-w-md mx-auto leading-relaxed">
                        为守护小朋友的眼睛，画面经主讲老师确认后会自动解锁呈现，趁这几秒可以先和质检官商量下一步怎么改哦。
                      </p>
                    </div>
                  ) : isRejectedAudit ? (
                    <div className="rounded-3xl bg-gradient-to-br from-rose-50/95 via-white to-amber-50/80 border-2 border-rose-200 p-8 text-center space-y-2.5">
                      <ShieldCheck className="w-9 h-9 mx-auto text-rose-500" />
                      <h3 className="text-base font-black text-rose-800">
                        V{currentVer?.versionNo} 画面不太符合安全小规则，已自动拦下
                      </h3>
                      <p className="text-xs font-medium text-rose-700 max-w-md mx-auto leading-relaxed">
                        {currentVer?.auditNote || '没关系！改一下下面的创意描述，就能重新变出更棒的新画面！'}
                      </p>
                    </div>
                  ) : activeTemplate.mode === 'mini_web_app' && latestHtmlVer?.htmlCode ? (
                    <div className="rounded-2xl overflow-hidden border-2 border-sky-200 bg-white">
                      <iframe
                        title="互动网页安全沙箱"
                        sandbox="allow-scripts"
                        srcDoc={latestHtmlVer.htmlCode}
                        className="w-full h-[360px] bg-white"
                      />
                    </div>
                  ) : activeTemplate.mode === 'comic_3panel' && latestComicVer?.comicPanels ? (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-500">
                          点击任意一格画面，即可锁定只修改那一格的剧情或造型！
                        </span>
                        {targetPanelNo > 0 && (
                          <button
                            type="button"
                            onClick={() => setTargetPanelNo(0)}
                            className="px-2.5 py-1 rounded-full bg-orange-100 border border-orange-300 text-orange-800 text-[11px] font-extrabold inline-flex items-center gap-1"
                          >
                            <span>已锁定精准单改：第 {targetPanelNo} 格</span>
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {latestComicVer.comicPanels.map((p) => {
                          const badgeLabel = p.stageLabel.startsWith('第')
                            ? p.stageLabel
                            : `第 ${p.panelNo} 格 · ${p.stageLabel}`;
                          return (
                            <div
                              key={p.panelNo}
                              onClick={() =>
                                setTargetPanelNo((prev) => (prev === p.panelNo ? 0 : p.panelNo))
                              }
                              className={`cursor-pointer rounded-2xl overflow-hidden border-2 transition ${
                                targetPanelNo === p.panelNo
                                  ? 'border-orange-500 ring-2 ring-orange-200 -translate-y-0.5'
                                  : 'border-sky-100 hover:border-sky-300'
                              }`}
                            >
                              <div className="aspect-[4/3] bg-slate-100 relative">
                                <img
                                  src={resolveMediaUrl(p.imageUrl)}
                                  alt={badgeLabel}
                                  className="w-full h-full object-cover"
                                />
                                <span
                                  className={`absolute top-2 left-2 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                                    targetPanelNo === p.panelNo
                                      ? 'bg-orange-500 text-white'
                                      : 'bg-slate-900/75 text-white'
                                  }`}
                                >
                                  {badgeLabel}
                                </span>
                              </div>
                              <div className="p-2.5 bg-white text-xs font-medium text-slate-700 leading-snug">
                                {p.caption}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <CompareCurtain
                      leftImage={leftImg}
                      rightImage={rightImg}
                      leftLabel={leftLabel}
                      rightLabel={
                        currentVer && currentVer.versionNo >= 2
                          ? `小导演修改稿 V${currentVer.versionNo}`
                          : 'AI 初稿 V1（寻找破绽）'
                      }
                      position={curtainPos}
                      onPositionChange={setCurtainPos}
                      layout={compareLayout}
                      bugPins={canShowLionBugPins ? activeTemplate.bugPins : []}
                      showPinsOnLeft={showPins && canShowLionBugPins && effectiveCompareLeft === 'v1'}
                      showPinsOnRight={showPins && canShowLionBugPins && currentVer?.versionNo === 1}
                      interactivePins={true}
                      hasRevision={versions.length >= 2}
                      isGenerating={isGenerating}
                      changeNote={
                        currentVer && currentVer.versionNo >= 2
                          ? currentVer.critiqueReason || (isRehearsal ? activeTemplate.sampleCritique : undefined)
                          : undefined
                      }
                    />
                  )}

                  {/* 紧凑 3 列质检官多约束挑刺清单 + 诚实验收（允许保留 V1） */}
                  <div className="pt-2.5 border-t border-sky-100 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-extrabold text-slate-800 inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-sky-600" />
                        质检官（<span className="text-sky-700">{seat.partnerNickname}</span>）挑刺清单
                      </span>
                      {versions.length >= 2 && (
                        <div className="flex items-center gap-1.5 text-[11px] font-bold">
                          <span className="text-slate-400">改稿验收：</span>
                          <button
                            type="button"
                            disabled={savingConstraint}
                            onClick={() => handleSetReviewVerdict('met')}
                            className={`px-3 py-1 rounded-full border transition ${
                              reviewVerdict === 'met'
                                ? 'bg-emerald-500 text-white border-emerald-600'
                                : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                            }`}
                          >
                            已改到位（选 V{versions.length}）
                          </button>
                          <button
                            type="button"
                            disabled={savingConstraint}
                            onClick={() => handleSetReviewVerdict('keep_v1')}
                            className={`px-3 py-1 rounded-full border transition ${
                              reviewVerdict === 'keep_v1'
                                ? 'bg-amber-500 text-white border-amber-600'
                                : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'
                            }`}
                          >
                            还没改到位 · 保留 V1
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {activeTemplate.challengeConstraints.map((c) => {
                        const st = constraintsState[c.id] ?? 'unchecked';
                        return (
                          <div
                            key={c.id}
                            className={`p-2.5 rounded-2xl border-2 flex flex-col justify-between gap-2 ${
                              st === 'passed'
                                ? 'bg-emerald-50/70 border-emerald-300'
                                : st === 'missing'
                                  ? 'bg-orange-50/80 border-orange-300'
                                  : 'bg-sky-50/40 border-sky-100'
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-extrabold text-slate-800">{c.title}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                                    c.level === 'core'
                                      ? 'bg-orange-100 text-orange-700'
                                      : 'bg-violet-100 text-violet-700'
                                  }`}
                                >
                                  {c.level === 'core' ? '必达' : '挑战'}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{c.verifyPrompt}</p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingConstraint}
                                onClick={() => handleToggleConstraint(c.id, 'passed')}
                                className={`flex-1 py-1 rounded-xl text-[11px] font-extrabold border ${
                                  st === 'passed'
                                    ? 'bg-emerald-500 text-white border-emerald-600'
                                    : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                                }`}
                              >
                                <Check className="w-3 h-3 inline mr-0.5" />
                                达标
                              </button>
                              <button
                                type="button"
                                disabled={savingConstraint}
                                onClick={() => handleToggleConstraint(c.id, 'missing', c.fixStarter)}
                                className={`flex-1 py-1 rounded-xl text-[11px] font-extrabold border ${
                                  st === 'missing'
                                    ? 'bg-orange-500 text-white border-orange-600'
                                    : 'bg-white text-orange-700 border-orange-200 hover:bg-orange-50'
                                }`}
                              >
                                AI 漏画了
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 先扬后抑思考向导 */}
                {coachBubble && (
                  <PraiseSticker
                    badge="Nice try! 思考向导来帮忙"
                    message={coachBubble.text}
                    onDismiss={() => setCoachBubble(null)}
                    actionSlot={
                      <button
                        type="button"
                        disabled={critiqueHelperLoading}
                        onClick={() => void handleFetchCritiqueHelper(critiqueInput)}
                        className="btn-game btn-game-orange px-3.5 py-1.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>{critiqueHelperLoading ? '构思中...' : '给我 3 条改稿句式'}</span>
                      </button>
                    }
                  />
                )}

                {critiqueHelperData && (
                  <div className="game-card-warm p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-extrabold text-orange-700">
                      <span>{critiqueHelperData.encouragement}</span>
                      <button
                        type="button"
                        onClick={() => setCritiqueHelperData(null)}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        收起
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {critiqueHelperData.suggestions.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setCritiqueInput(s.rewriteSentence);
                            setCoachBubble(null);
                          }}
                          className="text-left p-3 rounded-2xl bg-white border border-amber-200 hover:border-orange-400 space-y-1 text-xs"
                        >
                          <div className="font-extrabold text-orange-600">{s.focus}</div>
                          <div className="font-bold text-slate-800">{s.rewriteSentence}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 底部简洁指挥栏 */}
                <div className="game-card p-3 xl:p-3.5 space-y-1.5 xl:space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
                    <span className="font-bold text-slate-600">
                      指挥 AI 定向修改（公式：保留什么 + 去掉哪里 + 换成什么）
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={critiqueHelperLoading}
                        onClick={() => void handleFetchCritiqueHelper()}
                        className="btn-game btn-game-gold px-3 py-1 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1"
                      >
                        <Wand2 className="w-3 h-3" />
                        <span>改稿魔法句</span>
                      </button>
                      {isRehearsal && (
                        <button
                          type="button"
                          onClick={() => void handleSubmitCritique(activeTemplate.sampleCritique)}
                          className="px-2.5 py-1 rounded-full bg-sky-50 hover:bg-sky-100 text-sky-700 text-[11px] font-extrabold"
                        >
                          试演：快速升级 V{versions.length + 1}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCritiqueInput(
                          isRehearsal
                            ? activeTemplate.sampleCritique
                            : '保留【主体】，去掉【哪里的问题】，换成【什么具体细节】'
                        );
                        showToast('已填入改稿公式，把【】换成你的想法再发给 AI 吧！');
                      }}
                      className="btn-game btn-game-cream h-11 px-3 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
                      title="一键填入「保留+去掉+换成」改稿公式"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-orange-600" />
                      <span className="hidden sm:inline">填公式</span>
                    </button>
                    <input
                      type="text"
                      value={critiqueInput}
                      onChange={(e) => {
                        setCritiqueInput(e.target.value);
                        setEditRev((v) => v + 1);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSubmitCritique();
                        }
                      }}
                      placeholder={`说说哪里没画对？例：${activeTemplate.sampleCritique.slice(0, 24)}...`}
                      className="flex-1 h-11 px-4 rounded-2xl bg-sky-50/70 border-2 border-sky-200 text-sm font-medium focus:outline-none focus:bg-white focus:border-orange-400"
                    />
                    <button
                      type="button"
                      disabled={isGenerating || quotaLeft <= 0}
                      onClick={() => void handleSubmitCritique()}
                      className="btn-game btn-game-orange h-11 px-5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isGenerating ? '重绘中...' : '施展魔法重绘'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4: 三问复盘 & 15s 童声宣言（左右栏视觉对称平衡，第 3 题无截断无双滚动） */}
            {step === 4 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-5 items-stretch">
                <div className="lg:col-span-5 game-card p-4 xl:p-5 flex flex-col justify-between gap-3.5">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-extrabold text-slate-800">我的最终参展作品</span>
                      <span className="font-mono font-bold text-orange-600">{seat.anonCode}</span>
                    </div>
                    <div className="aspect-[16/10] rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
                      <img
                        src={resolveMediaUrl(rightImg)}
                        alt="最终作品"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="text-xs font-medium text-slate-500">
                      导演 <strong className="text-slate-800">{seat.nickname}</strong> · 质检官{' '}
                      <strong className="text-sky-700">{seat.partnerNickname}</strong>
                      {reviewVerdict === 'keep_v1' && (
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                          独立判断：保留 V1
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 移入左栏：登台童声宣言名牌卡，填平左栏留白并释放右栏纵向空间 */}
                  <div className="pt-3 border-t border-sky-100 space-y-2">
                    <div className="text-xs font-extrabold text-slate-700">
                      登台童声宣言（选录 · 上大屏自动播放）
                    </div>
                    <VoiceDeclarationBar
                      audioUrl={voiceDataUrl || reflection?.voiceAudioUrl}
                      durationSec={voiceDuration}
                      fallbackSpeakText={`${refIdea} ${refMyChange}`}
                      canRecord
                      onRecorded={(dataUrl, secs) => {
                        setVoiceDataUrl(dataUrl);
                        setVoiceDuration(secs);
                        showToast(`已录制 ${secs} 秒童声宣言！`);
                      }}
                    />
                  </div>
                </div>

                <div className="lg:col-span-7 game-card p-4 xl:p-5 flex flex-col justify-between gap-3.5">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base xl:text-lg font-black text-slate-800">
                        登台前的小导演三问复盘
                      </h2>
                      <div className="inline-flex p-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px]">
                        {(
                          [
                            { id: 'senior', label: '标准' },
                            { id: 'junior', label: '低龄启蒙' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void handleToggleAgeBand(opt.id)}
                            className={`px-2.5 py-0.5 rounded-full font-extrabold transition ${
                              ageBand === opt.id
                                ? 'bg-orange-500 text-white'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* V3-5 低龄启蒙半句填空支架（点一下自动填入温柔模板，零压力完成三问复盘） */}
                    {ageBand === 'junior' && (
                      <div className="p-2.5 rounded-2xl bg-amber-50/85 border border-amber-200 space-y-1.5 text-xs">
                        <div className="font-extrabold text-amber-900">
                          低龄伴读小支架：点一下就能填入半句填空模板哦！
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setRefIdea('我画了一个给家人准备的____，它最酷的本领是____！')}
                            className="px-2.5 py-1 rounded-full bg-white border border-amber-300 font-bold text-amber-900 hover:bg-amber-100"
                          >
                            + 填第 1 问半句
                          </button>
                          <button
                            type="button"
                            onClick={() => setRefAiHelp('AI 帮我把草图变成了立体画面，不过我发现____画得还不够好。')}
                            className="px-2.5 py-1 rounded-full bg-white border border-amber-300 font-bold text-amber-900 hover:bg-amber-100"
                          >
                            + 填第 2 问半句
                          </button>
                          <button
                            type="button"
                            onClick={() => setRefMyChange('我指挥 AI 保留了主角，把____改成了____，现在更棒啦！')}
                            className="px-2.5 py-1 rounded-full bg-white border border-amber-300 font-bold text-amber-900 hover:bg-amber-100"
                          >
                            + 填第 3 问半句
                          </button>
                        </div>
                      </div>
                    )}

                    <div className={`space-y-2.5 ${ageBand === 'junior' ? 'text-[15px]' : ''}`}>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-extrabold text-slate-700 inline-flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded-md bg-sky-100 text-sky-700 font-mono text-[10px]">01</span>
                            我的原始想法（送给谁 / 解决什么问题？）
                          </label>
                          <span className="text-[11px] font-bold text-sky-600/80">✎ 点框微调</span>
                        </div>
                        <textarea
                          value={refIdea}
                          onChange={(e) => setRefIdea(e.target.value)}
                          rows={2}
                          placeholder="写一两句你最开始画在纸上的想法..."
                          className="mt-1 w-full rounded-2xl p-2.5 text-sm font-medium leading-relaxed bg-white border-2 border-sky-200 focus:outline-none focus:border-orange-400 shadow-2xs resize-none"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-extrabold text-slate-700 inline-flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-700 font-mono text-[10px]">02</span>
                            AI 帮了我什么？
                          </label>
                          <span className="text-[11px] font-bold text-sky-600/80">✎ 点框微调</span>
                        </div>
                        <textarea
                          value={refAiHelp}
                          onChange={(e) => setRefAiHelp(e.target.value)}
                          rows={2}
                          placeholder="例如：AI 很快帮我把草图变成了立体画面..."
                          className="mt-1 w-full rounded-2xl p-2.5 text-sm font-medium leading-relaxed bg-white border-2 border-sky-200 focus:outline-none focus:border-orange-400 shadow-2xs resize-none"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-extrabold text-slate-800 inline-flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded-md bg-orange-100 text-orange-700 font-mono text-[10px]">03</span>
                            我抓到了什么破绽？我是怎么指挥它修改（或决定保留原版）的？
                          </label>
                          <span className="text-[11px] font-bold text-orange-600">核心把关记录</span>
                        </div>
                        <textarea
                          value={refMyChange}
                          onChange={(e) => setRefMyChange(e.target.value)}
                          rows={4}
                          placeholder="写下你最得意的一次判断和修改决定..."
                          className="mt-1 w-full rounded-2xl p-2.5 text-sm font-medium leading-relaxed bg-white border-2 border-sky-200 focus:outline-none focus:border-orange-400 shadow-2xs resize-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => void handleChangeStep(3)}
                      className="btn-game btn-game-white px-4 py-2.5 rounded-2xl text-xs font-bold inline-flex items-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>回去再改改</span>
                    </button>
                    <button
                      type="button"
                      disabled={submittingRef}
                      onClick={handleSaveAndSubmitShowcase}
                      className="btn-game btn-game-orange px-6 py-3 rounded-2xl text-sm font-black inline-flex items-center gap-2 disabled:opacity-60"
                    >
                      <span>{submittingRef ? '正在登台...' : '提交作品登上星光发布会！'}</span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* 全场景右下角悬浮闪电猫实时语音球（大厅 / 关卡 / 同伴画廊随时按住说话） */}
      {!isPausedAll && (
        <FloatingVoiceOrb
          product="class"
          connected={studioRtVoice.connected}
          connecting={studioRtVoice.connecting}
          micMode={studioRtVoice.micMode}
          micActive={studioRtVoice.micActive}
          vadSpeaking={studioRtVoice.vadSpeaking}
          aiSpeaking={studioRtVoice.aiSpeaking}
          thinking={studioRtVoice.thinking}
          rmsLevel={studioRtVoice.rmsLevel}
          captureMode={studioRtVoice.negotiation?.effective.capture ?? 'ptt'}
          voiceDrawerOpen={voiceDrawerOpen}
          latestReply={latestVoiceReply}
          lastNotice={studioRtVoice.lastNotice}
          onToggleDrawer={() => setVoiceDrawerOpen((v) => !v)}
          onStartMic={studioRtVoice.startMic}
          onStopMic={studioRtVoice.stopMic}
          onCancelMic={studioRtVoice.cancelMic}
          onBargeIn={() => studioRtVoice.triggerBargeIn()}
          onDismissReply={() => setLatestVoiceReply(null)}
          onDismissNotice={studioRtVoice.clearNotice}
        />
      )}

      {/* 模块 E 互动小网页全屏畅玩安全沙箱浮层（z-[60] 确保高于 ToastBanner） */}
      {sandboxFullscreen && latestHtmlVer?.htmlCode && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-md flex flex-col p-3 sm:p-5"
          onClick={() => setSandboxFullscreen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-6xl w-full flex-1 mx-auto game-card overflow-hidden flex flex-col"
          >
            <div className="px-4 py-3 bg-gradient-to-r from-orange-50 via-white to-sky-50 border-b-2 border-sky-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-orange-500 shrink-0" />
                <span className="text-sm font-black text-slate-800 truncate">
                  {seat.workTitle} · 全屏畅玩模式
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSandboxFullscreen(false)}
                className="btn-game btn-game-white h-9 px-3.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>退出全屏</span>
              </button>
            </div>
            <iframe
              title="小导演互动小网页全屏畅玩"
              sandbox="allow-scripts"
              srcDoc={latestHtmlVer.htmlCode}
              className="flex-1 w-full border-0 bg-white"
            />
          </div>
        </div>
      )}

      <ToastBanner message={message} />
    </div>
  );
}
