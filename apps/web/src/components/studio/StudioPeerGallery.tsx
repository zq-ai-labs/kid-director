'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Check, Heart, MessageCircleHeart, Sparkles } from 'lucide-react';
import {
  COURSE_TEMPLATES,
  PEER_QUESTION_META,
  PEER_REACTION_META,
  type PeerQuestionCode,
  type PeerReactionCode,
  type SeatDetail,
} from '@kid-director/shared';
import { resolveMediaUrl } from '@/lib/api';

interface StudioPeerGalleryProps {
  mySeatId: string;
  clubWorldTitle: string;
  peerWorks: SeatDetail[];
  sendingFeedback: boolean;
  onEnterStage?: () => void;
  onSendFeedback: (
    targetSeatId: string,
    reactionCode: PeerReactionCode,
    questionCode: PeerQuestionCode
  ) => Promise<void>;
}

/**
 * 场景 3：全屏同伴画廊（独立场景，一屏舒展呈现零滚动挤压）
 * 左侧按工位顺序展示已审作品，右侧舒展呈现大图 + 白名单赞赏贴纸 + 双列 6 句好奇提问。
 */
export function StudioPeerGallery({
  mySeatId,
  clubWorldTitle,
  peerWorks,
  sendingFeedback,
  onEnterStage,
  onSendFeedback,
}: StudioPeerGalleryProps) {
  const [selectedSeatId, setSelectedSeatId] = useState<string>(peerWorks[0]?.seat.id ?? '');
  const [reaction, setReaction] = useState<PeerReactionCode>('creative_wow');
  const [question, setQuestion] = useState<PeerQuestionCode>('q_how_idea');

  const activeWork =
    peerWorks.find((w) => w.seat.id === selectedSeatId) ?? peerWorks[0] ?? null;

  useEffect(() => {
    if (!activeWork) return;
    const existing = (activeWork.peerFeedbacks ?? []).find((f) => f.fromSeatId === mySeatId);
    if (existing) {
      setReaction(existing.reactionCode);
      if (existing.questionCode) setQuestion(existing.questionCode);
    } else {
      setReaction('creative_wow');
      setQuestion('q_how_idea');
    }
  }, [activeWork?.seat.id, mySeatId]);

  if (!activeWork) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="game-card p-10 space-y-3">
          <div className="w-20 h-20 mx-auto rounded-3xl overflow-hidden border-2 border-white shadow-md">
            <img src="/mascots/director-hero.jpg" alt="闪电猫" className="w-full h-full object-cover" />
          </div>
          <h2 className="text-xl font-black text-slate-800">画廊正在布置中，小伙伴们还在打磨作品！</h2>
          <p className="text-xs font-medium text-slate-500">
            等其他工位完成审核作品后，这里会自动亮起展品卡片，先回大厅继续创作吧。
          </p>
        </div>
      </div>
    );
  }

  const approvedVers = (activeWork.creation?.versions ?? []).filter(
    (v) => v.auditStatus === 'approved'
  );
  const coverUrl =
    approvedVers[approvedVers.length - 1]?.outputUrl ||
    COURSE_TEMPLATES.find((t) => t.code === activeWork.creation?.templateCode)?.demoFinalUrl ||
    '/demo/v2.jpg';
  const mySent = (activeWork.peerFeedbacks ?? []).find((f) => f.fromSeatId === mySeatId);

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* 展厅世界观小横幅 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">{clubWorldTitle}</h1>
          <p className="text-xs font-medium text-slate-500 mt-0.5">
            按工位顺序平等展出（不做人气排行）· 点选作品后送出 1 枚赞赏贴纸与 1 个好奇问题！
          </p>
        </div>
        {onEnterStage && (
          <button
            type="button"
            onClick={onEnterStage}
            className="btn-game btn-game-sky px-3.5 py-2 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
          >
            <span>回我的创作舞台</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 左侧：作品展品列表（按工位固定排布） */}
        <div className="lg:col-span-4 space-y-3">
          {peerWorks.map((item) => {
            const vers = (item.creation?.versions ?? []).filter((v) => v.auditStatus === 'approved');
            const thumb =
              vers[vers.length - 1]?.outputUrl ||
              COURSE_TEMPLATES.find((t) => t.code === item.creation?.templateCode)?.demoFinalUrl ||
              '/demo/v2.jpg';
            const isSelected = item.seat.id === activeWork.seat.id;
            const sentByMe = (item.peerFeedbacks ?? []).some((f) => f.fromSeatId === mySeatId);

            return (
              <button
                key={item.seat.id}
                type="button"
                onClick={() => setSelectedSeatId(item.seat.id)}
                className={`w-full text-left p-3 rounded-3xl border-2 transition flex items-center gap-3 ${
                  isSelected
                    ? 'bg-white border-orange-400 shadow-[0_6px_0_#fed7aa]'
                    : 'bg-white/80 border-white hover:border-sky-300 shadow-xs'
                }`}
              >
                <div className="w-20 h-16 rounded-2xl overflow-hidden bg-slate-100 shrink-0 border border-slate-200">
                  <img
                    src={resolveMediaUrl(thumb)}
                    alt={item.seat.workTitle}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-black text-slate-800 truncate">
                      {String(item.seat.stationNo || item.seat.groupNo).padStart(2, '0')}号 · {item.seat.nickname}
                    </span>
                    {sentByMe && (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black inline-flex items-center gap-0.5 shrink-0">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                        已送赞
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 truncate">
                    {item.seat.workTitle}
                  </div>
                  <div className="text-[10px] font-bold text-amber-700">
                    共 {vers.length} 版 · 收到 {item.peerFeedbacks?.length ?? 0} 条互动
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* 右侧：作品特写 + 白名单赞赏与好奇提问面板（一屏清爽无滚动） */}
        <div className="lg:col-span-8 game-card p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            <div className="md:col-span-6 space-y-3">
              <div className="aspect-[4/3] rounded-3xl overflow-hidden bg-slate-100 border-2 border-white shadow-md relative">
                <img
                  src={resolveMediaUrl(coverUrl)}
                  alt={activeWork.seat.workTitle}
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-extrabold">
                  导演 {activeWork.seat.nickname} · 质检 {activeWork.seat.partnerNickname}
                </span>
              </div>

              {(activeWork.peerFeedbacks?.length ?? 0) > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-extrabold text-amber-800 flex items-center gap-1">
                    <MessageCircleHeart className="w-3.5 h-3.5 text-orange-500" />
                    <span>大家送出的赞赏与提问</span>
                  </div>
                  {(activeWork.peerFeedbacks ?? []).slice(0, 2).map((fb) => (
                    <div
                      key={fb.id}
                      className="px-3 py-2 rounded-2xl bg-amber-50/85 border border-amber-200 text-xs text-slate-700 leading-snug"
                    >
                      <strong className="text-orange-600">{fb.fromNickname}</strong>
                      <span className="mx-1.5 px-2 py-0.5 rounded-full bg-orange-100 border border-orange-200 text-orange-800 text-[10px] font-black">
                        {fb.reactionLabel}
                      </span>
                      {fb.questionText && <span>“{fb.questionText}”</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="md:col-span-6 space-y-4">
              <div>
                <h2 className="text-lg font-black text-slate-800">{activeWork.seat.workTitle}</h2>
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  {activeWork.reflection?.myChangeText ||
                    approvedVers[approvedVers.length - 1]?.critiqueReason ||
                    '主动思考并指挥 AI 完成的独立创意作品'}
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-extrabold text-slate-700 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                  <span>1. 选一枚正向赞赏贴纸</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(PEER_REACTION_META) as PeerReactionCode[]).map((rk) => (
                    <button
                      key={rk}
                      type="button"
                      onClick={() => setReaction(rk)}
                      className={`py-2 px-3 rounded-2xl text-xs font-extrabold border-2 transition ${
                        reaction === rk
                          ? 'bg-orange-500 text-white border-orange-600 shadow-[0_3px_0_#c2410c]'
                          : 'bg-white text-slate-700 border-sky-100 hover:border-orange-300'
                      }`}
                    >
                      {PEER_REACTION_META[rk].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-extrabold text-slate-700 flex items-center gap-1">
                  <MessageCircleHeart className="w-3.5 h-3.5 text-sky-600" />
                  <span>2. 选 1 个好奇问题送给作者</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {(Object.keys(PEER_QUESTION_META) as PeerQuestionCode[]).map((qk) => (
                    <button
                      key={qk}
                      type="button"
                      onClick={() => setQuestion(qk)}
                      className={`text-left px-2.5 py-2 rounded-2xl text-[11px] font-bold border-2 transition leading-snug ${
                        question === qk
                          ? 'bg-sky-600 text-white border-sky-700 shadow-[0_2px_0_#0369a1]'
                          : 'bg-sky-50/50 text-slate-700 border-sky-100 hover:border-sky-300'
                      }`}
                    >
                      {PEER_QUESTION_META[qk]}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={sendingFeedback}
                onClick={() => void onSendFeedback(activeWork.seat.id, reaction, question)}
                className="btn-game btn-game-orange w-full h-12 rounded-2xl text-sm font-black inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Heart className="w-4 h-4 fill-current" />
                <span>
                  {sendingFeedback
                    ? '送出中...'
                    : mySent
                      ? '更新我送出的赞赏与提问'
                      : '送出赞赏贴纸与好奇提问！'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
