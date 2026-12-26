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
  { label: string; badge: string; icon: typeof Sparkles }
> = {
  home_hub: { label: '系统管理台', badge: 'Admin', icon: ShieldCheck },
  admin: { label: '系统管理台', badge: 'Admin · :3100', icon: ShieldCheck },
  student: { label: '学生创作端', badge: 'Student Studio', icon: Tablet },
  teacher: { label: '教师中控台', badge: 'Teacher Console', icon: LayoutGrid },
  screen: { label: '教室大屏展厅', badge: 'Gallery Screen', icon: Monitor },
  home: { label: '居家 1对1 伴学', badge: 'Home Companion', icon: Home },
  parent: { label: '家长成长作品集', badge: 'Parent Archive', icon: Smartphone },
};

/**
 * 独立模块顶栏：
 * 每个子系统仅呈现本模块专属身份、实时连接状态与功能区，
 * 不混排其他子系统切换标签，确保学生端/中控台/大屏/家长端/居家端严格边界隔离。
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
      className={`sticky top-0 z-40 border-b backdrop-blur-md ${
        dark
          ? 'bg-[#0E1015]/90 border-white/10 text-[#F4F4F6]'
          : 'bg-white/90 border-[var(--border)] text-[var(--ink)]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 h-12 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#E06D3B] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-sm tracking-tight shrink-0">KidDirector</span>
            <span
              className={`h-3.5 w-px shrink-0 ${dark ? 'bg-white/15' : 'bg-[var(--border)]'}`}
              aria-hidden="true"
            />
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-medium truncate ${
                dark
                  ? 'bg-white/10 text-white'
                  : 'bg-[var(--bg)] border border-[var(--border)] text-[var(--ink)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-[#E06D3B] shrink-0" />
              <span className="truncate">{meta.label}</span>
              {alertCount > 0 && active === 'teacher' ? (
                <span className="ml-0.5 min-w-4 h-4 px-1 rounded-full bg-[#E06D3B] text-white text-[11px] font-semibold inline-flex items-center justify-center">
                  {alertCount}
                </span>
              ) : null}
            </span>
            {wsConnected !== undefined && (
              <span
                className={`hidden md:inline-flex items-center gap-1 text-[11px] shrink-0 ${
                  wsConnected ? 'text-emerald-500' : 'text-[var(--muted)]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    wsConnected ? 'bg-emerald-500' : 'bg-zinc-400'
                  }`}
                />
                {wsConnected ? '实时同步' : '重连中'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {rightSlot ?? (
            <span className={`text-xs ${dark ? 'text-white/55' : 'text-[var(--muted)]'}`}>
              教室码 <span className="font-mono font-semibold">{joinCode}</span>
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
