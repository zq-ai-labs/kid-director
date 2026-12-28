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
  Maximize2,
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
  const [showParentQr, setShowParentQr] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showShortcutBar, setShowShortcutBar] = useState(true);
  const [voiceReserved, setVoiceReserved] = useState(true);
  const [llmModelLabel, setLlmModelLabel] = useState('deepseek-v4.1-flash-1017');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const data = await api.getSessionOverview(sessionParam);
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
    api
      .getHealth()
      .then((h) => {
        setVoiceReserved(h.capabilities?.realtimeVoice.status !== 'active');
        if (h.llmModel) setLlmModelLabel(h.llmModel);
      })
      .catch(() => {});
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
        ev.type === 'session:updated'
      ) {
        loadOverview();
      }
    },
    [loadOverview]
  );

  const { connected } = useClassroomWs(overview?.session.id, handleWsEvent);

  const activeSeatDetail: SeatDetail | null = useMemo(() => {
    if (!overview) return null;
    if (overview.session.activeShowcaseSeatId) {
      const found = overview.seats.find((s) => s.seat.id === overview.session.activeShowcaseSeatId);
      if (found) return found;
    }
    return overview.seats.find((s) => s.seat.id === 'seat_demo_02') ?? overview.seats[0] ?? null;
  }, [overview]);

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
      if (!overview || overview.seats.length <= 1) return;
      const list = overview.seats;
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
    [overview, activeSeatDetail]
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
        api.updateSession(overview.session.id, { screenMode: 'spot_bug' }).then((r) => setOverview(r.overview)).catch(() => {});
      } else if (e.key === '3') {
        api.updateSession(overview.session.id, { screenMode: 'live_easter_egg' }).then((r) => setOverview(r.overview)).catch(() => {});
      } else if (e.key.toLowerCase() === 'b') {
        api
          .updateSession(overview.session.id, { showBugPins: !overview.session.showBugPins })
          .then((r) => setOverview(r.overview))
          .catch(() => {});
      } else if (e.key.toLowerCase() === 'q') {
        setShowParentQr((v) => !v);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key === 'Escape') {
        setShowParentQr(false);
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
      <div className="min-h-screen bg-[#0E1015] text-white/70 flex items-center justify-center text-sm">
        正在点亮暗夜美术馆大屏...
      </div>
    );
  }

  if (error || !overview || !activeSeatDetail) {
    return (
      <div className="min-h-screen bg-[#0E1015] text-white flex flex-col items-center justify-center p-6 gap-4">
        <div>{error || '大屏数据加载失败'}</div>
        <a
          href={buildPortalUrl('admin', '/admin')}
          className="px-4 py-2 rounded-xl bg-[#E06D3B] text-white text-xs"
        >
          返回管理台
        </a>
      </div>
    );
  }

  const { session, template, seats } = overview;
  const { seat, creation, reflection } = activeSeatDetail;
  const versions = creation?.versions ?? [];
  const v1 = versions[0];
  const latest = versions[versions.length - 1];
  const screenMode = session.screenMode;
  const showPins = session.showBugPins;

  const setScreenMode = async (mode: ScreenMode) => {
    try {
      const res = await api.updateSession(session.id, { screenMode: mode });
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
      showToast('更新标点显示失败');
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
    <div className="min-h-screen bg-[#0E1015] text-[#F4F4F6] flex flex-col">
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

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-7 space-y-7">
        {/* 美术馆抬头与模式切换 */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/10">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-[#E06D3B] font-semibold">
              SHENZHEN KIDS AI EXHIBITION · LIVE
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-1">
              小小产品发布会 · 作品进化三联展
            </h1>
          </div>

          <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/5 border border-white/10 text-xs">
            <button
              type="button"
              onClick={() => setScreenMode('triptych')}
              className={`px-3.5 py-1.5 rounded-lg font-medium transition ${
                screenMode === 'triptych' ? 'bg-white text-zinc-950' : 'text-white/65 hover:text-white'
              }`}
            >
              作品进化三联展
            </button>
            <button
              type="button"
              onClick={() => setScreenMode('spot_bug')}
              className={`px-3.5 py-1.5 rounded-lg font-medium transition ${
                screenMode === 'spot_bug' ? 'bg-[#E06D3B] text-white' : 'text-white/65 hover:text-white'
              }`}
            >
              破冰：AI 翻车找茬
            </button>
            <button
              type="button"
              onClick={() => setScreenMode('live_easter_egg')}
              className={`px-3.5 py-1.5 rounded-lg font-medium transition flex items-center gap-1.5 ${
                screenMode === 'live_easter_egg'
                  ? 'bg-[#E06D3B] text-white'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>单路 Live 识草图彩蛋</span>
            </button>
          </div>
        </div>

        {/* 模式 A：破冰找茬 */}
        {screenMode === 'spot_bug' && (
          <div className="max-w-4xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">全班来找茬：找出 AI 犯的 3 个荒唐错误</h2>
                <p className="text-sm text-white/60 mt-1">
                  先隐藏标注让孩子举手发现，再一键揭晓答案——立住“AI 会一本正经胡说，人类要敢说不”的第一认知。
                </p>
              </div>
              <button
                type="button"
                onClick={togglePins}
                className="px-4 py-2 rounded-xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium flex items-center gap-1.5 transition"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showPins ? '隐藏答案标点（先让孩子找）' : '揭晓 3 处 AI 翻车答案'}</span>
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
            <p className="text-center text-base font-medium text-white/85 tracking-wide pt-1">
              “AI 可能会一本正经地犯错，真正厉害的小导演，知道什么时候敢对 AI 说 ‘不’。”
            </p>
          </div>
        )}

        {/* 模式 B：单路 Qwen Omni Live 摄像头识草图压轴彩蛋 */}
        {screenMode === 'live_easter_egg' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-6 space-y-4">
              <div className="relative aspect-[16/9] rounded-3xl overflow-hidden bg-black ring-1 ring-white/15 shadow-2xl">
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
                    alt="单路摄像头识草图演示帧"
                    className="w-full h-full object-cover"
                  />
                )}
                <div className="absolute top-3.5 left-3.5 px-3 py-1 rounded-full glass-dark text-white text-xs font-medium flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#E06D3B] animate-pulse" />
                  <span>主讲单路通道 · 零多人串音</span>
                </div>
                <div className="absolute bottom-3.5 right-3.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleCamera}
                    className="px-3 py-1.5 rounded-full glass-dark text-white text-xs font-medium hover:bg-black/80 flex items-center gap-1.5 transition"
                  >
                    {camActive ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                    <span>{camActive ? '切回演示草图帧' : '开启主讲电脑摄像头'}</span>
                  </button>
                </div>
              </div>

              <div className="px-4 py-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  隐私硬红线：摄像头画面仅实时内存推理给多模态模型，绝不保存照片、视频或儿童人脸。
                </span>
              </div>
            </div>

            <div className="lg:col-span-6 bg-white/[0.04] border border-white/10 rounded-3xl p-6 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#E06D3B] uppercase tracking-wider">
                    {voiceReserved ? `AI Spotlight · ${llmModelLabel}` : 'Qwen Omni Realtime · Single-Stream'}
                  </span>
                  {voiceReserved && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-[11px] text-white/75">
                      <Mic className="w-3 h-3 text-amber-300" />
                      单路语音通道已预留 · 当前由大模型即时文字点评
                    </span>
                  )}
                </div>
                <div>
                  <h2 className="text-xl font-semibold mt-1">把纸面草图举到镜头前，和 AI 实时互动</h2>
                  <p className="text-xs text-white/60 mt-1 leading-relaxed">
                    家长观摩压轴环节：仅在主讲电脑开启 1 路聚焦互动，点击下方快捷视角或输入孩子现场描述，即可在大屏弹出高亮点评。
                  </p>
                </div>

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
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={liveLoading}
                      onClick={() => handleAskLiveSketch(preset.prompt)}
                      className="px-3 py-1.5 rounded-full bg-white/8 hover:bg-[#E06D3B]/25 border border-white/15 hover:border-[#E06D3B]/50 text-xs font-medium text-white transition disabled:opacity-50"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  <label className="text-xs text-white/60">孩子举起草图对 AI 说：</label>
                  <textarea
                    value={liveQuestion}
                    onChange={(e) => setLiveQuestion(e.target.value)}
                    rows={2}
                    className="w-full rounded-2xl p-3.5 text-sm bg-black/40 border border-white/15 text-white focus:outline-none focus:border-[#E06D3B] resize-none"
                  />
                </div>

                {liveReply && (
                  <div className="p-4 rounded-2xl bg-white/[0.06] border border-[#E06D3B]/40 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#E06D3B] font-semibold">AI 现场点评回应</span>
                      <span className="text-white/55 font-mono">
                        {liveReply.provider === 'sub2api'
                          ? `${llmModelLabel} (sub2api)`
                          : liveReply.provider === 'dashscope'
                            ? 'DashScope Live'
                            : 'Mock 演示模式'}
                      </span>
                    </div>
                    <p className="text-sm text-white leading-relaxed">{liveReply.replyText}</p>
                    <ul className="space-y-1 text-xs text-white/75">
                      {liveReply.detectedHighlights.map((hl, i) => (
                        <li key={i}>• {hl}</li>
                      ))}
                    </ul>
                    <div className="pt-2 border-t border-white/10 text-xs text-amber-300">
                      启发提问：{liveReply.followUpQuestion}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={liveLoading}
                onClick={() => handleAskLiveSketch()}
                className="w-full py-3.5 rounded-2xl bg-[#E06D3B] hover:bg-[#cf5e2e] disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition"
              >
                <Camera className="w-4 h-4" />
                <span>{liveLoading ? '正在生成大屏现场点评...' : '生成大屏现场亮点点评与反问'}</span>
              </button>
            </div>
          </div>
        )}

        {/* 模式 C：暗夜美术馆作品进化三联展 */}
        {screenMode === 'triptych' && (
          <>
            {/* 展品小组选择器（带演播左右快速切换） */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {seats.map((s) => (
                  <button
                    key={s.seat.id}
                    type="button"
                    onClick={() => selectShowcaseSeat(s.seat.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium transition border ${
                      s.seat.id === seat.id
                        ? 'bg-[#E06D3B] border-[#E06D3B] text-white'
                        : 'bg-white/5 border-white/10 text-white/70 hover:text-white'
                    }`}
                  >
                    {String(s.seat.groupNo).padStart(2, '0')} 组 · {s.seat.nickname}
                  </button>
                ))}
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
                    《{seat.workTitle}》 · {template.tag} · 档案 {seat.anonCode}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleAddSticker}
                  className="px-4 py-2 rounded-xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium flex items-center gap-1.5 shadow-lg transition"
                >
                  <Star className="w-3.5 h-3.5" />
                  <span>金点子贴纸</span>
                  <span className="font-mono font-semibold ml-0.5">{reflection?.stickersCount ?? 0}</span>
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

                <select
                  value={reflection?.teacherBadge || HONOR_BADGES[0]}
                  onChange={(e) => handleChangeBadge(e.target.value)}
                  aria-label="颁发荣誉徽章"
                  className="px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-white text-xs focus:outline-none"
                >
                  {HONOR_BADGES.map((badge) => (
                    <option key={badge} value={badge} className="text-zinc-900">
                      {badge}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 博物馆三联画廊（自动兼容模块 B 三格连环画与常规作品进化三联展） */}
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
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <figure className="space-y-3">
                <div className="relative aspect-[16/9] rounded-2xl overflow-hidden ring-1 ring-white/15 shadow-2xl">
                  <img
                    src={resolveMediaUrl(creation?.sketchUrl || template.demoSketchUrl)}
                    alt="手绘草图"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="flex items-center justify-between text-xs px-1">
                  <span className="font-semibold text-white">01 · 纸面手绘草图</span>
                  <span className="text-white/45">100% 人类原始脑洞</span>
                </figcaption>
              </figure>

              <figure className="space-y-3">
                <div className="relative aspect-[16/9] rounded-2xl overflow-hidden ring-1 ring-white/15 shadow-2xl">
                  <img
                    src={resolveMediaUrl(v1?.outputUrl || template.demoDraftUrl)}
                    alt="AI 初稿"
                    className="w-full h-full object-cover"
                  />
                  <BugPinsOverlay pins={template.bugPins} visible={showPins} />
                </div>
                <figcaption className="flex items-center justify-between text-xs px-1">
                  <span className="font-semibold text-white/80">02 · AI 初稿（抓错对比基准）</span>
                  <button type="button" onClick={togglePins} className="text-[#E06D3B] hover:underline">
                    {showPins ? '隐藏标点' : '显示标点'}
                  </button>
                </figcaption>
              </figure>

              <figure className="space-y-3">
                <div className="relative aspect-[16/9] rounded-2xl overflow-hidden ring-2 ring-[#E06D3B]/80 shadow-[0_0_40px_rgba(224,109,59,0.22)]">
                  <img
                    src={resolveMediaUrl(latest?.outputUrl || template.demoFinalUrl)}
                    alt="最终定稿"
                    className="w-full h-full object-cover"
                  />
                </div>
                  <figcaption className="flex items-center justify-between text-xs px-1">
                    <span className="font-semibold text-white">
                      03 · 小导演修改终稿 V{latest?.versionNo ?? 2}
                    </span>
                    <span className="text-emerald-400 font-medium">完美达成</span>
                  </figcaption>
                </figure>
              </div>
            )}

            {/* 底部杂志级三栏复盘手记 */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-5 border-t border-white/10">
              <div className="space-y-1.5">
                <div className="text-xs uppercase tracking-wider text-white/45">
                  01 · Original Idea / 原始想法
                </div>
                <p className="text-sm text-white/80 leading-relaxed">
                  {reflection?.ideaText || '先在纸上画出原始脑洞，把最重要的细节讲给 AI 听。'}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs uppercase tracking-wider text-white/45">
                  02 · AI Assistance / AI 的协助
                </div>
                <p className="text-sm text-white/80 leading-relaxed">
                  {reflection?.aiHelpText || 'AI 把草图和想法快速变成了电影级 3D 视觉初稿。'}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs uppercase tracking-wider text-[#E06D3B]">
                  03 · Human Judgement / 我的抓错与把关
                </div>
                <p className="text-sm text-white font-medium leading-relaxed">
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
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">1 / 2 / 3</kbd> 切换展厅模式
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
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#16181F] border border-white/15 rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-[#E06D3B]">微信免登录 · 零真名零人脸</div>
                <h3 className="text-base font-semibold text-white mt-0.5">
                  扫码领取 {seat.nickname} 的数字成长画册
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowParentQr(false)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white"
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
