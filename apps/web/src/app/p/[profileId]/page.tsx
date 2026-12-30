'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Award,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Gamepad2,
  Home,
  Lock,
  Maximize2,
  MessageCircleHeart,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  getCourseTemplate,
  type AgeBand,
  type GrowthArchiveItem,
  type GrowthArchiveView,
  type ParentGrowthSummaryResponse,
  type ParentTrustSummary,
} from '@kid-director/shared';
import { api, resolveMediaUrl } from '@/lib/api';
import { buildPortalUrl } from '@/lib/portals';
import { AppHeader } from '@/components/AppHeader';
import { CompareCurtain } from '@/components/CompareCurtain';
import { ToastBanner, useToast } from '@/components/Toast';
import { VoiceDeclarationBar } from '@/components/VoiceControls';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  let line = '';
  let currentY = y;
  let count = 0;
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      count += 1;
      if (count >= maxLines) {
        ctx.fillText(`${line.slice(0, -1)}…`, x, currentY);
        return currentY + lineHeight;
      }
      ctx.fillText(line, x, currentY);
      line = ch;
      currentY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

export default function ParentArchivePage() {
  const params = useParams<{ profileId: string }>();
  const profileId = params.profileId || 'SZ-028';
  const { message, showToast } = useToast();

  const [archive, setArchive] = useState<GrowthArchiveView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [compareMode, setCompareMode] = useState<'v1_v2' | 'sketch_v2'>('v1_v2');
  const [compareLayout, setCompareLayout] = useState<'side' | 'curtain'>('side');
  const [sliderPos, setSliderPos] = useState(48);
  const [exporting, setExporting] = useState(false);
  const [exportedPosterUrl, setExportedPosterUrl] = useState<string | null>(null);
  const [showKitModal, setShowKitModal] = useState(false);
  const [sandboxFullscreen, setSandboxFullscreen] = useState(false);
  const [aiSummary, setAiSummary] = useState<ParentGrowthSummaryResponse | null>(null);
  const [aiSummaryLoading, setAiSummaryLoading] = useState(false);

  // V3-6 分层家长私密信任面板（15 分钟 PIN 授权，不向公开画册和分享长图泄露账单/拦截计数）
  const [trustPinInput, setTrustPinInput] = useState('');
  const [trustUnlocking, setTrustUnlocking] = useState(false);
  const [trustError, setTrustError] = useState<string | null>(null);
  const [trustSummary, setTrustSummary] = useState<ParentTrustSummary | null>(null);
  const [trustToken, setTrustToken] = useState<string | null>(null);

  // 家长兴趣记忆真实管理状态（支持单条删除、一键清空、新增与撤销）
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [newMemoryText, setNewMemoryText] = useState('');
  const [undoMemories, setUndoMemories] = useState<string[] | null>(null);

  useEffect(() => {
    if (!showKitModal && !sandboxFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowKitModal(false);
        setSandboxFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showKitModal, sandboxFullscreen]);

  const persistMemories = async (nextList: string[], backupForUndo?: string[], toastMsg?: string) => {
    if (!archive || memoryBusy) return;
    setMemoryBusy(true);
    try {
      const res = await api.updateProfileMemory(archive.profile.anonCode, nextList);
      setArchive((prev) => (prev ? { ...prev, profile: res.profile } : prev));
      if (backupForUndo) {
        setUndoMemories(backupForUndo);
      } else {
        setUndoMemories(null);
      }
      if (toastMsg) showToast(toastMsg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '更新兴趣记忆失败');
    } finally {
      setMemoryBusy(false);
    }
  };

  const handleRemoveMemoryItem = (idx: number) => {
    if (!archive) return;
    const prev = archive.profile.interestMemory;
    const removed = prev[idx];
    const next = prev.filter((_, i) => i !== idx);
    void persistMemories(next, prev, `已移除「${removed}」（可点击撤销）`);
  };

  const handleClearAllMemories = () => {
    if (!archive || archive.profile.interestMemory.length === 0) return;
    const prev = archive.profile.interestMemory;
    void persistMemories([], prev, '已清空全部兴趣记忆并同步至居家伴学端（可点击撤销）');
  };

  const handleUndoMemories = () => {
    if (!undoMemories) return;
    const restore = undoMemories;
    void persistMemories(restore, undefined, '已恢复刚才的兴趣记忆！');
  };

  const handleAddMemoryItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!archive) return;
    const clean = newMemoryText.trim();
    if (!clean) return;
    if (archive.profile.interestMemory.includes(clean)) {
      showToast('这条兴趣记忆已经记着啦');
      return;
    }
    const next = [...archive.profile.interestMemory, clean].slice(-12);
    setNewMemoryText('');
    void persistMemories(next, undefined, `已记下新兴趣「${clean}」，居家闪电猫将同步记住`);
  };

  const handleGenerateAiSummary = async () => {
    if (aiSummaryLoading) return;
    setAiSummaryLoading(true);
    try {
      const res = await api.getParentGrowthSummary(profileId);
      setAiSummary(res);
      showToast('已生成最新 AI 成长观察评语！');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'AI 成长观察生成失败');
    } finally {
      setAiSummaryLoading(false);
    }
  };

  const handlePrintCard = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const loadArchive = useCallback(async () => {
    try {
      const data = await api.getGrowthArchive(profileId);
      setArchive(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '未找到该成长档案');
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    loadArchive();
  }, [loadArchive]);

  if (loading) {
    return (
      <div className="min-h-screen game-world-parent flex items-center justify-center p-6">
        <div className="game-card px-8 py-6 flex flex-col items-center gap-3 text-center">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-white shadow-md bg-amber-50 anim-float-slow">
            <img src="/mascots/director-cheering.jpg" alt="闪电猫" className="w-full h-full object-cover" />
          </div>
          <div className="text-sm font-black text-slate-700">正在翻开 {profileId} 的精装成长绘本...</div>
        </div>
      </div>
    );
  }

  if (error || !archive) {
    return (
      <div className="min-h-screen game-world-parent flex flex-col items-center justify-center p-6 text-center">
        <div className="game-card p-7 max-w-md w-full space-y-5 bg-gradient-to-b from-amber-50/85 via-white to-sky-50/85">
          <div className="w-20 h-20 mx-auto rounded-3xl overflow-hidden border-4 border-white shadow-lg bg-amber-50">
            <img src="/mascots/director-listening.jpg" alt="未找到画册" className="w-full h-full object-cover" />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-black text-orange-600 font-mono">档案编号 {profileId}</div>
            <div className="text-xl font-black text-slate-800">{error || '还没找到这份成长画册'}</div>
            <p className="text-xs font-medium text-slate-500 leading-relaxed">
              请确认扫码链接中的匿名编号是否正确，也可以先预览闪电猫的示范成长绘本！
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Link
              href="/p/SZ-028"
              className="btn-game btn-game-orange h-11 px-4 rounded-2xl text-xs font-black inline-flex items-center justify-center"
            >
              查看示范档案 SZ-028
            </Link>
            <Link
              href="/"
              className="btn-game btn-game-white h-11 px-4 rounded-2xl text-xs font-extrabold inline-flex items-center justify-center"
            >
              返回片场大门
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { profile, items } = archive;
  const activeItem: GrowthArchiveItem | undefined = items[selectedIndex] ?? items[0];
  const versions = activeItem?.creation.versions ?? [];
  const firstVer = versions[0];
  const finalVer = versions[versions.length - 1];
  const latestHtmlVer = [...versions]
    .reverse()
    .find((v) => v.auditStatus === 'approved' && Boolean(v.htmlCode));
  const latestComicVer = [...versions]
    .reverse()
    .find((v) => v.auditStatus === 'approved' && (v.comicPanels?.length ?? 0) === 3);

  const activeTemplate = getCourseTemplate(activeItem?.creation.templateCode ?? 'S');
  const fallbackSketch = activeTemplate?.demoSketchUrl ?? '/demo/sketch.jpg';
  const fallbackDraft = activeTemplate?.demoDraftUrl ?? '/demo/v1.jpg';
  const fallbackFinal = activeTemplate?.demoFinalUrl ?? '/demo/v2.jpg';

  const hasMultipleVersions = versions.length >= 2;
  const effectiveCompareMode = hasMultipleVersions ? compareMode : 'sketch_v2';
  const leftImg =
    effectiveCompareMode === 'sketch_v2'
      ? activeItem?.creation.sketchUrl || fallbackSketch
      : firstVer?.outputUrl || fallbackDraft;
  const leftLabel = effectiveCompareMode === 'sketch_v2' ? '纸面草图' : 'AI 初稿';
  const rightImg = finalVer?.outputUrl || fallbackFinal;

  const handleExportLongImage = async () => {
    if (!activeItem || exporting) return;
    setExporting(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 1480;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('浏览器不支持画布导出');

      // 阳光绘本暖色画册背景
      const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
      bgGrad.addColorStop(0, '#FFF5EB');
      bgGrad.addColorStop(0.55, '#F5F9FF');
      bgGrad.addColorStop(1, '#EEF7FF');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 白色高定主体卡 + 顶边暖色丝带
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(42, 42, 816, 1396, 36);
      ctx.fill();
      ctx.strokeStyle = '#D9E5F7';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(42, 42, 816, 1396, 36);
      ctx.clip();
      const ribbonGrad = ctx.createLinearGradient(42, 42, 858, 42);
      ribbonGrad.addColorStop(0, '#FB923C');
      ribbonGrad.addColorStop(0.5, '#FBBF24');
      ribbonGrad.addColorStop(1, '#38BDF8');
      ctx.fillStyle = ribbonGrad;
      ctx.fillRect(42, 42, 816, 14);
      ctx.restore();

      // 抬头
      ctx.fillStyle = '#EA580C';
      ctx.font = '700 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText('KIDDIRECTOR · 少儿 AI 创造力数字成长绘本', 84, 114);

      ctx.fillStyle = '#1E293B';
      ctx.font = '800 44px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(`${profile.nickname}的创作进化录`, 84, 174);

      ctx.fillStyle = '#64748B';
      ctx.font = '600 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(
        `匿名档案号：${profile.anonCode}  ·  荣誉徽章：${activeItem.reflection?.teacherBadge || '最敢说“不”质检官'}`,
        84,
        216
      );

      if (latestHtmlVer?.htmlCode) {
        // 形态 A：可试玩互动小网页作品卡（绝不误画醒狮静态草图）
        const heroGrad = ctx.createLinearGradient(84, 252, 816, 860);
        heroGrad.addColorStop(0, '#FFF7ED');
        heroGrad.addColorStop(0.5, '#FFFFFF');
        heroGrad.addColorStop(1, '#EFF6FF');
        ctx.fillStyle = heroGrad;
        ctx.beginPath();
        ctx.roundRect(84, 252, 732, 620, 28);
        ctx.fill();
        ctx.strokeStyle = '#FDBA74';
        ctx.lineWidth = 3;
        ctx.stroke();

        // 闪电猫吉祥物头像
        try {
          const mascotPhoto = await loadImage(resolveMediaUrl('/mascots/director-cheering.jpg'));
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(124, 294, 128, 128, 28);
          ctx.clip();
          ctx.drawImage(mascotPhoto, 124, 294, 128, 128);
          ctx.restore();
        } catch {
          // ignore mascot fallback
        }

        ctx.fillStyle = '#047857';
        ctx.font = '700 22px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText('可试玩互动小网页 · 零联网安全沙箱', 278, 336);

        ctx.fillStyle = '#1E293B';
        ctx.font = '800 34px -apple-system, "PingFang SC", sans-serif';
        drawWrappedText(ctx, `《${activeItem.creation.title}》`, 278, 386, 500, 44, 2);

        ctx.fillStyle = '#FFFBF0';
        ctx.beginPath();
        ctx.roundRect(124, 464, 652, 224, 22);
        ctx.fill();
        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#B45309';
        ctx.font = '700 22px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText('小导演的原创创意与自定规则', 154, 508);

        ctx.fillStyle = '#334155';
        ctx.font = '500 24px -apple-system, "PingFang SC", sans-serif';
        const rawIdea =
          activeItem.reflection?.ideaText ||
          finalVer?.confirmedText ||
          '我用清晰自然语言指挥 AI 打造了专属可玩小网页，还定下了自己的关卡规则！';
        const ideaDisplay =
          rawIdea.length < 32
            ? `${rawIdea}——小朋友亲口定下互动规则与过关条件，全程在零联网安全沙箱里亲手调试完成。`
            : rawIdea;
        drawWrappedText(ctx, ideaDisplay, 154, 554, 592, 36, 4);

        ctx.fillStyle = '#0369A1';
        ctx.font = '700 22px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText('微信打开我的成长画册链接，点击即可直接试玩全屏互动版本！', 124, 772);
        ctx.fillStyle = '#64748B';
        ctx.font = '500 20px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(
          `作品来源：${activeItem.creation.sourceProduct === 'home' ? '居家 1 对 1 伴学同步' : '线下创造力俱乐部课堂'}`,
          124,
          816
        );
      } else if (latestComicVer?.comicPanels && latestComicVer.comicPanels.length === 3) {
        // 形态 B：三格连环故事画
        const panelPhotos = await Promise.all(
          latestComicVer.comicPanels.map((p) => loadImage(resolveMediaUrl(p.imageUrl)))
        );
        ctx.fillStyle = '#EA580C';
        ctx.font = '700 24px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(`三格连环故事画 · 《${activeItem.creation.title}》`, 84, 286);

        latestComicVer.comicPanels.forEach((panel, idx) => {
          const x = 84 + idx * 250;
          const photo = panelPhotos[idx]!;
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(x, 314, 232, 310, 20);
          ctx.clip();
          ctx.drawImage(photo, x, 314, 232, 310);
          ctx.restore();

          ctx.fillStyle = '#1E293B';
          ctx.font = '700 20px -apple-system, "PingFang SC", sans-serif';
          ctx.fillText(`第 ${panel.panelNo} 格`, x, 660);

          ctx.fillStyle = '#475569';
          ctx.font = '500 18px -apple-system, "PingFang SC", sans-serif';
          drawWrappedText(ctx, panel.caption, x, 692, 232, 28, 6);
        });
      } else {
        // 形态 C：常规画作前后进化对照图
        const finalPhoto = await loadImage(resolveMediaUrl(rightImg));
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(84, 250, 732, 412, 24);
        ctx.clip();
        ctx.drawImage(finalPhoto, 84, 250, 732, 412);
        ctx.restore();

        // 下方双对比小图：手绘草图 + AI 初稿
        const [sketchPhoto, draftPhoto] = await Promise.all([
          loadImage(resolveMediaUrl(activeItem.creation.sketchUrl || fallbackSketch)),
          loadImage(resolveMediaUrl(firstVer?.outputUrl || fallbackDraft)),
        ]);

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(84, 686, 354, 199, 20);
        ctx.clip();
        ctx.drawImage(sketchPhoto, 84, 686, 354, 199);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(462, 686, 354, 199, 20);
        ctx.clip();
        ctx.drawImage(draftPhoto, 462, 686, 354, 199);
        ctx.restore();

        ctx.fillStyle = '#64748B';
        ctx.font = '600 20px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText('01 · 纸面手绘原始脑洞', 84, 916);
        ctx.fillText('02 · AI 初稿（孩子主动挑出破绽）', 462, 916);
      }

      // 孩子抓错与修改手记
      ctx.fillStyle = '#E06D3B';
      ctx.font = '600 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText('人类主导铁证 · 小导演的抓错与修改', 84, 980);

      ctx.fillStyle = '#18181B';
      ctx.font = '400 24px -apple-system, "PingFang SC", sans-serif';
      const nextY = drawWrappedText(
        ctx,
        activeItem.reflection?.myChangeText ||
          finalVer?.critiqueReason ||
          '面对 AI 初稿没有盲目接受，主动对照草图指出问题并完成了定向二次迭代。',
        84,
        1024,
        732,
        36,
        4
      );

      // 老师观察手记
      ctx.fillStyle = '#71717A';
      ctx.font = '600 20px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText('主讲观察评语', 84, Math.max(1180, nextY + 28));

      ctx.fillStyle = '#52525B';
      ctx.font = '400 22px -apple-system, "PingFang SC", sans-serif';
      drawWrappedText(
        ctx,
        activeItem.reflection?.teacherComment ||
          '展现出优秀的批判性判断与人机协同主导意识。',
        84,
        Math.max(1218, nextY + 66),
        732,
        34,
        4
      );

      // 底部隐私护栏脚注（附 AI 辅助生成显式合规标识，绝不含私密账单或偷懒计数）
      ctx.fillStyle = '#A1A1AA';
      ctx.font = '500 18px -apple-system, "PingFang SC", sans-serif';
      const peerCount = activeItem.peerFeedbacks?.length ?? 0;
      ctx.fillText(
        `内容由 AI 辅助生成 · 人类小导演把关 · 零真名零正脸${peerCount > 0 ? ` · 收获同伴好奇赞赏 ${peerCount} 次` : ''}`,
        84,
        1398
      );

      const url = canvas.toDataURL('image/png');
      setExportedPosterUrl(url);
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const isWeChatOrMobile = /MicroMessenger|iPhone|iPad|Android/i.test(ua);
      if (!isWeChatOrMobile) {
        try {
          const a = document.createElement('a');
          a.href = url;
          a.download = `KidDirector-${profile.anonCode}-成长画册.png`;
          a.click();
          showToast('已生成并下载无隐私匿名版朋友圈艺术长图！');
        } catch {
          showToast('已生成高清长图，长按或点击弹窗即可保存！');
        }
      } else {
        showToast('长图已就绪！在微信/手机上请长按下方画册图片保存到相册。');
      }
    } catch {
      showToast('长图生成失败，请确认图片已加载完成');
    } finally {
      setExporting(false);
    }
  };

  const handleUnlockTrustPanel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archive || trustUnlocking) return;
    setTrustUnlocking(true);
    setTrustError(null);
    try {
      const verified = await api.verifyParentPin(archive.profile.anonCode, trustPinInput.trim());
      setTrustToken(verified.parentToken);
      const res = await api.getParentTrustSummary(archive.profile.anonCode, verified.parentToken);
      setTrustSummary(res.trust);
      setTrustPinInput('');
      showToast('家长信任面板已解锁（15 分钟后自动上锁）');
    } catch (err) {
      setTrustError(err instanceof Error ? err.message : 'PIN 验证失败');
    } finally {
      setTrustUnlocking(false);
    }
  };

  const handleSwitchParentAgeBand = async (next: AgeBand) => {
    if (!archive) return;
    try {
      const res = await api.updateProfileAgeBand(archive.profile.anonCode, next);
      setArchive((prev) => (prev ? { ...prev, profile: res.profile } : prev));
      setTrustSummary((prev) => (prev ? { ...prev, ageBand: next } : prev));
      showToast(next === 'junior' ? '已切换为 6–7 岁低龄启蒙模式' : '已切换为 8–12 岁标准挑战模式');
    } catch {
      showToast('更新引导模式失败，请稍后重试');
    }
  };

  return (
    <div className="min-h-screen game-world-parent flex flex-col">
      <AppHeader
        active="parent"
        profileCode={profile.anonCode}
        rightSlot={
          <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-bold whitespace-nowrap shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">匿名故事画册 ·</span>
            <span className="font-mono">{profile.anonCode}</span>
          </span>
        }
      />

      {/* 家庭免费 AI 启蒙 4 件套弹窗（绘本 Game-Craft 风格 + Esc/点遮罩关闭） */}
      {showKitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="家庭免费 AI 启蒙 4 件套"
          className="fixed inset-0 z-[60] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowKitModal(false)}
        >
          <div
            className="game-card w-full max-w-md overflow-hidden anim-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-2.5 bg-gradient-to-r from-orange-400 via-amber-400 to-sky-400" />
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[10px] font-black">
                    <Sparkles className="w-3 h-3" />
                    零门槛在家延续好习惯
                  </span>
                  <h3 className="text-lg font-black text-slate-800 mt-1">家庭免费 AI 启蒙 4 件套</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowKitModal(false)}
                  aria-label="关闭启蒙指南"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2.5 text-xs leading-relaxed">
                {[
                  {
                    num: '01',
                    title: '先纸笔、后屏幕原则',
                    desc: '每次让 AI 画画或出主意前，先在 A4 纸上花 5 分钟画草图或列 3 个词，守住孩子的原创大脑。',
                    badge: 'bg-sky-100 text-sky-700',
                    box: 'bg-sky-50/75 border-sky-200/80',
                  },
                  {
                    num: '02',
                    title: '“抓 AI 错”亲子挑战',
                    desc: '不要只表扬“AI 画得真好看”，而是问孩子：“你觉得 AI 哪 2 处没听懂你的话？打算怎么改它？”',
                    badge: 'bg-orange-100 text-orange-700',
                    box: 'bg-orange-50/75 border-orange-200/80',
                  },
                  {
                    num: '03',
                    title: '费曼反讲防搜题偷懒',
                    desc: '遇到难题禁用拍照搜答案；约定好让孩子先当小老师给 AI 讲一遍题意，只允许 AI 给一条线索。',
                    badge: 'bg-violet-100 text-violet-700',
                    box: 'bg-violet-50/75 border-violet-200/80',
                  },
                  {
                    num: '04',
                    title: '每周 15 秒童声复盘',
                    desc: '录下孩子讲解“我改了哪里”的 15 秒原声，一年后就是最珍贵的思维成长档案。',
                    badge: 'bg-emerald-100 text-emerald-700',
                    box: 'bg-emerald-50/75 border-emerald-200/80',
                  },
                ].map((tip) => (
                  <div key={tip.num} className={`p-3.5 rounded-2xl border ${tip.box}`}>
                    <div className="flex items-center gap-2 font-black text-slate-800">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black ${tip.badge}`}>
                        {tip.num}
                      </span>
                      <span>{tip.title}</span>
                    </div>
                    <p className="text-slate-600 font-medium mt-1.5 leading-relaxed">{tip.desc}</p>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowKitModal(false)}
                className="btn-game btn-game-orange w-full h-11 rounded-2xl text-xs font-black"
              >
                我记下啦，今晚试试看
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5 game-scene-enter">
        {/* 顶部精装画册封面抬头条 */}
        <section className="game-card p-5 sm:p-6 bg-gradient-to-r from-amber-50/90 via-white to-sky-50/85 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 rounded-[22px] overflow-hidden border-[3px] border-white shadow-[0_10px_24px_rgba(30,58,108,0.14)] bg-white shrink-0">
              <img
                src="/mascots/director-cheering.jpg"
                alt="闪电猫庆祝"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[11px] font-black">
                  专属档案 {profile.anonCode}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold">
                  <Award className="w-3 h-3 text-orange-500" />
                  {activeItem?.reflection?.teacherBadge || '最敢说“不”质检官'}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[11px] font-bold">
                  获 {activeItem?.reflection?.stickersCount ?? 0} 枚金点子贴纸
                </span>
              </div>
              <h1 className="text-lg sm:text-2xl font-black tracking-tight text-slate-800 sm:truncate leading-snug">
                {profile.nickname}的 AI 创造力成长绘本
              </h1>
              <p className="text-xs font-medium text-slate-500 sm:truncate leading-relaxed flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{activeItem?.sessionTitle || '线下创造力俱乐部 + 居家伴学统一成长记录'}</span>
                <span className="hidden sm:inline text-slate-300">·</span>
                <span className="text-emerald-700 font-bold">零真名零正脸安全守护</span>
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportLongImage}
              className="btn-game btn-game-orange h-10 px-4 rounded-2xl disabled:opacity-50 text-xs font-black inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? '合成中...' : '保存分享长图'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrintCard}
              className="btn-game btn-game-white h-10 px-3.5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5 text-sky-600" />
              <span>打印 / 存 PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setShowKitModal(true)}
              className="btn-game btn-game-gold h-10 px-3.5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>家庭启蒙 4 件套</span>
            </button>
          </div>
        </section>

        {/* 双页展开精装绘本主体（桌面端 7:5 对开页，移动端优雅单列） */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* 左页（7列）：作品翻页器 + 前后进化对比画廊 + 童声宣言 + 孩子把关手记 */}
          <section className="lg:col-span-7 game-card p-5 sm:p-6 space-y-5">
            {/* 作品集锦翻页器（移动端单行紧凑排布，省出宝贵首屏空间） */}
            <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-slate-100">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1">
                {items.map((item, idx) => {
                  const isSelected = idx === selectedIndex;
                  const isHome = item.creation.sourceProduct === 'home';
                  return (
                    <button
                      key={item.creation.id}
                      type="button"
                      onClick={(e) => {
                        setSelectedIndex(idx);
                        e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
                      }}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1 sm:gap-1.5 shrink-0 transition ${
                        isSelected
                          ? 'bg-gradient-to-b from-orange-400 to-orange-500 text-white shadow-[0_3px_0_#c2410c]'
                          : 'bg-sky-50/80 border border-sky-200 text-slate-600 hover:border-orange-300'
                      }`}
                    >
                      <span className="font-mono text-[11px] opacity-85 shrink-0">NO.0{idx + 1}</span>
                      <span
                        title={item.creation.title}
                        className="max-w-[54px] sm:max-w-[168px] truncate"
                      >
                        {item.creation.title}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] shrink-0 ${
                          isSelected
                            ? 'bg-white/25 text-white'
                            : isHome
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-white text-slate-500'
                        }`}
                      >
                        {isHome ? '居家' : '教室'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {items.length > 1 && (
                <div className="no-print hidden sm:flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={selectedIndex <= 0}
                    onClick={() => setSelectedIndex((i) => Math.max(0, i - 1))}
                    aria-label="上一件作品"
                    className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-sky-100 disabled:opacity-40 flex items-center justify-center text-slate-700"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={selectedIndex >= items.length - 1}
                    onClick={() => setSelectedIndex((i) => Math.min(items.length - 1, i + 1))}
                    aria-label="下一件作品"
                    className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-sky-100 disabled:opacity-40 flex items-center justify-center text-slate-700"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* 作品原生展示区（自动适配互动小网页可玩沙箱 / 三格连环故事画 / 前后进化对照图） */}
            {latestHtmlVer?.htmlCode ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black shrink-0">
                      <Gamepad2 className="w-3.5 h-3.5" />
                      可试玩互动小作品
                    </span>
                    <span className="hidden sm:inline font-black text-slate-800 truncate">
                      {activeItem?.creation.title}
                    </span>
                  </div>
                  <div className="no-print flex items-center gap-2 shrink-0">
                    <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-700">
                      零联网安全沙箱 · 点开就能玩
                    </span>
                    <button
                      type="button"
                      onClick={() => setSandboxFullscreen(true)}
                      className="btn-game btn-game-sky px-3 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>全屏试玩</span>
                    </button>
                  </div>
                </div>
                <div className="rounded-2xl overflow-hidden border-2 border-sky-200 bg-white shadow-inner">
                  <iframe
                    title={activeItem?.creation.title || '孩子创作的互动小网页'}
                    sandbox="allow-scripts"
                    srcDoc={latestHtmlVer.htmlCode}
                    className="w-full h-[460px] sm:h-[420px] bg-white"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-500 px-1">
                  <span>这是孩子用自然语言指挥 AI 共创的互动小网页，爸妈可以直接在上面点按试玩！</span>
                  <span className="text-emerald-700 font-extrabold">内容由 AI 辅助生成 · 人类小导演主导创作</span>
                </div>
              </div>
            ) : latestComicVer?.comicPanels && latestComicVer.comicPanels.length === 3 ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-black text-slate-800">
                    三格连环故事画 · {activeItem?.creation.title}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[11px] font-extrabold">
                    主角跨格一致 · 自主编导
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {latestComicVer.comicPanels.map((panel) => {
                    const stageShort = panel.stageLabel.replace(/^第\s*\d+\s*格\s*[·:：-]?\s*/, '').trim();
                    const badgeText = stageShort
                      ? `第 ${panel.panelNo} 格 · ${stageShort}`
                      : `第 ${panel.panelNo} 格`;
                    return (
                      <figure
                        key={panel.panelNo}
                        className="rounded-2xl overflow-hidden border-2 border-sky-100 bg-white shadow-xs flex flex-col"
                      >
                        <div className="relative aspect-[4/3] bg-slate-100">
                          <img
                            src={resolveMediaUrl(panel.imageUrl)}
                            alt={badgeText}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute top-2 left-2 px-2.5 py-0.5 rounded-full bg-slate-900/75 text-white text-[10px] font-extrabold">
                            {badgeText}
                          </span>
                        </div>
                        <figcaption className="p-2.5 text-xs font-medium text-slate-700 leading-relaxed">
                          {panel.caption}
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-black text-slate-800">
                    作品进化对照 · {activeItem?.creation.title}
                  </span>
                  <div className="no-print flex flex-wrap items-center gap-1.5">
                    <div className="flex p-0.5 rounded-xl bg-sky-50 border border-sky-200 shrink-0">
                      <button
                        type="button"
                        onClick={() => setCompareLayout('side')}
                        className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap transition ${
                          compareLayout === 'side' ? 'bg-white shadow-xs text-slate-800' : 'text-slate-500'
                        }`}
                      >
                        双图对照
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompareLayout('curtain')}
                        className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap transition ${
                          compareLayout === 'curtain' ? 'bg-white shadow-xs text-slate-800' : 'text-slate-500'
                        }`}
                      >
                        滑动幕布
                      </button>
                    </div>
                    {hasMultipleVersions && (
                      <div className="flex p-0.5 rounded-xl bg-sky-50 border border-sky-200 shrink-0">
                        <button
                          type="button"
                          onClick={() => setCompareMode('v1_v2')}
                          className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap transition ${
                            compareMode === 'v1_v2' ? 'bg-white shadow-xs text-slate-800' : 'text-slate-500'
                          }`}
                        >
                          初稿 ↔ 终版
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompareMode('sketch_v2')}
                          className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap transition ${
                            compareMode === 'sketch_v2' ? 'bg-white shadow-xs text-slate-800' : 'text-slate-500'
                          }`}
                        >
                          草图 ↔ 终版
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <CompareCurtain
                  leftImage={leftImg}
                  rightImage={rightImg}
                  leftLabel={leftLabel}
                  rightLabel={hasMultipleVersions ? '修改终版' : '初稿作品'}
                  position={sliderPos}
                  onPositionChange={setSliderPos}
                  layout={compareLayout}
                  changeNote={
                    finalVer?.critiqueReason &&
                    finalVer.critiqueReason.trim() !== (activeItem?.reflection?.myChangeText ?? '').trim()
                      ? finalVer.critiqueReason
                      : undefined
                  }
                />
              </div>
            )}

            {/* 15 秒童声宣言波形播放器 */}
            <VoiceDeclarationBar
              audioUrl={activeItem?.reflection?.voiceAudioUrl}
              durationSec={activeItem?.reflection?.voiceDurationSec || 13}
              fallbackSpeakText={`${activeItem?.reflection?.ideaText || ''} ${activeItem?.reflection?.myChangeText || ''}`}
            />

            {/* 孩子亲手把关思考双卡片 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-sky-50/75 border border-sky-200 space-y-1">
                <div className="font-black text-sky-900">01 · 孩子的原始脑洞</div>
                <p className="text-slate-700 leading-relaxed">
                  {activeItem?.reflection?.ideaText || '先在纸上画下自己的想法，再指挥 AI 帮忙实现画面细节。'}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-orange-50/80 border border-orange-200 space-y-1">
                <div className="font-black text-orange-900">02 · 抓到的破绽与修改决定</div>
                <p className="text-slate-700 leading-relaxed">
                  {activeItem?.reflection?.myChangeText ||
                    finalVer?.critiqueReason ||
                    '对照草图发现 AI 初稿问题并提出具体修改指令。'}
                </p>
              </div>
            </div>
          </section>

          {/* 右页（5列）：同伴欣赏 + 回家对话指南 + 老师/AI 成长观察 + 家长记忆管控 */}
          <aside className="lg:col-span-5 space-y-4">
            {/* 同伴欣赏与好奇提问 + 回家怎么聊 */}
            <div className="game-card p-5 space-y-3.5">
              {(activeItem?.peerFeedbacks?.length ?? 0) > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-black text-amber-900">
                    <span className="inline-flex items-center gap-1.5">
                      <MessageCircleHeart className="w-4 h-4 text-orange-500" />
                      小伙伴的真实欣赏与好奇提问
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">
                      {activeItem?.peerFeedbacks?.length} 条互动
                    </span>
                  </div>
                  <div className="space-y-2">
                    {(activeItem?.peerFeedbacks ?? []).slice(0, 3).map((fb) => (
                      <div
                        key={fb.id}
                        className="px-3.5 py-2.5 rounded-2xl bg-amber-50/80 border border-amber-200/90 text-xs text-slate-700 leading-relaxed"
                      >
                        <strong className="text-orange-700">{fb.fromNickname}</strong>
                        <span className="mx-1.5 px-2 py-0.5 rounded-full bg-white border border-amber-200 text-amber-900 text-[10px] font-extrabold">
                          {fb.reactionLabel}
                        </span>
                        {fb.questionText && <span>“{fb.questionText}”</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-3.5 rounded-2xl bg-sky-50/85 border border-sky-200 text-xs text-slate-700 leading-relaxed space-y-1">
                <div className="font-black text-sky-900">今晚回家可以这样和孩子聊</div>
                <p>
                  “你最满意这次指挥 AI 改对的哪一处？如果把这件作品送给爷爷奶奶或好朋友，还想加什么小惊喜？”
                </p>
                {activeItem?.creation.reviewVerdict === 'keep_v1' && (
                  <p className="pt-1 text-[11px] font-extrabold text-amber-800">
                    特别亮点：孩子经过对比后主动决定保留初稿 V1，展现出独立审美判断！
                  </p>
                )}
              </div>
            </div>

            {/* 主讲观察 + AI 成长寄语卡 */}
            <div className="game-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-slate-800">主讲观察与 AI 成长评语</span>
                <button
                  type="button"
                  disabled={aiSummaryLoading}
                  onClick={handleGenerateAiSummary}
                  className="no-print btn-game btn-game-cream px-3 py-1 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 disabled:opacity-60"
                >
                  <Sparkles className="w-3 h-3 text-orange-600" />
                  <span>{aiSummaryLoading ? '生成中...' : aiSummary ? '刷新 AI 观察' : 'AI 生成成长观察'}</span>
                </button>
              </div>
              <p className="text-xs font-medium text-slate-600 leading-relaxed">
                {activeItem?.reflection?.teacherComment ||
                  '孩子在面对 AI 初稿时没有盲目接受，而是主动对照手绘草图精准指出漏洞，并用清晰自然语言完成了二次迭代。'}
              </p>

              {aiSummary && (
                <div className="p-3.5 rounded-2xl bg-orange-50/70 border border-orange-200 space-y-2.5 anim-pop">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-black text-orange-700 inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      AI 温柔成长观察
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white/90 border border-orange-200 font-bold text-orange-700 text-[10px]">
                      伴学成长洞察
                    </span>
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed">{aiSummary.summaryText}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {aiSummary.strengthTags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-0.5 rounded-full bg-white border border-orange-200 text-[11px] font-bold text-slate-700"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-orange-200/70 text-[11px] text-slate-600 leading-relaxed">
                    <strong className="text-slate-800">亲子 5 分钟延伸建议：</strong>
                    {aiSummary.homePlayTip}
                  </div>
                </div>
              )}
            </div>

            {/* 家长可控的「孩子正向兴趣记忆」管理卡（真实可单删/清空/撤销/新增） */}
            <div className="game-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-orange-500" />
                  <span>孩子正向兴趣记忆（家长完全可控）</span>
                </div>
                {profile.interestMemory.length > 0 && (
                  <button
                    type="button"
                    disabled={memoryBusy}
                    onClick={handleClearAllMemories}
                    className="no-print px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 text-[11px] font-extrabold inline-flex items-center gap-1 transition disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>清空全部</span>
                  </button>
                )}
              </div>

              {undoMemories && (
                <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-amber-900">已更新记忆并同步至居家端</span>
                  <button
                    type="button"
                    disabled={memoryBusy}
                    onClick={handleUndoMemories}
                    className="px-2.5 py-0.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-extrabold inline-flex items-center gap-1 hover:bg-amber-100"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>撤销刚才删除</span>
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {profile.interestMemory.length > 0 ? (
                  profile.interestMemory.map((m, idx) => (
                    <span
                      key={`${m}_${idx}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50/90 border border-sky-200 text-xs font-bold text-slate-700"
                    >
                      <span>{m}</span>
                      <button
                        type="button"
                        disabled={memoryBusy}
                        onClick={() => handleRemoveMemoryItem(idx)}
                        aria-label={`删除兴趣记忆 ${m}`}
                        className="no-print w-4 h-4 rounded-full hover:bg-rose-100 text-slate-400 hover:text-rose-600 flex items-center justify-center transition"
                        title="删除这条记忆"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))
                ) : (
                  <span className="text-xs font-medium text-slate-400">
                    当前无留存记忆，可在下方手动添加孩子喜欢的正向主题
                  </span>
                )}
              </div>

              <form onSubmit={handleAddMemoryItem} className="no-print flex items-center gap-2 pt-1">
                <input
                  type="text"
                  maxLength={28}
                  value={newMemoryText}
                  onChange={(e) => setNewMemoryText(e.target.value)}
                  placeholder="添加正向爱好（如：喜欢太空探索与恐龙）"
                  className="flex-1 h-9 px-3 rounded-xl bg-sky-50/70 border border-sky-200 text-xs font-medium focus:outline-none focus:bg-white focus:border-orange-400"
                />
                <button
                  type="submit"
                  disabled={memoryBusy || !newMemoryText.trim()}
                  className="btn-game btn-game-sky h-9 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 disabled:opacity-45 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>添加</span>
                </button>
              </form>

              {!items.some((i) => i.creation.sourceProduct === 'home') && (
                <div className="no-print pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">周末在家也可继续共创同步至本画册</span>
                  <a
                    href={buildPortalUrl('home', '/home')}
                    className="inline-flex items-center gap-1 font-extrabold text-orange-600 hover:underline"
                  >
                    <Home className="w-3.5 h-3.5" />
                    <span>去居家冒险岛 →</span>
                  </a>
                </div>
              )}
            </div>

            {/* V3-5 克制创客实绩印章（公开画册只显正向实绩，零私密账单） */}
            {(profile.badges?.length ?? 0) > 0 && (
              <div className="game-card p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-800 inline-flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-amber-500" />
                    <span>创客实绩印章（真实行为授予）</span>
                  </span>
                  <span className="text-[11px] font-bold text-slate-400">
                    {profile.ageBand === 'junior' ? '低龄启蒙' : '标准挑战'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(profile.badges ?? []).map((b) => (
                    <div
                      key={b.id}
                      className="px-3 py-1.5 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs"
                    >
                      <div className="font-extrabold text-amber-900">{b.title}</div>
                      <div className="text-[11px] text-amber-800/80">{b.subtitle}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* V3-6 分层家长私密信任面板（15 分钟 PIN 解锁，公开画册与分享长图绝不暴露） */}
            <div className="no-print game-card p-5 space-y-3 border-2 border-slate-200/80">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-black text-slate-800 inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-indigo-600" />
                  <span>家长私密信任面板</span>
                </div>
                {trustSummary ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTrustSummary(null);
                      setTrustToken(null);
                    }}
                    className="text-[11px] font-bold text-slate-400 hover:text-slate-700"
                  >
                    立即上锁
                  </button>
                ) : (
                  <span className="text-[11px] font-bold text-slate-400">仅家长 PIN 可见</span>
                )}
              </div>

              {!trustSummary ? (
                <form onSubmit={handleUnlockTrustPanel} className="space-y-2">
                  <p className="text-[11px] font-medium text-slate-500 leading-relaxed">
                    查看今日前台使用时长、费用封顶及分类安全拦截汇总（默认隐藏，绝不写入公开分享长图）。
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={trustPinInput}
                      onChange={(e) => setTrustPinInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="输入家长 PIN（默认 1234）"
                      className="flex-1 h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono focus:outline-none focus:bg-white focus:border-indigo-400"
                    />
                    <button
                      type="submit"
                      disabled={trustUnlocking || trustPinInput.length < 4}
                      className="btn-game btn-game-ink h-9 px-3.5 rounded-xl text-xs font-extrabold disabled:opacity-45 shrink-0"
                    >
                      {trustUnlocking ? '校验中...' : '解锁查看'}
                    </button>
                  </div>
                  {trustError && <div className="text-[11px] font-bold text-rose-600">{trustError}</div>}
                </form>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200/80">
                      <div className="text-[11px] text-slate-500 font-bold">今日前台活跃估时</div>
                      <div className="text-sm font-black text-slate-800 mt-0.5">
                        {trustSummary.foregroundActiveMinutesToday} / {trustSummary.dailyLimitMinutes} 分钟
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200/80">
                      <div className="text-[11px] text-slate-500 font-bold">今日用量与封顶</div>
                      <div className="text-sm font-black text-slate-800 mt-0.5">
                        ¥{(trustSummary.usedCostCentsToday / 100).toFixed(2)} / ¥
                        {(trustSummary.dailyCostCapCents / 100).toFixed(2)}
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <div className="text-[11px] font-extrabold text-slate-700">分类安全守护汇总</div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] font-medium text-slate-600">
                      <div>
                        费曼反偷懒拦截：
                        <strong className="text-slate-800">
                          {trustSummary.protectionStats.feynmanAntiCheatBlocked === null
                            ? '未统计'
                            : `${trustSummary.protectionStats.feynmanAntiCheatBlocked} 次`}
                        </strong>
                      </div>
                      <div>
                        内容安全拦截：
                        <strong className="text-slate-800">
                          {trustSummary.protectionStats.l1SafetyBlocked === null
                            ? '未统计'
                            : `${trustSummary.protectionStats.l1SafetyBlocked} 次`}
                        </strong>
                      </div>
                      <div>
                        人脸/越席拦截：
                        <strong className="text-slate-800">
                          {trustSummary.protectionStats.c1FaceOrSeatBlocked === null
                            ? '未统计'
                            : `${trustSummary.protectionStats.c1FaceOrSeatBlocked} 次`}
                        </strong>
                      </div>
                      <div>
                        危险工具拦截：
                        <strong className="text-slate-800">
                          {trustSummary.protectionStats.toolWhitelistBlocked === null
                            ? '未统计'
                            : `${trustSummary.protectionStats.toolWhitelistBlocked} 次`}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-bold text-slate-500">跨端轻分龄偏好：</span>
                    <div className="inline-flex p-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px]">
                      {(['senior', 'junior'] as const).map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => void handleSwitchParentAgeBand(b)}
                          className={`px-2.5 py-0.5 rounded-full font-extrabold ${
                            trustSummary.ageBand === b
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600 hover:text-slate-800'
                          }`}
                        >
                          {b === 'junior' ? '低龄启蒙' : '标准挑战'}
                        </button>
                      ))}
                    </div>
                  </div>
                  {trustToken && (
                    <div className="text-[10px] text-slate-400">
                      本次授权 15 分钟内有效，退出页面自动失效。
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      <ToastBanner message={message} />

      {/* V3-6 微信/手机端长按保存高清分享长图兜底预览浮层 */}
      {exportedPosterUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="高清成长画册分享长图预览"
          className="no-print fixed inset-0 z-[70] bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setExportedPosterUrl(null)}
        >
          <div
            className="game-card max-w-md w-full max-h-[88vh] flex flex-col overflow-hidden anim-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-sky-100 flex items-center justify-between gap-2 bg-gradient-to-r from-amber-50 via-white to-sky-50">
              <div>
                <div className="text-sm font-black text-slate-800">无隐私成长画册分享长图</div>
                <div className="text-[11px] font-medium text-slate-500">
                  微信/手机端请长按图片保存至相册，电脑端可点下方按钮保存
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExportedPosterUrl(null)}
                aria-label="关闭长图预览"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 bg-slate-50 flex justify-center">
              <img
                src={exportedPosterUrl}
                alt="KidDirector 无隐私匿名成长长图"
                className="w-full h-auto rounded-2xl shadow-md border border-slate-200"
              />
            </div>
            <div className="px-4 py-3 border-t border-slate-100 bg-white flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setExportedPosterUrl(null)}
                className="btn-game btn-game-white px-3.5 py-1.5 rounded-xl text-xs font-bold"
              >
                关闭
              </button>
              <a
                href={exportedPosterUrl}
                download={`KidDirector-${profile.anonCode}-成长画册.png`}
                className="btn-game btn-game-orange px-4 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>下载高清 PNG</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* 家长端互动小网页全屏试玩浮层 */}
      {sandboxFullscreen && latestHtmlVer?.htmlCode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="全屏试玩孩子创作的互动小网页"
          className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
          onClick={() => setSandboxFullscreen(false)}
        >
          <div
            className="game-card w-full max-w-5xl h-[86vh] flex flex-col overflow-hidden anim-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-sky-100 flex items-center justify-between gap-2 bg-gradient-to-r from-sky-50 via-white to-amber-50 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Gamepad2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-sm font-black text-slate-800 truncate">
                  {activeItem?.creation.title || '孩子创作的互动小作品'}
                </span>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                  零联网安全沙箱
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSandboxFullscreen(false)}
                className="btn-game btn-game-white px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>退出全屏</span>
              </button>
            </div>
            <iframe
              title="全屏安全沙箱试玩"
              sandbox="allow-scripts"
              srcDoc={latestHtmlVer.htmlCode}
              className="flex-1 w-full bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
