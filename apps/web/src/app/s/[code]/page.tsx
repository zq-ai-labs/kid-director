'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Camera,
  Check,
  Columns2,
  Eye,
  HelpCircle,
  Lightbulb,
  Lock,
  Mic,
  PenTool,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  Wand2,
} from 'lucide-react';
import {
  COURSE_TEMPLATES,
  type CritiqueHelperResponse,
  type InspirationResponse,
  type RtCapabilityManifest,
  type SeatDetail,
  type SessionOverview,
  type TemplateCode,
  type WsEvent,
} from '@kid-director/shared';
import { ApiError, api, resolveMediaUrl } from '@/lib/api';
import { buildPortalUrl } from '@/lib/portals';
import { useRtVoice } from '@/lib/rt-voice/useRtVoice';
import { useClassroomWs } from '@/lib/useClassroomWs';
import { AppHeader } from '@/components/AppHeader';
import { CompareCurtain } from '@/components/CompareCurtain';
import { GuideOverlay } from '@/components/GuideOverlay';
import { RtVoiceControlBar } from '@/components/RtVoiceControlBar';
import { SketchPad } from '@/components/SketchPad';
import { ToastBanner, useToast } from '@/components/Toast';
import { SpeakButton, VoiceDeclarationBar, VoiceDictationDisc } from '@/components/VoiceControls';

