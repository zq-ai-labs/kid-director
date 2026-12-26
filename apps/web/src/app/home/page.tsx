'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Cpu,
  Lock,
  Mic,
  Send,
  ShieldCheck,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { HOME_ALLOWED_TOOLS } from '@kid-director/shared';
import { api } from '@/lib/api';
import { AppHeader } from '@/components/AppHeader';
import { ToastBanner, useToast } from '@/components/Toast';

interface ChatMsg {
  who: 'kid' | 'ai';
  tag?: string;
  text: string;
}

const PROFILE_CODE = 'SZ-028';

export default function HomeCompanionPreviewPage() {
  const router = useRouter();
  const { message, showToast } = useToast();

  const [mode, setMode] = useState<'create' | 'feynman'>('create');
  const [camOn, setCamOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [showPinDrawer, setShowPinDrawer] = useState(false);

  const [usedMinutes, setUsedMinutes] = useState(12);
  const [limitMinutes, setLimitMinutes] = useState(30);
  const [dailyCostCap] = useState(5);

  const [jobStatus, setJobStatus] = useState<'idle' | 'running' | 'done'>('idle');
  const [interrupted, setInterrupted] = useState(false);
  const [syncedToArchive, setSyncedToArchive] = useState(false);

  const [liveMessages, setLiveMessages] = useState<ChatMsg[]>([
    {
      who: 'kid',
      text: '小导演你看我刚画的新草图！能帮我把这只醒狮做成一个过年猜灯谜的小网页吗？',
    },
    {
      who: 'ai',
      tag: 'Qwen Omni 实时视觉',
      text: '我看到啦！你画的红色醒狮手里提着紫砂壶，右上角还有五彩烟花。动手前先考考总导演：如果爸爸妈妈猜错了灯谜，是要直接报答案，还是给一条小线索呢？',
    },
  ]);

  const [feynmanStep, setFeynmanStep] = useState<1 | 2 | 3>(1);
  const [feynmanBlockedAsk, setFeynmanBlockedAsk] = useState(false);
  const [feynmanInput, setFeynmanInput] = useState('');
  const [feynmanMessages, setFeynmanMessages] = useState<ChatMsg[]>([
    {
      who: 'kid',
      text: '这道数学应用题我看糊涂了：小明和小红相向而行，什么时候相遇呀？',
    },
    {
      who: 'ai',
      tag: '费曼导师 · 禁报答案',
      text: '好问题！不过今天换你当小老师讲给我听：你先把题目里「每分钟各走多少米」和「两人一开始离多远」圈出来告诉我，咱们一起在右边画线段图！',
    },
  ]);

  const [memories, setMemories] = useState<string[]>([
    '喜欢醒狮、功夫茶与深圳湾夜景',
    '做小游戏偏好“先给线索不直接报答案”',
    '偏好用画线段图理解应用题',
  ]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const loadProfileMemories = useCallback(async () => {
    try {
      const archive = await api.getGrowthArchive(PROFILE_CODE);
      setMemories(archive.profile.interestMemory);
      if (archive.items.some((i) => i.creation.sourceProduct === 'home')) {
        setSyncedToArchive(true);
      }
    } catch {
      // 保留本地演示态
    }
  }, []);

  useEffect(() => {
    loadProfileMemories();
  }, [loadProfileMemories]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [liveMessages, feynmanMessages, mode]);

  const handleDispatchTask = () => {
    if (jobStatus === 'running') return;
    setLiveMessages((prev) => [
      ...prev,
      { who: 'kid', text: '答错了不要直接报答案，点亮一条醒狮小线索！马上开始做吧！' },
      {
        who: 'ai',
        tag: 'Tool Preamble · 0.4s 快脑回应',
        text: '太棒的产品设计！我这就请后台受控白名单沙箱按你的草图搭新春猜灯谜网页，咱们先等两秒钟。',
      },
    ]);
    setJobStatus('running');
    setTimeout(() => {
      setJobStatus('done');
      setUsedMinutes((m) => Math.min(limitMinutes, m + 2));
      setLiveMessages((prev) => [
        ...prev,
        {
          who: 'ai',
          tag: '后台任务回报 · jobRef #082',
          text: '做好啦！你的醒狮新春猜灯谜网页已经安全渲染在右边，快看看要不要继续改，或者一键同步到家长成长档案？',
        },
      ]);
      showToast('后台白名单工具已完成构建（零本地 Shell 权限）');
    }, 1050);
  };

  const handleInterruptTask = () => {
    setInterrupted(true);
    setJobStatus('done');
    setLiveMessages((prev) => [
      ...prev,
      { who: 'kid', text: '等一下！我想把窗外的烟花改成大朵金色烟花，更有过年气氛！' },
      {
        who: 'ai',
        tag: '全双工实时打断 · Steering',
        text: '收到！我立刻停下上一版，已经帮你热更新成大朵金色烟花啦。',
      },
    ]);
    showToast('已触发全双工中途语音打断并热更新作品');
  };

  const handleSyncToArchive = async () => {
    if (syncedToArchive) {
      router.push(`/p/${PROFILE_CODE}`);
      return;
    }
    try {
      await api.syncHomeCreation(PROFILE_CODE, {
        title: interrupted ? '醒狮金色烟花新春猜灯谜' : '醒狮新春猜灯谜小网页',
        templateCode: 'E',
        confirmedText: '结合纸面醒狮草图做的新春猜灯谜互动小网页，答错不直接报答案而是点亮醒狮线索',
        critiqueReason: interrupted ? '中途实时打断，将背景烟花改为金色烟花版本' : undefined,
        outputUrl: '/demo/v2.jpg',
      });
      setSyncedToArchive(true);
      showToast('已真实写入 SZ-028 统一成长档案！再次点击前往家长画册查看');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '同步失败');
    }
  };

  const handleAskFeynman = async (customText?: string) => {
    const msg = (customText ?? feynmanInput).trim();
    if (!msg) return;
    setFeynmanInput('');
    setFeynmanMessages((prev) => [...prev, { who: 'kid', text: msg }]);

    try {
      const res = await api.checkFeynman(msg);
      if (res.isShortcutAsk) {
        setFeynmanBlockedAsk(true);
        setFeynmanMessages((prev) => [
          ...prev,
          { who: 'ai', tag: '服务端费曼护栏 · 拒绝报答案', text: res.mentorReply },
        ]);
        showToast('服务端反偷懒护栏生效：拦截直接求答案请求');
      } else {
        setFeynmanStep((s) => (s < 3 ? ((s + 1) as 1 | 2 | 3) : 3));
        setFeynmanMessages((prev) => [
          ...prev,
          { who: 'ai', tag: '费曼导师启发点赞', text: res.mentorReply },
        ]);
      }
    } catch {
      showToast('请求费曼护栏失败');
    }
  };

  const handleRemoveMemory = async (index: number) => {
    const next = memories.filter((_, i) => i !== index);
    setMemories(next);
    try {
      await api.updateProfileMemory(PROFILE_CODE, next);
      showToast('已从统一成长档案移除该条兴趣记忆');
    } catch {
      // 忽略
    }
  };

  const handleClearMemories = async () => {
    setMemories([]);
    setShowPinDrawer(false);
    try {
      await api.updateProfileMemory(PROFILE_CODE, []);
      showToast('已一键清空所有正向兴趣记忆与本地缓存');
    } catch {
      showToast('本地缓存已清空');
    }
  };

  const pct = Math.min(100, Math.round((usedMinutes / limitMinutes) * 100));
  const msgs = mode === 'create' ? liveMessages : feynmanMessages;

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        active="home"
        profileCode={PROFILE_CODE}
        rightSlot={
          <span className="text-xs text-[#E06D3B] font-medium">
            Product B · qwen-live-harness 安全裁剪预览
          </span>
        }
      />

      {/* 家长 PIN 5 项硬安全隔离抽屉 */}
      {showPinDrawer && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[var(--border)] rounded-3xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-[#E06D3B]">
                  家长 PIN 安全护栏（基于 qwen-live-harness 裁剪）
                </div>
                <h3 className="text-lg font-semibold tracking-tight mt-0.5">5 项硬安全隔离已生效</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPinDrawer(false)}
                className="w-8 h-8 rounded-full bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between">
                <div>
                  <div className="font-medium">系统人设锁定：费曼反偷懒少儿导师</div>
                  <div className="text-[var(--muted)] mt-0.5">严禁直接报作业答案或代写全文</div>
                </div>
                <span className="text-emerald-600 font-semibold">强制开启</span>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between">
                <div>
                  <div className="font-medium">高危本地 Shell / 文件写盘工具</div>
                  <div className="text-[var(--muted)] mt-0.5">已从 ACP Daemon 彻底移除</div>
                </div>
                <span className="text-emerald-600 font-semibold">已禁用</span>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between">
                <div>
                  <div className="font-medium">音视频原始流零落盘</div>
                  <div className="text-[var(--muted)] mt-0.5">仅内存实时推理，绝不保存家庭画面</div>
                </div>
                <span className="text-emerald-600 font-semibold">已隔离</span>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between">
                <div>
                  <div className="font-medium">每日伴学时长与费用熔断上限</div>
                  <div className="text-[var(--muted)] mt-0.5">
                    当前设置：{limitMinutes} 分钟/天 · 封顶 ¥{dailyCostCap}/天
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLimitMinutes((m) => (m === 30 ? 45 : 30))}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[var(--border)] font-medium"
                >
                  切换
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={handleClearMemories}
                className="text-xs text-rose-600 font-medium hover:underline"
              >
                一键清空今日缓存与兴趣记忆
              </button>
              <button
                type="button"
                onClick={() => setShowPinDrawer(false)}
                className="px-4 py-2 rounded-xl bg-[#18181B] text-white text-xs font-medium"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* 顶部安全隐私状态栏与双模式切换 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[var(--border)] text-xs font-medium">
              <span className={`w-2 h-2 rounded-full ${camOn ? 'bg-emerald-500' : 'bg-zinc-400'}`} />
              <span>闪电猫 ({PROFILE_CODE}) · 居家书桌 1对1 伴学</span>
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/8 border border-emerald-500/20 text-emerald-700 text-xs font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>摄像头仅实时识图 · 绝不保存视频</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center p-0.5 rounded-xl bg-white border border-[var(--border)] text-xs">
              <button
                type="button"
                onClick={() => setMode('create')}
                className={`px-3 py-1.5 rounded-[10px] font-medium flex items-center gap-1.5 transition ${
                  mode === 'create' ? 'bg-[#18181B] text-white shadow-sm' : 'text-[var(--muted)]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>创意共创（看草图+造作品）</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('feynman')}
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
                {usedMinutes}/{limitMinutes}m
              </span>
              <div className="w-12 h-1.5 rounded-full bg-[var(--bg)] overflow-hidden">
                <div className="h-full bg-[#E06D3B] rounded-full" style={{ width: `${pct}%` }} />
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

        {/* 主体双栏黄金布局 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* 左栏：Qwen Omni Live 实时视觉与全双工语音流 */}
          <div className="lg:col-span-5 bg-white border border-[var(--border)] rounded-3xl p-4 flex flex-col justify-between gap-4 shadow-[0_10px_35px_rgb(0,0,0,0.04)]">
            <div className="space-y-3.5">
              <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-zinc-950">
                {camOn ? (
                  <>
                    <img
                      src="/demo/home-cam.jpg"
                      alt="居家书桌实时摄像头识草图"
                      className="w-full h-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-x-[18%] inset-y-[14%] rounded-xl border border-white/65 shadow-[0_0_0_1px_rgba(224,109,59,0.5)]">
                      <span className="absolute -top-2.5 left-2.5 px-2 py-0.5 rounded-full glass-dark text-white text-[11px] font-medium flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        {mode === 'create'
                          ? '已识别手绘草图 · 红醒狮 + 紫砂壶 + 烟花'
                          : '已识别纸面草稿 · 行程应用题'}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-white/60 gap-2 text-xs">
                    <Video className="w-5 h-5" />
                    <span>摄像头已手动暂停（仅保留纯语音伴学）</span>
                  </div>
                )}

                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full glass-dark text-white text-[11px] font-medium flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E06D3B] animate-pulse" />
                  <span>LIVE · Qwen Omni 全双工</span>
                </div>
                <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCamOn((v) => !v)}
                    className="px-2.5 py-1 rounded-full glass-dark text-white text-[11px] hover:bg-black/80 transition"
                  >
                    {camOn ? '暂停镜头' : '开启镜头'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMicOn((v) => !v)}
                    className="px-2.5 py-1 rounded-full glass-dark text-white text-[11px] hover:bg-black/80 transition"
                  >
                    {micOn ? '静音' : '开麦'}
                  </button>
                </div>
              </div>

              {/* 实时语音对话流 */}
              <div className="space-y-2.5 max-h-[240px] overflow-y-auto pr-1">
                {msgs.map((m, idx) => (
                  <div key={idx} className={`flex flex-col ${m.who === 'kid' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        m.who === 'kid'
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[var(--bg)] border border-[var(--border)] text-[var(--ink)]'
                      }`}
                    >
                      {m.tag && <div className="text-[11px] font-semibold text-[#E06D3B] mb-1">{m.tag}</div>}
                      <p>{m.text}</p>
                    </div>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>
            </div>

            {/* 底部声波栏与互动测试按钮 */}
            <div className="pt-3 border-t border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between px-3 py-2 rounded-2xl bg-[var(--bg)] border border-[var(--border)]">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      micOn ? 'bg-[#E06D3B] text-white' : 'bg-white text-[var(--muted)]'
                    }`}
                  >
                    <Mic className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-xs font-medium">
                      {micOn ? '全双工语音聆听中 · 随时自然说话或打断' : '麦克风已静音'}
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">书桌 1对1 零串音 · 无需按键</div>
                  </div>
                </div>
                {micOn && (
                  <div className="flex items-center gap-0.5 h-4">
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
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDispatchTask}
                    className="py-2 px-3 rounded-xl bg-[#E06D3B] hover:bg-[#cf5e2e] text-white text-xs font-medium transition"
                  >
                    模拟语音确认并派发造网页
                  </button>
                  <button
                    type="button"
                    onClick={handleInterruptTask}
                    className="py-2 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] hover:border-[#E06D3B] text-xs font-medium transition"
                  >
                    模拟中途语音打断改主意
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleAskFeynman('太难了，小导演你直接告诉我答案是多少嘛！')}
                      className="py-2 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] hover:border-rose-400 text-xs font-medium transition"
                    >
                      测试偷懒：“直接报答案嘛！”
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleAskFeynman(
                          feynmanStep === 1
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
                      handleAskFeynman();
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={feynmanInput}
                      onChange={(e) => setFeynmanInput(e.target.value)}
                      placeholder="输入任意一句话测试服务端费曼护栏..."
                      className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[#E06D3B]"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3 rounded-xl bg-[#18181B] text-white text-xs flex items-center gap-1"
                    >
                      <Send className="w-3 h-3" />
                      <span>发送</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>

          {/* 右栏：后台安全创作台 / 费曼反讲白板 */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {mode === 'create' ? (
              <div className="flex-1 bg-white border border-[var(--border)] rounded-3xl p-5 flex flex-col justify-between gap-4 shadow-[0_10px_35px_rgb(0,0,0,0.04)]">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-[#E06D3B]" />
                      <span className="text-sm font-semibold">后台安全创作台（双脑异步委派）</span>
                    </div>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full ${
                        jobStatus === 'running'
                          ? 'bg-[#E06D3B]/15 text-[#E06D3B] font-medium'
                          : jobStatus === 'done'
                            ? 'bg-emerald-500/12 text-emerald-700 font-medium'
                            : 'bg-[var(--bg)] text-[var(--muted)] border border-[var(--border)]'
                      }`}
                    >
                      {jobStatus === 'running'
                        ? 'jobRef #082 异步生成中...'
                        : jobStatus === 'done'
                          ? 'jobRef #082 已安全渲染就绪'
                          : `仅开放 ${HOME_ALLOWED_TOOLS.length} 项白名单创作工具`}
                    </span>
                  </div>

                  <div className="relative rounded-2xl overflow-hidden bg-[var(--bg)] border border-[var(--border)]">
                    {jobStatus === 'running' ? (
                      <div className="aspect-[16/9] flex flex-col items-center justify-center p-6 text-center gap-3">
                        <div className="w-48 h-1.5 rounded-full bg-[var(--border)] overflow-hidden">
                          <div className="h-full w-full shimmer-bar" />
                        </div>
                        <div className="text-sm font-medium">
                          前台语音陪伴中 · 后台安全沙箱正在构建新春猜谜网页...
                        </div>
                        <div className="text-xs text-[var(--muted)]">
                          工具白名单校验通过：generate_sandbox_webapp（零本地文件访问）
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-12">
                        <div className="sm:col-span-6 relative aspect-[16/10] sm:aspect-auto">
                          <img src="/demo/v2.jpg" alt="醒狮新春成品" className="w-full h-full object-cover" />
                          <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-full glass-dark text-white text-[11px]">
                            {interrupted ? '已响应打断：金色烟花版' : '由纸面草图演化'}
                          </span>
                        </div>
                        <div className="sm:col-span-6 p-4 flex flex-col justify-between gap-3">
                          <div className="space-y-2">
                            <div className="text-xs font-semibold text-[#E06D3B]">
                              沙箱互动作品 · 醒狮新春猜灯谜
                            </div>
                            <div className="text-sm font-semibold">
                              谜面：身披大红绒毛衣，手提紫砂暖茶壶，最爱看深圳湾烟花（打一未来小帮手）
                            </div>
                            <div className="p-2.5 rounded-xl bg-white border border-[var(--border)] text-xs text-[var(--muted)]">
                              规则由闪电猫自定：答错绝不直接报答案，而是点亮 1 条醒狮小线索！
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border)]">
                            <span className="text-emerald-600 font-medium">
                              {jobStatus === 'done' ? 'V2 热更新完成' : '可点击左侧模拟派发'}
                            </span>
                            <button
                              type="button"
                              onClick={handleSyncToArchive}
                              className={`px-3 py-1.5 rounded-xl font-medium transition ${
                                syncedToArchive
                                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                  : 'bg-[#18181B] text-white hover:opacity-90'
                              }`}
                            >
                              {syncedToArchive ? '已同步至家长档案（去查看）' : '同步至统一成长档案'}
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
                    <span className="text-emerald-700 font-medium">Shell / CLI 已硬隔离</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 bg-white border border-[var(--border)] rounded-3xl p-6 flex flex-col justify-between gap-5 shadow-[0_10px_35px_rgb(0,0,0,0.04)]">
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
                    <div>
                      <span className="text-xs font-medium text-[#E06D3B]">费曼反讲白板 · 以教代学防变懒</span>
                      <h3 className="text-lg font-semibold tracking-tight mt-0.5">
                        孩子当小老师讲给 AI 听，卡壳处自动可视化
                      </h3>
                    </div>
                    <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-[var(--bg)] border border-[var(--border)]">
                      闯关 {feynmanStep}/3
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    {['01 圈出已知条件', '02 画出相遇线段图', '03 自己说出算式'].map((t, i) => (
                      <div
                        key={t}
                        className={`p-2.5 rounded-xl border ${
                          feynmanStep > i
                            ? 'border-[#E06D3B]/45 bg-[#E06D3B]/8 text-[var(--ink)] font-medium'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                        }`}
                      >
                        {t}
                      </div>
                    ))}
                  </div>

                  <div className="p-5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] space-y-4">
                    <div className="text-xs text-[var(--muted)]">
                      实时伴学白板：小明（60米/分）与小红（40米/分）相距 500 米同时相向出发
                    </div>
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
                        x2={feynmanStep >= 2 ? 304 : 130}
                        y2="62"
                        stroke="#E06D3B"
                        strokeWidth="5"
                        strokeLinecap="round"
                      />
                      <line
                        x1={feynmanStep >= 2 ? 304 : 410}
                        y1="62"
                        x2="480"
                        y2="62"
                        stroke="#0EA5E9"
                        strokeWidth="5"
                        strokeLinecap="round"
                      />
                      <circle cx="40" cy="62" r="6" fill="#E06D3B" />
                      <text x="40" y="90" textAnchor="middle" fill="currentColor" fontSize="12">
                        小明 60m/分
                      </text>
                      <circle cx="480" cy="62" r="6" fill="#0EA5E9" />
                      <text x="480" y="90" textAnchor="middle" fill="currentColor" fontSize="12">
                        小红 40m/分
                      </text>
                      <text x="260" y="28" textAnchor="middle" fill="currentColor" opacity="0.7" fontSize="12">
                        总距离 500 米 · 两人每分钟一共靠近 (60 + 40) = 100 米
                      </text>
                      {feynmanStep >= 2 && (
                        <>
                          <circle cx="304" cy="62" r="7" fill="#10B981" />
                          <text x="304" y="48" textAnchor="middle" fill="#10B981" fontSize="12" fontWeight="600">
                            相遇点
                          </text>
                        </>
                      )}
                    </svg>
                    {feynmanBlockedAsk && (
                      <div className="p-3 rounded-xl bg-[#E06D3B]/10 border border-[#E06D3B]/30 text-xs text-[#E06D3B] font-medium">
                        服务端反偷懒护栏已触发：系统拦截了“直接求答案”请求，改为高亮两人每分钟合走 100 米，引导孩子自己推理。
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-xs text-[var(--muted)] flex items-center justify-between pt-2 border-t border-[var(--border)]">
                  <span>原理对齐：禁止代劳搜题 · 训练「表达题意 + 拆解卡点」</span>
                  <span className="font-medium text-[var(--ink)]">
                    {feynmanStep === 3 ? '已自己攻克！成就已记入成长档案' : '等待孩子开口讲解下一步'}
                  </span>
                </div>
              </div>
            )}

            {/* 底部共享轻量正向兴趣记忆卡（实时落库 SQLite） */}
            <div className="bg-white border border-[var(--border)] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#E06D3B]" />
                  <span>轻量正向兴趣记忆（跨教室与居家共享 · 家长随时可删）</span>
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
        </div>
      </main>

      <ToastBanner message={message} />
    </div>
  );
}
