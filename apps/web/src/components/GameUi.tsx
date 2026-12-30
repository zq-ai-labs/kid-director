'use client';

import { useRef, type ReactNode } from 'react';
import {
  Award,
  Check,
  Flame,
  RefreshCw,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';
import type { BoardActionCue, FeynmanBoardState } from '@kid-director/shared';
import { BoardActionLayer } from '@/components/BoardActionLayer';

export type FeynmanTopicId = 'meeting' | 'chicken_rabbit' | 'circuit' | 'poetry';

export type MascotMood = 'idle' | 'listening' | 'thinking' | 'cheering';

const MASCOT_IMAGE: Record<MascotMood, string> = {
  idle: '/mascots/director-hero.jpg',
  listening: '/mascots/director-listening.jpg',
  thinking: '/mascots/director-hero.jpg',
  cheering: '/mascots/director-cheering.jpg',
};

const MASCOT_BADGE: Record<MascotMood, { label: string; cls: string }> = {
  idle: { label: '闪电猫小导演 · 随时待命', cls: 'bg-sky-500 text-white' },
  listening: { label: '侧耳倾听中 · 你说我在听', cls: 'bg-[#f06529] text-white' },
  thinking: { label: '灵感运转中 · 马上就好', cls: 'bg-indigo-500 text-white' },
  cheering: { label: '太棒啦 · 发现关键灵感！', cls: 'bg-emerald-500 text-white' },
};

/**
 * 3D 伴学小导演舞台卡（灵感源自步步高 AI 学伴舞台 + Chen Jie 倾听微反馈）
 */
export function MascotStage({
  mood = 'idle',
  speech,
  compact = false,
  actionSlot,
}: {
  mood?: MascotMood;
  speech: string;
  compact?: boolean;
  actionSlot?: ReactNode;
}) {
  const badge = MASCOT_BADGE[mood];
  const imgSrc = MASCOT_IMAGE[mood];

  if (compact) {
    return (
      <div className="game-card-soft px-4 py-3 flex items-center gap-3.5 relative overflow-hidden">
        <div className="relative shrink-0">
          {mood === 'listening' && (
            <span className="absolute -inset-1.5 rounded-full bg-orange-400/35 anim-breathe" />
          )}
          <div className="relative w-14 h-14 rounded-2xl overflow-hidden border-2 border-white shadow-md bg-sky-50">
            <img
              src={imgSrc}
              alt="闪电猫小导演"
              className="w-full h-full object-cover"
              decoding="async"
            />
          </div>
          <span
            className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-white flex items-center justify-center ${
              mood === 'listening'
                ? 'bg-orange-500'
                : mood === 'cheering'
                  ? 'bg-emerald-500'
                  : 'bg-sky-500'
            }`}
          >
            <Sparkles className="w-2.5 h-2.5 text-white" />
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}>
              {badge.label}
            </span>
          </div>
          <p className="text-xs font-medium text-slate-700 mt-1 leading-relaxed line-clamp-2">
            {speech}
          </p>
        </div>
        {actionSlot ? <div className="shrink-0">{actionSlot}</div> : null}
      </div>
    );
  }

  return (
    <div className="relative rounded-[26px] overflow-hidden bg-gradient-to-br from-[#e0f2fe] via-[#f5f3ff] to-[#fff4e6] border-2 border-white p-4 shadow-[inset_0_2px_10px_rgba(255,255,255,0.9)]">
      {/* 背景柔光气泡 */}
      <div className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full bg-sky-300/25 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-10 -left-8 w-36 h-36 rounded-full bg-orange-300/25 blur-2xl" />

      <div className="relative flex flex-col sm:flex-row items-center gap-4">
        {/* 角色立体舞台 */}
        <div className="relative shrink-0 flex flex-col items-center">
          {mood === 'listening' && (
            <span className="pointer-events-none absolute inset-1 rounded-full bg-orange-400/30 anim-breathe" />
          )}
          <div
            className={`relative w-28 h-28 sm:w-32 sm:h-32 rounded-[26px] overflow-hidden border-[3px] border-white shadow-[0_12px_26px_rgba(30,58,108,0.16)] bg-white ${
              mood === 'cheering' ? 'anim-pop' : 'anim-float-slow'
            }`}
          >
            <img
              src={imgSrc}
              alt="闪电猫小导演"
              className="w-full h-full object-cover"
              decoding="async"
            />
          </div>
          {/* 柔和舞台阴影 */}
          <div className="mt-1.5 w-20 h-2 rounded-full bg-sky-200/45 blur-[1px]" />
        </div>

        {/* 角色对话气泡 */}
        <div className="flex-1 min-w-0 space-y-2.5 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold shadow-xs ${badge.cls}`}>
              <Sparkles className="w-3 h-3" />
              <span>{badge.label}</span>
            </span>
          </div>
          <div className="relative rounded-2xl bg-white/95 border-2 border-white px-4 py-3 shadow-[0_6px_16px_rgba(30,58,108,0.08)]">
            <p className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">
              {speech}
            </p>
          </div>
          {actionSlot ? <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">{actionSlot}</div> : null}
        </div>
      </div>
    </div>
  );
}

/**
 * 4 关闯关地图进度条（将干枯的 4 个圆点升级为游戏闯关路线）
 */
export function AdventureStepTrail({
  currentStep,
  steps,
  onSelectStep,
}: {
  currentStep: 1 | 2 | 3 | 4;
  steps: Array<{ n: 1 | 2 | 3 | 4; label: string; subtitle: string }>;
  onSelectStep: (n: 1 | 2 | 3 | 4) => void;
}) {
  return (
    <div
      data-rt-anchor="studio.stepBar"
      className="game-card-soft px-3 py-2.5 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar"
    >
      {steps.map((s, idx) => {
        const done = currentStep > s.n;
        const active = currentStep === s.n;
        return (
          <div key={s.n} className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSelectStep(s.n)}
              className={`btn-game flex items-center gap-2 px-3 py-1.5 rounded-2xl text-xs font-bold transition ${
                active
                  ? 'btn-game-orange'
                  : done
                    ? 'bg-emerald-50 border-2 border-emerald-200 text-emerald-700 shadow-[0_2px_0_#a7f3d0]'
                    : 'bg-slate-50 border-2 border-slate-200/80 text-slate-500 hover:text-slate-700'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black ${
                  active
                    ? 'bg-white/25 text-white'
                    : done
                      ? 'bg-emerald-500 text-white'
                      : 'bg-slate-200 text-slate-600'
                }`}
              >
                {done ? <Check className="w-3 h-3 stroke-[3]" /> : s.n}
              </span>
              <span className="whitespace-nowrap">{s.label}</span>
            </button>
            {idx < steps.length - 1 && (
              <div className="hidden sm:flex items-center gap-0.5">
                <span className={`w-2 h-1 rounded-full ${done ? 'bg-emerald-400' : 'bg-slate-200'}`} />
                <span className={`w-2 h-1 rounded-full ${done ? 'bg-emerald-400' : 'bg-slate-200'}`} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * 浮空微挑战能量球（灵感源自步步高趣学挑战，但 100% 绑定创造力与费曼思维任务，零氪金商城）
 */
export interface QuestBubbleItem {
  id: string;
  reward: string;
  title: string;
  duration: string;
  tone: 'orange' | 'sky' | 'violet' | 'mint';
  onTrigger: () => void;
}

const QUEST_TONE_STYLE: Record<QuestBubbleItem['tone'], string> = {
  orange: 'from-orange-50 to-amber-50 border-orange-200 hover:border-orange-400 text-orange-900',
  sky: 'from-sky-50 to-cyan-50 border-sky-200 hover:border-sky-400 text-sky-900',
  violet: 'from-indigo-50 to-violet-50 border-indigo-200 hover:border-indigo-400 text-indigo-900',
  mint: 'from-emerald-50 to-teal-50 border-emerald-200 hover:border-emerald-400 text-emerald-900',
};

const QUEST_BADGE_STYLE: Record<QuestBubbleItem['tone'], string> = {
  orange: 'bg-orange-500 text-white',
  sky: 'bg-sky-500 text-white',
  violet: 'bg-indigo-500 text-white',
  mint: 'bg-emerald-500 text-white',
};

export function FloatingQuestBar({
  quests,
  onRefresh,
}: {
  quests: QuestBubbleItem[];
  onRefresh?: () => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
          <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
          <span>今日小导演微挑战（点一颗立刻开启）</span>
        </span>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-sky-400 text-[11px] font-semibold text-slate-600 transition"
          >
            <RefreshCw className="w-3 h-3 text-sky-500" />
            <span>换一批</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {quests.map((q, idx) => (
          <button
            key={q.id}
            type="button"
            onClick={q.onTrigger}
            className={`btn-game text-left p-3 rounded-2xl bg-gradient-to-br border-2 shadow-[0_4px_0_rgba(203,213,225,0.65)] transition space-y-1.5 ${QUEST_TONE_STYLE[q.tone]}`}
            style={{ animationDelay: `${idx * 0.25}s` }}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-black ${QUEST_BADGE_STYLE[q.tone]}`}>
                <Star className="w-2.5 h-2.5 fill-current" />
                <span>{q.reward}</span>
              </span>
              <span className="text-[10px] font-bold opacity-70">{q.duration}</span>
            </div>
            <div className="text-xs font-bold leading-snug">{q.title}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * 灵感星光与连创成长条（克制正向激励：绑定真实抓错与费曼实绩）
 */
export function StarEnergyBar({
  stars,
  streakDays = 3,
  badgeTitle,
}: {
  stars: number;
  streakDays?: number;
  badgeTitle: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-gradient-to-r from-amber-50 to-yellow-50 border-2 border-amber-200 shadow-[0_3px_0_#fde68a] text-xs font-extrabold text-amber-900">
        <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
        <span>灵感星 {stars}</span>
      </div>
      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-gradient-to-r from-orange-50 to-rose-50 border-2 border-orange-200 shadow-[0_3px_0_#fed7aa] text-xs font-extrabold text-orange-900">
        <Flame className="w-4 h-4 text-orange-500 fill-orange-400" />
        <span>连创 {streakDays} 天</span>
      </div>
      <div className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-gradient-to-r from-indigo-50 to-sky-50 border-2 border-indigo-200 shadow-[0_3px_0_#c7d2fe] text-xs font-bold text-indigo-900">
        <Award className="w-4 h-4 text-indigo-500" />
        <span>{badgeTitle}</span>
      </div>
    </div>
  );
}

/**
 * 先扬后抑弹跳鼓励贴纸（灵感源自步步高 AI 口语 `Nice try!`）
 */
export function PraiseSticker({
  badge = 'Nice try! 思路很棒',
  message,
  onDismiss,
  actionSlot,
}: {
  badge?: string;
  message: string;
  onDismiss?: () => void;
  actionSlot?: ReactNode;
}) {
  return (
    <div className="anim-pop rounded-[24px] bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 border-2 border-orange-300/80 p-4 shadow-[0_10px_24px_rgba(249,115,22,0.14),0_4px_0_#fdba74] space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-md shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-orange-200 text-[11px] font-black text-orange-600 shadow-xs">
              <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
              <span>{badge}</span>
            </span>
            <p className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">{message}</p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="text-xs font-semibold text-slate-400 hover:text-slate-600 shrink-0"
          >
            收起
          </button>
        )}
      </div>
      {actionSlot ? <div className="pl-13 flex flex-wrap gap-2">{actionSlot}</div> : null}
    </div>
  );
}

/**
 * 4 学科跨区荧光标亮 + 动态 SVG 费曼冒险写字台
 * 融合步步高「AI作文领写」左原题荧光标亮 + 右动态板书的精髓，绝不提前泄答
 */
export function FeynmanAdventureStage({
  topicId,
  board,
  extraCues,
  cuesDisabled = false,
}: {
  topicId: FeynmanTopicId;
  board: FeynmanBoardState;
  extraCues?: BoardActionCue[];
  cuesDisabled?: boolean;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const activeCues = extraCues && extraCues.length > 0 ? extraCues : board.boardCues;
  const highlightKeywords: Record<FeynmanTopicId, string[]> = {
    meeting: ['500 米', '每分钟走 60 米', '每分钟走 40 米', '同时相向出发'],
    chicken_rabbit: ['10 个头', '28 条腿', '2 条腿', '4 条腿'],
    circuit: ['串联', '并联', '拧松拔掉', '另一盏'],
    poetry: ['春风又绿江南岸', '吹', '到', '绿'],
  };

  const renderHighlightedProblem = (text: string) => {
    const keys = highlightKeywords[topicId] ?? [];
    const activeCount = Math.min(keys.length, board.step + 1);
    const activeKeys = keys.slice(0, activeCount);
    let parts: Array<{ text: string; hit: boolean }> = [{ text, hit: false }];
    for (const k of activeKeys) {
      const next: Array<{ text: string; hit: boolean }> = [];
      for (const p of parts) {
        if (p.hit || !p.text.includes(k)) {
          next.push(p);
          continue;
        }
        const split = p.text.split(k);
        split.forEach((seg, idx) => {
          if (seg) next.push({ text: seg, hit: false });
          if (idx < split.length - 1) next.push({ text: k, hit: true });
        });
      }
      parts = next;
    }
    return parts.map((p, idx) =>
      p.hit ? (
        <mark key={idx} className="highlight-marker whitespace-nowrap">
          {p.text}
        </mark>
      ) : (
        <span key={idx}>{p.text}</span>
      )
    );
  };

  return (
    <div
      ref={stageRef}
      className="relative rounded-[24px] bg-gradient-to-br from-[#fffdf7] to-[#fff7ed] border-2 border-amber-200/90 p-3.5 sm:p-5 shadow-[inset_0_2px_0_#ffffff,0_6px_0_#fde68a] space-y-3 sm:space-y-4"
    >
      {/* 模拟步步高写字台：原题纸条 + 荧光黄高亮关键信息 + 声明式跨区锚点 */}
      <div
        data-cue-span="feynman-problem-card"
        className="rounded-2xl bg-white border-2 border-amber-100 p-3.5 shadow-xs space-y-2"
      >
        <div className="flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
            <Sparkles className="w-3 h-3" />
            <span>原题关键线索（随讲解自动荧光标亮）</span>
          </span>
          <span className="font-mono font-bold text-slate-400">STEP {board.step}/3</span>
        </div>
        <div className="text-xs sm:text-sm font-medium text-slate-800 leading-relaxed">
          {renderHighlightedProblem(board.problemText)}
        </div>
        {board.knownFacts.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {board.knownFacts.slice(0, 3).map((fact, idx) => (
              <span
                key={idx}
                data-cue-span={`fact-${idx}`}
                className="px-2.5 py-0.5 rounded-full bg-amber-50/90 border border-amber-200/80 text-[11px] font-bold text-amber-900"
              >
                {fact}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 4 学科专属温润双色动态 SVG 可视化白板 */}
      <div className="rounded-2xl bg-white/90 border-2 border-slate-100 p-3">
        {topicId === 'meeting' && (
          <svg viewBox="0 0 520 124" className="w-full h-auto" xmlns="http://www.w3.org/2000/svg">
            <g data-cue-span="svg-step-1">
              <rect x="26" y="10" width="468" height="22" rx="11" fill="#FEF3C7" />
              <text x="260" y="25" textAnchor="middle" fill="#92400E" fontSize="12" fontWeight="700">
                {board.segmentDiagram?.totalLabel || '总路程 = 500 米（相向而行）'}
              </text>
            </g>
            <line x1="44" y1="68" x2="476" y2="68" stroke="#E2E8F0" strokeWidth="8" strokeLinecap="round" />
            <g data-cue-span="svg-step-2">
              <line
                x1="44"
                y1="68"
                x2={board.solvedByChild ? 304 : board.step >= 2 ? 200 : 120}
                y2="68"
                stroke="#F97316"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <line
                x1={board.solvedByChild ? 304 : board.step >= 2 ? 365 : 415}
                y1="68"
                x2="476"
                y2="68"
                stroke="#0EA5E9"
                strokeWidth="8"
                strokeLinecap="round"
              />
              {board.step >= 2 && !board.solvedByChild && (
                <line
                  x1="205"
                  y1="68"
                  x2="360"
                  y2="68"
                  stroke="#F59E0B"
                  strokeWidth="3"
                  strokeDasharray="6 6"
                  className="anim-dash"
                />
              )}
            </g>
            <circle cx="44" cy="68" r="10" fill="#F97316" stroke="#FFF" strokeWidth="3" />
            <text x="58" y="102" textAnchor="middle" fill="#C2410C" fontSize="12" fontWeight="700">
              小明 60米/分 →
            </text>
            <circle cx="476" cy="68" r="10" fill="#0EA5E9" stroke="#FFF" strokeWidth="3" />
            <text x="458" y="102" textAnchor="middle" fill="#0369A1" fontSize="12" fontWeight="700">
              ← 小红 40米/分
            </text>
            {board.solvedByChild ? (
              <g data-cue-span="svg-step-3">
                <circle cx="304" cy="68" r="11" fill="#10B981" stroke="#FFF" strokeWidth="3" />
                <text x="304" y="50" textAnchor="middle" fill="#047857" fontSize="12" fontWeight="800">
                  ★ 独立攻克相遇点！
                </text>
              </g>
            ) : (
              <text x="260" y="52" textAnchor="middle" fill="#B45309" fontSize="11" fontWeight="700">
                {board.step >= 2 ? '每 1 分钟两人合起来拉近多少米？' : '先用自己的话讲讲两人怎么走？'}
              </text>
            )}
          </svg>
        )}

        {topicId === 'chicken_rabbit' && (
          <svg viewBox="0 0 520 124" className="w-full h-auto" xmlns="http://www.w3.org/2000/svg">
            <g data-cue-span="svg-step-1">
              <rect x="20" y="10" width="220" height="98" rx="16" fill="#FFF7ED" stroke="#FDBA74" strokeWidth="2" />
              <text x="130" y="34" textAnchor="middle" fill="#C2410C" fontSize="13" fontWeight="800">
                假设魔法：全变小鸡？
              </text>
              <text x="130" y="58" textAnchor="middle" fill="#7C2D12" fontSize="11" fontWeight="600">
                10 个头 × 每只 2 条腿 = ? 条腿
              </text>
              <rect x="52" y="72" width="156" height="24" rx="12" fill="#F97316" />
              <text x="130" y="88" textAnchor="middle" fill="#FFF" fontSize="11" fontWeight="700">
                {board.step >= 2 ? '多出来的腿藏在谁身上？' : '先算全是鸡有多少条腿'}
              </text>
            </g>

            <path d="M 250 58 L 274 58" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" strokeDasharray="4 4" className="anim-dash" />

            <g data-cue-span={board.solvedByChild ? 'svg-step-3' : 'svg-step-2'}>
              <rect x="284" y="10" width="216" height="98" rx="16" fill="#F0F9FF" stroke="#7DD3FC" strokeWidth="2" />
              <text x="392" y="34" textAnchor="middle" fill="#0369A1" fontSize="13" fontWeight="800">
                抬脚差值推理板
              </text>
              <text x="392" y="58" textAnchor="middle" fill="#0C4A6E" fontSize="11" fontWeight="600">
                每只兔子比鸡多 (4 - 2) = 2 条腿
              </text>
              <rect x="316" y="72" width="152" height="24" rx="12" fill={board.solvedByChild ? '#10B981' : '#0EA5E9'} />
              <text x="392" y="88" textAnchor="middle" fill="#FFF" fontSize="11" fontWeight="700">
                {board.solvedByChild ? '★ 独立推导出鸡兔数量！' : '待你推理多出的腿能换几只兔'}
              </text>
            </g>
          </svg>
        )}

        {topicId === 'circuit' && (
          <svg viewBox="0 0 520 124" className="w-full h-auto" xmlns="http://www.w3.org/2000/svg">
            {/* 左：串联单车道 */}
            <g data-cue-span="svg-step-1">
              <rect x="18" y="12" width="228" height="100" rx="16" fill="#FFF7ED" stroke="#FDBA74" strokeWidth="2" />
              <text x="132" y="32" textAnchor="middle" fill="#C2410C" fontSize="12" fontWeight="800">
                串联电路（一条独木桥）
              </text>
              <rect x="44" y="48" width="176" height="46" rx="10" fill="none" stroke="#F97316" strokeWidth="3" strokeDasharray={board.step >= 2 ? '6 4' : '0'} />
              <circle cx="96" cy="48" r="11" fill="#FEF08A" stroke="#EA580C" strokeWidth="2.5" />
              <text x="96" y="52" textAnchor="middle" fill="#9A3412" fontSize="10" fontWeight="800">A</text>
              <circle cx="168" cy="48" r="11" fill="#FEF08A" stroke="#EA580C" strokeWidth="2.5" />
              <text x="168" y="52" textAnchor="middle" fill="#9A3412" fontSize="10" fontWeight="800">B</text>
              <text x="132" y="84" textAnchor="middle" fill="#9A3412" fontSize="10" fontWeight="700">
                A 断开后，电流还能绕过去吗？
              </text>
            </g>

            {/* 右：并联双车道 */}
            <g data-cue-span={board.solvedByChild ? 'svg-step-3' : 'svg-step-2'}>
              <rect x="274" y="12" width="228" height="100" rx="16" fill="#F0F9FF" stroke="#7DD3FC" strokeWidth="2" />
              <text x="388" y="32" textAnchor="middle" fill="#0369A1" fontSize="12" fontWeight="800">
                并联电路（两条立交桥）
              </text>
              <rect x="304" y="44" width="168" height="54" rx="10" fill="none" stroke="#0EA5E9" strokeWidth="3" />
              <line x1="304" y1="71" x2="472" y2="71" stroke="#0EA5E9" strokeWidth="3" />
              <circle cx="388" cy="44" r="10" fill="#E0F2FE" stroke="#0284C7" strokeWidth="2.5" />
              <text x="388" y="48" textAnchor="middle" fill="#0369A1" fontSize="10" fontWeight="800">A</text>
              <circle cx="388" cy="71" r="10" fill={board.solvedByChild ? '#34D399' : '#E0F2FE'} stroke="#0284C7" strokeWidth="2.5" />
              <text x="388" y="75" textAnchor="middle" fill="#0369A1" fontSize="10" fontWeight="800">B</text>
              <text x="388" y="109" textAnchor="middle" fill="#0369A1" fontSize="10" fontWeight="700">
                {board.solvedByChild ? '★ 讲透了独立回路！' : '追踪 B 灯泡是否有自己完整回路'}
              </text>
            </g>
          </svg>
        )}

        {topicId === 'poetry' && (
          <svg viewBox="0 0 520 124" className="w-full h-auto" xmlns="http://www.w3.org/2000/svg">
            <rect x="20" y="12" width="480" height="100" rx="18" fill="#F0FDF4" stroke="#86EFAC" strokeWidth="2" />
            <text x="260" y="38" textAnchor="middle" fill="#166534" fontSize="15" fontWeight="800">
              春风又「 ？」江南岸
            </text>
            <g transform="translate(54, 54)" data-cue-span="svg-step-1">
              <rect width="110" height="42" rx="12" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
              <text x="55" y="19" textAnchor="middle" fill="#475569" fontSize="12" fontWeight="800">吹 / 到</text>
              <text x="55" y="34" textAnchor="middle" fill="#94A3B8" fontSize="10">只有风的动作</text>
            </g>
            <g transform="translate(205, 54)" data-cue-span="svg-step-2">
              <rect width="110" height="42" rx="12" fill="#DCFCE7" stroke="#22C55E" strokeWidth="2.5" />
              <text x="55" y="19" textAnchor="middle" fill="#15803D" fontSize="13" fontWeight="900">绿（画笔！）</text>
              <text x="55" y="34" textAnchor="middle" fill="#166534" fontSize="10">
                {board.step >= 2 ? '画面+色彩+生机' : '想象一下眼前画面'}
              </text>
            </g>
            <g transform="translate(356, 54)" data-cue-span="svg-step-3">
              <rect width="110" height="42" rx="12" fill={board.solvedByChild ? '#10B981' : '#FEF3C7'} stroke={board.solvedByChild ? '#059669' : '#F59E0B'} strokeWidth="2" />
              <text x="55" y="19" textAnchor="middle" fill={board.solvedByChild ? '#FFFFFF' : '#92400E'} fontSize="11" fontWeight="800">
                {board.solvedByChild ? '★ 讲出画面感！' : '换你当诗人'}
              </text>
              <text x="55" y="34" textAnchor="middle" fill={board.solvedByChild ? '#ECFDF5' : '#B45309'} fontSize="10">
                {board.solvedByChild ? '独立赏析达成' : '说说你脑中的镜头'}
              </text>
            </g>
          </svg>
        )}
      </div>

      {/* V3-3 声明式纯 SVG 轻矢量跨区高亮与回放层（零网络重看） */}
      <BoardActionLayer cues={activeCues} containerRef={stageRef} disabled={cuesDisabled} />
    </div>
  );
}
