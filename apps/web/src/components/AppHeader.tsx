'use client';

import Link from 'next/link';
import {
  Home,
  LayoutGrid,
  Monitor,
  Smartphone,
  Sparkles,
  Tablet,
} from 'lucide-react';
import type { ReactNode } from 'react';

export type PortalKey = 'home_hub' | 'student' | 'teacher' | 'screen' | 'home' | 'parent';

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

export function AppHeader({
  active,
  joinCode = '8429',
  sessionId = 'sess_demo',
  profileCode = 'SZ-028',
  alertCount = 0,
  wsConnected,
  dark = false,
  rightSlot,
}: AppHeaderProps) {
  const tabs = [
    { key: 'student' as const, href: `/s/${joinCode}`, label: '学生创作端', icon: Tablet },
    { key: 'teacher' as const, href: `/t/${sessionId}`, label: '教师中控台', icon: LayoutGrid, count: alertCount },
    { key: 'screen' as const, href: `/screen/${sessionId}`, label: '大屏发布会', icon: Monitor },
    { key: 'home' as const, href: '/home', label: '居家 1对1 伴学', icon: Home, dot: true },
    { key: 'parent' as const, href: `/p/${profileCode}`, label: '家长作品集', icon: Smartphone },
  ];

  return (
    <header
      className={`sticky top-0 z-40 border-b backdrop-blur-md ${
        dark
          ? 'bg-[#0E1015]/90 border-white/10 text-[#F4F4F6]'
          : 'bg-white/90 border-[var(--border)] text-[var(--ink)]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 h-12 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5 min-w-0 group">
          <div className="w-7 h-7 rounded-lg bg-[#E06D3B] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-semibold text-sm tracking-tight truncate">KidDirector</span>
            {wsConnected !== undefined && (
              <span
                className={`hidden md:inline-flex items-center gap-1 text-[11px] ${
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
        </Link>

        <nav
          className={`flex items-center p-0.5 rounded-xl border overflow-x-auto no-scrollbar ${
            dark ? 'bg-white/5 border-white/10' : 'bg-[var(--bg)] border-[var(--border)]'
          }`}
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = active === tab.key;
            return (
              <Link
                key={tab.key}
                href={tab.href}
                className={`px-2.5 py-1 rounded-[10px] text-xs font-medium whitespace-nowrap transition flex items-center gap-1.5 ${
                  isActive
                    ? dark
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'bg-white text-[var(--ink)] shadow-sm ring-1 ring-[var(--border)]'
                    : dark
                      ? 'text-white/65 hover:text-white'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {tab.count ? (
                  <span className="ml-0.5 w-4 h-4 rounded-full bg-[#E06D3B] text-white text-[11px] font-semibold inline-flex items-center justify-center">
                    {tab.count}
                  </span>
                ) : null}
                {tab.dot ? <span className="w-1.5 h-1.5 rounded-full bg-[#E06D3B]" /> : null}
              </Link>
            );
          })}
        </nav>

        <div className="hidden sm:flex items-center shrink-0">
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