const STUDIO_RT_CAPABILITIES: RtCapabilityManifest[] = [
  {
    id: 'studio.switch_step',
    version: 1,
    source: 'ui',
    title: '切换四步画室步骤',
    description: '在 01手绘草图、02语音确认、03对比打磨、04复盘发布 之间切换',
    minTier: 'I1',
    effects: ['ui'],
    modes: ['auto', 'guide_only'],
    scope: 'studio_nav',
    anchor: 'studio.stepBar',
    verify: 'stepSwitched',
    timeoutMs: 1500,
    parameters: {
      type: 'object',
      properties: { step: { type: 'integer', enum: [1, 2, 3, 4] } },
      required: ['step'],
      additionalProperties: false,
    },
  },
  {
    id: 'studio.switch_compare_layout',
    version: 1,
    source: 'ui',
    title: '切换左右并排 / 滑动幕布对照',
    description: '切换 Step 3 作品对比视图布局',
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
    description: '围绕当前主题给出 3 个启发提问，只启发不代劳',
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
  {
    id: 'studio.capture_sketch_c1',
    version: 1,
    source: 'ui',
    title: 'C1 拍纸面手绘草图',
    description: '打开短租 C1 摄像头拍录纸面草图并做本地人脸拒拍',
    minTier: 'I2',
    effects: ['local_write'],
    modes: ['auto', 'guide_only'],
    scope: 'sketch',
    anchor: 'studio.stepBar',
    verify: 'sketchSaved',
    timeoutMs: 4000,
    parameters: {
      type: 'object',
      properties: { reason: { type: 'string' } },
      additionalProperties: false,
    },
  },
];

export default function StudentWorkspacePage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = params.code || '8429';
  const { message, showToast } = useToast();

  const [overview, setOverview] = useState<SessionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeSeatId, setActiveSeatId] = useState<string | null>(null);
  const [showSeatPicker, setShowSeatPicker] = useState(false);
  const [newNick, setNewNick] = useState('');
  const [newPartner, setNewPartner] = useState('');

  // 本地演示主题覆盖（支持在演示课堂随时切换 S / C / E 体验不同创作形态）
  const [themeOverride, setThemeOverride] = useState<TemplateCode | null>(null);

  // Step 1-4 状态
  const [step, setStep] = useState<1 | 2 | 3 | 4>(3);
  const [sketchMode, setSketchMode] = useState<'photo' | 'draw'>('photo');
  const [savingSketch, setSavingSketch] = useState(false);
  const [voiceReserved, setVoiceReserved] = useState(true);
  const [promptText, setPromptText] = useState('');
  const [rawAsrText, setRawAsrText] = useState('');
  const [corrections, setCorrections] = useState<Array<{ from: string; to: string }>>([]);
  const [inspirationLoading, setInspirationLoading] = useState(false);
  const [inspirationData, setInspirationData] = useState<InspirationResponse | null>(null);

  // Step 3 画布对比与思考向导（默认左右并排完整对照，支持切换滑动幕布）
  const [compareLayout, setCompareLayout] = useState<'curtain' | 'side'>('side');
  const [compareLeft, setCompareLeft] = useState<'v1' | 'sketch'>('v1');
  const [curtainPos, setCurtainPos] = useState(42);
  const [selectedVerNo, setSelectedVerNo] = useState<number>(2);
  const [showPins, setShowPins] = useState(true);
  const [critiqueInput, setCritiqueInput] = useState('');
  const [coachBubble, setCoachBubble] = useState<{ text: string; checklist?: string[] } | null>(null);
  const [critiqueHelperLoading, setCritiqueHelperLoading] = useState(false);
  const [critiqueHelperData, setCritiqueHelperData] = useState<CritiqueHelperResponse | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [editRev, setEditRev] = useState(0);

  // 模块 B 三格故事专属分镜草稿与定向改格选择
  const [comicDrafts, setComicDrafts] = useState<[string, string, string]>([
    '第一格：怕黑的机器小橘猫戴着小红围巾，提着暖光灯笼在海边散步',
    '第二格：突然海风吹过停电了，小橘猫胸口的发光电池变暗并迷了路',
    '第三格：一群萤火虫飞进透明肚皮里帮它修好电路，照亮整个深圳湾夜路',
  ]);
  const [targetPanelNo, setTargetPanelNo] = useState<0 | 1 | 2 | 3>(0);

  // Step 4 三问复盘
  const [refIdea, setRefIdea] = useState('');
  const [refAiHelp, setRefAiHelp] = useState('');
  const [refMyChange, setRefMyChange] = useState('');
  const [voiceDataUrl, setVoiceDataUrl] = useState<string | undefined>(undefined);
  const [voiceDuration, setVoiceDuration] = useState(13);
  const [submittingRef, setSubmittingRef] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const initializedSeatRef = useRef<string | null>(null);

  const fetchOverview = useCallback(async () => {
    try {
      const data = await api.getSessionOverview(code);
      setOverview(data);
      setLoadError(null);
      setActiveSeatId((prev) => {
        if (prev && data.seats.some((s) => s.seat.id === prev)) return prev;
        // 优先选中 02 组（演示主力组闪电猫）或第一组
        const preferred =
          data.seats.find((s) => s.seat.id === 'seat_demo_02') ?? data.seats[0] ?? null;
        return preferred ? preferred.seat.id : null;
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '加载教室失败');
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    fetchOverview();
    api
      .getHealth()
      .then((h) => {
        setVoiceReserved(h.capabilities?.speechAsr.status !== 'active');
      })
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

  // 选中席位变化时同步草稿、复盘与最新版本号
  useEffect(() => {
    if (!activeSeatDetail) return;
    if (initializedSeatRef.current === activeSeatDetail.seat.id) return;
    initializedSeatRef.current = activeSeatDetail.seat.id;

    setStep(activeSeatDetail.seat.step);
    const versions = activeSeatDetail.creation?.versions ?? [];
    const latest = versions[versions.length - 1];
    setPromptText(
      activeSeatDetail.seat.helperPushedText ||
        latest?.confirmedText ||
        activeTemplate.defaultPrompt
    );
    if (latest) {
      setSelectedVerNo(latest.versionNo);
    }
    setRefIdea(
      activeSeatDetail.reflection?.ideaText ||
        '我想给爱喝茶的爷爷设计一台红色醒狮功夫茶机器人，在深圳过年时陪他自动控温泡茶。'
    );
    setRefAiHelp(
      activeSeatDetail.reflection?.aiHelpText ||
        'AI 把我的想法和草图变成了很有电影感的 3D 画面，还做出了茶杯里冒热气的细节。'
    );
    setRefMyChange(
      activeSeatDetail.reflection?.myChangeText ||
        '第一版 AI 画在了冷冰冰的灰暗实验室里，还多画了一只机械手、胸口文字糊成乱码。我指挥它改回温暖的原木茶桌、加上深圳湾烟花，并去掉多余的手臂。'
    );
    setVoiceDuration(activeSeatDetail.reflection?.voiceDurationSec || 13);
  }, [activeSeatDetail, activeTemplate.defaultPrompt]);

  // 实时 WebSocket 监听：锁屏、角色互换、助教代打字推送、严审结果
  const handleWsEvent = useCallback(
    (ev: WsEvent) => {
      if (ev.type === 'session:lock_changed') {
        setOverview((prev) =>
          prev ? { ...prev, session: { ...prev.session, status: ev.status } } : prev
        );
        showToast(ev.locked ? '老师已暂停全班平板，请抬头看大屏' : '老师已解锁平板，继续创作吧');
      } else if (ev.type === 'session:updated') {
        setOverview((prev) => (prev ? { ...prev, session: ev.session } : prev));
      } else if (ev.type === 'session:roles_swapped') {
        showToast(ev.message);
        fetchOverview();
      } else if (ev.type === 'seat:updated') {
        setOverview((prev) => {
          if (!prev) return prev;
          const exists = prev.seats.some((s) => s.seat.id === ev.seatDetail.seat.id);
          const nextSeats = exists
            ? prev.seats.map((s) => (s.seat.id === ev.seatDetail.seat.id ? ev.seatDetail : s))
            : [...prev.seats, ev.seatDetail];
          return { ...prev, seats: nextSeats };
        });
      } else if (ev.type === 'helper:pushed' && ev.seatId === activeSeatId) {
        setPromptText(ev.pushedText);
        showToast('收到助教推送的核对文字，请和搭档一起读一遍！');
      } else if (ev.type === 'audit:resolved' && ev.seatId === activeSeatId) {
        showToast(ev.approved ? '老师已放行你的作品！' : '老师已帮你安全重绘优化版本，快看看吧！');
        fetchOverview();
      } else if (ev.type === 'template:changed') {
        setThemeOverride(null);
        fetchOverview();
      }
    },
    [activeSeatId, fetchOverview, showToast]
  );

  const { connected } = useClassroomWs(overview?.session.id, handleWsEvent);

  const syncSeatInOverview = (detail: SeatDetail) => {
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
  };

  const handleChangeStep = async (nextStep: 1 | 2 | 3 | 4) => {
    setStep(nextStep);
    if (activeSeatDetail) {
      api.updateSeat(activeSeatDetail.seat.id, { step: nextStep }).catch(() => {});
    }
  };

  const handleSwapRoles = async () => {
    if (!activeSeatDetail) return;
    try {
      const res = await api.updateSeat(activeSeatDetail.seat.id, { swapRoles: true });
      syncSeatInOverview(res.seatDetail);
      showToast(
        `角色已互换：导演 ${res.seatDetail.seat.nickname} / 质检官 ${res.seatDetail.seat.partnerNickname}`
      );
    } catch {
      showToast('角色切换失败');
    }
  };

  const handleJoinNewSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview) return;
    try {
      const res = await api.joinSeat(overview.session.id, {
        nickname: newNick.trim() || undefined,
        partnerNickname: newPartner.trim() || undefined,
      });
      syncSeatInOverview(res.seatDetail);
      initializedSeatRef.current = null;
      setActiveSeatId(res.seatDetail.seat.id);
      setShowSeatPicker(false);
      setNewNick('');
      setNewPartner('');
      showToast(`欢迎入座 ${String(res.seatDetail.seat.groupNo).padStart(2, '0')} 组！`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '入座失败');
    }
  };

  const handleUploadSketchFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeSeatDetail) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      if (typeof reader.result !== 'string') return;
      try {
        const res = await api.uploadSketch(activeSeatDetail.seat.id, {
          imageDataUrl: reader.result,
        });
        syncSeatInOverview(res.seatDetail);
        showToast('纸面手绘草图已成功拍录保存！');
      } catch (err) {
        showToast(err instanceof Error ? err.message : '草图上传失败');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCanvasSketch = async (dataUrl: string) => {
    if (!activeSeatDetail || savingSketch) return;
    setSavingSketch(true);
    try {
      const res = await api.uploadSketch(activeSeatDetail.seat.id, { imageDataUrl: dataUrl });
      syncSeatInOverview(res.seatDetail);
      setSketchMode('photo');
      showToast('在线手绘草图已保存为你的对照基准！');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存手绘草图失败');
    } finally {
      setSavingSketch(false);
    }
  };

  const handleFetchInspiration = async () => {
    if (inspirationLoading) return;
    setInspirationLoading(true);
    try {
      const res = await api.getAiInspiration({
        templateCode: activeTemplate.code,
        currentText: promptText,
      });
      setInspirationData(res);
      showToast('AI 灵感小灯塔已点亮，选 1 个方向补充你的细节吧');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '灵感小灯塔暂时忙碌，可以直接点下方词块');
    } finally {
      setInspirationLoading(false);
    }
  };

  const handleFetchCritiqueHelper = async (vagueHint?: string) => {
    if (critiqueHelperLoading) return;
    setCritiqueHelperLoading(true);
    try {
      const res = await api.getAiCritiqueHelper({
        templateCode: activeTemplate.code,
        currentPrompt: promptText || activeTemplate.defaultPrompt,
        vagueCritique: vagueHint ?? critiqueInput,
      });
      setCritiqueHelperData(res);
      showToast('已生成 3 条导演改稿句式参考，点击即可填入并按你的想法微调');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '改稿助手暂时忙碌，请直接输入修改位置与新样子');
    } finally {
      setCritiqueHelperLoading(false);
    }
  };

  const handleVoiceTranscript = async (rawText: string, simulated: boolean) => {
    setRawAsrText(rawText);
    try {
      const corrected = await api.correctSpeech({
        rawText,
        templateCode: activeTemplate.code,
        sessionId: overview?.session.id,
      });
      setPromptText(corrected.correctedText);
      setCorrections(corrected.corrections);
      showToast(
        corrected.corrections.length > 0
          ? `语音识别完成，已轻纠偏 ${corrected.corrections.length} 处同音词，请核对`
          : simulated
            ? '已录入模拟儿童口语，请和质检官一起核对'
            : '语音识别完成，请和质检官一起核对'
      );
    } catch {
      setPromptText(rawText);
    }
  };

  const handleRequestHelper = async () => {
    if (!activeSeatDetail) return;
    try {
      const res = await api.updateSeat(activeSeatDetail.seat.id, {
        requestHelperDraft: promptText,
      });
      syncSeatInOverview(res.seatDetail);
      showToast('已向教师中控台发送「请助教帮打字」请求，请稍等推送');
    } catch {
      showToast('请求发送失败');
    }
  };

  const handleGenerateFirstDraft = async () => {
    if (!activeSeatDetail || isGenerating) return;
    setIsGenerating(true);
    setCoachBubble(null);
    try {
      const res = await api.generateArtworkOrWebapp(activeSeatDetail.seat.id, {
        rawAsrText: rawAsrText || undefined,
        confirmedText: promptText,
        templateCode: activeTemplate.code,
        forceRevision: false,
        panelDrafts: activeTemplate.mode === 'comic_3panel' ? comicDrafts : undefined,
      });
      syncSeatInOverview(res.seatDetail);
      setSelectedVerNo(res.version.versionNo);
      setStep(3);
      setCompareLeft('sketch');
      setCompareLayout('side');
      setShowPins(true);
      showToast(
        res.version.auditStatus === 'pending'
          ? '严审模式：作品已发给老师审核，放行后立刻呈现'
          : activeTemplate.mode === 'mini_web_app'
            ? 'V1 互动小网页已生成，快在右侧真实试玩！'
            : `V${res.version.versionNo} 初稿已生成，快对照草图找 AI 破绽吧！`
      );
    } catch (err) {
      if (err instanceof ApiError && err.coachPrompt) {
        setCoachBubble({ text: err.coachPrompt, checklist: err.checklist });
        showToast('安全护栏提示：请调整描述后再生成');
      } else {
        showToast(err instanceof Error ? err.message : '生成失败');
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSubmitCritique = async (customReason?: string) => {
    if (!activeSeatDetail || isGenerating) return;
    const reason = (customReason ?? critiqueInput).trim();
    setIsGenerating(true);
    setCoachBubble(null);
    try {
      const res = await api.generateArtworkOrWebapp(activeSeatDetail.seat.id, {
        confirmedText: promptText,
        critiqueReason: reason,
        templateCode: activeTemplate.code,
        forceRevision: true,
        panelDrafts: activeTemplate.mode === 'comic_3panel' ? comicDrafts : undefined,
        targetPanelNo:
          activeTemplate.mode === 'comic_3panel' && targetPanelNo !== 0
            ? (targetPanelNo as 1 | 2 | 3)
            : undefined,
      });
      syncSeatInOverview(res.seatDetail);
      setSelectedVerNo(res.version.versionNo);
      setCompareLeft('v1');
      setCurtainPos(48);
      setCritiqueInput('');
      showToast(
        res.version.auditStatus === 'pending'
          ? '严审模式：新版本等待老师人工放行'
          : activeTemplate.mode === 'mini_web_app'
            ? '沙箱网页已按你的产品需求热更新为新版本！'
            : `V${res.version.versionNo} 迭代版已生成，对照验收你的定向修改效果！`
      );
    } catch (err) {
      if (err instanceof ApiError && (err.status === 422 || err.status === 400)) {
        setCoachBubble({
          text: err.coachPrompt || err.message,
          checklist: err.checklist,
        });
      } else {
        showToast(err instanceof Error ? err.message : '修改重绘失败');
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveAndSubmitShowcase = async () => {
    if (!activeSeatDetail || submittingRef) return;
    setSubmittingRef(true);
    try {
      const res = await api.saveReflection(activeSeatDetail.seat.id, {
        ideaText: refIdea,
        aiHelpText: refAiHelp,
        myChangeText: refMyChange,
        voiceDataUrl,
        voiceDurationSec: voiceDuration,
        submittedToShowcase: true,
      });
      syncSeatInOverview(res.seatDetail);
      showToast('作品、三问复盘与童声宣言已同步到大屏发布会！');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '提交失败');
    } finally {
      setSubmittingRef(false);
    }
  };

  const handleSelectThemePreview = async (tCode: TemplateCode) => {
    setThemeOverride(tCode);
    const tpl = COURSE_TEMPLATES.find((t) => t.code === tCode)!;
    setPromptText(tpl.defaultPrompt);
    if (tCode === 'E') {
      setStep(3);
      const hasHtml = activeSeatDetail?.creation?.versions.some((v) => Boolean(v.htmlCode));
      if (activeSeatDetail && !hasHtml) {
        try {
          const res = await api.generateArtworkOrWebapp(activeSeatDetail.seat.id, {
            confirmedText: tpl.defaultPrompt,
            templateCode: 'E',
            forceRevision: false,
          });
          syncSeatInOverview(res.seatDetail);
          setSelectedVerNo(res.version.versionNo);
        } catch {
          // 忽略（例如处于锁屏或配额不足时）
        }
      }
      showToast('已切至主题 E：高年级互动网页安全沙箱');
    } else if (tCode === 'B') {
      setStep(3);
      const hasComic = activeSeatDetail?.creation?.versions.some((v) => (v.comicPanels?.length ?? 0) === 3);
      if (activeSeatDetail && !hasComic) {
        try {
          const res = await api.generateArtworkOrWebapp(activeSeatDetail.seat.id, {
            confirmedText: tpl.defaultPrompt,
            templateCode: 'B',
            forceRevision: false,
            panelDrafts: comicDrafts,
          });
          syncSeatInOverview(res.seatDetail);
          setSelectedVerNo(res.version.versionNo);
        } catch {
          // 忽略
        }
      }
      showToast('已切至主题 B：三格奇幻微故事连环画工作台');
    } else {
      showToast(`已切换预览 ${tpl.tag}`);
    }
  };

  const studioPinnedState = useMemo(
    () => ({
      product: 'class' as const,
      sessionCode: code,
      seatId: activeSeatDetail?.seat.id,
      step,
      templateCode: activeTemplate.code,
      compareLayout,
      latestVersionNo: selectedVerNo,
    }),
    [code, activeSeatDetail?.seat.id, step, activeTemplate.code, compareLayout, selectedVerNo]
  );

  const studioRtVoice = useRtVoice({
    product: 'class',
    sessionIdOrCode: code,
    seatId: activeSeatDetail?.seat.id,
    profileCode: activeSeatDetail?.seat.anonCode || 'SZ-028',
    route: `/s/${code}`,
    viewState: `step_${step}`,
    pinnedDomainState: studioPinnedState,
    capabilities: STUDIO_RT_CAPABILITIES,
    editRev,
    executeCapability: async (act) => {
      if (act.capabilityId === 'studio.switch_step') {
        const targetStep = Number(act.args.step);
        if (targetStep >= 1 && targetStep <= 4) {
          await handleChangeStep(targetStep as 1 | 2 | 3 | 4);
          return { ok: true, message: `已切到第 ${targetStep} 步` };
        }
      }
      if (act.capabilityId === 'studio.switch_compare_layout') {
        const nextLayout = act.args.layout === 'curtain' ? 'curtain' : 'side';
        setCompareLayout(nextLayout);
        if (step !== 3) await handleChangeStep(3);
        return { ok: true, message: nextLayout === 'side' ? '已切到左右并排对照视图' : '已切到滑动幕布对比视图' };
      }
      if (act.capabilityId === 'studio.request_inspiration') {
        if (step !== 2) await handleChangeStep(2);
        await handleFetchInspiration();
        return { ok: true, message: 'AI 灵感小灯塔已点亮，选 1 个提问维度来丰富你的作品吧！' };
      }
      return { ok: true, message: '请使用上方「C1 拍纸面草图」完成拍摄' };
    },
    onAssistantText: ({ text, final }) => {
      if (final && text.trim()) {
        showToast(text.slice(0, 72));
      }
    },
    onGuardrailBlocked: (_c, msg) => showToast(msg),
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--muted)]">
        正在进入教室 {code}...
      </div>
    );
  }

  if (loadError || !overview || !activeSeatDetail) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="text-lg font-semibold">{loadError || '教室不存在'}</div>
        <Link href="/s/8429" className="px-4 py-2 rounded-xl bg-[#E06D3B] text-white text-xs font-medium">
          返回默认演示教室 (8429)
        </Link>
      </div>
    );
  }

  const { session } = overview;
  const { seat, creation, reflection } = activeSeatDetail;
  const isPausedAll = session.status === 'paused';
  const totalQuota = session.maxQuotaPerSeat + seat.extraQuota;
  const quotaLeft = Math.max(0, totalQuota - seat.quotaUsed);

  const versions = creation?.versions ?? [];
  const v1 = versions[0];
  const latestVer = versions[versions.length - 1];
  const currentVer = versions.find((v) => v.versionNo === selectedVerNo) ?? latestVer;
  const latestHtmlVer = [...versions].reverse().find((v) => Boolean(v.htmlCode));
  const latestComicVer = [...versions].reverse().find((v) => (v.comicPanels?.length ?? 0) === 3);

  const sketchSrc = creation?.sketchUrl || activeTemplate.demoSketchUrl;
  const leftImg = compareLeft === 'sketch' ? sketchSrc : v1?.outputUrl || activeTemplate.demoDraftUrl;
  const leftLabel = compareLeft === 'sketch' ? '我的手绘草图' : 'AI 初稿 V1（寻找破绽）';
  const rightImg = currentVer?.outputUrl || activeTemplate.demoFinalUrl;
  const isPendingAudit = currentVer?.auditStatus === 'pending';

  const stepList: Array<{ n: 1 | 2 | 3 | 4; label: string }> = [
    { n: 1, label: '手绘草图' },
    { n: 2, label: '语音确认' },
    { n: 3, label: '对比打磨' },
    { n: 4, label: '复盘发布' },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        active="student"
        joinCode={session.joinCode}
        sessionId={session.id}
        profileCode={seat.anonCode || 'SZ-028'}
        alertCount={overview.metrics.pendingAlertsCount}
        wsConnected={connected}
        rightSlot={
          <div className="flex items-center gap-1 text-xs bg-[var(--bg)] border border-[var(--border)] rounded-lg p-0.5">
            {(['S', 'B', 'C', 'E'] as TemplateCode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleSelectThemePreview(m)}
                className={`px-2 py-0.5 rounded-md transition ${
                  activeTemplate.code === m
                    ? 'bg-white text-[var(--ink)] font-medium shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {m === 'S' ? '春节礼物' : m === 'B' ? '三格故事' : m === 'C' ? '小小发明' : '造小网页'}
              </button>
            ))}
          </div>
        }
      />

      {/* 教师全局冻结锁屏遮罩（WebSocket 毫秒同步 + 服务端 423 硬拦截） */}
      {isPausedAll && (
        <div className="fixed inset-0 z-50 bg-[#F6F5F2]/95 backdrop-blur-xl flex flex-col items-center justify-center p-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#E06D3B]/12 text-[#E06D3B] flex items-center justify-center mb-5 ring-1 ring-[#E06D3B]/25">
            <Eye className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight mb-2">请抬头看教室大屏</h2>
          <p className="text-sm text-[var(--muted)] max-w-sm leading-relaxed mb-6">
            主讲老师正在暂停讲解关键技巧，你的草图和修改进度已安全自动保存，解锁后立即继续。
          </p>
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[var(--border)] text-xs text-[var(--muted)]">
            <Lock className="w-3.5 h-3.5 text-[#E06D3B]" />
            课堂控场保护已锁定（仅主讲中控台可解除）
          </span>
        </div>
      )}

      {/* 匿名选组 / 新建组弹窗 */}
      {showSeatPicker && (
        <div className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[var(--border)] rounded-3xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-[#E06D3B]">教室码 {session.joinCode} · 匿名入座</div>
                <h3 className="text-lg font-semibold mt-0.5">选择你的小组或创建新席位</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSeatPicker(false)}
                className="text-xs text-[var(--muted)] hover:text-[var(--ink)]"
              >
                关闭
              </button>
            </div>

            <div className="space-y-2 max-h-52 overflow-y-auto">
              {overview.seats.map((d) => (
                <button
                  key={d.seat.id}
                  type="button"
                  onClick={() => {
                    initializedSeatRef.current = null;
                    setActiveSeatId(d.seat.id);
                    setShowSeatPicker(false);
                    showToast(`已切换至 ${String(d.seat.groupNo).padStart(2, '0')} 组 · ${d.seat.nickname}`);
                  }}
                  className={`w-full text-left p-3 rounded-2xl border transition flex items-center justify-between text-xs ${
                    d.seat.id === seat.id
                      ? 'border-[#E06D3B] bg-[#E06D3B]/6'
                      : 'border-[var(--border)] bg-[var(--bg)] hover:border-zinc-400'
                  }`}
                >
                  <div>
                    <div className="font-semibold">
                      {String(d.seat.groupNo).padStart(2, '0')} 组 · {d.seat.nickname} & {d.seat.partnerNickname}
                    </div>
                    <div className="text-[var(--muted)] mt-0.5">{d.seat.workTitle}</div>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)]">{d.seat.anonCode}</span>
                </button>
              ))}
            </div>

            <form onSubmit={handleJoinNewSeat} className="pt-4 border-t border-[var(--border)] space-y-2.5">
              <div className="text-xs font-medium text-[var(--muted)]">或者新建匿名两人小组（禁止填写真名）</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newNick}
                  onChange={(e) => setNewNick(e.target.value)}
                  placeholder="导演代号（如极光狐）"
                  className="h-9 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[#E06D3B]"
                />
                <input
                  type="text"
                  value={newPartner}
                  onChange={(e) => setNewPartner(e.target.value)}
                  placeholder="质检代号（如云朵鲸）"
                  className="h-9 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[#E06D3B]"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#18181B] text-white text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>创建新匿名席位并入座</span>
              </button>
            </form>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* 学生端极简顶栏：4 步圆点 + 搭档切换 + 能量配额 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div data-rt-anchor="studio.stepBar" className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {stepList.map((s, idx) => (
              <div key={s.n} className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void handleChangeStep(s.n);
                    studioRtVoice.notifyGuideStepVerified('studio.switch_step', `你已亲手切到 0${s.n} ${s.label}！`);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition ${
                    step === s.n
                      ? 'bg-[#18181B] text-white font-medium'
                      : step > s.n
                        ? 'text-[var(--ink)] font-medium hover:bg-white'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span className="font-mono text-[11px] opacity-75">0{s.n}</span>
                  <span>{s.label}</span>
                </button>
                {idx < 3 && <span className="w-3 h-px bg-[var(--border)] hidden sm:block" />}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs flex-wrap">
            <button
              type="button"
              onClick={() => setShowSeatPicker(true)}
              className="px-3 py-1.5 rounded-full bg-white border border-[var(--border)] hover:border-[#E06D3B]/50 font-medium transition"
            >
              {String(seat.groupNo).padStart(2, '0')} 组
            </button>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[var(--border)]">
              <span className="text-[var(--muted)]">导演</span>
              <span className="font-semibold">{seat.nickname}</span>
              <span className="text-[var(--border)]">/</span>
              <span className="text-[var(--muted)]">质检</span>
              <span className="font-semibold">{seat.partnerNickname}</span>
              <button
                type="button"
                onClick={handleSwapRoles}
                className="ml-0.5 p-1 rounded-full hover:bg-[var(--bg)] text-[#E06D3B] transition"
                title="互换导演与质检官角色"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[var(--border)] text-[var(--muted)]">
              <span>剩余配额</span>
              <span className="font-mono font-semibold text-[var(--ink)]">
                {quotaLeft}/{totalQuota}
              </span>
            </div>
          </div>
        </div>

        {/* 教室版 V2 流式多模态条（硬锁 PTT 防串音 + Guide-Only 默认引导 + 教师锁屏 423 自动收权） */}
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
          timeline={studioRtVoice.timeline}
          jobs={studioRtVoice.jobs}
          lastNotice={studioRtVoice.lastNotice}
          onClearNotice={studioRtVoice.clearNotice}
          onPatchProfile={studioRtVoice.patchProfile}
          onResumeControl={studioRtVoice.resumeControl}
          onStartMic={studioRtVoice.startMic}
          onStopMic={studioRtVoice.stopMic}
          onSendUtterance={(text) => studioRtVoice.sendUtterance(text)}
          onBargeIn={() => studioRtVoice.triggerBargeIn()}
          onRecallTimeline={() => studioRtVoice.recallTimeline()}
          onPurgePrivacy={studioRtVoice.purgePrivacy}
          onUploadCaptureC1={(payload) =>
            studioRtVoice.uploadCaptureC1({ ...payload, targetSeatId: seat.id })
          }
          onCapturedImageAccepted={() => {
            void fetchOverview();
            showToast('C1 纸面草图已通过清晰度与人脸拒拍复核并保存！');
          }}
        />
        <GuideOverlay highlight={studioRtVoice.activeGuide} onDismiss={studioRtVoice.clearGuide} />

        {/* STEP 1: 纸面手绘草图 */}
        {step === 1 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 bg-white border border-[var(--border)] rounded-3xl p-7 flex flex-col justify-between shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
              <div className="space-y-6">
                <div>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-[#E06D3B]/10 text-[#E06D3B]">
                    {activeTemplate.tag}
                  </span>
                  <h1 className="text-2xl font-semibold tracking-tight mt-3 leading-snug">
                    {activeTemplate.title}
                  </h1>
                  <p className="text-sm text-[var(--muted)] mt-2 leading-relaxed">
                    先不动屏幕，在纸质任务卡上用 5 分钟画出你的原始脑洞，再拍下来作为后续“抓 AI 错漏”的对照基准。
                  </p>
                </div>

                <div className="space-y-3.5 pt-1">
                  {activeTemplate.taskCardSteps.map((item, idx) => (
                    <div key={item.num}>
                      <div className="flex gap-3.5">
                        <span className="text-xs font-mono font-semibold text-[#E06D3B] pt-0.5">
                          {item.num}
                        </span>
                        <div>
                          <div className="text-sm font-medium">{item.title}</div>
                          <div className="text-xs text-[var(--muted)] mt-0.5">{item.desc}</div>
                        </div>
                      </div>
                      {idx < activeTemplate.taskCardSteps.length - 1 && (
                        <div className="h-px bg-[var(--border)] mt-3.5" />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleChangeStep(2)}
                className="mt-8 w-full py-3.5 px-5 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-sm font-medium shadow-sm transition flex items-center justify-center gap-2"
              >
                <span>草图已拍好，进入语音表达</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="lg:col-span-7 bg-white border border-[var(--border)] rounded-3xl p-4 flex flex-col gap-3 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="text-xs font-medium text-[var(--muted)]">
                  {sketchMode === 'draw' ? '在线手绘草图画板（支持平板触屏与鼠标）' : '已录入的纸面草图基准'}
                </span>
                <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs">
                  <button
                    type="button"
                    onClick={() => setSketchMode('photo')}
                    className={`px-3 py-1 rounded-[10px] font-medium inline-flex items-center gap-1.5 transition ${
                      sketchMode === 'photo'
                        ? 'bg-white text-[var(--ink)] shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>拍照 / 传草图</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSketchMode('draw')}
                    className={`px-3 py-1 rounded-[10px] font-medium inline-flex items-center gap-1.5 transition ${
                      sketchMode === 'draw'
                        ? 'bg-white text-[var(--ink)] shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <PenTool className="w-3.5 h-3.5 text-[#E06D3B]" />
                    <span>在线画草图</span>
                  </button>
                </div>
              </div>

              {sketchMode === 'draw' ? (
                <SketchPad saving={savingSketch} onSaveSketch={handleSaveCanvasSketch} />
              ) : (
                <div className="relative flex-1 min-h-[320px] rounded-2xl overflow-hidden bg-[var(--bg)]">
                  <img
                    src={resolveMediaUrl(sketchSrc)}
                    alt="手绘草图"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3.5 left-3.5 px-3 py-1.5 rounded-full glass-dark text-white text-xs font-medium flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      已录入 · {String(seat.groupNo).padStart(2, '0')}组 {seat.nickname} 的手绘草图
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
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-3.5 right-3.5 px-3.5 py-2 rounded-full glass-light text-zinc-900 text-xs font-medium shadow-md hover:opacity-90 transition flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>拍照 / 更换纸面草图</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: 语音表达 + 双人确认门控 */}
        {step === 2 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 bg-white border border-[var(--border)] rounded-3xl p-7 flex flex-col justify-between shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--muted)]">第一步 · 表达想法</span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      voiceReserved ? 'text-amber-700' : 'text-emerald-600'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${voiceReserved ? 'bg-amber-500' : 'bg-emerald-500'}`}
                    />
                    {voiceReserved ? '语音接口已预留' : '耳麦防串音已就绪'}
                  </span>
                </div>
                <h2 className="text-xl font-semibold tracking-tight mt-2">
                  {voiceReserved ? '把画讲给 AI 听，或用灵感小灯塔补充' : '对着耳麦，把画讲给 AI 听'}
                </h2>
                <p className="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">
                  {voiceReserved
                    ? '云端语音识别已预留交互位，当前可点击圆盘体验示例纠偏，或直接在右侧输入文字与点选 AI 灵感胶囊。'
                    : '不用一口气说完，可多次点击补充。识别后会先让你和搭档核对文字，绝不会误发。'}
                </p>
              </div>

              <VoiceDictationDisc
                sampleText="嗯那个给爱喝功夫茶的爷爷设计一台大红星师泡茶机器人，在马莲春节深圳湾看烟花，温暖绘本风格"
                templateCode={activeTemplate.code}
                sessionId={session.id}
                voiceReserved={voiceReserved}
                onTranscript={handleVoiceTranscript}
              />

              <div className="pt-4 border-t border-[var(--border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-[var(--muted)]">灵感词块 · 点一下补充细节</div>
                  <button
                    type="button"
                    data-rt-anchor="studio.inspirationBtn"
                    disabled={inspirationLoading}
                    onClick={() => {
                      void handleFetchInspiration();
                      studioRtVoice.notifyGuideStepVerified('studio.request_inspiration', '灵感小灯塔已点亮！');
                    }}
                    className="px-2.5 py-1 rounded-full bg-[#E06D3B]/10 hover:bg-[#E06D3B]/15 text-[#E06D3B] text-xs font-medium inline-flex items-center gap-1 transition disabled:opacity-60"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span>{inspirationLoading ? 'AI 构思中...' : 'AI 灵感小灯塔'}</span>
                  </button>
                </div>

                {inspirationData && (
                  <div className="p-3 rounded-2xl bg-[var(--bg)] border border-[#E06D3B]/25 space-y-2">
                    <div className="text-[11px] font-medium text-[#E06D3B] leading-relaxed">
                      {inspirationData.coachTip}
                    </div>
                    <div className="space-y-1.5">
                      {inspirationData.suggestions.map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setPromptText((prev) =>
                              `${prev.trim()}${prev.trim() ? '，' : ''}${item.appendSnippet}`
                            );
                            showToast(`已补充「${item.angle}」细节，记得在右侧核对微调`);
                          }}
                          className="w-full text-left p-2.5 rounded-xl bg-white border border-[var(--border)] hover:border-[#E06D3B] transition space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[var(--ink)]">{item.angle}</span>
                            <span className="text-[#E06D3B] font-medium">+ 点此加入</span>
                          </div>
                          <div className="text-[11px] text-[var(--muted)]">{item.question}</div>
                          <div className="text-xs text-[var(--ink)] font-medium">{item.appendSnippet}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {activeTemplate.guideChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => {
                        setPromptText((prev) => `${prev.trim()}${prev.trim() ? '，' : ''}${chip}`);
                        showToast(`已加入词块：${chip}`);
                      }}
                      className="px-3 py-1.5 rounded-full bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B]/60 text-xs transition"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-[var(--border)] rounded-3xl p-7 flex flex-col justify-between shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-xs font-medium text-[var(--muted)]">第二步 · 双人核对门控</span>
                    <h2 className="text-xl font-semibold tracking-tight mt-1">
                      请和质检官「{seat.partnerNickname}」一起读一遍
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <SpeakButton text={promptText} />
                    <button
                      type="button"
                      onClick={handleRequestHelper}
                      className="px-3 py-1.5 rounded-full bg-[var(--bg)] border border-[var(--border)] hover:border-zinc-400 text-xs font-medium flex items-center gap-1.5 transition"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>请助教帮打字</span>
                    </button>
                  </div>
                </div>

                {corrections.length > 0 && (
                  <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-500/8 border border-emerald-500/20 text-xs flex flex-wrap items-center gap-2">
                    <span className="text-emerald-700 font-medium flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      已轻纠偏 {corrections.length} 处儿童口语同音字（保留原意）：
                    </span>
                    {corrections.map((c, idx) => (
                      <span key={idx} className="inline-flex items-center gap-1">
                        <span className="text-[var(--muted)] line-through">{c.from}</span>
                        <span className="font-semibold">{c.to}</span>
                      </span>
                    ))}
                  </div>
                )}

                {coachBubble && (
                  <div className="px-4 py-3 rounded-2xl bg-[#E06D3B]/8 border border-[#E06D3B]/35 text-xs text-[#E06D3B] leading-relaxed">
                    {coachBubble.text}
                  </div>
                )}

                <textarea
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  rows={6}
                  placeholder="在这里核对或微调你的创意描述..."
                  className="w-full rounded-2xl p-5 text-base leading-relaxed bg-[var(--bg)] border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[#E06D3B]/35 focus:border-[#E06D3B] transition resize-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    儿童安全内容护栏已生效（仅限本课主题，禁自由闲聊）
                  </span>
                  <span>支持触屏直接点字修改</span>
                </div>
              </div>

              <div className="mt-6 pt-5 border-t border-[var(--border)] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handleChangeStep(1)}
                  className="px-4 py-2.5 rounded-xl text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] flex items-center gap-1.5 transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>返回看草图</span>
                </button>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={handleGenerateFirstDraft}
                  className="px-6 py-3 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] disabled:opacity-60 text-white text-sm font-medium shadow-sm transition flex items-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  <span>{isGenerating ? '正在安全生成初稿...' : '核对无误，开始生成初稿'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: 对比打磨画布（图片模式 vs 模块 E 互动小网页沙箱） */}
        {step === 3 && activeTemplate.mode === 'mini_web_app' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 bg-white border border-[var(--border)] rounded-3xl p-6 flex flex-col justify-between gap-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
              <div className="space-y-4">
                <div>
                  <span className="text-xs font-medium text-[#E06D3B]">主题 E · 互动网页安全沙箱</span>
                  <h2 className="text-xl font-semibold tracking-tight mt-1">像产品经理一样试玩并迭代</h2>
                  <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                    先在右侧独立沙箱里真实试玩一局。如果发现同学第一次上手太难，说出具体产品改进方案让 AI 立刻升级代码。
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--bg)] border border-[var(--border)] space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">版本演进记录</span>
                    <span className="text-[var(--muted)]">
                      {latestHtmlVer ? `当前 V${latestHtmlVer.versionNo}` : '待生成'}
                    </span>
                  </div>
                  <div className="text-[var(--muted)] leading-relaxed">
                    {versions.filter((v) => v.htmlCode).length === 0 ? (
                      <span>正在准备 V1 互动沙箱...</span>
                    ) : (
                      versions
                        .filter((v) => v.htmlCode)
                        .map((v) => (
                          <div key={v.id}>
                            • V{v.versionNo}：{v.critiqueReason || '基础恐龙单词闯关初版'}
                          </div>
                        ))
                    )}
                  </div>
                </div>

                {coachBubble && (
                  <div className="p-3.5 rounded-2xl bg-[#E06D3B]/8 border border-[#E06D3B]/35 text-xs text-[#E06D3B] leading-relaxed">
                    {coachBubble.text}
                  </div>
                )}

                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => handleSubmitCritique(activeTemplate.sampleCritique)}
                  className="w-full text-left p-4 rounded-2xl border border-[#E06D3B]/35 bg-[#E06D3B]/6 hover:bg-[#E06D3B]/10 transition space-y-1.5"
                >
                  <div className="text-xs font-semibold text-[#E06D3B] flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5" />
                    一键模拟语音下达产品优化需求
                  </div>
                  <p className="text-xs text-[var(--ink)] leading-relaxed">
                    “{activeTemplate.sampleCritique}”
                  </p>
                </button>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={critiqueInput}
                    onChange={(e) => {
                    setCritiqueInput(e.target.value);
                    setEditRev((v) => v + 1);
                  }}
                    placeholder="或输入你的自定义产品升级指令..."
                    className="flex-1 h-10 px-3.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[#E06D3B]"
                  />
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => handleSubmitCritique()}
                    className="h-10 px-3.5 rounded-xl bg-[#18181B] text-white text-xs font-medium"
                  >
                    升级
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleChangeStep(4)}
                className="w-full py-3 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-sm font-medium transition flex items-center justify-center gap-2"
              >
                <span>定稿，去填写三问复盘</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="lg:col-span-7 bg-white border border-[var(--border)] rounded-3xl p-5 flex flex-col justify-between gap-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-xs font-medium">
                    独立安全沙箱实时预览 · {latestHtmlVer ? `V${latestHtmlVer.versionNo}` : '初始化'}
                  </span>
                </div>
                <span className="text-xs text-[var(--muted)] font-mono">sandbox=&quot;allow-scripts&quot;</span>
              </div>

              <div className="flex-1 min-h-[420px] rounded-2xl overflow-hidden border border-[var(--border)] bg-[var(--bg)]">
                {latestHtmlVer?.htmlCode ? (
                  <iframe
                    key={latestHtmlVer.id}
                    title="KidDirector 模块 E 安全互动网页沙箱"
                    sandbox="allow-scripts"
                    srcDoc={latestHtmlVer.htmlCode}
                    className="w-full h-[430px] border-0"
                  />
                ) : (
                  <div className="h-[430px] flex flex-col items-center justify-center gap-3 text-xs text-[var(--muted)]">
                    <span>点击左侧「生成/升级」即可在隔离沙箱中试玩你设计的网页</span>
                    <button
                      type="button"
                      onClick={handleGenerateFirstDraft}
                      className="px-4 py-2 rounded-xl bg-[#E06D3B] text-white font-medium"
                    >
                      立即生成 V1 互动网页
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  纯静态单页沙箱 · 服务端已拦截外网请求与 eval
                </span>
                <span>修改实时落库并存入成长档案</span>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3（模块 B 专属）：三格奇幻微故事连环画工作台 */}
        {step === 3 && activeTemplate.mode === 'comic_3panel' && (
          <div className="space-y-4">
            <div className="bg-white border border-[var(--border)] rounded-3xl p-5 space-y-5 shadow-[0_12px_40px_rgb(0,0,0,0.05)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-medium text-[#E06D3B]">主题 B · 三格奇幻微故事连环画</span>
                  <h2 className="text-lg font-semibold tracking-tight mt-0.5">
                    检查主角三格外观是否一致，可指定单格定向重绘
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 text-xs bg-[var(--bg)] border border-[var(--border)] rounded-xl p-0.5">
                  {([0, 1, 2, 3] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setTargetPanelNo(n)}
                      className={`px-2.5 py-1 rounded-lg font-medium transition ${
                        targetPanelNo === n ? 'bg-[#18181B] text-white' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {n === 0 ? '联动改三格' : `定向改第 ${n} 格`}
                    </button>
                  ))}
                </div>
              </div>

              {/* 三格连环画舞台 */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(latestComicVer?.comicPanels ?? [1, 2, 3].map((n) => ({
                  panelNo: n as 1 | 2 | 3,
                  stageLabel: n === 1 ? '第 1 格 · 主角登场' : n === 2 ? '第 2 格 · 突发冲突' : '第 3 格 · 反转结局',
                  caption: comicDrafts[n - 1]!,
                  imageUrl: n === 1 ? '/demo/sketch.jpg' : '/demo/v1.jpg',
                  consistencyNote: '待生成连环画分镜',
                }))).map((panel, idx) => (
                  <div
                    key={panel.panelNo}
                    className={`rounded-2xl border p-3 bg-[var(--bg)] space-y-2.5 transition ${
                      targetPanelNo === panel.panelNo ? 'border-[#E06D3B] ring-1 ring-[#E06D3B]/35' : 'border-[var(--border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink)]">{panel.stageLabel}</span>
                      <span className="font-mono text-[11px] text-[#E06D3B]">0{panel.panelNo}</span>
                    </div>
                    <div className="relative aspect-[16/10] rounded-xl overflow-hidden bg-black/5">
                      <img
                        src={resolveMediaUrl(panel.imageUrl)}
                        alt={panel.stageLabel}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <textarea
                      value={comicDrafts[idx] ?? panel.caption}
                      onChange={(e) => {
                        const next: [string, string, string] = [...comicDrafts] as [string, string, string];
                        next[idx] = e.target.value;
                        setComicDrafts(next);
                      }}
                      rows={2}
                      className="w-full rounded-xl p-2.5 text-xs bg-white border border-[var(--border)] focus:outline-none focus:border-[#E06D3B] resize-none leading-relaxed"
                    />
                    <div className="text-[11px] text-[var(--muted)] flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span className="truncate">{panel.consistencyNote}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {coachBubble && (
              <div className="max-w-4xl mx-auto px-5 py-4 rounded-2xl bg-white border border-[#E06D3B]/35 shadow-sm text-xs text-[#E06D3B] leading-relaxed">
                {coachBubble.text}
              </div>
            )}

            {/* 三格漫画底部指挥 Dock */}
            <div className="max-w-4xl mx-auto bg-white border border-[var(--border)] rounded-3xl p-2.5 shadow-[0_10px_35px_rgb(0,0,0,0.06)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pt-1 text-xs">
                <span className="text-[var(--muted)]">
                  质检官重点核对：三格里主角的服装、毛色和道具是否画串了？
                </span>
                <button
                  type="button"
                  onClick={() => handleSubmitCritique(activeTemplate.sampleCritique)}
                  className="text-[#E06D3B] font-medium hover:opacity-80"
                >
                  一键示范：修正第 3 格角色一致性
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={critiqueInput}
                  onChange={(e) => {
                    setCritiqueInput(e.target.value);
                    setEditRev((v) => v + 1);
                  }}
                  placeholder="输入具体改稿意见，例如：保留小橘猫圆眼睛和红围巾，把第 3 格萤火虫光芒改暖..."
                  className="flex-1 h-11 px-4 rounded-2xl bg-[var(--bg)] border border-[var(--border)] text-sm focus:outline-none focus:border-[#E06D3B]"
                />
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => handleSubmitCritique()}
                  className="h-11 px-4 rounded-2xl bg-[#18181B] text-white text-xs font-medium whitespace-nowrap flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isGenerating ? '重绘中...' : '按此重绘三格'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeStep(4)}
                  className="h-11 px-5 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium whitespace-nowrap flex items-center gap-1.5"
                >
                  <span>定稿去发布</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 3 && activeTemplate.mode !== 'mini_web_app' && activeTemplate.mode !== 'comic_3panel' && (
          <div className="space-y-4">
            <div className="bg-white border border-[var(--border)] rounded-3xl p-4 sm:p-5 shadow-[0_12px_40px_rgb(0,0,0,0.05)]">
              {/* 画布顶部工具条 */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    data-rt-anchor="studio.compareToggle"
                    className="flex items-center p-0.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setCompareLayout('side');
                        studioRtVoice.notifyGuideStepVerified('studio.switch_compare_layout', '已切到左右并排对照！');
                      }}
                      className={`px-3 py-1.5 rounded-[10px] font-medium flex items-center gap-1.5 transition ${
                        compareLayout === 'side'
                          ? 'bg-white text-[var(--ink)] shadow-sm'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                      <span>左右并排对照</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCompareLayout('curtain');
                        studioRtVoice.notifyGuideStepVerified('studio.switch_compare_layout', '已切到滑动幕布对比！');
                      }}
                      className={`px-3 py-1.5 rounded-[10px] font-medium flex items-center gap-1.5 transition ${
                        compareLayout === 'curtain'
                          ? 'bg-white text-[var(--ink)] shadow-sm'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>滑动幕布对比</span>
                    </button>
                  </div>

                  <div className="flex items-center p-0.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs">
                    <button
                      type="button"
                      onClick={() => setCompareLeft('v1')}
                      className={`px-2.5 py-1.5 rounded-[10px] font-medium transition ${
                        compareLeft === 'v1' ? 'bg-white text-[var(--ink)] shadow-sm' : 'text-[var(--muted)]'
                      }`}
                    >
                      对比 V1 初稿
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareLeft('sketch')}
                      className={`px-2.5 py-1.5 rounded-[10px] font-medium transition ${
                        compareLeft === 'sketch'
                          ? 'bg-white text-[var(--ink)] shadow-sm'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      对比手绘草图
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPins((p) => !p)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition ${
                      showPins
                        ? 'border-[#E06D3B]/40 bg-[#E06D3B]/10 text-[#E06D3B]'
                        : 'border-[var(--border)] text-[var(--muted)]'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{showPins ? '隐藏质检标点' : '显示 AI 破绽'}</span>
                  </button>

                  {/* 版本时间轴 */}
                  {versions.length > 0 && (
                    <div className="flex items-center p-0.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs">
                      {versions.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVerNo(v.versionNo)}
                          className={`px-2.5 py-1.5 rounded-[10px] font-medium transition ${
                            currentVer?.versionNo === v.versionNo
                              ? 'bg-[#18181B] text-white shadow-sm'
                              : 'text-[var(--muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          V{v.versionNo}
                          {v.auditStatus === 'pending' ? ' 审' : ''}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 严审等待提示条 */}
              {isPendingAudit && (
                <div className="mb-3 px-4 py-3 rounded-2xl bg-[#E06D3B]/10 border border-[#E06D3B]/35 text-xs text-[#E06D3B] flex items-center justify-between gap-2">
                  <span className="font-medium">
                    严审先审后显保护已启动：V{currentVer?.versionNo} 正在等待主讲老师在教师中控台复核放行或安全重绘...
                  </span>
                </div>
              )}

              <CompareCurtain
                leftImage={leftImg}
                rightImage={rightImg}
                leftLabel={leftLabel}
                rightLabel={
                  currentVer && currentVer.versionNo >= 2
                    ? compareLayout === 'curtain'
                      ? `小导演修改终稿 V${currentVer.versionNo}（拖动中间手柄对比）`
                      : `小导演修改终稿 V${currentVer.versionNo}（已按指令优化）`
                    : 'AI 初稿 V1（待你指出具体破绽）'
                }
                position={curtainPos}
                onPositionChange={setCurtainPos}
                layout={compareLayout}
                bugPins={activeTemplate.bugPins}
                showPinsOnLeft={showPins && compareLeft === 'v1'}
                showPinsOnRight={showPins && currentVer?.versionNo === 1}
                isGenerating={isGenerating}
                changeNote={
                  currentVer && currentVer.versionNo >= 2
                    ? currentVer.critiqueReason || activeTemplate.sampleCritique
                    : undefined
                }
              />
            </div>

            {/* 思考向导引导气泡（服务端 422 或前端触发） */}
            {coachBubble && (
              <div className="max-w-4xl mx-auto px-5 py-4 rounded-2xl bg-white border border-[#E06D3B]/35 shadow-sm flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-full bg-[#E06D3B]/12 text-[#E06D3B] flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="text-xs font-semibold text-[#E06D3B]">
                    思考向导 · 拒绝笼统指令，让表达更精准
                  </div>
                  <p className="text-xs text-[var(--ink)] leading-relaxed">{coachBubble.text}</p>
                  {coachBubble.checklist && (
                    <div className="flex flex-wrap gap-1.5">
                      {coachBubble.checklist.map((item) => (
                        <span
                          key={item}
                          className="px-2.5 py-1 rounded-full bg-[var(--bg)] border border-[var(--border)] text-[11px] text-[var(--muted)]"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={critiqueHelperLoading}
                      onClick={() => handleFetchCritiqueHelper(critiqueInput)}
                      className="px-3 py-1.5 rounded-full bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium inline-flex items-center gap-1 transition disabled:opacity-60"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>{critiqueHelperLoading ? 'AI 构思改稿句式中...' : '让 AI 给我 3 条改稿句式参考'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCritiqueInput(activeTemplate.sampleCritique);
                        setCoachBubble(null);
                      }}
                      className="px-3 py-1.5 rounded-full bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B] text-xs font-medium transition"
                    >
                      填入示范修改句（保留 + 位置 + 替换）
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoachBubble(null)}
                      className="px-2.5 py-1.5 text-xs text-[var(--muted)]"
                    >
                      收起
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* AI 批判性改稿句式参考面板（由 DeepSeek V4.1 结合当前画面生成） */}
            {critiqueHelperData && (
              <div className="max-w-4xl mx-auto rounded-3xl bg-white border border-[#E06D3B]/35 p-4 shadow-[0_8px_28px_rgb(0,0,0,0.05)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#E06D3B]">
                    <Wand2 className="w-4 h-4 shrink-0" />
                    <span>{critiqueHelperData.encouragement}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCritiqueHelperData(null)}
                    className="text-xs text-[var(--muted)] hover:text-[var(--ink)] shrink-0"
                  >
                    收起
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {critiqueHelperData.suggestions.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setCritiqueInput(s.rewriteSentence);
                        setCoachBubble(null);
                        showToast(`已填入「${s.focus}」句式，你可以改几个字再点击重绘`);
                      }}
                      className="text-left p-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B] transition space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#E06D3B]">{s.focus}</span>
                        <span className="text-[var(--muted)]">点选填入</span>
                      </div>
                      <div className="text-xs font-medium text-[var(--ink)] leading-relaxed">
                        {s.rewriteSentence}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">{s.whyItHelps}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 底部悬浮 iPadOS 创作指挥 Dock */}
            <div className="max-w-4xl mx-auto bg-white border border-[var(--border)] rounded-3xl p-2.5 shadow-[0_10px_35px_rgb(0,0,0,0.06)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pt-1">
                <span className="text-xs text-[var(--muted)]">
                  质检官（<strong className="text-[var(--ink)]">{seat.partnerNickname}</strong>
                  ）指出具体破绽并指挥 AI 定向修改
                </span>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    disabled={critiqueHelperLoading}
                    onClick={() => handleFetchCritiqueHelper()}
                    className="inline-flex items-center gap-1 text-[#E06D3B] font-medium hover:opacity-80 transition disabled:opacity-50"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{critiqueHelperLoading ? 'AI 构思中...' : 'AI 改稿句式帮手'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCritiqueInput('不好看，帮我改好看点');
                      handleSubmitCritique('不好看，帮我改好看点');
                    }}
                    className="text-[var(--muted)] hover:text-[#E06D3B] transition underline decoration-dotted underline-offset-4"
                  >
                    测试模糊指令拦截
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSubmitCritique(activeTemplate.sampleCritique)}
                    className="text-[var(--ink)] font-medium hover:text-[#E06D3B] transition"
                  >
                    一键精准迭代 V{versions.length + 1}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCritiqueInput(activeTemplate.sampleCritique);
                    showToast(
                      voiceReserved
                        ? '语音输入已预留：已填入具体修改示范句，可直接编辑或点右侧重绘'
                        : '已模拟语音填入具体修改指令，确认后点击右侧重绘'
                    );
                  }}
                  className="w-11 h-11 rounded-2xl bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B] flex items-center justify-center shrink-0 transition"
                  title={voiceReserved ? '语音输入已预留（点此填入改稿示例）' : '语音说出修改意见'}
                >
                  <Mic className="w-4 h-4" />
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
                      handleSubmitCritique();
                    }
                  }}
                  placeholder="说说哪里不像草图？例如：保留红醒狮主体，把冷实验室背景换成深圳湾烟花，去掉多画的第 3 只手..."
                  className="flex-1 h-11 px-4 rounded-2xl bg-[var(--bg)] border border-[var(--border)] text-sm focus:outline-none focus:border-[#E06D3B] transition"
                />
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => handleSubmitCritique()}
                  className="h-11 px-4 rounded-2xl bg-[#18181B] text-white hover:opacity-90 disabled:opacity-50 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">按此重绘</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (versions.length < 2) {
                      showToast('至少先抓出 1 处 AI 毛病并完成一次修改，才能定稿哦！');
                      return;
                    }
                    handleChangeStep(4);
                  }}
                  className="h-11 px-5 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium whitespace-nowrap flex items-center gap-1.5 shadow-sm transition"
                >
                  <span>定稿去发布</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: 三问复盘 & 15 秒童声宣言 */}
        {step === 4 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 bg-white border border-[var(--border)] rounded-3xl p-4 space-y-3 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
              <div className="relative aspect-[16/9] rounded-2xl overflow-hidden">
                <img
                  src={resolveMediaUrl(latestVer?.outputUrl || activeTemplate.demoFinalUrl)}
                  alt="最终定稿"
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-full glass-dark text-white text-xs font-medium">
                  最终定稿 V{latestVer?.versionNo ?? 2}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="relative aspect-[16/9] rounded-xl overflow-hidden">
                  <img
                    src={resolveMediaUrl(sketchSrc)}
                    alt="手绘草图"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full glass-dark text-white text-[11px]">
                    01 手绘草图
                  </span>
                </div>
                <div className="relative aspect-[16/9] rounded-xl overflow-hidden">
                  <img
                    src={resolveMediaUrl(v1?.outputUrl || activeTemplate.demoDraftUrl)}
                    alt="AI 初稿"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full glass-dark text-white text-[11px]">
                    02 初稿挑错
                  </span>
                </div>
              </div>
              <div className="pt-2 flex items-center justify-between text-xs text-[var(--muted)] px-1">
                <span>专属匿名档案：{seat.anonCode}</span>
                <a
                  href={buildPortalUrl('parent', `/p/${seat.anonCode || 'SZ-028'}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#E06D3B] font-medium hover:underline"
                >
                  预览家长成长画册 →
                </a>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-[var(--border)] rounded-3xl p-7 flex flex-col justify-between shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
              <div className="space-y-4">
                <div>
                  <span className="text-xs font-medium text-[#E06D3B]">最后一步 · 三问复盘手记</span>
                  <h2 className="text-xl font-semibold tracking-tight mt-1">
                    准备上台，向爸爸妈妈介绍你的把关过程
                  </h2>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-[var(--muted)]">01 · 我的原始创意是什么</label>
                    <textarea
                      value={refIdea}
                      onChange={(e) => setRefIdea(e.target.value)}
                      rows={2}
                      className="mt-1.5 w-full rounded-xl p-3 text-sm bg-[var(--bg)] border border-[var(--border)] focus:outline-none focus:border-[#E06D3B] resize-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[var(--muted)]">02 · AI 帮我完成了哪一部分</label>
                    <textarea
                      value={refAiHelp}
                      onChange={(e) => setRefAiHelp(e.target.value)}
                      rows={2}
                      className="mt-1.5 w-full rounded-xl p-3 text-sm bg-[var(--bg)] border border-[var(--border)] focus:outline-none focus:border-[#E06D3B] resize-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[#E06D3B]">
                      03 · 我抓到了 AI 什么错，亲自改了哪里
                    </label>
                    <textarea
                      value={refMyChange}
                      onChange={(e) => setRefMyChange(e.target.value)}
                      rows={2}
                      className="mt-1.5 w-full rounded-xl p-3 text-sm bg-[var(--bg)] border border-[#E06D3B]/40 focus:outline-none focus:border-[#E06D3B] resize-none"
                    />
                  </div>
                </div>

                <VoiceDeclarationBar
                  audioUrl={voiceDataUrl || reflection?.voiceAudioUrl}
                  durationSec={voiceDuration}
                  fallbackSpeakText={`${refIdea} ${refMyChange}`}
                  canRecord
                  onRecorded={(dataUrl, secs) => {
                    setVoiceDataUrl(dataUrl);
                    setVoiceDuration(secs);
                    showToast(`已录制 ${secs} 秒童声宣言，提交时将同步保存！`);
                  }}
                />
              </div>

              <div className="mt-6 pt-5 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handleChangeStep(3)}
                  className="px-4 py-2.5 rounded-xl text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>继续打磨</span>
                </button>
                <div className="flex items-center gap-2.5">
                  {reflection?.submittedToShowcase && (
                    <button
                      type="button"
                      onClick={() => router.push(`/screen/${session.id}`)}
                      className="px-4 py-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] text-xs font-medium hover:border-[#E06D3B]"
                    >
                      去大屏看效果
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={submittingRef}
                    onClick={handleSaveAndSubmitShowcase}
                    className="px-6 py-3 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] disabled:opacity-60 text-white text-sm font-medium shadow-sm transition flex items-center gap-2"
                  >
                    <span>
                      {submittingRef
                        ? '正在提交...'
                        : reflection?.submittedToShowcase
                          ? '更新并重新推送至大屏'
                          : '提交作品到小小发布会'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <ToastBanner message={message} />
    </div>
  );
}
