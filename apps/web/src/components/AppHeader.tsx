'use client';

import {
  Home,
  LayoutGrid,
  Monitor,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
} from 'lucide-react';
import type { ReactNode } from 'react';

export type PortalKey = 'home_hub' | 'admin' | 'student' | 'teacher' | 'screen' | 'home' | 'parent';

interface AppHeaderProps {
  active: PortalKey;
  joinCode?: string;
  sessionId?: string;
  profileCode?: string;
  alertCount?: number;
  wsConnected?: boolean;
  dark?: boolean;
  rightSlot?: ReactNode;
}

const PORTAL_META: Record<
  PortalKey,
  { label: string; pillBg: string; iconColor: string; icon: typeof Sparkles }
> = {
  home_hub: { label: '系统管理台', pillBg: 'bg-indigo-50 border-indigo-200 text-indigo-800', iconColor: 'text-indigo-500', icon: ShieldCheck },
  admin: { label: '系统管理台', pillBg: 'bg-indigo-50 border-indigo-200 text-indigo-800', iconColor: 'text-indigo-500', icon: ShieldCheck },
  student: { label: '小导演冒险画室', pillBg: 'bg-orange-50 border-orange-200 text-orange-800', iconColor: 'text-orange-500', icon: Tablet },
  teacher: { label: '教师导演中控台', pillBg: 'bg-sky-50 border-sky-200 text-sky-800', iconColor: 'text-sky-600', icon: LayoutGrid },
  screen: { label: '星光展厅大屏', pillBg: 'bg-white/12 border-white/20 text-white', iconColor: 'text-amber-300', icon: Monitor },
  home: { label: '居家 AI 小伙伴', pillBg: 'bg-violet-50 border-violet-200 text-violet-800', iconColor: 'text-violet-500', icon: Home },
  parent: { label: '成长故事画册', pillBg: 'bg-amber-50 border-amber-200 text-amber-900', iconColor: 'text-orange-500', icon: Smartphone },
};

/**
 * 独立模块顶栏（游戏化立体质感版）：
 * 保持模块严格边界隔离，强化视觉明快度、呼吸感与实时同步反馈。
 */
export function AppHeader({
  active,
  joinCode = '8429',
  alertCount = 0,
  wsConnected,
  dark = false,
  rightSlot,
}: AppHeaderProps) {
  const meta = PORTAL_META[active] ?? PORTAL_META.student;
  const Icon = meta.icon;

  return (
    <header
      className={`sticky top-0 z-40 border-b-2 backdrop-blur-xl ${
        dark
          ? 'bg-[#0d1326]/88 border-white/10 text-[#F4F6FB]'
          : 'bg-white/86 border-white/90 text-slate-800 shadow-[0_6px_22px_rgba(30,58,108,0.06)]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
          <div className="w-8 h-8 rounded-2xl bg-gradient-to-br from-[#ff944d] to-[#ea580c] text-white flex items-center justify-center shrink-0 shadow-[0_3px_0_#c2410c,0_6px_14px_rgba(234,88,12,0.28)]">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="hidden sm:inline font-extrabold text-sm sm:text-base tracking-tight shrink-0">
              KidDirector
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-full border text-xs font-bold whitespace-nowrap shrink-0 ${
                dark ? 'bg-white/12 border-white/15 text-white' : meta.pillBg
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${dark ? 'text-amber-300' : meta.iconColor}`} />
              <span>{meta.label}</span>
              {alertCount > 0 && active === 'teacher' ? (
                <span className="ml-0.5 min-w-4 h-4 px-1 rounded-full bg-orange-500 text-white text-[11px] font-black inline-flex items-center justify-center shadow-xs">
                  {alertCount}
                </span>
              ) : null}
            </span>
            {wsConnected !== undefined && (
              <span
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                  wsConnected
                    ? dark
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : dark
                      ? 'bg-white/10 text-white/60'
                      : 'bg-slate-100 text-slate-500'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    wsConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                  }`}
                />
                {wsConnected ? '实时连线' : '重连中'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {rightSlot ?? (
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold ${
                dark
                  ? 'bg-white/10 text-white/80'
                  : 'bg-sky-50 border border-sky-200 text-sky-800'
              }`}
            >
              教室码 <span className="font-mono font-black">{joinCode}</span>
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
