import React from 'react';
import { Dumbbell, LayoutDashboard, Moon, User, Utensils } from 'lucide-react';
import type { AppTab } from '../types/app';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

interface AppShellProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  displayName: string;
  isDemoMode: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}> = [
  { id: 'dashboard', label: 'Pulpit', shortLabel: 'Pulpit', icon: LayoutDashboard },
  { id: 'food', label: 'Jedzenie', shortLabel: 'Jedzenie', icon: Utensils },
  { id: 'workout', label: 'Trening', shortLabel: 'Trening', icon: Dumbbell },
  { id: 'sleep', label: 'Sen', shortLabel: 'Sen', icon: Moon },
  { id: 'profile', label: 'Profil i cele', shortLabel: 'Profil', icon: User },
];

const TAB_TITLES: Record<AppTab, string> = {
  dashboard: 'PULSEFORGE',
  food: 'Jedzenie AI',
  workout: 'Trening i Trener AI',
  sleep: 'Sen i regeneracja',
  profile: 'Profil i cele',
};

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onChangeTab,
  displayName,
  isDemoMode,
  children,
}) => {
  return (
    <div className="min-h-screen bg-[#0B0B0E] text-[#FAFAFA] flex flex-col lg:flex-row relative overflow-x-clip">
      {/* Subtle top depth behind charcoal surfaces */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-300"
        style={{
          background: 'var(--pf-ambient-bg)',
        }}
      />

      <OfflineIndicator />

      {/* Desktop Left Rail Navigation (Glass) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 z-20 glass-bar border-r border-white/[0.08] px-4 py-6 justify-between">
        <div className="space-y-8">
          <div className="flex items-center gap-3 px-2">
            <img
              src="/assets/aistudio/ikonka_fe120dd4.jpg"
              alt="Logo PULSEFORGE"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
            />
            <span className="text-base font-extrabold tracking-wider font-display text-white whitespace-nowrap">
              PULSEFORGE
            </span>
          </div>

          <nav aria-label="Nawigacja główna" className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white/[0.08] text-white font-semibold border border-white/[0.10]'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <Icon
                    className="w-4 h-4 shrink-0"
                    style={isActive ? { color: 'var(--pf-accent)' } : undefined}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-white/[0.08]">
          <PWAInstallButton compact />
          <div className="px-2 space-y-0.5">
            <p className="text-sm font-medium text-white truncate">{displayName}</p>
            <p className="text-xs text-zinc-500">
              {isDemoMode ? 'Podgląd lokalny' : 'Synchronizacja Firestore'}
            </p>
            <p className="text-[11px] text-zinc-600 pt-1">by smil3k</p>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Top Header (52px glass bar + safe-area top inset for iPhone PWA) */}
      <header className="lg:hidden sticky top-0 z-30 pt-safe glass-bar border-b border-white/[0.08]">
        <div className="h-[52px] px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/aistudio/ikonka_fe120dd4.jpg"
              alt="Logo PULSEFORGE"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover ring-1 ring-white/15 shrink-0"
            />
            <span className="text-sm font-extrabold tracking-wider truncate font-display text-white">
              {TAB_TITLES[activeTab]}
            </span>
          </div>
          <PWAInstallButton compact />
        </div>
      </header>

      {/* Main Content Canvas (bottom spacing clears both mobile nav bar and Floating AI Chat button + iPhone safe-area) */}
      <main className="relative z-10 flex-1 lg:pl-64 pb-[calc(10.5rem+env(safe-area-inset-bottom,0px))] lg:pb-24">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-5 lg:py-8">
          {children}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (Glassmorphism + Neon Active Glow + iPhone Safe Area) */}
      <nav
        aria-label="Dolny pasek nawigacji"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 glass-bar border-t border-white/[0.10] pb-safe"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  isActive ? 'text-white' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full"
                    style={{
                      backgroundColor: 'var(--pf-accent)',
                    }}
                  />
                )}
                <Icon
                  className="w-5 h-5 shrink-0 transition-transform"
                  style={isActive ? { color: 'var(--pf-accent)' } : undefined}
                />
                <span
                  className="text-[11px] font-medium tracking-tight leading-none whitespace-nowrap"
                  style={isActive ? { color: 'var(--pf-accent)' } : undefined}
                >
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
