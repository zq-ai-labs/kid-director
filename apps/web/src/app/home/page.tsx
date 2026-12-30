'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  Cpu,
  KeyRound,
  Lock,
  LogOut,
  Maximize2,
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
  type AgeBand,
  type FeynmanBoardState,
  type HomeChatMessage,
  type HomeCompanionMode,
  type HomeGuardrailSettings,
  type HomeJobRecord,
  type HomeServerWsEvent,
  type MakerBadgeRecord,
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
import { EyeCareBreakModal } from '@/components/EyeCareBreakModal';
import { ToastBanner, useToast } from '@/components/Toast';

const PROFILE_CODE = 'SZ-028';

function inferTopicIdFromBoard(board?: FeynmanBoardState | null): 'meeting' | 'chicken_rabbit' | 'circuit' | 'poetry' {
  const t = board?.topicTitle || '';
  if (t.includes('鸡兔')) return 'chicken_rabbit';
  if (t.includes('串联') || t.includes('并联') || t.includes('科学')) return 'circuit';
  if (t.includes('古诗') || t.includes('春风')) return 'poetry';
  return 'meeting';
}

const FEYNMAN_TOPIC_PROMPTS: Record<
  'meeting' | 'chicken_rabbit' | 'circuit' | 'poetry',
  { step1: string; step2: string }
> = {
  meeting: {
    step1: '他们俩每分钟一共靠近 60+40=100 米，总距离是 500 米！',
    step2: '500 除以 100 等于 5 分钟，原来画线段图这么清楚！',
  },
  chicken_rabbit: {
    step1: '如果 10 只小动物全都是鸡，那应该只有 20 只脚，现在多出了 28-20=8 只脚！',
    step2: '每只兔子比鸡多 2 只脚，8 除以 2 等于 4 只兔子，剩下 6 只鸡！',
  },
  circuit: {
    step1: '串联电路只有一条路，拧松一颗灯泡电流就断了；并联有两条独立支路！',
    step2: '所以想让两颗灯泡互不影响、各自独立开关，应该选并联电路！',
  },
  poetry: {
    step1: '「到」和「过」只写了风走过，而「绿」字把形容词当动词用，一眼就能看到满岸青草变绿！',
    step2: '「春风又绿江南岸」既有动态画面又有春天生机，还能衬托诗人想回家的心情！',
  },
};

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
    tag: '闪电猫实时视觉',
    text: '我看到啦！你画的红色醒狮手里提着紫砂壶，右上角还有五彩烟花。动手前先考考总导演：如果爸爸妈妈猜错了灯谜，是要直接报答案，还是给一条小线索呢？',
    matchedMemories: ['喜欢醒狮、功夫茶与深圳湾夜景'],
  },
];

const INITIAL_FEYNMAN_MESSAGES_BY_TOPIC: Record<
  'meeting' | 'chicken_rabbit' | 'circuit' | 'poetry',
  HomeChatMessage[]
> = {
  meeting: [
    {
      id: 'init_f_meeting_1',
      who: 'kid',
      time: '16:50',
      text: '这道数学应用题我看糊涂了：小明和小红相向而行，什么时候相遇呀？',
    },
    {
      id: 'init_f_meeting_2',
      who: 'ai',
      time: '16:50',
      tag: '闪电猫费曼导师 · 禁报答案',
      text: '好问题！今天换你当小老师讲给我听：先把题目里「每分钟各走多少米」和「两人一开始离多远」圈出来告诉我，咱们一起在互动白板画线段图！',
      matchedMemories: ['偏好用画线段图理解应用题'],
    },
  ],
  chicken_rabbit: [
    {
      id: 'init_f_rabbit_1',
      who: 'kid',
      time: '16:50',
      text: '笼子里鸡和兔一共 10 只、28 条腿，怎么用好玩的方法讲明白呢？',
    },
    {
      id: 'init_f_rabbit_2',
      who: 'ai',
      time: '16:50',
      tag: '闪电猫费曼导师 · 禁报答案',
      text: '欢迎小老师上台！试着用「抬脚魔法」讲给我听：如果 10 只小动物同时抬起 2 条腿，地上还剩多少条腿呢？',
    },
  ],
  circuit: [
    {
      id: 'init_f_circuit_1',
      who: 'kid',
      time: '16:50',
      text: '我想让两个小灯泡互不影响，拧松一颗另一颗还能亮，该怎么连电路呀？',
    },
    {
      id: 'init_f_circuit_2',
      who: 'ai',
      time: '16:50',
      tag: '闪电猫费曼导师 · 禁报答案',
      text: '科学小老师请开讲！先想想电流走「一条单行道」还是「两条分岔路」时，拔掉一盏灯另一盏还能继续通电呢？',
    },
  ],
  poetry: [
    {
      id: 'init_f_poetry_1',
      who: 'kid',
      time: '16:50',
      text: '王安石为什么把「春风又到江南岸」改成了「春风又绿江南岸」呀？',
    },
    {
      id: 'init_f_poetry_2',
      who: 'ai',
      time: '16:50',
      tag: '闪电猫费曼导师 · 禁报答案',
      text: '小小诗词鉴赏家请讲给我听：闭上眼睛对比「到」和「绿」，哪一个字让你脑海里立刻出现了颜色和春风吹过的动感？',
    },
  ],
};

