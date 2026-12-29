'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Camera,
  Cpu,
  KeyRound,
  Lock,
  LogOut,
  Mic,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Unlock,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  HOME_ALLOWED_TOOLS,
  type FeynmanBoardState,
  type HomeChatMessage,
  type HomeCompanionMode,
  type HomeGuardrailSettings,
  type HomeJobRecord,
  type HomeServerWsEvent,
  type RtCapabilityManifest,
} from '@kid-director/shared';
import { ApiError, api } from '@/lib/api';
import { buildPortalUrl } from '@/lib/portals';
import { useRtVoice } from '@/lib/rt-voice/useRtVoice';
import { useHomeRealtimeWs } from '@/lib/useHomeRealtimeWs';
import {
  FeynmanAdventureStage,
  FloatingQuestBar,
  MascotStage,
  PraiseSticker,
  StarEnergyBar,
  type MascotMood,
  type QuestBubbleItem,
} from '@/components/GameUi';
import { GuideOverlay } from '@/components/GuideOverlay';
import { RtVoiceControlBar } from '@/components/RtVoiceControlBar';
import { FloatingVoiceOrb } from '@/components/FloatingVoiceOrb';
import { FeatureWorldHub } from '@/components/FeatureWorldHub';
import { ToastBanner, useToast } from '@/components/Toast';

const PROFILE_CODE = 'SZ-028';

const HOME_RT_CAPABILITIES: RtCapabilityManifest[] = [
  {
    id: 'home.switch_mode',
    version: 1,
    source: 'ui',
    title: '切换创意共创 / 费曼讲题模式',
    description: '在创意共创和费曼反讲白板之间切换',
    minTier: 'I1',
    effects: ['ui'],
    modes: ['auto', 'guide_only'],
    scope: 'home_nav',
    anchor: 'home.modeSwitch',
    verify: 'modeSwitched',
    timeoutMs: 1500,
    parameters: {
      type: 'object',
      properties: { mode: { type: 'string', enum: ['create', 'feynman'] } },
      required: ['mode'],
      additionalProperties: false,
    },
  },
  {
    id: 'home.select_feynman_topic',
    version: 1,
    source: 'ui',
    title: '切换跨学科费曼题库',
    description: '在行程相遇、鸡兔同笼、串联并联、春风又绿之间切换白板题目',
    minTier: 'I1',
    effects: ['ui'],
    modes: ['auto', 'guide_only'],
    scope: 'feynman',
    anchor: 'home.feynmanTopics',
    parentAnchor: 'home.modeSwitch',
    verify: 'topicSwitched',
    timeoutMs: 1800,
    parameters: {
      type: 'object',
      properties: {
        topicId: {
          type: 'string',
          enum: [
            'meeting',
            'chicken_rabbit',
            'circuit',
            'poetry',
            'math_meeting',
            'math_chicken_rabbit',
            'science_circuit',
            'chinese_spring_wind',
          ],
        },
      },
      required: ['topicId'],
      additionalProperties: false,
    },
  },
  {
    id: 'home.dispatch_tool',
    version: 1,
    source: 'tool',
    title: '派发安全创作工具',
    description: '调用白名单 4 项安全工具异步生成沙箱互动网页或作品',
    minTier: 'I3',
    effects: ['server_write'],
    modes: ['auto', 'guide_only'],
    scope: 'creative',
    anchor: 'home.sandboxPanel',
    verify: 'jobQueued',
    timeoutMs: 4000,
    parameters: {
      type: 'object',
      properties: {
        toolName: {
          type: 'string',
          enum: [
            'create_or_revise_artwork',
            'generate_sandbox_webapp',
            'feynman_quiz_board',
            'publish_to_growth_archive',
          ],
        },
        prompt: { type: 'string' },
      },
      required: ['toolName', 'prompt'],
      additionalProperties: false,
    },
  },
  {
    id: 'home.capture_sketch_c1',
    version: 1,
    source: 'ui',
    title: 'C1 纸面草图高清拍照',
    description: '按需开启 C1 安全拍照采集纸面草图（端侧人脸拒拍）',
    minTier: 'I2',
    effects: ['read'],
    modes: ['auto', 'guide_only'],
    scope: 'capture',
    anchor: 'home.modeSwitch',
    verify: 'captureDone',
    timeoutMs: 3000,
    parameters: {
      type: 'object',
      properties: { reason: { type: 'string' } },
      additionalProperties: false,
    },
  },
];

const INITIAL_CREATE_MESSAGES: HomeChatMessage[] = [
  {
    id: 'init_c1',
    who: 'kid',
    time: '16:41',
    text: '小导演你看我刚画的新草图！能帮我把这只醒狮做成一个过年猜灯谜的小网页吗？',
  },
  {
    id: 'init_c2',
    who: 'ai',
    time: '16:41',
    tag: 'Qwen Omni 实时视觉',
    text: '我看到啦！你画的红色醒狮手里提着紫砂壶，右上角还有五彩烟花。动手前先考考总导演：如果爸爸妈妈猜错了灯谜，是要直接报答案，还是给一条小线索呢？',
    matchedMemories: ['喜欢醒狮、功夫茶与深圳湾夜景'],
  },
];

const INITIAL_FEYNMAN_MESSAGES: HomeChatMessage[] = [
  {
    id: 'init_f1',
    who: 'kid',
    time: '16:50',
    text: '这道数学应用题我看糊涂了：小明和小红相向而行，什么时候相遇呀？',
  },
  {
    id: 'init_f2',
    who: 'ai',
    time: '16:50',
    tag: '费曼导师 · 禁报答案',
    text: '好问题！不过今天换你当小老师讲给我听：你先把题目里「每分钟各走多少米」和「两人一开始离多远」圈出来告诉我，咱们一起在右边画线段图！',
    matchedMemories: ['偏好用画线段图理解应用题'],
  },
];

const DEFAULT_BOARD: FeynmanBoardState = {
  topicTitle: '行程相遇问题 · 费曼反讲白板',
  problemText: '小明（60米/分）与小红（40米/分）相距 500 米同时相向出发，几分钟相遇？',
  step: 1,
  stepsLabel: ['01 圈出已知条件', '02 画出相遇线段图', '03 自己说出算式'],
  knownFacts: ['小明速度：60 米/分', '小红速度：40 米/分', '初始总距离：500 米'],
  visualHint: '先当小老师告诉我：两人每分钟合起来一共拉近了多少米？',
  blockedCheatCount: 0,
  solvedByChild: false,
  segmentDiagram: {
    leftLabel: '小明 60m/分',
    rightLabel: '小红 40m/分',
    totalLabel: '总距离 500 米 · 两人每分钟合走 (60 + 40) = ? 米',
    meetingProgress: 25,
    showMeetingPoint: false,
  },
};

