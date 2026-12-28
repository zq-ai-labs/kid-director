'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Award,
  BookOpen,
  Download,
  Printer,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  GrowthArchiveItem,
  GrowthArchiveView,
  ParentGrowthSummaryResponse,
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
  const [showKitModal, setShowKitModal] = useState(false);
  const [aiSummary, setAiSummary] = useState<ParentGrowthSummaryResponse | null>(null);
  const [aiSummaryLoading, setAiSummaryLoading] = useState(false);

  const handleGenerateAiSummary = async () => {
    if (aiSummaryLoading) return;
    setAiSummaryLoading(true);
    try {
      const res = await api.getParentGrowthSummary(profileId);
      setAiSummary(res);
      showToast(`已生成 AI 成长观察评语（${res.llmModel}）`);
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
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--muted)]">
        正在打开 {profileId} 成长画册...
      </div>
    );
  }

  if (error || !archive) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="text-lg font-semibold">{error || '成长档案不存在'}</div>
        <Link href="/p/SZ-028" className="px-4 py-2 rounded-xl bg-[#E06D3B] text-white text-xs font-medium">
          查看演示档案 SZ-028
        </Link>
      </div>
    );
  }

  const { profile, items } = archive;
  const activeItem: GrowthArchiveItem | undefined = items[selectedIndex] ?? items[0];
  const versions = activeItem?.creation.versions ?? [];
  const firstVer = versions[0];
  const finalVer = versions[versions.length - 1];

  const hasMultipleVersions = versions.length >= 2;
  const effectiveCompareMode = hasMultipleVersions ? compareMode : 'sketch_v2';
  const leftImg =
    effectiveCompareMode === 'sketch_v2'
      ? activeItem?.creation.sketchUrl || '/demo/sketch.jpg'
      : firstVer?.outputUrl || '/demo/v1.jpg';
  const leftLabel = effectiveCompareMode === 'sketch_v2' ? '纸面草图' : 'AI 初稿';
  const rightImg = finalVer?.outputUrl || '/demo/v2.jpg';

  const handleExportLongImage = async () => {
    if (!activeItem || exporting) return;
    setExporting(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 1480;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('浏览器不支持画布导出');

      // 温润画册背景
      ctx.fillStyle = '#F6F5F2';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 白色高定主体卡
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(42, 42, 816, 1396, 36);
      ctx.fill();
      ctx.strokeStyle = '#E7E5E0';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 抬头
      ctx.fillStyle = '#E06D3B';
      ctx.font = '600 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText('KIDDIRECTOR · 少儿 AI 创造力数字成长档案', 84, 110);

      ctx.fillStyle = '#18181B';
      ctx.font = '700 44px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(`${profile.nickname}的创作进化录`, 84, 170);

      ctx.fillStyle = '#71717A';
      ctx.font = '500 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(
        `匿名档案号：${profile.anonCode}  ·  荣誉徽章：${activeItem.reflection?.teacherBadge || '最敢说“不”质检官'}`,
        84,
        214
      );

      // 绘制终版高清大图
      const finalPhoto = await loadImage(resolveMediaUrl(rightImg));
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(84, 250, 732, 412, 24);
      ctx.clip();
      ctx.drawImage(finalPhoto, 84, 250, 732, 412);
      ctx.restore();

      // 下方双对比小图：手绘草图 + AI 初稿
      const [sketchPhoto, draftPhoto] = await Promise.all([
        loadImage(resolveMediaUrl(activeItem.creation.sketchUrl || '/demo/sketch.jpg')),
        loadImage(resolveMediaUrl(firstVer?.outputUrl || '/demo/v1.jpg')),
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

      ctx.fillStyle = '#71717A';
      ctx.font = '600 20px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText('01 · 纸面手绘原始脑洞', 84, 916);
      ctx.fillText('02 · AI 初稿（孩子主动挑出破绽）', 462, 916);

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

      // 底部隐私护栏脚注
      ctx.fillStyle = '#A1A1AA';
      ctx.font = '500 18px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(
        '零注册匿名档案 · 不含真实姓名、学校与儿童正脸 · KidDirector 开源公益项目',
        84,
        1398
      );

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `KidDirector-${profile.anonCode}-成长画册.png`;
      a.click();
      showToast('已生成并下载无隐私匿名版朋友圈艺术长图！');
    } catch {
      showToast('长图生成失败，请确认图片已加载完成');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        active="parent"
        profileCode={profile.anonCode}
        rightSlot={
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            匿名隐私画册 · {profile.anonCode}
          </span>
        }
      />

      {/* 家庭免费 AI 启蒙 4 件套弹窗 */}
      {showKitModal && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[var(--border)] rounded-3xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-[#E06D3B]">零门槛在家延续好习惯</div>
                <h3 className="text-lg font-semibold mt-0.5">家庭免费 AI 启蒙 4 件套</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowKitModal(false)}
                className="w-8 h-8 rounded-full bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs leading-relaxed">
              <div className="p-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--border)]">
                <div className="font-semibold text-[var(--ink)]">01 · 先纸笔、后屏幕原则</div>
                <p className="text-[var(--muted)] mt-1">
                  每次让 AI 画画或出主意前，先在 A4 纸上花 5 分钟画草图或列 3 个词，守住孩子的原创大脑。
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--border)]">
                <div className="font-semibold text-[var(--ink)]">02 · “抓 AI 错”亲子挑战</div>
                <p className="text-[var(--muted)] mt-1">
                  不要表扬“AI 画得真好看”，而是问孩子：“你觉得 AI 哪 2 处没听懂你的话？打算怎么改它？”
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--border)]">
                <div className="font-semibold text-[var(--ink)]">03 · 费曼反讲防搜题偷懒</div>
                <p className="text-[var(--muted)] mt-1">
                  遇到难题禁用拍照搜答案；约定好让孩子先当小老师给 AI 讲一遍题意，只允许 AI 给一条线索。
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--border)]">
                <div className="font-semibold text-[var(--ink)]">04 · 每周 15 秒童声复盘</div>
                <p className="text-[var(--muted)] mt-1">
                  录下孩子讲解“我改了哪里”的 15 秒原声，一年后就是最珍贵的思维成长档案。
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowKitModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#18181B] text-white text-xs font-medium"
            >
              我记下啦
            </button>
          </div>
        </div>
      )}

      <main className="max-w-5xl w-full mx-auto px-4 py-7 flex flex-col lg:flex-row items-center lg:items-start justify-center gap-10">
        {/* 极简钛金属 iPhone H5 画册视图 */}
        <div className="w-full max-w-[404px] rounded-[44px] bg-[#16181D] p-2.5 shadow-[0_24px_70px_rgba(0,0,0,0.20)] ring-1 ring-white/10">
          <div className="rounded-[35px] bg-white text-[var(--ink)] overflow-hidden">
            {/* 极简状态栏 */}
            <div className="pt-3 pb-2.5 px-6 flex items-center justify-between text-xs border-b border-[var(--border)]">
              <span className="font-mono font-semibold">{profile.anonCode}</span>
              <div className="w-20 h-5 rounded-full bg-black" />
              <span className="text-[var(--muted)] font-medium">成长档案</span>
            </div>

            <div className="p-5 space-y-5">
              {/* 画册抬头 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                  <span>{activeItem?.sessionTitle || 'KidDirector 少儿 AI 创造力成长档案'}</span>
                  <span className="font-mono">NO.0{items.length}</span>
                </div>
                <h1 className="text-xl font-semibold tracking-tight">{profile.nickname}的 AI 成长档案</h1>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E06D3B]/10 text-[#E06D3B] text-xs font-medium">
                    <Award className="w-3.5 h-3.5" />
                    {activeItem?.reflection?.teacherBadge || '最敢说“不”质检官'}
                  </span>
                  <span className="text-xs text-[var(--muted)]">
                    获 {activeItem?.reflection?.stickersCount ?? 0} 枚同伴金点子
                  </span>
                </div>
              </div>

              {/* 真实画作前后对照（默认完整双图对照，支持切换滑动幕布） */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--muted)]">
                    {compareLayout === 'side' ? '前后对照，看孩子如何改对 AI' : '左右拖动，看孩子如何改对 AI'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <div className="flex p-0.5 rounded-lg bg-[var(--bg)] border border-[var(--border)]">
                      <button
                        type="button"
                        onClick={() => setCompareLayout('side')}
                        className={`px-2 py-0.5 rounded-md font-medium transition ${
                          compareLayout === 'side' ? 'bg-white shadow-sm text-[var(--ink)]' : 'text-[var(--muted)]'
                        }`}
                      >
                        双图
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompareLayout('curtain')}
                        className={`px-2 py-0.5 rounded-md font-medium transition ${
                          compareLayout === 'curtain' ? 'bg-white shadow-sm text-[var(--ink)]' : 'text-[var(--muted)]'
                        }`}
                      >
                        幕布
                      </button>
                    </div>
                    <div className="flex p-0.5 rounded-lg bg-[var(--bg)] border border-[var(--border)]">
                      <button
                        type="button"
                        onClick={() => setCompareMode('v1_v2')}
                        className={`px-2 py-0.5 rounded-md font-medium transition ${
                          compareMode === 'v1_v2' ? 'bg-white shadow-sm text-[var(--ink)]' : 'text-[var(--muted)]'
                        }`}
                      >
                        初稿↔终版
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompareMode('sketch_v2')}
                        className={`px-2 py-0.5 rounded-md font-medium transition ${
                          compareMode === 'sketch_v2'
                            ? 'bg-white shadow-sm text-[var(--ink)]'
                            : 'text-[var(--muted)]'
                        }`}
                      >
                        草图↔终版
                      </button>
                    </div>
                  </div>
                </div>

                <CompareCurtain
                  leftImage={leftImg}
                  rightImage={rightImg}
                  leftLabel={leftLabel}
                  rightLabel="修改终版"
                  position={sliderPos}
                  onPositionChange={setSliderPos}
                  layout={compareLayout}
                  changeNote={activeItem?.reflection?.myChangeText || finalVer?.critiqueReason || undefined}
                  compact
                />
              </div>

              {/* 极简童声音频卡 */}
              <VoiceDeclarationBar
                audioUrl={activeItem?.reflection?.voiceAudioUrl}
                durationSec={activeItem?.reflection?.voiceDurationSec || 13}
                fallbackSpeakText={`${activeItem?.reflection?.ideaText || ''} ${activeItem?.reflection?.myChangeText || ''}`}
              />

              {/* 老师观察手记 + DeepSeek AI 成长观察报告 */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">主讲观察与 AI 成长评语</span>
                  <button
                    type="button"
                    disabled={aiSummaryLoading}
                    onClick={handleGenerateAiSummary}
                    className="no-print px-2.5 py-1 rounded-full bg-[#E06D3B]/10 hover:bg-[#E06D3B]/15 text-[#E06D3B] text-[11px] font-medium inline-flex items-center gap-1 transition disabled:opacity-60"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{aiSummaryLoading ? 'AI 观察生成中...' : aiSummary ? '刷新 AI 观察' : 'AI 生成成长观察'}</span>
                  </button>
                </div>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  {activeItem?.reflection?.teacherComment ||
                    '孩子在面对 AI 初稿时没有盲目接受，而是主动对照手绘草图精准指出漏洞，并用清晰自然语言完成了二次迭代。'}
                </p>

                {aiSummary && (
                  <div className="p-3.5 rounded-2xl bg-[var(--bg)] border border-[#E06D3B]/30 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#E06D3B] inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        AI 温柔成长观察
                      </span>
                      <span className="font-mono text-[var(--muted)]">{aiSummary.llmModel}</span>
                    </div>
                    <p className="text-xs text-[var(--ink)] leading-relaxed">{aiSummary.summaryText}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {aiSummary.strengthTags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-full bg-white border border-[var(--border)] text-[11px] font-medium text-[var(--ink)]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-[var(--border)] text-[11px] text-[var(--muted)] leading-relaxed">
                      <strong className="text-[var(--ink)]">今晚亲子 5 分钟建议：</strong>
                      {aiSummary.homePlayTip}
                    </div>
                  </div>
                )}
              </div>

              {/* 教室 + 居家双轨统一作品时间线 */}
              <div className="pt-3 border-t border-[var(--border)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">个人作品成长线（教室 + 居家统一档案）</span>
                  <span className="text-[11px] font-mono text-[var(--muted)]">{items.length} 件作品</span>
                </div>
                <div className="space-y-1.5">
                  {items.map((item, idx) => {
                    const isSelected = idx === selectedIndex;
                    const isHome = item.creation.sourceProduct === 'home';
                    return (
                      <button
                        key={item.creation.id}
                        type="button"
                        onClick={() => setSelectedIndex(idx)}
                        className={`w-full flex items-center justify-between text-xs py-2 px-2.5 rounded-xl transition text-left ${
                          isSelected
                            ? 'bg-[#E06D3B]/8 ring-1 ring-[#E06D3B]/35'
                            : 'hover:bg-[var(--bg)]'
                        }`}
                      >
                        <span className="flex items-center gap-2 font-medium min-w-0 truncate">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isHome ? 'bg-emerald-500' : 'bg-[#E06D3B]'
                            }`}
                          />
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] shrink-0 ${
                              isHome
                                ? 'bg-emerald-500/12 text-emerald-700 font-medium'
                                : 'bg-[var(--bg)] border border-[var(--border)] text-[var(--muted)]'
                            }`}
                          >
                            {isHome ? '居家 Live' : '线下课'}
                          </span>
                          <span className="truncate">{item.creation.title}</span>
                        </span>
                        <span className="text-[11px] text-emerald-600 shrink-0 ml-2">已收录</span>
                      </button>
                    );
                  })}

                  {!items.some((i) => i.creation.sourceProduct === 'home') && (
                    <a
                      href={buildPortalUrl('home', '/home')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-xl text-[var(--muted)] hover:bg-[var(--bg)] transition"
                    >
                      <span className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full border border-[var(--border)]" />
                        居家 1对1 创作作品（前往居家端同步点亮）
                      </span>
                      <span className="text-[#E06D3B]">去体验 →</span>
                    </a>
                  )}
                </div>
              </div>

              {/* 底部操作按钮（分享长图 + 打印/PDF纪念卡 + 启蒙资源包） */}
              <div className="no-print space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={handleExportLongImage}
                    className="py-2.5 rounded-xl bg-[#18181B] hover:opacity-90 disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{exporting ? '合成中...' : '保存分享长图'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintCard}
                    className="py-2.5 rounded-xl bg-white border border-[var(--border)] hover:border-[#E06D3B] text-xs font-medium flex items-center justify-center gap-1.5 transition"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#E06D3B]" />
                    <span>打印 / 存 PDF 卡</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowKitModal(true)}
                  className="w-full py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] hover:border-zinc-400 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>领取家庭免费 AI 启蒙 4 件套</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 右侧极简杂志风设计说明 + 共享记忆透视 */}
        <div className="w-full lg:max-w-sm space-y-6 pt-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-[#E06D3B]">
              Unified Growth Archive
            </div>
            <h2 className="text-xl font-semibold tracking-tight mt-1.5">
              为什么这份画册能让家长真正放心并主动分享？
            </h2>
          </div>

          <div className="space-y-5 text-sm">
            <div className="space-y-1">
              <div className="font-medium">01 · 一滑可见的“反变懒”铁证</div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                亲手把粗糙的 V1 初稿或纸面手绘草图滑到精美的修改终版，家长一眼看懂：不是 AI 替孩子做完，而是孩子主导把关了每一次迭代。
              </p>
            </div>
            <div className="h-px bg-[var(--border)]" />
            <div className="space-y-1">
              <div className="font-medium">02 · 高定画册审美，零隐私顾虑</div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                全程使用匿名代号（如 {profile.anonCode} / {profile.nickname}），不采集真实姓名、学校与儿童正脸，一键导出朋友圈长图体面且安心。
              </p>
            </div>
            <div className="h-px bg-[var(--border)]" />
            <div className="space-y-1">
              <div className="font-medium">03 · 线下教室 + 居家伴学统一时间线</div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                无论在周末公益教室（Product A）还是日常居家书桌（Product B），孩子的作品、童声与修改思辨都沉淀在同一个档案下。
              </p>
            </div>
          </div>

          {/* 透明正向兴趣记忆展示 */}
          <div className="rounded-2xl bg-white border border-[var(--border)] p-4 space-y-2.5">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#E06D3B]" />
              <span>已沉淀的正向兴趣记忆（家长随时可清空）</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {profile.interestMemory.length > 0 ? (
                profile.interestMemory.map((m) => (
                  <span
                    key={m}
                    className="px-2.5 py-1 rounded-full bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--muted)]"
                  >
                    {m}
                  </span>
                ))
              ) : (
                <span className="text-xs text-[var(--muted)]">当前无留存记忆</span>
              )}
            </div>
          </div>
        </div>
      </main>

      <ToastBanner message={message} />
    </div>
  );
}
