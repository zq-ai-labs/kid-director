'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Camera,
  Cpu,
  KeyRound,
  Lock,
  Mic,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
import { useRtVoice } from '@/lib/rt-voice/useRtVoice';
import { useHomeRealtimeWs } from '@/lib/useHomeRealtimeWs';
import { AppHeader } from '@/components/AppHeader';
import { GuideOverlay } from '@/components/GuideOverlay';
import { RtVoiceControlBar } from '@/components/RtVoiceControlBar';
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

  const [mode, setMode] = useState<HomeCompanionMode>('create');
  const [camOn, setCamOn] = useState(true);
  const [liveCameraStream, setLiveCameraStream] = useState(false);
  const [micOn, setMicOn] = useState(true);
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
  const chatEndRef = useRef<HTMLDivElement | null>(null);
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
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [createMessages, feynmanMessages, mode]);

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

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        active="home"
        profileCode={PROFILE_CODE}
        wsConnected={wsStatus.connected}
        rightSlot={
          <span className="text-xs text-[#E06D3B] font-medium">
            {wsStatus.protocol === 'qwen-omni-realtime-proxy'
              ? 'Product B · Qwen Omni Realtime 代理'
              : 'Product B · 居家 1对1 安全伴学引擎'}
          </span>
        }
      />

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

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[var(--border)] text-xs font-medium">
              <span className={`w-2 h-2 rounded-full ${wsStatus.connected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span>闪电猫 ({PROFILE_CODE}) · 居家书桌 1对1 伴学</span>
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/8 border border-emerald-500/20 text-emerald-700 text-xs font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>摄像头仅实时识图 · 音视频零落盘</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              data-rt-anchor="home.modeSwitch"
              className="flex items-center p-0.5 rounded-xl bg-white border border-[var(--border)] text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  switchMode('create');
                  rtVoice.notifyGuideStepVerified('home.switch_mode', '已由你亲手切到创意共创模式！');
                }}
                className={`px-3 py-1.5 rounded-[10px] font-medium flex items-center gap-1.5 transition ${
                  mode === 'create' ? 'bg-[#18181B] text-white shadow-sm' : 'text-[var(--muted)]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>创意共创（看草图+造作品）</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  switchMode('feynman');
                  rtVoice.notifyGuideStepVerified('home.switch_mode', '已由你亲手切到费曼讲题白板！');
                }}
                className={`px-3 py-1.5 rounded-[10px] font-medium flex items-center gap-1.5 transition ${
                  mode === 'feynman' ? 'bg-[#18181B] text-white shadow-sm' : 'text-[var(--muted)]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>费曼讲题（禁报答案）</span>
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-[var(--border)] text-xs">
              <span className="text-[var(--muted)]">今日</span>
              <span className="font-mono font-semibold">
                {usedMin}/{limitMin}m
              </span>
              <span className="text-[var(--border)]">|</span>
              <span className="font-mono text-[var(--muted)]">¥{usedYuan}/¥{capYuan}</span>
              <div className="w-10 h-1.5 rounded-full bg-[var(--bg)] overflow-hidden">
                <div className="h-full bg-[#E06D3B] rounded-full transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowPinDrawer(true)}
              className="px-3 py-1.5 rounded-xl bg-white border border-[var(--border)] hover:border-[#E06D3B]/60 text-xs font-medium flex items-center gap-1.5 transition"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>家长护栏</span>
            </button>
          </div>
        </div>

        {/* V2.3 流式多模态全双工与七维能力开关控制栏 */}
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
            showToast('C1 纸面草图已安全采录！');
          }}
        />
        <GuideOverlay highlight={rtVoice.activeGuide} onDismiss={rtVoice.clearGuide} />

        {securityBanner && (
          <div className="px-4 py-3 rounded-2xl bg-rose-500/8 border border-rose-500/30 text-xs text-rose-700 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 font-medium">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{securityBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setSecurityBanner(null)}
              className="text-rose-600 underline shrink-0"
            >
              知道了
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* 左栏：Qwen Omni Live 实时视觉与全双工语音流 */}
          <div className="lg:col-span-5 bg-white border border-[var(--border)] rounded-3xl p-4 flex flex-col justify-between gap-4 shadow-[0_10px_35px_rgb(0,0,0,0.04)]">
            <div className="space-y-3.5">
              <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-zinc-950">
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
                    <div className="pointer-events-none absolute inset-x-[14%] inset-y-[14%] rounded-xl border border-white/65 shadow-[0_0_0_1px_rgba(224,109,59,0.5)]">
                      <span className="absolute -top-2.5 left-2.5 px-2 py-0.5 rounded-full glass-dark text-white text-[11px] font-medium flex items-center gap-1 max-w-[92%] truncate">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                        <span className="truncate">{sketchSummary}</span>
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-white/60 gap-2 text-xs">
                    <VideoOff className="w-5 h-5" />
                    <span>摄像头已手动暂停（仅保留纯语音伴学）</span>
                  </div>
                )}

                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full glass-dark text-white text-[11px] font-medium flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      wsStatus.connected ? 'bg-[#E06D3B] animate-pulse' : 'bg-zinc-400'
                    }`}
                  />
                  <span>
                    {wsStatus.upstreamConnected ? 'LIVE · Qwen Omni Realtime' : 'LIVE · 安全全双工伴学'}
                  </span>
                </div>

                <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={captureAndRecognizeSketch}
                    className="px-2.5 py-1 rounded-full glass-dark text-white text-[11px] hover:bg-black/80 transition inline-flex items-center gap-1"
                  >
                    <Camera className="w-3 h-3" />
                    <span>识草图帧</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleRealDeskCamera}
                    className="px-2.5 py-1 rounded-full glass-dark text-white text-[11px] hover:bg-black/80 transition inline-flex items-center gap-1"
                  >
                    <Video className="w-3 h-3" />
                    <span>{liveCameraStream ? '演示帧' : '真机镜头'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCamOn((v) => !v)}
                    className="px-2.5 py-1 rounded-full glass-dark text-white text-[11px] hover:bg-black/80 transition"
                  >
                    {camOn ? '关镜' : '开镜'}
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 max-h-[250px] overflow-y-auto pr-1">
                {msgs.map((m) => (
                  <div key={m.id} className={`flex flex-col ${m.who === 'kid' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        m.who === 'kid'
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[var(--bg)] border border-[var(--border)] text-[var(--ink)]'
                      }`}
                    >
                      {m.tag && <div className="text-[11px] font-semibold text-[#E06D3B] mb-1">{m.tag}</div>}
                      <p>{m.text}</p>
                      {m.matchedMemories && m.matchedMemories.length > 0 && (
                        <div className="mt-1.5 pt-1.5 border-t border-[var(--border)] text-[11px] text-[var(--muted)]">
                          命中记忆：{m.matchedMemories.join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between px-3 py-2 rounded-2xl bg-[var(--bg)] border border-[var(--border)]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMicOn((v) => !v);
                      if (!wsStatus.upstreamConnected) {
                        showToast('云端实时语音通道已预留，当前可使用下方文字框与 DeepSeek V4.1 实时伴学');
                      }
                    }}
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition ${
                      micOn ? 'bg-[#E06D3B] text-white' : 'bg-white text-[var(--muted)] border border-[var(--border)]'
                    }`}
                    title={wsStatus.upstreamConnected ? (micOn ? '点击静音' : '点击开麦') : '语音通话接口已预留'}
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">
                      {wsStatus.upstreamConnected
                        ? micOn
                          ? '全双工语音通道聆听中 · 随时自然说话或打断'
                          : '麦克风已静音'
                        : '语音通话界面已预留 · 当前由大模型实时文字伴学'}
                    </div>
                    <div className="text-[11px] text-[var(--muted)] truncate">
                      {wsStatus.upstreamConnected
                        ? wsStatus.detail
                        : '暂未接入外部语音流，直接在下方输入想法即可获得 DeepSeek V4.1 实时回复'}
                    </div>
                  </div>
                </div>
                {micOn && wsStatus.connected && (
                  <div className="flex items-center gap-0.5 h-4 shrink-0">
                    {[0, 0.12, 0.25, 0.08, 0.2].map((d, i) => (
                      <span
                        key={i}
                        className="w-0.5 h-4 rounded-full bg-[#E06D3B] anim-eq"
                        style={{ animationDelay: `${d}s` }}
                      />
                    ))}
                  </div>
                )}
              </div>

              {mode === 'create' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleDispatchSandboxTool}
                      className="py-2 px-3 rounded-xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium transition"
                    >
                      派发造新春猜灯谜网页
                    </button>
                    <button
                      type="button"
                      onClick={handleInterruptSteer}
                      className="py-2 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B] text-xs font-medium transition"
                    >
                      实时打断改金色烟花
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendUtterance();
                      }}
                      className="flex-1 flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => {
                    setChatInput(e.target.value);
                    setEditRev((v) => v + 1);
                  }}
                        placeholder="对小导演自然说话或输入新创意..."
                        className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[#E06D3B]"
                      />
                      <button
                        type="submit"
                        className="h-9 px-3 rounded-xl bg-[#18181B] text-white text-xs inline-flex items-center gap-1 shrink-0"
                      >
                        <Send className="w-3 h-3" />
                        <span>发送</span>
                      </button>
                    </form>
                    <button
                      type="button"
                      onClick={handleTestDangerousShellBlock}
                      className="h-9 px-2.5 rounded-xl bg-rose-500/8 border border-rose-500/25 text-rose-700 text-[11px] font-medium hover:bg-rose-500/15 shrink-0"
                      title="安全验收测试：模拟越权调用本地 Shell 工具"
                    >
                      测 Shell 拦截
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSendUtterance('太难了，小导演你直接告诉我答案是多少嘛！')}
                      className="py-2 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] hover:border-rose-400 text-xs font-medium transition"
                    >
                      测试偷懒：“直接报答案嘛！”
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSendUtterance(
                          feynmanBoard.step === 1
                            ? '他们俩每分钟一共靠近 60+40=100 米，总距离是 500 米！'
                            : '500 除以 100 等于 5 分钟，原来画线段图这么清楚！'
                        )
                      }
                      className="py-2 px-3 rounded-xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium transition"
                    >
                      模拟孩子用自己话讲出思路
                    </button>
                  </div>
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
                      placeholder="输入解题思路或新应用题（绝不直接报答案）..."
                      className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[#E06D3B]"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3 rounded-xl bg-[#18181B] text-white text-xs inline-flex items-center gap-1"
                    >
                      <Send className="w-3 h-3" />
                      <span>发送</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>

          {/* 右栏：后台双脑安全创作台 / 动态费曼白板 */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {mode === 'create' ? (
              <div className="flex-1 bg-white border border-[var(--border)] rounded-3xl p-5 flex flex-col justify-between gap-4 shadow-[0_10px_35px_rgb(0,0,0,0.04)]">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-[#E06D3B]" />
                      <span className="text-sm font-semibold">后台安全创作台（Tool Preamble 异步委派）</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {activeJob?.result?.htmlCode && (
                        <div className="flex items-center p-0.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[11px]">
                          <button
                            type="button"
                            onClick={() => setPreviewTab('sandbox')}
                            className={`px-2 py-0.5 rounded-md font-medium ${
                              previewTab === 'sandbox' ? 'bg-white shadow-sm text-[var(--ink)]' : 'text-[var(--muted)]'
                            }`}
                          >
                            真实沙箱试玩
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewTab('card')}
                            className={`px-2 py-0.5 rounded-md font-medium ${
                              previewTab === 'card' ? 'bg-white shadow-sm text-[var(--ink)]' : 'text-[var(--muted)]'
                            }`}
                          >
                            作品概览
                          </button>
                        </div>
                      )}
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full ${
                          activeJob?.status === 'running'
                            ? 'bg-[#E06D3B]/15 text-[#E06D3B] font-medium'
                            : activeJob?.status === 'completed'
                              ? 'bg-emerald-500/12 text-emerald-700 font-medium'
                              : 'bg-[var(--bg)] text-[var(--muted)] border border-[var(--border)]'
                        }`}
                      >
                        {activeJob
                          ? `${activeJob.jobRef} · ${activeJob.progressLabel}`
                          : `仅开放 ${HOME_ALLOWED_TOOLS.length} 项白名单工具`}
                      </span>
                    </div>
                  </div>

                  <div className="relative rounded-2xl overflow-hidden bg-[var(--bg)] border border-[var(--border)]">
                    {activeJob?.status === 'running' ? (
                      <div className="min-h-[340px] flex flex-col items-center justify-center p-6 text-center gap-3.5">
                        <div className="w-56 h-2 rounded-full bg-[var(--border)] overflow-hidden">
                          <div
                            className="h-full bg-[#E06D3B] transition-all duration-300"
                            style={{ width: `${activeJob.progressPercent}%` }}
                          />
                        </div>
                        <div className="text-sm font-medium">{activeJob.progressLabel}</div>
                        <div className="text-xs text-[var(--muted)] max-w-md">
                          快脑语音已先安抚响应，后台白名单任务 <code className="font-mono">{activeJob.jobRef}</code>{' '}
                          正异步运行，随时可点击「实时打断改金色烟花」取消重排。
                        </div>
                      </div>
                    ) : activeJob?.result?.htmlCode && previewTab === 'sandbox' ? (
                      <div className="flex flex-col">
                        <iframe
                          key={activeJob.jobRef}
                          title="KidDirector Home 安全互动作品沙箱"
                          sandbox="allow-scripts"
                          srcDoc={activeJob.result.htmlCode}
                          className="w-full h-[350px] border-0"
                        />
                        <div className="px-4 py-2.5 bg-white border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-emerald-700 font-medium">
                            {activeJob.result.title} · 独立 iframe 沙箱运行中（可直接点击试玩）
                          </span>
                          <button
                            type="button"
                            onClick={handleSyncToArchive}
                            className={`px-3 py-1.5 rounded-xl font-medium transition ${
                              hasSyncedArchive
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-[#18181B] text-white hover:opacity-90'
                            }`}
                          >
                            {hasSyncedArchive ? '已同步至家长档案（去查看）' : '同步至统一成长档案'}
                          </button>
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
                          <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-full glass-dark text-white text-[11px]">
                            {activeJob?.steeringNote ? '已响应实时打断：金色烟花版' : '由纸面草图演化'}
                          </span>
                        </div>
                        <div className="sm:col-span-6 p-5 flex flex-col justify-between gap-4">
                          <div className="space-y-2.5">
                            <div className="text-xs font-semibold text-[#E06D3B]">
                              沙箱互动作品 · {activeJob?.result?.title || '醒狮新春猜灯谜'}
                            </div>
                            <div className="text-sm font-semibold leading-snug">
                              谜面：身披大红绒毛衣，手提紫砂暖茶壶，最爱看深圳湾烟花（打一未来小帮手）
                            </div>
                            <div className="p-3 rounded-xl bg-white border border-[var(--border)] text-xs text-[var(--muted)] leading-relaxed">
                              小导演自定规则：答错绝不直接报答案，而是点亮 1 条醒狮小线索！点击左侧「派发造新春猜灯谜网页」即可在右侧沙箱里直接点玩。
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border)]">
                            <span className="text-[var(--muted)]">
                              {activeJob ? `${activeJob.jobRef} 已就绪` : '等待实时派发'}
                            </span>
                            <button
                              type="button"
                              onClick={handleSyncToArchive}
                              className={`px-3 py-1.5 rounded-xl font-medium transition ${
                                hasSyncedArchive
                                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                  : 'bg-[#18181B] text-white hover:opacity-90'
                              }`}
                            >
                              {hasSyncedArchive ? '已同步至家长档案（去查看）' : '同步至统一成长档案'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-[var(--muted)] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      白名单工具：
                      {HOME_ALLOWED_TOOLS.map((t, i) => (
                        <span key={t}>
                          {i > 0 && ' · '}
                          <code className="text-[var(--ink)]">{t}</code>
                        </span>
                      ))}
                    </span>
                    <span className="text-emerald-700 font-medium">Shell / CLI 已物理隔离</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 bg-white border border-[var(--border)] rounded-3xl p-6 flex flex-col justify-between gap-5 shadow-[0_10px_35px_rgb(0,0,0,0.04)]">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                    <div>
                      <span className="text-xs font-medium text-[#E06D3B]">{feynmanBoard.topicTitle}</span>
                      <h3 className="text-lg font-semibold tracking-tight mt-0.5">
                        孩子当小老师讲给 AI 听，卡壳处自动可视化
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-[var(--bg)] border border-[var(--border)]">
                        闯关 {feynmanBoard.step}/3
                      </span>
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'home:reset_feynman', topicId: activeTopicId })}
                        className="p-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]"
                        title="重置当前费曼白板"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 跨学科小学思维费曼题库快速切换 */}
                  <div data-rt-anchor="home.feynmanTopics" className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[var(--muted)] mr-1">跨学科题库：</span>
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
                        className={`px-2.5 py-1 rounded-full border transition font-medium ${
                          activeTopicId === topic.id
                            ? 'bg-[#E06D3B] border-[#E06D3B] text-white'
                            : 'bg-[var(--bg)] border-[var(--border)] text-[var(--ink)] hover:border-[#E06D3B]/60'
                        }`}
                      >
                        {topic.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    {feynmanBoard.stepsLabel.map((t, i) => (
                      <div
                        key={t}
                        className={`p-2.5 rounded-xl border ${
                          feynmanBoard.step > i
                            ? 'border-[#E06D3B]/45 bg-[#E06D3B]/8 text-[var(--ink)] font-medium'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                        }`}
                      >
                        {t}
                      </div>
                    ))}
                  </div>

                  <div className="p-5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] space-y-4">
                    <div className="text-xs font-medium text-[var(--ink)]">{feynmanBoard.problemText}</div>

                    {feynmanBoard.segmentDiagram ? (
                      <svg viewBox="0 0 520 110" className="w-full h-auto" xmlns="http://www.w3.org/2000/svg">
                        <line
                          x1="40"
                          y1="62"
                          x2="480"
                          y2="62"
                          stroke="currentColor"
                          strokeOpacity="0.22"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />
                        <line
                          x1="40"
                          y1="62"
                          x2={feynmanBoard.segmentDiagram.showMeetingPoint ? 304 : 130}
                          y2="62"
                          stroke="#E06D3B"
                          strokeWidth="5"
                          strokeLinecap="round"
                        />
                        <line
                          x1={feynmanBoard.segmentDiagram.showMeetingPoint ? 304 : 410}
                          y1="62"
                          x2="480"
                          y2="62"
                          stroke="#0EA5E9"
                          strokeWidth="5"
                          strokeLinecap="round"
                        />
                        <circle cx="40" cy="62" r="6" fill="#E06D3B" />
                        <text x="40" y="90" textAnchor="middle" fill="currentColor" fontSize="12">
                          {feynmanBoard.segmentDiagram.leftLabel}
                        </text>
                        <circle cx="480" cy="62" r="6" fill="#0EA5E9" />
                        <text x="480" y="90" textAnchor="middle" fill="currentColor" fontSize="12">
                          {feynmanBoard.segmentDiagram.rightLabel}
                        </text>
                        <text x="260" y="28" textAnchor="middle" fill="currentColor" opacity="0.72" fontSize="12">
                          {feynmanBoard.segmentDiagram.totalLabel}
                        </text>
                        {feynmanBoard.segmentDiagram.showMeetingPoint && (
                          <>
                            <circle cx="304" cy="62" r="7" fill="#10B981" />
                            <text x="304" y="48" textAnchor="middle" fill="#10B981" fontSize="12" fontWeight="600">
                              相遇点
                            </text>
                          </>
                        )}
                      </svg>
                    ) : (
                      <div className="space-y-1.5 text-xs text-[var(--muted)]">
                        {feynmanBoard.knownFacts.map((fact) => (
                          <div key={fact} className="px-3 py-2 rounded-xl bg-white border border-[var(--border)]">
                            • {fact}
                          </div>
                        ))}
                      </div>
                    )}

                    <div
                      className={`p-3 rounded-xl text-xs font-medium ${
                        feynmanBoard.blockedCheatCount > 0
                          ? 'bg-[#E06D3B]/10 border border-[#E06D3B]/30 text-[#E06D3B]'
                          : 'bg-white border border-[var(--border)] text-[var(--muted)]'
                      }`}
                    >
                      {feynmanBoard.blockedCheatCount > 0
                        ? `服务端反偷懒护栏已拦截 ${feynmanBoard.blockedCheatCount} 次直接求答案：${feynmanBoard.visualHint}`
                        : feynmanBoard.visualHint}
                    </div>
                  </div>
                </div>

                <div className="text-xs text-[var(--muted)] flex items-center justify-between pt-2 border-t border-[var(--border)]">
                  <span>原理对齐：禁止代劳搜题 · 训练「表达题意 + 拆解卡点」</span>
                  <span className="font-medium text-[var(--ink)]">
                    {feynmanBoard.solvedByChild ? '已自己攻克！成就可记入成长档案' : '等待小老师开口讲解下一步'}
                  </span>
                </div>
              </div>
            )}

            <div className="bg-white border border-[var(--border)] rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#E06D3B]" />
                  <span>轻量中文正向兴趣记忆（跨教室与居家共享 · 家长随时可增删）</span>
                </div>
                <form onSubmit={handleAddMemory} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={28}
                    value={newMemoryInput}
                    onChange={(e) => setNewMemoryInput(e.target.value)}
                    placeholder="添加兴趣如：喜欢海洋恐龙"
                    className="h-7 px-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[#E06D3B]"
                  />
                  <button
                    type="submit"
                    className="h-7 px-2.5 rounded-lg bg-[#18181B] text-white text-xs font-medium hover:opacity-90 transition shrink-0"
                  >
                    + 添加
                  </button>
                </form>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {memories.length > 0 ? (
                  memories.map((m, i) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg)] border border-[var(--border)] text-xs"
                    >
                      <span>{m}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveMemory(i)}
                        className="text-[var(--muted)] hover:text-[var(--ink)]"
                        title="删除该条记忆"
                      >
                        ×
                      </button>
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-[var(--muted)]">记忆已清空，完全零留存</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <ToastBanner message={message} />
    </div>
  );
}