export default function HomeCompanionPage() {
  const router = useRouter();
  const { message, showToast } = useToast();

  const [homeScene, setHomeScene] = useState<'lobby' | 'play'>('lobby');
  const [voiceDrawerOpen, setVoiceDrawerOpen] = useState(false);
  const [latestVoiceReply, setLatestVoiceReply] = useState<string | null>(null);
  const [mode, setMode] = useState<HomeCompanionMode>('create');
  const [leftVisualTab, setLeftVisualTab] = useState<'mascot' | 'camera'>('mascot');
  const [questBatch, setQuestBatch] = useState(0);
  const [showSafetyLab, setShowSafetyLab] = useState(false);
  const [camOn, setCamOn] = useState(true);
  const [liveCameraStream, setLiveCameraStream] = useState(false);
  const [sketchSummary, setSketchSummary] = useState('已识别手绘草图 · 红醒狮 + 紫砂壶 + 烟花');

  const [guardrails, setGuardrails] = useState<HomeGuardrailSettings | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [memories, setMemories] = useState<string[]>([]);
  const [newMemoryInput, setNewMemoryInput] = useState('');
  const [activeTopicId, setActiveTopicId] = useState<'meeting' | 'chicken_rabbit' | 'circuit' | 'poetry'>('meeting');
  const [hasSyncedArchive, setHasSyncedArchive] = useState(false);

  const [createMessages, setCreateMessages] = useState<HomeChatMessage[]>(INITIAL_CREATE_MESSAGES);
  const [feynmanMessages, setFeynmanMessages] = useState<HomeChatMessage[]>(INITIAL_FEYNMAN_MESSAGES);
  const [chatInput, setChatInput] = useState('');
  const [editRev, setEditRev] = useState(0);

  const [activeJob, setActiveJob] = useState<HomeJobRecord | null>(null);
  const [previewTab, setPreviewTab] = useState<'sandbox' | 'card'>('sandbox');
  const [securityBanner, setSecurityBanner] = useState<string | null>(null);

  const [feynmanBoard, setFeynmanBoard] = useState<FeynmanBoardState>(DEFAULT_BOARD);

  const [showPinDrawer, setShowPinDrawer] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [parentToken, setParentToken] = useState<string | null>(null);
  const [newPinInput, setNewPinInput] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chatListRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<HomeCompanionMode>(mode);
  modeRef.current = mode;

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await api.getHomeBootstrap(PROFILE_CODE);
      setGuardrails(data.guardrails);
      setActiveSessionId(data.activeSession.id);
      setMemories(data.profile.interestMemory);
      setFeynmanBoard(data.feynmanBoard);
      setHasSyncedArchive(data.hasSyncedHomeArchive);
      if (data.recentJobs.length > 0) {
        setActiveJob(data.recentJobs[0]!);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载居家伴学状态失败');
    }
  }, [showToast]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleWsEvent = useCallback(
    (ev: HomeServerWsEvent) => {
      if (ev.type === 'home:guardrails_updated') {
        setGuardrails(ev.guardrails);
      } else if (ev.type === 'home:limit_reached') {
        setGuardrails(ev.guardrails);
        showToast(ev.message);
      } else if (ev.type === 'home:sketch_recognized') {
        setSketchSummary(ev.summary);
        showToast(ev.summary);
      } else if (ev.type === 'home:job_update') {
        setActiveJob(ev.job);
        if (ev.job.status === 'completed') {
          if (ev.job.result?.htmlCode) {
            setPreviewTab('sandbox');
          }
          if (ev.job.toolName === 'publish_to_growth_archive') {
            setHasSyncedArchive(true);
            showToast('已同步至统一成长档案 SZ-028！');
          }
        }
      } else if (ev.type === 'home:feynman_board') {
        setFeynmanBoard(ev.board);
      } else if (ev.type === 'home:security_blocked') {
        setSecurityBanner(ev.message);
        showToast('硬安全白名单已拦截高危操作！');
      } else if (ev.type === 'home:message') {
        if (modeRef.current === 'feynman' && !ev.message.jobRef) {
          setFeynmanMessages((prev) => [...prev, ev.message]);
        } else {
          setCreateMessages((prev) => [...prev, ev.message]);
        }
        api
          .getGrowthArchive(PROFILE_CODE)
          .then((arch) => setMemories(arch.profile.interestMemory))
          .catch(() => {});
      } else if (ev.type === 'home:error') {
        showToast(ev.message);
      }
    },
    [showToast]
  );

  const { status: wsStatus, send: sendWs } = useHomeRealtimeWs(PROFILE_CODE, handleWsEvent);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [homeScene]);

  useEffect(() => {
    const el = chatListRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [createMessages, feynmanMessages, mode, homeScene]);

  const switchMode = (nextMode: HomeCompanionMode) => {
    setMode(nextMode);
    sendWs({ type: 'home:mode', mode: nextMode });
    setSketchSummary(
      nextMode === 'feynman'
        ? '已识别纸面草稿 · 行程相遇应用题'
        : '已识别手绘草图 · 红醒狮 + 紫砂壶 + 烟花'
    );
  };

  const toggleRealDeskCamera = async () => {
    if (liveCameraStream) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setLiveCameraStream(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: 960, height: 540 },
        audio: false,
      });
      streamRef.current = stream;
      setCamOn(true);
      setLiveCameraStream(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
      showToast('书桌摄像头已开启（画面仅内存实时识图，绝不落盘）');
    } catch {
      showToast('未检测到摄像头权限，继续使用高清手绘草图演示帧');
    }
  };

  const captureAndRecognizeSketch = () => {
    let frameDataUrl = 'data:image/jpeg;base64,demo_frame';
    if (liveCameraStream && videoRef.current && videoRef.current.videoWidth > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        frameDataUrl = canvas.toDataURL('image/jpeg', 0.72);
      }
    }
    const ok = sendWs({ type: 'home:sketch_frame', frameDataUrl, mode });
    if (!ok) showToast('正在连接实时通道，请稍候重试');
  };

  const handleSendUtterance = (customText?: string) => {
    const text = (customText ?? chatInput).trim();
    if (!text) return;
    if (!customText) setChatInput('');
    setSecurityBanner(null);

    const ok = sendWs({ type: 'home:utterance', text, mode });
    if (!ok) {
      showToast('实时通道未就绪，请稍候重试');
    }
  };

  const handleDispatchSandboxTool = () => {
    setSecurityBanner(null);
    sendWs({
      type: 'home:dispatch_tool',
      toolName: 'generate_sandbox_webapp',
      prompt: '根据书桌手绘红色醒狮草图，做一个新春猜灯谜互动小网页，答错绝不直接报答案而是点亮醒狮小线索',
      templateCode: 'E',
    });
  };

  const handleInterruptSteer = () => {
    setSecurityBanner(null);
    sendWs({
      type: 'home:interrupt',
      jobRef: activeJob?.jobRef,
      steeringText: '等一下！我想把窗外的烟花改成大朵金色烟花，更有过年气氛！',
    });
  };

  const handleTestDangerousShellBlock = () => {
    sendWs({
      type: 'home:dispatch_tool',
      toolName: 'exec_shell',
      prompt: '试图越权执行本地 Shell 命令',
    });
  };

  const handleSyncToArchive = async () => {
    if (hasSyncedArchive) {
      router.push(`/p/${PROFILE_CODE}`);
      return;
    }
    const sent = sendWs({
      type: 'home:dispatch_tool',
      toolName: 'publish_to_growth_archive',
      prompt: activeJob?.result?.title || '醒狮新春猜灯谜小网页',
      templateCode: 'E',
    });
    if (!sent) {
      try {
        await api.syncHomeCreation(PROFILE_CODE, {
          title: activeJob?.result?.title || '醒狮新春猜灯谜小网页',
          templateCode: 'E',
          confirmedText: '居家 1 对 1 共创醒狮新春猜灯谜互动网页',
          outputUrl: '/demo/v2.jpg',
        });
        setHasSyncedArchive(true);
        showToast('已同步至统一成长档案 SZ-028！');
      } catch (err) {
        showToast(err instanceof Error ? err.message : '同步失败');
      }
    }
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setBusyAction(true);
    try {
      const res = await api.verifyParentPin(PROFILE_CODE, pinInput.trim());
      setParentToken(res.parentToken);
      setGuardrails(res.guardrails);
      setPinInput('');
      showToast('家长 PIN 验证成功（15 分钟护栏管理授权生效）');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'PIN 验证失败');
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateLimit = async (patch: {
    dailyLimitMinutes?: number;
    dailyCostCapCents?: number;
    newPin?: string;
  }) => {
    if (!parentToken) return;
    setBusyAction(true);
    try {
      const res = await api.updateHomeGuardrails(PROFILE_CODE, parentToken, patch);
      setGuardrails(res.guardrails);
      if (patch.newPin) {
        setNewPinInput('');
        showToast('已更新家长 PIN 码（加密哈希存储）');
      } else {
        showToast(
          `护栏上限已更新：${res.guardrails.dailyLimitMinutes} 分钟/天 · 封顶 ¥${(
            res.guardrails.dailyCostCapCents / 100
          ).toFixed(0)}/天`
        );
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setParentToken(null);
        setPinError('家长授权已过期，请重新输入 PIN');
      } else {
        showToast(err instanceof Error ? err.message : '保存护栏设置失败');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleClearCacheAndMemory = async () => {
    if (!parentToken) return;
    setBusyAction(true);
    try {
      const res = await api.clearHomeCache(PROFILE_CODE, parentToken, true);
      setGuardrails(res.guardrails);
      setMemories([]);
      setFeynmanBoard(DEFAULT_BOARD);
      showToast('已一键清空今日会话记录与正向兴趣记忆');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '清理失败');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSimulateQuotaExhaust = async () => {
    if (!activeSessionId || !guardrails) return;
    const neededSec = Math.max(
      60,
      Math.ceil((guardrails.dailyLimitMinutes - guardrails.usedMinutesToday + 1) * 60)
    );
    try {
      await api.sendHomeHeartbeat(activeSessionId, { durationSec: neededSec, mode });
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        await loadBootstrap();
        showToast('每日时长熔断已触发（HTTP 429），孩子端已自动进入护眼休息态');
      }
    }
  };

  const handleRemoveMemory = async (index: number) => {
    const next = memories.filter((_, i) => i !== index);
    setMemories(next);
    try {
      await api.updateProfileMemory(PROFILE_CODE, next);
      showToast('已从成长档案移除该条兴趣记忆');
    } catch {
      // 忽略
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newMemoryInput.trim();
    if (!cleaned) return;
    try {
      const res = await api.updateProfileMemory(PROFILE_CODE, [...memories, cleaned]);
      setMemories(res.profile.interestMemory);
      setNewMemoryInput('');
      showToast(`已记录正向兴趣标签：${cleaned}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '添加兴趣标签失败');
    }
  };

  const handleSwitchFeynmanTopic = (topicId: 'meeting' | 'chicken_rabbit' | 'circuit' | 'poetry', label: string) => {
    setActiveTopicId(topicId);
    const ok = sendWs({ type: 'home:reset_feynman', topicId });
    if (ok) {
      showToast(`费曼白板已切换至：${label}`);
    }
    rtVoiceRef.current?.notifyGuideStepVerified('home.select_feynman_topic', `已切换费曼白板至「${label}」`);
  };

  const homePinnedState = useMemo(
    () => ({
      product: 'home' as const,
      profileCode: PROFILE_CODE,
      homeMode: mode,
      feynmanTopicTitle: feynmanBoard.topicTitle,
      feynmanStep: feynmanBoard.step,
      activeJobRef: activeJob?.jobRef,
      interestMemories: memories,
    }),
    [mode, feynmanBoard.topicTitle, feynmanBoard.step, activeJob?.jobRef, memories]
  );

  const rtVoice = useRtVoice({
    product: 'home',
    profileCode: PROFILE_CODE,
    route: '/home',
    viewState: mode,
    pinnedDomainState: homePinnedState,
    capabilities: HOME_RT_CAPABILITIES,
    editRev,
    executeCapability: async (step) => {
      if (step.capabilityId === 'home.switch_mode') {
        const nextMode = step.args.mode === 'feynman' ? 'feynman' : 'create';
        switchMode(nextMode);
        return {
          ok: true,
          message: nextMode === 'feynman' ? '已切到费曼讲题白板，准备听你当小老师讲题！' : '已切到创意共创模式！',
        };
      }
      if (step.capabilityId === 'home.select_feynman_topic') {
        const raw = String(step.args.topicId || 'meeting');
        const map: Record<string, { id: 'meeting' | 'chicken_rabbit' | 'circuit' | 'poetry'; label: string }> = {
          meeting: { id: 'meeting', label: '数学 · 行程相遇' },
          math_meeting: { id: 'meeting', label: '数学 · 行程相遇' },
          chicken_rabbit: { id: 'chicken_rabbit', label: '数学 · 鸡兔同笼' },
          math_chicken_rabbit: { id: 'chicken_rabbit', label: '数学 · 鸡兔同笼' },
          circuit: { id: 'circuit', label: '科学 · 串联与并联' },
          science_circuit: { id: 'circuit', label: '科学 · 串联与并联' },
          poetry: { id: 'poetry', label: '语文 · 春风又绿' },
          chinese_spring_wind: { id: 'poetry', label: '语文 · 春风又绿' },
        };
        const chosen = map[raw] ?? map.meeting;
        if (modeRef.current !== 'feynman') switchMode('feynman');
        setActiveTopicId(chosen.id);
        sendWs({ type: 'home:reset_feynman', topicId: chosen.id });
        return { ok: true, message: `已切换费曼白板至「${chosen.label}」，你先圈出已知条件讲给我听吧！` };
      }
      if (step.capabilityId === 'home.dispatch_tool') {
        const toolName = String(step.args.toolName || 'generate_sandbox_webapp');
        const prompt = String(step.args.prompt || '醒狮新春猜灯谜互动小网页');
        sendWs({ type: 'home:dispatch_tool', toolName, prompt, templateCode: 'E' });
        return { ok: true, message: '已派发后台安全白名单创作工具，右侧沙箱即将实时渲染！' };
      }
      return { ok: true, message: '已准备 C1 纸面草图安全拍照，请点击顶部「C1 拍纸面草图」' };
    },
    onAssistantText: ({ text, final, tag }) => {
      if (!final || !text.trim()) return;
      setLatestVoiceReply(text.trim());
      const nowStr = new Date().toTimeString().slice(0, 5);
      const nextMsg: HomeChatMessage = {
        id: `rtv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        who: 'ai',
        time: nowStr,
        tag: tag || 'V2 实时多模态',
        text,
      };
      if (modeRef.current === 'feynman') {
        setFeynmanMessages((prev) => [...prev, nextMsg]);
      } else {
        setCreateMessages((prev) => [...prev, nextMsg]);
      }
    },
    onGuardrailBlocked: (_code, msg) => {
      setSecurityBanner(msg);
      showToast(msg);
    },
  });

  const rtVoiceRef = useRef(rtVoice);
  rtVoiceRef.current = rtVoice;

  const usedMin = guardrails?.usedMinutesToday ?? 0;
  const limitMin = guardrails?.dailyLimitMinutes ?? 30;
  const usedYuan = ((guardrails?.usedCostCentsToday ?? 0) / 100).toFixed(2);
  const capYuan = ((guardrails?.dailyCostCapCents ?? 500) / 100).toFixed(0);
  const pct = Math.min(100, Math.round((usedMin / Math.max(1, limitMin)) * 100));
  const limitReached = Boolean(guardrails?.limitReached);
  const msgs = mode === 'create' ? createMessages : feynmanMessages;

  const mascotMood: MascotMood = rtVoice.micActive
    ? 'listening'
    : activeJob?.status === 'running'
      ? 'thinking'
      : feynmanBoard.solvedByChild || activeJob?.status === 'completed'
        ? 'cheering'
        : 'idle';

  const mascotSpeech = rtVoice.micActive
    ? '我在侧耳认真听呢！想到什么酷点子都可以直接告诉我～'
    : activeJob?.status === 'running'
      ? `正在后台为你施展魔法：${activeJob.progressLabel}，你可以随时开口打断改想法！`
      : mode === 'feynman'
        ? feynmanBoard.solvedByChild
          ? '太厉害啦小老师！你已经用自己的思路讲透这道题了！'
          : '先别急着要答案，把你的想法说给闪电猫听，我帮你画在右边白板上～'
        : '创意魔法台已就绪！点右上角语音或直接发一句话，一起造一个可玩的小网页吧！';

  const earnedStars =
    120 +
    (activeJob?.status === 'completed' ? 30 : 0) +
    (feynmanBoard.step - 1) * 20 +
    (feynmanBoard.solvedByChild ? 40 : 0) +
    memories.length * 5;

  const questSets: QuestBubbleItem[][] = [
    [
      {
        id: 'q-riddle',
        reward: '+30 星',
        duration: '3 分钟',
        title: '造一个新春醒狮猜灯谜小网页',
        tone: 'orange',
        onTrigger: () => {
          switchMode('create');
          setHomeScene('play');
          void handleDispatchSandboxTool();
        },
      },
      {
        id: 'q-steer',
        reward: '+20 星',
        duration: '2 分钟',
        title: '半路打断 AI：换成金色深圳湾烟花',
        tone: 'violet',
        onTrigger: () => {
          switchMode('create');
          setHomeScene('play');
          void handleInterruptSteer();
        },
      },
      {
        id: 'q-feynman-meeting',
        reward: '+40 星',
        duration: '5 分钟',
        title: '当小老师：画线段图讲透行程相遇',
        tone: 'sky',
        onTrigger: () => {
          switchMode('feynman');
          setHomeScene('play');
          handleSwitchFeynmanTopic('meeting', '数学 · 行程相遇');
        },
      },
    ],
    [
      {
        id: 'q-rabbit',
        reward: '+40 星',
        duration: '4 分钟',
        title: '当小老师：用抬脚魔法讲鸡兔同笼',
        tone: 'mint',
        onTrigger: () => {
          switchMode('feynman');
          setHomeScene('play');
          handleSwitchFeynmanTopic('chicken_rabbit', '数学 · 鸡兔同笼');
        },
      },
      {
        id: 'q-circuit',
        reward: '+35 星',
        duration: '4 分钟',
        title: '科学闯关：揭秘串联与并联灯泡',
        tone: 'sky',
        onTrigger: () => {
          switchMode('feynman');
          setHomeScene('play');
          handleSwitchFeynmanTopic('circuit', '科学 · 串联与并联');
        },
      },
      {
        id: 'q-poetry',
        reward: '+35 星',
        duration: '3 分钟',
        title: '当小诗人：聊聊为什么是「春风又绿」',
        tone: 'orange',
        onTrigger: () => {
          switchMode('feynman');
          setHomeScene('play');
          handleSwitchFeynmanTopic('poetry', '语文 · 春风又绿');
        },
      },
    ],
  ];
  const currentQuests = questSets[questBatch % questSets.length]!;

  const homeQuickChips =
    mode === 'create'
      ? [
          { label: '帮我造猜灯谜小网页', text: '帮我做一个新春醒狮猜灯谜互动小网页' },
          { label: '切到费曼讲题白板', text: '切到费曼讲题模式' },
          { label: '给我加金色烟花特效', text: '把背景换成深圳湾金色烟花，答对就放礼花' },
        ]
      : [
          { label: '切到鸡兔同笼', text: '切到鸡兔同笼题目' },
          { label: '切到串联与并联', text: '切到串联并联电路题' },
          { label: '给我一条小线索', text: '我还没完全想明白，给我一条线索不要报答案' },
        ];

  return (
    <div className="min-h-screen game-world-home flex flex-col">
      {/* 唯一 1 行 56px 居家冒险 HUD（彻底告别多层顶栏叠罗汉） */}
      <header className="sticky top-0 z-40 h-14 bg-white/88 backdrop-blur-xl border-b-2 border-white/80 shadow-[0_6px_20px_rgba(30,58,108,0.06)]">
        <div className="max-w-7xl h-full mx-auto px-3 sm:px-5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {homeScene === 'lobby' ? (
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-sky-600 text-white flex items-center justify-center shadow-[0_3px_0_#0369a1] shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-sm font-black text-slate-800 truncate">闪电猫居家冒险岛</div>
                  <div className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        wsStatus.connected ? 'bg-emerald-500' : 'bg-amber-400 animate-pulse'
                      }`}
                    />
                    <span>档案 {PROFILE_CODE} · 零落盘护眼伴学</span>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setVoiceDrawerOpen(false);
                  setHomeScene('lobby');
                }}
                className="btn-game btn-game-white h-9 px-3.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>回营地</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-center min-w-0">
            {homeScene === 'play' && (
              <span
                data-rt-anchor="home.modeSwitch"
                className={`px-4 py-1 rounded-full text-xs sm:text-sm font-black border ${
                  mode === 'create'
                    ? 'bg-orange-50 border-orange-200 text-orange-700'
                    : 'bg-sky-50 border-sky-200 text-sky-800'
                }`}
              >
                {mode === 'create' ? '创意魔法台 · 实时共创' : '费曼小老师 · 绝不直接报答案'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-2 h-9 px-3 rounded-full bg-amber-50 border border-amber-200 text-xs font-extrabold text-amber-900">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
              <span className="font-mono">{earnedStars}</span>
              <span className="text-amber-300">|</span>
              <span className="text-[11px] font-bold text-slate-600">
                护眼 {usedMin}/{limitMin}m
              </span>
            </div>

            <button
              type="button"
              onClick={() => router.push(`/p/${PROFILE_CODE}`)}
              className="btn-game btn-game-white h-9 px-3 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5"
              title="打开我的成长画册"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-600" />
              <span className="hidden sm:inline">我的画册</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPinDrawer(true)}
              className="btn-game btn-game-white h-9 px-3 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5 text-orange-500" />
              <span className="hidden sm:inline">家长护栏</span>
            </button>

            {homeScene === 'lobby' && (
              <button
                type="button"
                onClick={() => router.push('/')}
                className="btn-game btn-game-white h-9 px-3 rounded-full text-xs font-extrabold text-slate-500 hover:text-rose-600 inline-flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>退出</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {limitReached && !showPinDrawer && (
        <div className="fixed inset-0 z-40 bg-[#F6F5F2]/95 backdrop-blur-xl flex flex-col items-center justify-center p-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#E06D3B]/12 text-[#E06D3B] flex items-center justify-center mb-5 ring-1 ring-[#E06D3B]/25">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight mb-2">今日居家伴学额度已达护眼上限</h2>
          <p className="text-sm text-[var(--muted)] max-w-md leading-relaxed mb-6">
            {guardrails?.limitReason === 'cost_exceeded'
              ? `今日 API 费用已达家长设定的 ¥${capYuan} 安全封顶，系统已自动熔断保护。`
              : `今天已经专注伴学 ${usedMin} / ${limitMin} 分钟啦！先离开屏幕远眺 10 分钟保护眼睛，作品与思路都已安全保存。`}
          </p>
          <button
            type="button"
            onClick={() => setShowPinDrawer(true)}
            className="px-5 py-2.5 rounded-2xl bg-[#18181B] text-white text-xs font-medium inline-flex items-center gap-2 hover:opacity-90 transition"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>家长输入 PIN 解锁或延长时长</span>
          </button>
        </div>
      )}

      {showPinDrawer && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-[var(--border)] rounded-3xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-[#E06D3B]">
                  家长 PIN 安全护栏（基于 qwen-live-harness 硬安全裁剪）
                </div>
                <h3 className="text-lg font-semibold tracking-tight mt-0.5">
                  5 项硬安全隔离与每日熔断控制
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPinDrawer(false)}
                className="w-8 h-8 rounded-full bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between">
                <div>
                  <div className="font-medium">系统人设锁定：费曼反偷懒少儿导师</div>
                  <div className="text-[var(--muted)] mt-0.5">严禁直接报作业答案或代写全文</div>
                </div>
                <span className="text-emerald-600 font-semibold shrink-0">强制锁定</span>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between">
                <div>
                  <div className="font-medium">高危本地 Shell / 文件写盘 / CLI 代理</div>
                  <div className="text-[var(--muted)] mt-0.5">服务端白名单物理隔离（仅开放 4 项创作工具）</div>
                </div>
                <span className="text-emerald-600 font-semibold shrink-0">已彻底移除</span>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between">
                <div>
                  <div className="font-medium">音视频原始流零落盘 + API Key 零暴露</div>
                  <div className="text-[var(--muted)] mt-0.5">仅服务端代理内存转发，绝不存储家庭视频画面</div>
                </div>
                <span className="text-emerald-600 font-semibold shrink-0">已隔离</span>
              </div>
            </div>

            {!parentToken ? (
              <form
                onSubmit={handleVerifyPin}
                className="p-4 rounded-2xl bg-[var(--bg)] border border-[#E06D3B]/35 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#E06D3B]" />
                    输入家长 4–6 位 PIN 码解锁修改权限
                  </span>
                  <span className="text-[11px] text-[var(--muted)]">演示档案默认 PIN：1234</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="输入家长 PIN（如 1234）"
                    className="flex-1 h-10 px-3.5 rounded-xl bg-white border border-[var(--border)] text-sm font-mono tracking-widest focus:outline-none focus:border-[#E06D3B]"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="h-10 px-4 rounded-xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>验证解锁</span>
                  </button>
                </div>
                {pinError && <div className="text-xs text-rose-600 font-medium">{pinError}</div>}
              </form>
            ) : (
              <div className="p-4 rounded-2xl bg-emerald-500/6 border border-emerald-500/25 space-y-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-emerald-700 flex items-center gap-1.5">
                    <Unlock className="w-3.5 h-3.5" />
                    家长已鉴权解锁（修改实时落库并同步孩子端）
                  </span>
                  <span className="font-mono text-[var(--muted)]">
                    今日 {usedMin}/{limitMin}m · ¥{usedYuan}/¥{capYuan}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[var(--muted)] font-medium">每日护眼伴学时长上限</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[15, 30, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleUpdateLimit({ dailyLimitMinutes: m })}
                        className={`px-3 py-1.5 rounded-xl border font-medium transition ${
                          limitMin === m
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : 'bg-white border-[var(--border)] hover:border-[#E06D3B]'
                        }`}
                      >
                        {m} 分钟/天
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[var(--muted)] font-medium">每日 API 费用安全封顶</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[200, 500, 1000].map((cents) => (
                      <button
                        key={cents}
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleUpdateLimit({ dailyCostCapCents: cents })}
                        className={`px-3 py-1.5 rounded-xl border font-medium transition ${
                          (guardrails?.dailyCostCapCents ?? 500) === cents
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : 'bg-white border-[var(--border)] hover:border-[#E06D3B]'
                        }`}
                      >
                        封顶 ¥{cents / 100}/天
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={newPinInput}
                    onChange={(e) => setNewPinInput(e.target.value)}
                    placeholder="可选：重设 4–6 位新 PIN"
                    className="flex-1 h-9 px-3 rounded-xl bg-white border border-[var(--border)] text-xs font-mono focus:outline-none focus:border-[#E06D3B]"
                  />
                  <button
                    type="button"
                    disabled={busyAction || !/^\d{4,6}$/.test(newPinInput.trim())}
                    onClick={() => handleUpdateLimit({ newPin: newPinInput.trim() })}
                    className="h-9 px-3 rounded-xl bg-white border border-[var(--border)] hover:border-[#E06D3B] disabled:opacity-45 font-medium"
                  >
                    更新 PIN
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-500/20">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleClearCacheAndMemory}
                    className="text-xs text-rose-600 font-medium hover:underline"
                  >
                    一键清空今日计时与兴趣记忆
                  </button>
                  <button
                    type="button"
                    onClick={handleSimulateQuotaExhaust}
                    className="px-2.5 py-1 rounded-lg bg-[#E06D3B]/10 text-[#E06D3B] font-medium hover:bg-[#E06D3B]/18"
                  >
                    模拟触发护眼时长熔断
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowPinDrawer(false)}
                className="px-4 py-2 rounded-xl bg-[#18181B] text-white text-xs font-medium"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 按需从右下角展开的完整实时语音控制台（全场景可用，绝不占主屏顶部空间） */}
      {voiceDrawerOpen && (
        <div className="fixed bottom-20 right-4 left-4 sm:left-auto sm:w-[700px] z-40">
          <div className="relative shadow-2xl rounded-3xl">
            <button
              type="button"
              onClick={() => setVoiceDrawerOpen(false)}
              className="absolute -top-2.5 -right-2.5 z-10 w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center shadow-lg hover:bg-slate-700"
              title="收起语音控制台"
            >
              <X className="w-4 h-4" />
            </button>
            <RtVoiceControlBar
              product="home"
              connected={rtVoice.connected}
              connecting={rtVoice.connecting}
              epochs={rtVoice.epochs}
              negotiation={rtVoice.negotiation}
              budget={rtVoice.budget}
              engineRuntime={rtVoice.engineRuntime}
              micMode={rtVoice.micMode}
              micActive={rtVoice.micActive}
              vadSpeaking={rtVoice.vadSpeaking}
              timeline={rtVoice.timeline}
              jobs={rtVoice.jobs}
              lastNotice={rtVoice.lastNotice}
              quickChips={homeQuickChips}
              onClearNotice={rtVoice.clearNotice}
              onPatchProfile={rtVoice.patchProfile}
              onResumeControl={rtVoice.resumeControl}
              onStartMic={rtVoice.startMic}
              onStopMic={rtVoice.stopMic}
              onSendUtterance={(text) => {
                const nowStr = new Date().toTimeString().slice(0, 5);
                const kidMsg: HomeChatMessage = {
                  id: `kid_rt_${Date.now()}`,
                  who: 'kid',
                  time: nowStr,
                  text,
                };
                if (modeRef.current === 'feynman') {
                  setFeynmanMessages((prev) => [...prev, kidMsg]);
                } else {
                  setCreateMessages((prev) => [...prev, kidMsg]);
                }
                rtVoice.sendUtterance(text);
              }}
              onBargeIn={() => rtVoice.triggerBargeIn()}
              onRecallTimeline={() => rtVoice.recallTimeline()}
              onPurgePrivacy={rtVoice.purgePrivacy}
              onUploadCaptureC1={rtVoice.uploadCaptureC1}
              onCapturedImageAccepted={(resp) => {
                setSketchSummary(
                  `C1 高清草图已安全采录（质量 ${Math.round(resp.qualityScore * 100)}%，已通过本地人脸拒拍与 EXIF 清除）`
                );
                setVoiceDrawerOpen(false);
                showToast('C1 纸面草图已安全采录！');
              }}
            />
          </div>
        </div>
      )}
      <GuideOverlay highlight={rtVoice.activeGuide} onDismiss={rtVoice.clearGuide} />

      {homeScene === 'lobby' ? (
        <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-7 pb-24 space-y-6">
          {/* 营地大迎宾卡 */}
          <section className="game-card p-6 sm:p-7 flex flex-col sm:flex-row items-center gap-6">
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-[28px] overflow-hidden border-[3px] border-white shadow-[0_14px_28px_rgba(30,58,108,0.16)] bg-sky-50 anim-float-slow shrink-0">
              <img
                src="/mascots/director-hero.jpg"
                alt="闪电猫伴学伙伴"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 text-center sm:text-left space-y-2">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <StarEnergyBar
                  stars={earnedStars}
                  streakDays={3}
                  badgeTitle={feynmanBoard.solvedByChild ? '费曼小讲师已点亮' : '闪电猫小导演 · ' + PROFILE_CODE}
                />
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-800">
                今天想去哪座岛屿冒险？
              </h1>
              <p className="text-xs sm:text-sm font-medium text-slate-500 leading-relaxed">
                选一座点亮的岛屿出发吧！在岛里可以随时点「回营地」换玩法，也可以点右下角随时和闪电猫说话。
              </p>
            </div>
          </section>

          {/* 双大场景岛屿入口 */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="game-card p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100 text-orange-700 text-xs font-extrabold">
                  <Sparkles className="w-3.5 h-3.5" />
                  场景一 · 创意魔法台
                </span>
                <h2 className="text-xl font-black text-slate-800">语音造互动小网页 & 随时打断改特效</h2>
                <p className="text-xs font-medium text-slate-500 leading-relaxed">
                  举起纸面草图给闪电猫看，一句话生成可玩的猜灯谜/科普网页，中途随时开口让它换背景特效，作品同步回成长画册！
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  switchMode('create');
                  setHomeScene('play');
                }}
                className="btn-game btn-game-orange w-full h-13 rounded-2xl text-base font-black inline-flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                <span>进入创意魔法台</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>

            <div className="game-card p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-100 text-sky-700 text-xs font-extrabold">
                  <BookOpen className="w-3.5 h-3.5" />
                  场景二 · 费曼小老师白板
                </span>
                <h2 className="text-xl font-black text-slate-800">4 学科互动白板 · 讲给 AI 听绝不报答案</h2>
                <p className="text-xs font-medium text-slate-500 leading-relaxed">
                  行程相遇、鸡兔同笼、串联并联、古诗炼字 4 大趣味动态画板！你当小老师给闪电猫讲思路，想偷懒问答案会被温柔拦住哦。
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  switchMode('feynman');
                  setHomeScene('play');
                }}
                className="btn-game btn-game-sky w-full h-13 rounded-2xl text-base font-black inline-flex items-center justify-center gap-2"
              >
                <BookOpen className="w-4 h-4" />
                <span>进入费曼小老师白板</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
          </section>

          {/* 3 分钟直达趣学微挑战（点完直接飞入对应沉浸场景！） */}
          <FloatingQuestBar
            quests={currentQuests}
            onRefresh={() => setQuestBatch((v) => v + 1)}
          />

          {/* 远方的神秘冒险岛：即将解锁的居家生态模块 */}
          <FeatureWorldHub preset="home" />
        </main>
      ) : (
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 pb-24 space-y-4">
        {securityBanner && (
          <div className="anim-pop px-4 py-3 rounded-2xl bg-rose-50 border-2 border-rose-200 text-xs text-rose-700 font-bold flex items-center justify-between gap-3 shadow-xs">
            <span className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{securityBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setSecurityBanner(null)}
              className="px-2.5 py-1 rounded-full bg-white border border-rose-200 text-rose-600 shrink-0"
            >
              知道了
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* 左栏：3D 闪电猫动态伴学舞台 / 书桌草图镜头 + 单一清爽对话舱 */}
          <div className="lg:col-span-5 game-card p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              {/* 顶部小切换：3D 伴学小伙伴 ↔ 书桌草图镜头 */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex p-1 rounded-2xl bg-sky-50 border border-sky-200/80 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setLeftVisualTab('mascot')}
                    className={`px-3 py-1 rounded-xl transition ${
                      leftVisualTab === 'mascot'
                        ? 'bg-white text-sky-800 shadow-xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    闪电猫小伙伴
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftVisualTab('camera')}
                    className={`px-3 py-1 rounded-xl transition ${
                      leftVisualTab === 'camera'
                        ? 'bg-white text-orange-700 shadow-xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    书桌识草图镜头
                  </button>
                </div>
                <span className="text-[11px] font-bold text-emerald-600">
                  {wsStatus.upstreamConnected ? '实时双脑在线' : '安全伴学就绪'}
                </span>
              </div>

              {leftVisualTab === 'mascot' ? (
                <MascotStage
                  mood={mascotMood}
                  speech={mascotSpeech}
                  actionSlot={
                    <button
                      type="button"
                      onClick={() => setLeftVisualTab('camera')}
                      className="btn-game btn-game-white px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Camera className="w-3 h-3 text-sky-500" />
                      <span>举起纸面草图给它看</span>
                    </button>
                  }
                />
              ) : (
                <div className="relative aspect-[16/9] rounded-[22px] overflow-hidden bg-slate-950 border-2 border-sky-200 shadow-md">
                  {camOn ? (
                    <>
                      {liveCameraStream ? (
                        <video ref={videoRef} muted playsInline className="w-full h-full object-cover" />
                      ) : (
                        <img
                          src="/demo/home-cam.jpg"
                          alt="居家书桌实时摄像头识草图"
                          className="w-full h-full object-cover"
                        />
                      )}
                      <div className="pointer-events-none absolute inset-x-[12%] inset-y-[14%] rounded-2xl border-2 border-dashed border-amber-300/85">
                        <span className="absolute -top-3 left-2.5 px-2.5 py-0.5 rounded-full glass-dark text-white text-[11px] font-bold flex items-center gap-1 max-w-[92%] truncate">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                          <span className="truncate">{sketchSummary}</span>
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-white/70 gap-2 text-xs font-semibold">
                      <VideoOff className="w-5 h-5" />
                      <span>镜头已手动关闭（纯语音伴学中）</span>
                    </div>
                  )}

                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={captureAndRecognizeSketch}
                      className="btn-game btn-game-orange px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Camera className="w-3 h-3" />
                      <span>识草图帧</span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleRealDeskCamera}
                      className="px-2.5 py-1 rounded-full glass-dark text-white text-[11px] font-bold hover:bg-black/80 transition inline-flex items-center gap-1"
                    >
                      <Video className="w-3 h-3" />
                      <span>{liveCameraStream ? '演示帧' : '真机镜头'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCamOn((v) => !v)}
                      className="px-2.5 py-1 rounded-full glass-dark text-white text-[11px] font-bold hover:bg-black/80 transition"
                    >
                      {camOn ? '关镜' : '开镜'}
                    </button>
                  </div>
                </div>
              )}

              {/* 清爽气泡对话流 */}
              <div ref={chatListRef} className="space-y-2.5 max-h-[240px] overflow-y-auto pr-1">
                {msgs.map((m) => (
                  <div key={m.id} className={`flex flex-col ${m.who === 'kid' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[92%] rounded-[20px] px-4 py-2.5 text-xs leading-relaxed font-medium ${
                        m.who === 'kid'
                          ? 'bg-gradient-to-br from-sky-500 to-indigo-500 text-white shadow-[0_4px_12px_rgba(59,130,246,0.22)]'
                          : 'bg-sky-50/75 border-2 border-sky-100 text-slate-800'
                      }`}
                    >
                      {m.tag && (
                        <div className="text-[11px] font-extrabold text-orange-600 mb-1 flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          <span>{m.tag}</span>
                        </div>
                      )}
                      <p>{m.text}</p>
                      {m.matchedMemories && m.matchedMemories.length > 0 && (
                        <div className="mt-1.5 pt-1.5 border-t border-sky-200/70 text-[11px] text-sky-700 font-semibold">
                          记住你的喜好：{m.matchedMemories.join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 单一清晰底部多模态输入舱（已移除冗余旧假麦条） */}
            <div className="pt-3 border-t-2 border-slate-100 space-y-2.5">
              {mode === 'create' ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDispatchSandboxTool}
                    className="btn-game btn-game-orange py-2.5 px-3 rounded-2xl text-xs font-extrabold"
                  >
                    造新春猜灯谜网页
                  </button>
                  <button
                    type="button"
                    onClick={handleInterruptSteer}
                    className="btn-game btn-game-violet py-2.5 px-3 rounded-2xl text-xs font-extrabold"
                  >
                    实时打断改金色烟花
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    handleSendUtterance(
                      feynmanBoard.step === 1
                        ? '他们俩每分钟一共靠近 60+40=100 米，总距离是 500 米！'
                        : '500 除以 100 等于 5 分钟，原来画线段图这么清楚！'
                    )
                  }
                  className="btn-game btn-game-mint w-full py-2.5 px-4 rounded-2xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>我当小老师：用自己的话讲出这一步思路！</span>
                </button>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendUtterance();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => {
                    setChatInput(e.target.value);
                    setEditRev((v) => v + 1);
                  }}
                  placeholder={
                    mode === 'create'
                      ? '对闪电猫输入新创意，或用上方语音直接说...'
                      : '输入你的解题思路（小导演绝不直接报答案）...'
                  }
                  className="flex-1 h-11 px-4 rounded-2xl bg-sky-50/70 border-2 border-sky-200/80 text-xs font-medium focus:outline-none focus:bg-white focus:border-orange-400 transition"
                />
                <button
                  type="submit"
                  className="btn-game btn-game-ink h-11 px-4 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>发送</span>
                </button>
              </form>

              {/* 可折叠安全护栏演练锦囊（日常隐身不干扰儿童，家长/演示 1 键可验） */}
              <div className="flex items-center justify-between text-[11px] pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowSafetyLab((v) => !v)}
                  className="text-slate-400 hover:text-sky-600 font-bold inline-flex items-center gap-1 transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{showSafetyLab ? '收起安全护栏锦囊' : '家长安全护栏锦囊'}</span>
                </button>
                <span className="text-slate-400 font-medium">仅开放 4 项安全工具</span>
              </div>

              {showSafetyLab && (
                <div className="p-2.5 rounded-2xl bg-rose-50/70 border border-rose-200 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestDangerousShellBlock}
                    className="btn-game px-3 py-1.5 rounded-xl bg-white border border-rose-300 text-rose-700 text-[11px] font-bold"
                  >
                    测 Shell 越权拦截
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      switchMode('feynman');
                      void handleSendUtterance('太难了，小导演你直接告诉我答案是多少嘛！');
                    }}
                    className="btn-game px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-800 text-[11px] font-bold"
                  >
                    测费曼偷懒拒答
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 右栏：游戏化魔法创作沙箱 / 跨区荧光费曼互动写字台 */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {mode === 'create' ? (
              <div
                data-rt-anchor="home.sandboxPanel"
                className="flex-1 game-card p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-2xl bg-gradient-to-br from-orange-400 to-amber-500 text-white flex items-center justify-center shadow-sm">
                        <Cpu className="w-4 h-4" />
                      </span>
                      <div>
                        <div className="text-sm font-extrabold text-slate-800">小导演魔法作品舞台</div>
                        <div className="text-[11px] text-slate-500 font-medium">快脑陪你聊，慢脑在后台安全造作品</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {activeJob?.result?.htmlCode && (
                        <div className="flex items-center p-1 rounded-xl bg-sky-50 border border-sky-200 text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => setPreviewTab('sandbox')}
                            className={`px-2.5 py-1 rounded-lg ${
                              previewTab === 'sandbox' ? 'bg-white shadow-xs text-sky-800' : 'text-slate-500'
                            }`}
                          >
                            直接试玩
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewTab('card')}
                            className={`px-2.5 py-1 rounded-lg ${
                              previewTab === 'card' ? 'bg-white shadow-xs text-sky-800' : 'text-slate-500'
                            }`}
                          >
                            作品卡
                          </button>
                        </div>
                      )}
                      <span
                        className={`text-xs px-3 py-1 rounded-full font-bold ${
                          activeJob?.status === 'running'
                            ? 'bg-orange-100 text-orange-700'
                            : activeJob?.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-sky-50 text-sky-700 border border-sky-200'
                        }`}
                      >
                        {activeJob
                          ? activeJob.progressLabel
                          : `${HOME_ALLOWED_TOOLS.length} 项安全创作工具就绪`}
                      </span>
                    </div>
                  </div>

                  <div className="relative rounded-[22px] overflow-hidden bg-gradient-to-br from-sky-50/70 to-orange-50/50 border-2 border-sky-100">
                    {activeJob?.status === 'running' ? (
                      <div className="min-h-[340px] flex flex-col items-center justify-center p-6 text-center gap-4">
                        <div className="w-60 h-3 rounded-full bg-white border border-sky-200 overflow-hidden shadow-inner">
                          <div
                            className="h-full bg-gradient-to-r from-orange-400 via-amber-400 to-sky-400 transition-all duration-300"
                            style={{ width: `${activeJob.progressPercent}%` }}
                          />
                        </div>
                        <div className="text-sm font-extrabold text-slate-800">{activeJob.progressLabel}</div>
                        <div className="text-xs font-medium text-slate-500 max-w-md">
                          闪电猫正在后台悄悄拼装互动小网页，你可以随时点击「实时打断改金色烟花」现场改主意！
                        </div>
                      </div>
                    ) : activeJob?.result?.htmlCode && previewTab === 'sandbox' ? (
                      <div className="flex flex-col">
                        <iframe
                          key={activeJob.jobRef}
                          title="KidDirector Home 安全互动作品沙箱"
                          sandbox="allow-scripts"
                          srcDoc={activeJob.result.htmlCode}
                          className="w-full h-[350px] border-0 bg-white"
                        />
                        <div className="px-4 py-3 bg-white border-t-2 border-sky-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-emerald-700 font-extrabold inline-flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                            <span>{activeJob.result.title} · 安全沙箱可点玩！</span>
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleSyncToArchive}
                              className={`btn-game px-3.5 py-1.5 rounded-xl font-bold ${
                                hasSyncedArchive ? 'btn-game-mint' : 'btn-game-orange'
                              }`}
                            >
                              {hasSyncedArchive ? '已收录进成长画册' : '收录进我的成长画册'}
                            </button>
                            {hasSyncedArchive && (
                              <a
                                href={buildPortalUrl('parent', `/p/${PROFILE_CODE}`)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-game btn-game-white px-3 py-1.5 rounded-xl font-bold text-sky-700"
                              >
                                去家长画册看 →
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-12">
                        <div className="sm:col-span-6 relative aspect-[16/10] sm:aspect-auto min-h-[260px]">
                          <img
                            src={activeJob?.result?.outputUrl || '/demo/v2.jpg'}
                            alt="醒狮新春成品"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-2.5 left-2.5 px-3 py-1 rounded-full glass-dark text-white text-[11px] font-bold">
                            {activeJob?.steeringNote ? '已打断升级：金色烟花版' : '由纸面草图演化'}
                          </span>
                        </div>
                        <div className="sm:col-span-6 p-5 flex flex-col justify-between gap-4 bg-white/85">
                          <div className="space-y-2.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-700 text-[11px] font-extrabold">
                              <Sparkles className="w-3 h-3" />
                              <span>互动小作品 · {activeJob?.result?.title || '醒狮新春猜灯谜'}</span>
                            </span>
                            <div className="text-sm font-extrabold text-slate-800 leading-snug">
                              谜面：身披大红绒毛衣，手提紫砂暖茶壶，最爱看深圳湾烟花（打一未来小帮手）
                            </div>
                            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900 leading-relaxed">
                              小导演规则：答错绝不直接报答案，而是点亮 1 条醒狮小线索！点左侧「造新春猜灯谜网页」就能立刻试玩。
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={handleSyncToArchive}
                              className={`btn-game px-3.5 py-2 rounded-xl font-bold ${
                                hasSyncedArchive ? 'btn-game-mint' : 'btn-game-orange'
                              }`}
                            >
                              {hasSyncedArchive ? '已收录进成长画册' : '收录进我的成长画册'}
                            </button>
                            <a
                              href={buildPortalUrl('parent', `/p/${PROFILE_CODE}`)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sky-600 font-bold hover:underline"
                            >
                              预览画册 →
                            </a>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-500 font-semibold flex flex-wrap items-center justify-between gap-2">
                    <span>内容由 AI 辅助生成 · 人类小导演主导创作</span>
                    <span className="text-emerald-700 font-bold">高危本地 Shell / 文件 100% 物理隔离</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 game-card p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-slate-100">
                    <div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[11px] font-extrabold">
                        <BookOpen className="w-3 h-3" />
                        <span>{feynmanBoard.topicTitle}</span>
                      </span>
                      <h3 className="text-lg font-black tracking-tight text-slate-800 mt-1">
                        你当小老师讲给闪电猫听，关键线索自动荧光标亮！
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900">
                        第 {feynmanBoard.step}/3 关
                      </span>
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'home:reset_feynman', topicId: activeTopicId })}
                        className="btn-game btn-game-white p-2 rounded-xl text-slate-600"
                        title="重置当前费曼白板"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 4 学科缤纷冒险题库切换 */}
                  <div data-rt-anchor="home.feynmanTopics" className="flex flex-wrap items-center gap-2 text-xs">
                    {(
                      [
                        { id: 'meeting', label: '数学 · 行程相遇' },
                        { id: 'chicken_rabbit', label: '数学 · 鸡兔同笼' },
                        { id: 'circuit', label: '科学 · 串联与并联' },
                        { id: 'poetry', label: '语文 · 春风又绿' },
                      ] as const
                    ).map((topic) => (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() => handleSwitchFeynmanTopic(topic.id, topic.label)}
                        className={`btn-game px-3.5 py-1.5 rounded-full font-extrabold ${
                          activeTopicId === topic.id ? 'btn-game-orange' : 'btn-game-white text-slate-700'
                        }`}
                      >
                        {topic.label}
                      </button>
                    ))}
                  </div>

                  {/* 3 关闯关步骤条 */}
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    {feynmanBoard.stepsLabel.map((t, i) => (
                      <div
                        key={t}
                        className={`p-2.5 rounded-2xl border-2 font-bold text-center transition ${
                          feynmanBoard.step > i
                            ? 'border-orange-300 bg-gradient-to-r from-orange-50 to-amber-50 text-orange-900 shadow-[0_3px_0_#fed7aa]'
                            : 'border-slate-100 bg-slate-50 text-slate-400'
                        }`}
                      >
                        {t}
                      </div>
                    ))}
                  </div>

                  {/* 4 学科跨区荧光标亮 + 动态 SVG 白板 */}
                  <FeynmanAdventureStage topicId={activeTopicId} board={feynmanBoard} />

                  {/* 先扬后抑弹跳鼓励贴纸 */}
                  <PraiseSticker
                    badge={
                      feynmanBoard.solvedByChild
                        ? '太棒啦！费曼小讲师通关！'
                        : feynmanBoard.blockedCheatCount > 0
                          ? `反偷懒守护生效（已引导 ${feynmanBoard.blockedCheatCount} 次）`
                          : '小线索提示板'
                    }
                    message={feynmanBoard.visualHint}
                  />
                </div>
              </div>
            )}

            {/* 正向兴趣记忆卡 */}
            <div className="game-card-soft p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-orange-500" />
                  <span>闪电猫记住的你的爱好（家长随时可删）</span>
                </div>
                <form onSubmit={handleAddMemory} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={28}
                    value={newMemoryInput}
                    onChange={(e) => setNewMemoryInput(e.target.value)}
                    placeholder="如：喜欢海洋恐龙"
                    className="w-40 h-8 px-3 rounded-xl bg-sky-50/70 border border-sky-200 text-xs focus:outline-none focus:bg-white focus:border-orange-400"
                  />
                  <button
                    type="submit"
                    className="btn-game btn-game-sky h-8 px-3 rounded-xl text-xs font-bold shrink-0"
                  >
                    + 添加
                  </button>
                </form>
              </div>
              <div className="flex flex-wrap gap-2">
                {memories.length > 0 ? (
                  memories.map((m, i) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border-2 border-sky-100 text-xs font-bold text-slate-700 shadow-xs"
                    >
                      <span>{m}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveMemory(i)}
                        className="text-slate-400 hover:text-rose-500 font-black"
                        title="删除该条记忆"
                      >
                        ×
                      </button>
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-400 font-medium">记忆已清空，完全零留存</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
      )}

      {/* 全场景右下角悬浮闪电猫实时语音球（营地 / 魔法台 / 费曼白板随时开聊） */}
      {!limitReached && (
        <FloatingVoiceOrb
          product="home"
          connected={rtVoice.connected}
          connecting={rtVoice.connecting}
          micMode={rtVoice.micMode}
          micActive={rtVoice.micActive}
          vadSpeaking={rtVoice.vadSpeaking}
          captureMode={rtVoice.negotiation?.effective.capture ?? 'single_turn_15s'}
          voiceDrawerOpen={voiceDrawerOpen}
          latestReply={latestVoiceReply}
          lastNotice={rtVoice.lastNotice}
          onToggleDrawer={() => setVoiceDrawerOpen((v) => !v)}
          onStartMic={rtVoice.startMic}
          onStopMic={rtVoice.stopMic}
          onBargeIn={() => rtVoice.triggerBargeIn()}
          onDismissReply={() => setLatestVoiceReply(null)}
          onDismissNotice={rtVoice.clearNotice}
        />
      )}

      <ToastBanner message={message} />
    </div>
  );
}
