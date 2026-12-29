'use client';

import { ArrowLeft, Check, LogOut, Mic, Sparkles, Zap } from 'lucide-react';
import type { StudentSeat } from '@kid-director/shared';

export type StudioScene = 'lobby' | 'stage' | 'gallery' | 'victory';

interface StudioHudProps {
  scene: StudioScene;
  joinCode: string;
  connected: boolean;
  seat: StudentSeat;
  step: 1 | 2 | 3 | 4;
  quotaLeft: number;
  totalQuota: number;
  voiceOpen: boolean;
  micActive: boolean;
  onExitClassroom: () => void;
  onBackToLobby: () => void;
  onSelectStep: (step: 1 | 2 | 3 | 4) => void;
  onToggleVoice: () => void;
}

const COMPACT_STEPS: Array<{ n: 1 | 2 | 3 | 4; label: string }> = [
  { n: 1, label: '拍草图' },
  { n: 2, label: '喊创意' },
  { n: 3, label: '抓破绽' },
  { n: 4, label: '登舞台' },
];

/**
 * 唯一 1 行 56px 游戏化顶部 HUD：
 * 彻底告别 5 层工具栏叠罗汉，首屏 85%+ 空间全部还给当前场景。
 */
export function StudioHud({
  scene,
  joinCode,
  connected,
  seat,
  step,
  quotaLeft,
  totalQuota,
  voiceOpen,
  micActive,
  onExitClassroom,
  onBackToLobby,
  onSelectStep,
  onToggleVoice,
}: StudioHudProps) {
  const stationNo = seat.stationNo || seat.groupNo;

  return (
    <header className="sticky top-0 z-40 h-14 bg-white/88 backdrop-blur-xl border-b-2 border-white/80 shadow-[0_6px_20px_rgba(30,58,108,0.06)]">
      <div className="max-w-7xl h-full mx-auto px-3 sm:px-5 flex items-center justify-between gap-2">
        {/* 左侧：游戏级返回 / 品牌标识 */}
        <div className="flex items-center gap-2.5 min-w-0">
          {scene === 'lobby' ? (
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white flex items-center justify-center shadow-[0_3px_0_#c2410c] shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-sm font-black tracking-tight text-slate-800 truncate">
                  少儿 AI 创造力俱乐部
                </div>
                <div className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      connected ? 'bg-emerald-500' : 'bg-amber-400 animate-pulse'
                    }`}
                  />
                  <span>教室 {joinCode}</span>
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={onBackToLobby}
              className="btn-game btn-game-white h-9 px-3.5 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>回大厅</span>
            </button>
          )}
        </div>

        {/* 正中：根据当前场景仅呈现唯一核心定位信息 */}
        <div className="flex items-center justify-center min-w-0">
          {scene === 'stage' && (
            <nav
              aria-label="创作关卡进度"
              data-rt-anchor="studio.stepBar"
              className="flex items-center gap-1 sm:gap-1.5 bg-sky-50/90 border border-sky-200/80 rounded-full p-1"
            >
              {COMPACT_STEPS.map((s) => {
                const isDone = s.n < step;
                const isActive = s.n === step;
                return (
                  <button
                    key={s.n}
                    type="button"
                    onClick={() => onSelectStep(s.n)}
                    className={`h-7 px-2.5 sm:px-3 rounded-full text-xs font-extrabold inline-flex items-center gap-1 transition ${
                      isActive
                        ? 'bg-gradient-to-b from-orange-400 to-orange-500 text-white shadow-[0_2px_0_#c2410c]'
                        : isDone
                          ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200/80'
                          : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {isDone ? (
                      <Check className="w-3 h-3 stroke-[3]" />
                    ) : (
                      <span className="font-mono text-[11px] opacity-80">{s.n}</span>
                    )}
                    <span className="hidden xs:inline sm:inline">{s.label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {scene === 'gallery' && (
            <div className="px-4 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs sm:text-sm font-black text-amber-900">
              全班同伴画廊 · 看展与好奇提问
            </div>
          )}

          {scene === 'victory' && (
            <div className="px-4 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-black text-emerald-800">
              作品已登上星光发布会！
            </div>
          )}
        </div>

        {/* 右侧：克制操作区（大厅：退出教室；场景内：紧凑身份配额 + 按需语音开关） */}
        <div className="flex items-center gap-2 shrink-0">
          {scene === 'lobby' ? (
            <button
              type="button"
              onClick={onExitClassroom}
              className="btn-game btn-game-white h-9 px-3.5 rounded-full text-xs font-extrabold text-slate-600 hover:text-rose-600 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>退出教室</span>
            </button>
          ) : (
            <>
              <div className="hidden md:flex items-center gap-1.5 h-9 px-3 rounded-full bg-slate-50 border border-slate-200/90 text-xs font-extrabold text-slate-700">
                <span className="text-orange-600">{seat.nickname}</span>
                <span className="text-slate-300">·</span>
                <span className="text-[11px] text-slate-500">
                  {String(stationNo).padStart(2, '0')}号工位 {seat.turnSlot}
                </span>
                {scene === 'stage' && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-950 font-mono font-black">
                      <Zap className="w-3 h-3 fill-amber-500 text-amber-700" />
                      {quotaLeft}/{totalQuota}
                    </span>
                  </>
                )}
              </div>

              {scene === 'stage' && (
                <button
                  type="button"
                  onClick={onToggleVoice}
                  className={`btn-game h-9 px-3 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 ${
                    micActive
                      ? 'btn-game-orange'
                      : voiceOpen
                        ? 'btn-game-sky'
                        : 'btn-game-white'
                  }`}
                  title="打开或收起闪电猫语音小助手"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {micActive ? '倾听中' : voiceOpen ? '收起语音' : '语音助手'}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
