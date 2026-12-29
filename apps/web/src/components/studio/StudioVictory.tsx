'use client';

import { ArrowRight, ExternalLink, Home, Repeat, Sparkles, Trophy, Users } from 'lucide-react';
import type { SeatDetail } from '@kid-director/shared';
import { resolveMediaUrl } from '@/lib/api';
import { buildPortalUrl } from '@/lib/portals';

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
 * 第 4 关发布完成后自然流转至此：庆祝成果，顺理成章引导「换搭档接力开拍」「逛同伴画廊」「回大厅」。
 */
export function StudioVictory({
  sessionId,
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
  const finalCover = approvedVers[approvedVers.length - 1]?.outputUrl || fallbackCoverUrl;

  return (
    <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-8">
      <div className="game-card p-6 sm:p-8 space-y-6 text-center">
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
          <h1 className="text-2xl sm:text-3xl font-black text-slate-800">
            太酷啦，{seat.nickname}！你的作品已登上星光舞台
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 max-w-lg">
            专属匿名画册 <span className="font-mono font-extrabold text-orange-600">{seat.anonCode}</span> 已自动归档。
            接下来可以把平板递给搭档开启下半场，或者去画廊给小伙伴送赞提问！
          </p>
        </div>

        <div className="max-w-xl mx-auto rounded-3xl overflow-hidden border-2 border-sky-100 bg-sky-50/50 p-4 flex flex-col sm:flex-row items-center gap-4 text-left">
          <div className="w-full sm:w-44 aspect-[4/3] rounded-2xl overflow-hidden bg-white border border-slate-200 shrink-0">
            <img
              src={resolveMediaUrl(finalCover)}
              alt={seat.workTitle}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-extrabold">
              <Sparkles className="w-3 h-3" />
              共打磨 {Math.max(1, approvedVers.length)} 个版本
            </span>
            <h2 className="text-base font-black text-slate-800 truncate">{seat.workTitle}</h2>
            <p className="text-xs font-medium text-slate-600 line-clamp-3 leading-relaxed">
              {reflection?.myChangeText || '主动对照草图向 AI 发出精准修改指令，圆满完成小导演创作任务！'}
            </p>
          </div>
        </div>

        {/* 3 颗清晰的下一步游戏流转按钮 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            type="button"
            disabled={relaying}
            onClick={onRelayPartner}
            className="btn-game btn-game-orange h-13 px-4 rounded-2xl text-sm font-black inline-flex items-center justify-center gap-1.5"
          >
            <Repeat className="w-4 h-4" />
            <span>
              {partnerSeat
                ? `切到 ${partnerSeat.seat.nickname} 画室`
                : `换 ${seat.partnerNickname} 接力开拍`}
            </span>
          </button>

          <button
            type="button"
            onClick={onEnterGallery}
            className={`btn-game h-13 px-4 rounded-2xl text-sm font-black inline-flex items-center justify-center gap-1.5 ${
              isGalleryAccessible ? 'btn-game-gold' : 'btn-game-white opacity-75'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>逛同伴画廊 ({peerWorksCount})</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onBackToLobby}
            className="btn-game btn-game-sky h-13 px-4 rounded-2xl text-sm font-black inline-flex items-center justify-center gap-1.5"
          >
            <Home className="w-4 h-4" />
            <span>返回冒险大厅</span>
          </button>
        </div>

        <div className="pt-2">
          <a
            href={buildPortalUrl('screen', `/screen/${sessionId}`)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-orange-600 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>在新窗口打开教室星光大屏查看效果</span>
          </a>
        </div>
      </div>
    </div>
  );
}
