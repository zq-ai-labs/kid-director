'use client';

import { ArrowRight, Award, Home, Repeat, ShieldCheck, Sparkles, Star, Trophy, Users } from 'lucide-react';
import type { SeatDetail } from '@kid-director/shared';
import { resolveMediaUrl } from '@/lib/api';

interface StudioVictoryProps {
  sessionId: string;
  seatDetail: SeatDetail;
  partnerSeat?: SeatDetail;
  peerWorksCount: number;
  isGalleryAccessible: boolean;
  relaying: boolean;
  fallbackCoverUrl: string;
  onRelayPartner: () => void;
  onEnterGallery: () => void;
  onBackToLobby: () => void;
}

/**
 * 场景 4：通关登台庆祝页（Game Victory Screen）
 * - 强化荣耀勋章墙仪式感，按实际版本数动态匹配鼓励文案避免穿帮
 * - 严格保持单一主 CTA（换搭档接力开拍），学生平板端不暴露教室投屏大屏链接
 */
export function StudioVictory({
  seatDetail,
  partnerSeat,
  peerWorksCount,
  isGalleryAccessible,
  relaying,
  fallbackCoverUrl,
  onRelayPartner,
  onEnterGallery,
  onBackToLobby,
}: StudioVictoryProps) {
  const { seat, creation, reflection } = seatDetail;
  const approvedVers = (creation?.versions ?? []).filter((v) => v.auditStatus === 'approved');
  const versionCount = Math.max(1, approvedVers.length);
  const hasRevised = versionCount >= 2;
  const finalCover = approvedVers[approvedVers.length - 1]?.outputUrl || fallbackCoverUrl;

  const summaryPraise =
    reflection?.myChangeText?.trim() ||
    (hasRevised
      ? `火眼金睛抓住破绽并指挥 AI 迭代打磨 ${versionCount} 个版本，圆满完成小导演把关任务！`
      : '用自己的原创草图和清晰创意指挥 AI 变出首件大作，勇敢登上了星光发布会！');

  return (
    <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <div className="game-card overflow-hidden text-center">
        {/* 顶部荣耀彩带条 */}
        <div className="h-2.5 bg-gradient-to-r from-amber-400 via-orange-500 to-sky-400" />

        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center space-y-3">
            <div className="relative">
              <div className="w-24 h-24 rounded-[28px] overflow-hidden border-[3px] border-white shadow-[0_14px_28px_rgba(30,58,108,0.18)] bg-amber-50 anim-pop">
                <img
                  src="/mascots/director-cheering.jpg"
                  alt="闪电猫欢呼庆祝"
                  className="w-full h-full object-cover"
                />
              </div>
              <span className="absolute -top-2 -right-3 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 text-white text-[10px] font-black border-2 border-white shadow-sm inline-flex items-center gap-1">
                <Trophy className="w-3 h-3" />
                通关成功
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-slate-800 text-balance">
              太酷啦，{seat.nickname}！你的作品已登上星光舞台
            </h1>
            <p className="text-xs sm:text-sm font-medium text-slate-500 max-w-xl leading-relaxed text-balance">
              专属匿名画册 <span className="font-mono font-extrabold text-orange-600">{seat.anonCode}</span> 已自动归档，快把平板交给搭档接力开拍，或去同伴画廊互送赞赏与提问吧！
            </p>

            {/* 荣耀勋章墙（强化通关结算仪式感） */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-extrabold">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                原创脑洞首发
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-extrabold">
                <ShieldCheck className="w-3.5 h-3.5" />
                {hasRevised ? `火眼质检 · 迭代 ${versionCount} 版` : '独立完成首件大作'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-700 text-xs font-extrabold">
                <Award className="w-3.5 h-3.5" />
                {reflection?.teacherBadge || '星光发布会小导演'}
              </span>
            </div>
          </div>

          {/* 作品荣耀名片卡 */}
          <div className="max-w-xl mx-auto rounded-3xl overflow-hidden border-2 border-sky-100 bg-gradient-to-br from-sky-50/70 via-white to-amber-50/50 p-4 flex flex-col sm:flex-row items-center gap-4 text-left shadow-xs">
            <div className="w-full sm:w-44 aspect-[4/3] rounded-2xl overflow-hidden bg-white border-2 border-white shadow-sm shrink-0">
              <img
                src={resolveMediaUrl(finalCover)}
                alt={seat.workTitle}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="space-y-1.5 min-w-0">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-extrabold">
                <Sparkles className="w-3 h-3" />
                {hasRevised ? `共打磨 ${versionCount} 个版本` : '原创首版 · 已登台归档'}
              </span>
              <h2 className="text-base font-black text-slate-800 truncate">{seat.workTitle}</h2>
              <p className="text-xs font-medium text-slate-600 line-clamp-3 leading-relaxed">
                {summaryPraise}
              </p>
            </div>
          </div>

          {/* 清晰单主 CTA + 单次级 CTA + 底部轻量回大厅链 */}
          <div className="max-w-xl mx-auto space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={relaying}
                onClick={onRelayPartner}
                className="btn-game btn-game-orange h-13 px-5 rounded-2xl text-sm font-black inline-flex items-center justify-center gap-2"
              >
                <Repeat className="w-4 h-4" />
                <span>
                  {partnerSeat
                    ? `切到${partnerSeat.seat.nickname}画室`
                    : `换${seat.partnerNickname}接力开拍`}
                </span>
              </button>

              <button
                type="button"
                onClick={onEnterGallery}
                className={`btn-game h-13 px-5 rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-1.5 ${
                  isGalleryAccessible
                    ? 'btn-game-cream text-amber-950'
                    : 'btn-game-white text-slate-700'
                }`}
              >
                <Users className="w-4 h-4 text-sky-600" />
                <span>
                  {peerWorksCount > 0 ? `逛同伴画廊 (${peerWorksCount})` : '逛同伴画廊'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div>
              <button
                type="button"
                onClick={onBackToLobby}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-500 hover:text-sky-700 hover:bg-sky-50 transition"
              >
                <Home className="w-3.5 h-3.5" />
                <span>返回冒险大厅</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