const INITIAL_FEYNMAN_MESSAGES: HomeChatMessage[] = INITIAL_FEYNMAN_MESSAGES_BY_TOPIC.meeting;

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
  const [sandboxFullscreen, setSandboxFullscreen] = useState(false);
  const [showEyeCareBreak, setShowEyeCareBreak] = useState(false);
  const [ageBand, setAgeBand] = useState<AgeBand>('senior');
  const [makerBadges, setMakerBadges] = useState<MakerBadgeRecord[]>([]);
  const [showIncentives, setShowIncentives] = useState(true);
  const activeForegroundSecRef = useRef(0);

  // V3-4 20-20-20 非强制护眼节律：仅在前台可见活跃累计满 20 分钟（1200s）时温和弹一次远眺提醒
  useEffect(() => {
    const tick = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      activeForegroundSecRef.current += 10;
      if (activeForegroundSecRef.current >= 1200) {
        activeForegroundSecRef.current = 0;
        setShowEyeCareBreak(true);
      }
    }, 10_000);
    return () => window.clearInterval(tick);
  }, []);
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
  const [mobilePlayTab, setMobilePlayTab] = useState<'chat' | 'stage'>('chat');
  const [securityBanner, setSecurityBanner] = useState<string | null>(null);

  const [feynmanBoard, setFeynmanBoard] = useState<FeynmanBoardState>(DEFAULT_BOARD);

  const [showPinDrawer, setShowPinDrawer] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [parentToken, setParentToken] = useState<string | null>(null);

  useEffect(() => {
    if (!voiceDrawerOpen && !showPinDrawer && !sandboxFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVoiceDrawerOpen(false);
        setShowPinDrawer(false);
        setSandboxFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [voiceDrawerOpen, showPinDrawer, sandboxFullscreen]);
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
      setAgeBand(data.profile.ageBand ?? 'senior');
      setMakerBadges(data.profile.badges ?? []);
      const inferredTopic = inferTopicIdFromBoard(data.feynmanBoard);
      setFeynmanBoard(data.feynmanBoard);
      setActiveTopicId(inferredTopic);
      setFeynmanMessages(INITIAL_FEYNMAN_MESSAGES_BY_TOPIC[inferredTopic]);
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
        setActiveTopicId(inferTopicIdFromBoard(ev.board));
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
      await loadBootstrap();
      setShowPinDrawer(false);
      showToast('已达到今日护眼时长上限，孩子端已自动切入护眼休息模式');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        await loadBootstrap();
        setShowPinDrawer(false);
        showToast('已达到今日护眼时长上限，孩子端已自动切入护眼休息模式');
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
    setFeynmanMessages(INITIAL_FEYNMAN_MESSAGES_BY_TOPIC[topicId]);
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
        setFeynmanMessages(INITIAL_FEYNMAN_MESSAGES_BY_TOPIC[chosen.id]);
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
  const limitReached = Boolean(guardrails?.limitReached);
  const msgs = mode === 'create' ? createMessages : feynmanMessages;

  // 护眼锁屏或全屏试玩时锁定底层 body 滚动，并支持 Esc 快捷退出弹窗
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const locked = (limitReached && !showPinDrawer) || showPinDrawer || sandboxFullscreen;
    const prev = document.body.style.overflow;
    if (locked) document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [limitReached, showPinDrawer, sandboxFullscreen]);

  useEffect(() => {
    if (!showPinDrawer && !sandboxFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowPinDrawer(false);
        setSandboxFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPinDrawer, sandboxFullscreen]);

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
          : '先别急着要答案，把你的想法说给闪电猫听，我帮你画在互动白板上～'
        : '创意魔法台已就绪！点右下角「问闪电猫」或直接发一句话，一起造一个可玩的小网页吧！';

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
    homeScene === 'lobby'
      ? [
          { label: '帮我挑今天玩什么？', text: '帮我推荐一个今天适合玩的居家创意或讲题挑战' },
          { label: '进创意魔法台', text: '带我去创意魔法台做一个新春猜灯谜小网页' },
          { label: '去费曼小老师白板', text: '切到费曼讲题模式' },
        ]
      : mode === 'create'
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
                  <div className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5 truncate">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        wsStatus.connected ? 'bg-emerald-500' : 'bg-amber-400 animate-pulse'
                      }`}
                    />
                    <span className="truncate">
                      档案 {PROFILE_CODE}
                      <span className="hidden sm:inline"> · 零落盘护眼伴学</span>
                    </span>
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
                className={`px-3 sm:px-4 py-1 rounded-full text-xs sm:text-sm font-black border whitespace-nowrap truncate ${
                  mode === 'create'
                    ? 'bg-orange-50 border-orange-200 text-orange-700'
                    : 'bg-sky-50 border-sky-200 text-sky-800'
                }`}
              >
                <span className="sm:hidden">{mode === 'create' ? '创意魔法台' : '费曼小老师'}</span>
                <span className="hidden sm:inline">
                  {mode === 'create' ? '创意魔法台 · 实时共创' : '费曼小老师 · 绝不直接报答案'}
                </span>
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
        <div className="fixed inset-0 z-40 game-world-home/95 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center">
          <div className="game-card max-w-md w-full p-7 sm:p-8 space-y-5 bg-gradient-to-b from-amber-50/90 via-white to-sky-50/85">
            <div className="w-24 h-24 mx-auto rounded-[28px] overflow-hidden border-[3px] border-white shadow-[0_14px_28px_rgba(30,58,108,0.16)] bg-sky-50 anim-float-slow">
              <img
                src="/mascots/director-listening.jpg"
                alt="闪电猫陪你远眺护眼"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-black">
                <ShieldCheck className="w-3.5 h-3.5 text-orange-500" />
                护眼休息时间到啦
              </span>
              <h2 className="text-2xl font-black tracking-tight text-slate-800">
                和闪电猫一起远眺休息 10 分钟吧！
              </h2>
              <p className="text-sm font-medium text-slate-600 leading-relaxed">
                {guardrails?.limitReason === 'cost_exceeded'
                  ? `今日 AI 创作额度已达家长设定的 ¥${capYuan} 安全封顶，系统已自动为你暂停保护。`
                  : `今天已经专注探索 ${usedMin} / ${limitMin} 分钟啦！看看窗外绿树让眼睛充充电，你的作品和思路都已安全保存。`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPinDrawer(true)}
              className="btn-game btn-game-orange w-full h-12 rounded-2xl text-sm font-black inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>请家长输入 PIN 延长今日时长</span>
            </button>
          </div>
        </div>
      )}

      {showPinDrawer && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowPinDrawer(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg game-card p-6 space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-black text-orange-600">
                  家长安心护航 · 守护孩子安全探索
                </div>
                <h3 className="text-lg font-black tracking-tight text-slate-800 mt-0.5">
                  3 道安全守护锁 + 每日护眼控制
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPinDrawer(false)}
                aria-label="关闭家长护栏弹窗"
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3.5 rounded-2xl bg-sky-50/70 border-2 border-sky-100 flex items-center justify-between gap-3">
                <div>
                  <div className="font-extrabold text-slate-800">思路启发模式 · 绝不直接报答案</div>
                  <div className="text-slate-500 mt-0.5 font-medium">遇到难题只给线索、引导孩子自己讲出思路，杜绝抄答案</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 font-black shrink-0">
                  强制开启
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-sky-50/70 border-2 border-sky-100 flex items-center justify-between gap-3">
                <div>
                  <div className="font-extrabold text-slate-800">安全创作工具锁 · 杜绝越权操作</div>
                  <div className="text-slate-500 mt-0.5 font-medium">仅开放画画、做小网页、白板讲题、存画册 4 项安全小工具</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 font-black shrink-0">
                  已锁护
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-sky-50/70 border-2 border-sky-100 flex items-center justify-between gap-3">
                <div>
                  <div className="font-extrabold text-slate-800">隐私零留存 · 镜头仅实时识别草图</div>
                  <div className="text-slate-500 mt-0.5 font-medium">不保存家庭照片视频、自动拒拍人脸，零真名安全守护</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 font-black shrink-0">
                  生效中
                </span>
              </div>
            </div>

            {!parentToken ? (
              <form
                onSubmit={handleVerifyPin}
                className="p-4 rounded-2xl bg-gradient-to-br from-amber-50/85 to-orange-50/70 border-2 border-amber-200 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-orange-500" />
                    输入家长 4–6 位 PIN 码调整护眼时长
                  </span>
                  <span className="text-[11px] font-bold text-amber-800">演示默认 PIN：1234</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="输入 4–6 位家长 PIN"
                    className="flex-1 h-11 px-3.5 rounded-2xl bg-white border-2 border-amber-200 text-sm font-mono tracking-widest focus:outline-none focus:border-orange-400"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="btn-game btn-game-orange h-11 px-5 rounded-2xl text-xs font-black inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>验证解锁</span>
                  </button>
                </div>
                {pinError && <div className="text-xs text-rose-600 font-bold">{pinError}</div>}
              </form>
            ) : (
              <div className="p-4 rounded-2xl bg-emerald-50/70 border-2 border-emerald-200 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black text-emerald-800 flex items-center gap-1.5">
                    <Unlock className="w-3.5 h-3.5" />
                    家长已解锁 · 修改实时同步孩子端
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-emerald-200 font-mono font-bold text-slate-700">
                    今日 {usedMin}/{limitMin}m · ¥{usedYuan}/¥{capYuan}
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="text-slate-600 font-extrabold">每日护眼伴学时长上限</div>
                  <div className="flex flex-wrap gap-2">
                    {[15, 30, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleUpdateLimit({ dailyLimitMinutes: m })}
                        className={`btn-game px-3.5 py-1.5 rounded-xl font-extrabold ${
                          limitMin === m ? 'btn-game-orange' : 'btn-game-white text-slate-700'
                        }`}
                      >
                        {m} 分钟/天
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-slate-600 font-extrabold">每日 AI 消费安全封顶</div>
                  <div className="flex flex-wrap gap-2">
                    {[200, 500, 1000].map((cents) => (
                      <button
                        key={cents}
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleUpdateLimit({ dailyCostCapCents: cents })}
                        className={`btn-game px-3.5 py-1.5 rounded-xl font-extrabold ${
                          (guardrails?.dailyCostCapCents ?? 500) === cents
                            ? 'btn-game-sky'
                            : 'btn-game-white text-slate-700'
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
                    className="flex-1 h-9 px-3 rounded-xl bg-white border-2 border-emerald-200 text-xs font-mono focus:outline-none focus:border-orange-400"
                  />
                  <button
                    type="button"
                    disabled={busyAction || !/^\d{4,6}$/.test(newPinInput.trim())}
                    onClick={() => handleUpdateLimit({ newPin: newPinInput.trim() })}
                    className="btn-game btn-game-white h-9 px-3.5 rounded-xl disabled:opacity-45 font-bold"
                  >
                    更新 PIN
                  </button>
                </div>

                <div className="pt-2.5 border-t border-emerald-200 space-y-2">
                  <div className="text-[11px] font-extrabold text-slate-500">家长自检与清理工具</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPinDrawer(false);
                        setHomeScene('play');
                        handleTestDangerousShellBlock();
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-700 font-bold hover:bg-rose-50"
                    >
                      体验高危越权拦截
                    </button>
                    <button
                      type="button"
                      onClick={handleSimulateQuotaExhaust}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-100/80 text-amber-900 font-bold hover:bg-amber-200/70"
                    >
                      体验护眼熔断锁屏
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleClearCacheAndMemory}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-rose-600 font-bold hover:border-rose-300"
                    >
                      清空兴趣记忆
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 按需从右下角展开的完整实时语音控制台（深色遮罩隔绝底层干扰 + 内嵌单一关闭钮） */}
      {voiceDrawerOpen && (
        <>
          <div
            className="fixed inset-0 z-30 bg-slate-900/35 backdrop-blur-[2px]"
            onClick={() => setVoiceDrawerOpen(false)}
          />
          <div className="fixed bottom-4 right-3 left-3 sm:left-auto sm:bottom-5 sm:right-5 sm:w-[460px] z-40">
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
              aiSpeaking={rtVoice.aiSpeaking}
              thinking={rtVoice.thinking}
              rmsLevel={rtVoice.rmsLevel}
              timeline={rtVoice.timeline}
              jobs={rtVoice.jobs}
              lastNotice={rtVoice.lastNotice}
              quickChips={homeQuickChips}
              showCaptureC1={homeScene === 'play'}
              onClose={() => setVoiceDrawerOpen(false)}
              onClearNotice={rtVoice.clearNotice}
                onPatchProfile={rtVoice.patchProfile}
                onResumeControl={rtVoice.resumeControl}
                onStartMic={rtVoice.startMic}
                onStopMic={rtVoice.stopMic}
                onCancelMic={rtVoice.cancelMic}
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
                    `纸面草图已安全采录（清晰度 ${Math.round(resp.qualityScore * 100)}%，已通过人脸拒拍保护）`
                  );
                  setVoiceDrawerOpen(false);
                  showToast('纸面草图已安全采录！');
                }}
              />
          </div>
        </>
      )}
      <GuideOverlay highlight={rtVoice.activeGuide} onDismiss={rtVoice.clearGuide} />

      {homeScene === 'lobby' ? (
        <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 pb-28 space-y-6">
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

          {/* 双大场景岛屿入口（绘本光感氛围渐变 + 视觉封面，第一眼高辨识） */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="game-card p-5 sm:p-6 bg-gradient-to-br from-orange-50/90 via-white to-amber-50/75 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="relative h-32 rounded-2xl overflow-hidden border-2 border-white shadow-sm">
                  <img
                    src="/demo/v2.jpg"
                    alt="创意魔法台作品预览"
                    className="w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-orange-950/60 via-transparent to-transparent" />
                  <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/92 text-orange-700 text-xs font-black shadow-xs">
                    <Sparkles className="w-3.5 h-3.5" />
                    场景一 · 创意魔法台
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-black text-slate-800 text-balance">
                  语音造互动小网页 & 随时打断改特效
                </h2>
                <p className="text-sm font-medium text-slate-600 leading-relaxed">
                  举起纸面草图给闪电猫看，一句话生成可玩的猜灯谜或科普小网页，中途随时开口让它换背景特效！
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  switchMode('create');
                  setHomeScene('play');
                }}
                className="btn-game btn-game-orange w-full h-12 rounded-2xl text-base font-black inline-flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                <span>进入创意魔法台</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>

            <div className="game-card p-5 sm:p-6 bg-gradient-to-br from-sky-50/90 via-white to-indigo-50/75 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="relative h-32 rounded-2xl overflow-hidden border-2 border-white shadow-sm">
                  <img
                    src="/demo/home-cam.jpg"
                    alt="费曼小老师互动白板预览"
                    className="w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-sky-950/60 via-transparent to-transparent" />
                  <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/92 text-sky-700 text-xs font-black shadow-xs">
                    <BookOpen className="w-3.5 h-3.5" />
                    场景二 · 费曼小老师白板
                  </span>
                </div>
                <h2 className="text-xl font-black text-slate-800">4 学科互动白板 · 讲给 AI 听绝不报答案</h2>
                <p className="text-sm font-medium text-slate-600 leading-relaxed">
                  行程相遇、鸡兔同笼、串联并联、古诗炼字 4 大动态画板！你当小老师给闪电猫讲思路，偷懒问答案会被温柔拦住。
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  switchMode('feynman');
                  setHomeScene('play');
                }}
                className="btn-game btn-game-sky w-full h-12 rounded-2xl text-base font-black inline-flex items-center justify-center gap-2"
              >
                <BookOpen className="w-4 h-4" />
                <span>进入费曼小老师白板</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
          </section>

          {/* V3-5 两档轻分龄偏好 + 可隐藏克制创客实绩印章（零货币、零换装、零榜单） */}
          <section className="game-card p-3.5 sm:p-4 bg-white/95 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-extrabold text-slate-700 whitespace-nowrap">引导节奏：</span>
              <div className="inline-flex p-0.5 rounded-full bg-slate-100 border border-slate-200">
                {(
                  [
                    { id: 'senior', label: '8–12岁 标准' },
                    { id: 'junior', label: '6–7岁 低龄启蒙' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={async () => {
                      setAgeBand(opt.id);
                      try {
                        await api.updateProfileAgeBand(PROFILE_CODE, opt.id);
                        showToast(
                          opt.id === 'junior'
                            ? '已切为低龄启蒙模式：更大引导字号与伴读提示，跨教室同步！'
                            : '已切为标准挑战模式！'
                        );
                      } catch {
                        // ignore
                      }
                    }}
                    className={`px-3 py-1 rounded-full font-extrabold transition whitespace-nowrap ${
                      ageBand === opt.id
                        ? 'bg-gradient-to-b from-orange-400 to-orange-500 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {ageBand === 'junior' && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800">
                  已放大引导字号 · 支持随时点读
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {showIncentives && makerBadges.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {makerBadges.slice(0, 3).map((b) => (
                    <span
                      key={b.id}
                      title={`${b.subtitle}（${b.evidenceNote}）`}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-extrabold text-emerald-800"
                    >
                      <Sparkles className="w-3 h-3 text-emerald-600" />
                      <span>{b.title}</span>
                    </span>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowIncentives((v) => !v)}
                className="text-[11px] font-bold text-slate-400 hover:text-slate-600 underline-offset-2 hover:underline whitespace-nowrap"
              >
                {showIncentives ? '隐藏微挑战与印章' : '显示微挑战与印章'}
              </button>
            </div>
          </section>

          {/* 3 分钟直达趣学微挑战（可随时隐藏，不影响核心创作） */}
          {showIncentives && (
            <FloatingQuestBar
              quests={currentQuests}
              onRefresh={() => setQuestBatch((v) => v + 1)}
            />
          )}

          {/* 远方的神秘冒险岛：即将解锁的居家生态模块 */}
          <FeatureWorldHub preset="home" />
        </main>
      ) : (
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-3 sm:py-3.5 pb-36 sm:pb-28 space-y-3 sm:space-y-4">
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

        {/* 移动端双态一键切换条（手机端直观在「伴学对话」与「互动白板 / 作品舞台」间切换，告别找不到右栏白板） */}
        <div className="lg:hidden flex items-center gap-2 p-1 rounded-2xl bg-white/90 border-2 border-sky-100 shadow-xs">
          <button
            type="button"
            onClick={() => setMobilePlayTab('chat')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 transition ${
              mobilePlayTab === 'chat'
                ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-xs'
                : 'text-slate-600'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>闪电猫对话</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePlayTab('stage')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 transition ${
              mobilePlayTab === 'stage'
                ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-xs'
                : 'text-slate-600'
            }`}
          >
            {mode === 'create' ? <Cpu className="w-3.5 h-3.5" /> : <BookOpen className="w-3.5 h-3.5" />}
            <span>{mode === 'create' ? '魔法作品台' : `费曼互动白板 (${feynmanBoard.step}/3)`}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] xl:grid-cols-12 gap-4 xl:gap-5 items-start">
          {/* 左栏：3D 闪电猫动态伴学舞台 / 书桌草图镜头 + 单一清爽对话舱 */}
          <div
            className={`xl:col-span-5 game-card p-3.5 sm:p-5 flex flex-col justify-between gap-3 sm:gap-3.5 ${
              mobilePlayTab === 'stage' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="space-y-2.5 sm:space-y-3.5">
              {/* 顶部小切换：3D 伴学小伙伴 ↔ 书桌草图镜头 */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex p-1 rounded-2xl bg-sky-50 border border-sky-200/80 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setLeftVisualTab('mascot')}
                    className={`px-2.5 sm:px-3 py-1 rounded-xl transition whitespace-nowrap ${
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
                    className={`px-2.5 sm:px-3 py-1 rounded-xl transition whitespace-nowrap ${
                      leftVisualTab === 'camera'
                        ? 'bg-white text-orange-700 shadow-xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    书桌识草图镜头
                  </button>
                </div>
                <span className="text-[11px] font-bold text-emerald-600 whitespace-nowrap shrink-0">
                  {wsStatus.upstreamConnected ? '双脑在线' : '伴学就绪'}
                </span>
              </div>

              {leftVisualTab === 'mascot' ? (
                <>
                  <div className="sm:hidden">
                    <MascotStage compact mood={mascotMood} speech={mascotSpeech} />
                  </div>
                  <div className="hidden sm:block">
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
                  </div>
                </>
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

              {/* 清爽气泡对话流（提升至 14px 护眼字号） */}
              <div ref={chatListRef} className="space-y-2.5 max-h-[250px] overflow-y-auto pr-1">
                {msgs.map((m) => (
                  <div key={m.id} className={`flex flex-col ${m.who === 'kid' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[92%] rounded-[20px] px-4 py-2.5 text-sm leading-relaxed font-medium ${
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
                        <div className="mt-1.5 pt-1.5 border-t border-sky-200/70 text-xs text-sky-700 font-semibold">
                          记住你的喜好：{m.matchedMemories.join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 单一清晰底部多模态输入舱（按当前费曼学科自动匹配提示语，清除工程测试按钮） */}
            <div className="pt-3 border-t-2 border-slate-100 space-y-2.5">
              {mode === 'create' ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDispatchSandboxTool}
                    className="btn-game btn-game-orange py-2.5 px-3 rounded-2xl text-xs sm:text-sm font-extrabold"
                  >
                    造新春猜灯谜网页
                  </button>
                  <button
                    type="button"
                    onClick={handleInterruptSteer}
                    className="btn-game btn-game-violet py-2.5 px-3 rounded-2xl text-xs sm:text-sm font-extrabold"
                  >
                    实时打断改金色烟花
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const topicPrompts = FEYNMAN_TOPIC_PROMPTS[activeTopicId] ?? FEYNMAN_TOPIC_PROMPTS.meeting;
                    void handleSendUtterance(feynmanBoard.step === 1 ? topicPrompts.step1 : topicPrompts.step2);
                  }}
                  className="btn-game btn-game-mint w-full py-2.5 px-4 rounded-2xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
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
                      ? '对闪电猫输入新创意...'
                      : '输入你的解题思路...'
                  }
                  className="flex-1 h-11 px-4 rounded-2xl bg-sky-50/70 border-2 border-sky-200/80 text-sm font-medium focus:outline-none focus:bg-white focus:border-orange-400 transition"
                />
                <button
                  type="submit"
                  className="btn-game btn-game-ink h-11 px-4 rounded-2xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>发送</span>
                </button>
              </form>
            </div>
          </div>

          {/* 右栏：游戏化魔法创作沙箱 / 跨区荧光费曼互动写字台 */}
          <div
            className={`xl:col-span-7 flex flex-col gap-3.5 min-w-0 ${
              mobilePlayTab === 'chat' ? 'hidden lg:flex' : 'flex'
            }`}
          >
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
                        <div className="text-[11px] text-slate-500 font-medium">闪电猫陪你聊，魔法工坊在后台安全变作品</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {activeJob?.result?.htmlCode && (
                        <>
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
                          <button
                            type="button"
                            onClick={() => setSandboxFullscreen(true)}
                            className="btn-game btn-game-sky px-3 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1"
                            title="全屏畅玩你生成的小网页"
                          >
                            <Maximize2 className="w-3 h-3" />
                            <span>全屏畅玩</span>
                          </button>
                        </>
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
                            {hasSyncedArchive ? (
                              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-extrabold">
                                <Check className="w-3.5 h-3.5" />
                                <span>已收录进成长画册</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={handleSyncToArchive}
                                className="btn-game btn-game-orange px-3.5 py-1.5 rounded-xl font-bold"
                              >
                                收录进我的成长画册
                              </button>
                            )}
                            {hasSyncedArchive && (
                              <a
                                href={buildPortalUrl('parent', `/p/${PROFILE_CODE}`)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-game btn-game-mint px-3.5 py-1.5 rounded-xl font-extrabold"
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
                            {hasSyncedArchive ? (
                              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-extrabold">
                                <Check className="w-3.5 h-3.5" />
                                <span>已收录进成长画册</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={handleSyncToArchive}
                                className="btn-game btn-game-orange px-3.5 py-2 rounded-xl font-bold"
                              >
                                收录进我的成长画册
                              </button>
                            )}
                            <a
                              href={buildPortalUrl('parent', `/p/${PROFILE_CODE}`)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={
                                hasSyncedArchive
                                  ? 'btn-game btn-game-mint px-3.5 py-2 rounded-xl font-extrabold'
                                  : 'text-sky-600 font-bold hover:underline'
                              }
                            >
                              预览画册 →
                            </a>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-slate-500 font-semibold flex flex-wrap items-center justify-between gap-2">
                    <span>内容由 AI 辅助生成 · 人类小导演主导创作</span>
                    <span className="text-emerald-700 font-bold">安全沙箱隔离运行 · 隐私零留存</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 game-card p-4 sm:p-5 flex flex-col justify-between gap-3.5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b-2 border-slate-100">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[11px] font-extrabold">
                        <BookOpen className="w-3 h-3 shrink-0" />
                        <span className="truncate">{feynmanBoard.topicTitle}</span>
                      </span>
                      <h3 className="text-base xl:text-lg font-black tracking-tight text-slate-800 mt-1 text-balance">
                        讲给闪电猫听，关键线索自动荧光标亮！
                      </h3>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs font-black px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 whitespace-nowrap shrink-0">
                        第 {feynmanBoard.step}/3 关
                      </span>
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'home:reset_feynman', topicId: activeTopicId })}
                        className="btn-game btn-game-white p-2 rounded-xl text-slate-600 shrink-0"
                        title="重置当前费曼白板"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 4 学科缤纷冒险题库切换（1024px 单行横滑不占双行） */}
                  <div
                    data-rt-anchor="home.feynmanTopics"
                    className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 text-xs"
                  >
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
                        className={`btn-game px-3 py-1.5 rounded-full font-extrabold whitespace-nowrap shrink-0 ${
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

                  {/* 4 学科跨区荧光标亮 + 动态 SVG 白板 + V3-3 轻矢量板书高亮层 */}
                  <FeynmanAdventureStage
                    topicId={activeTopicId}
                    board={feynmanBoard}
                    extraCues={rtVoice.latestBoardCues}
                    cuesDisabled={limitReached}
                  />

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
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-orange-500 shrink-0" />
                  <span>闪电猫记住的你的爱好（家长随时可删）</span>
                </div>
                <form onSubmit={handleAddMemory} className="flex items-center gap-1.5 w-full sm:w-auto">
                  <input
                    type="text"
                    maxLength={28}
                    value={newMemoryInput}
                    onChange={(e) => setNewMemoryInput(e.target.value)}
                    placeholder="如：喜欢海洋恐龙"
                    className="flex-1 sm:flex-none sm:w-40 h-8 px-3 rounded-xl bg-sky-50/70 border border-sky-200 text-xs focus:outline-none focus:bg-white focus:border-orange-400"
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
          aiSpeaking={rtVoice.aiSpeaking}
          thinking={rtVoice.thinking}
          rmsLevel={rtVoice.rmsLevel}
          captureMode={rtVoice.negotiation?.effective.capture ?? 'single_turn_15s'}
          voiceDrawerOpen={voiceDrawerOpen}
          latestReply={latestVoiceReply}
          lastNotice={rtVoice.lastNotice}
          onToggleDrawer={() => setVoiceDrawerOpen((v) => !v)}
          onStartMic={rtVoice.startMic}
          onStopMic={rtVoice.stopMic}
          onCancelMic={rtVoice.cancelMic}
          onBargeIn={() => rtVoice.triggerBargeIn()}
          onDismissReply={() => setLatestVoiceReply(null)}
          onDismissNotice={rtVoice.clearNotice}
        />
      )}

      {/* 互动小网页全屏畅玩安全沙箱浮层（z-[60] 确保高于 ToastBanner） */}
      {sandboxFullscreen && activeJob?.result?.htmlCode && (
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
                  {activeJob.result.title} · 全屏畅玩模式
                </span>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-semibold text-slate-500 shrink-0">
                  内容由 AI 生成 · 人类导演把关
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
              title="KidDirector Home 全屏安全畅玩沙箱"
              sandbox="allow-scripts"
              srcDoc={activeJob.result.htmlCode}
              className="flex-1 w-full border-0 bg-white"
            />
          </div>
        </div>
      )}

      <ToastBanner message={message} />
      {/* V3-4 20-20-20 非强制护眼远眺提醒卡 */}
      <EyeCareBreakModal
        open={showEyeCareBreak}
        onComplete={() => {
          setShowEyeCareBreak(false);
          activeForegroundSecRef.current = 0;
          showToast('护眼远眺完成啦！眼睛亮晶晶，继续创作吧！');
        }}
        onSnooze={() => {
          setShowEyeCareBreak(false);
          activeForegroundSecRef.current = 600; // 10 分钟后再温和提醒
        }}
      />
    </div>
  );
}
