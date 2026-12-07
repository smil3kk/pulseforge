import React from 'react';

interface AppSkeletonProps {
  mode: 'boot' | 'profile-sync';
}

export const AppShellSkeleton: React.FC<AppSkeletonProps> = ({ mode }) => {
  const ariaLabel =
    mode === 'boot'
      ? 'Wczytywanie aplikacji PULSEFORGE'
      : 'Synchronizacja profilu i celów PULSEFORGE';

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={ariaLabel}
      className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col lg:flex-row relative overflow-hidden"
    >
      {/* Subtle themed ambient backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{ background: 'var(--pf-ambient-bg)' }}
      />

      {/* Desktop Sidebar Skeleton */}
      <aside
        aria-hidden="true"
        className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 z-10 glass-bar border-r border-white/[0.08] px-4 py-6 justify-between"
      >
        <div className="space-y-8">
          <div className="flex items-center gap-3 px-2">
            <img
              src="/assets/aistudio/ikonka_fe120dd4.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover ring-1 ring-white/15 shrink-0 opacity-90"
            />
            <span className="text-base font-extrabold tracking-wider font-display text-white">
              PULSEFORGE
            </span>
          </div>
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-11 rounded-2xl pf-skeleton border border-white/[0.05]"
              />
            ))}
          </div>
        </div>
        <div className="space-y-2 pt-4 border-t border-white/[0.08]">
          <div className="h-4 w-28 rounded-lg pf-skeleton" />
          <div className="h-3 w-36 rounded-lg pf-skeleton" />
        </div>
      </aside>

      {/* Mobile Compact Header Skeleton */}
      <header
        aria-hidden="true"
        className="lg:hidden sticky top-0 z-20 pt-safe glass-bar border-b border-white/[0.08]"
      >
        <div className="h-[52px] px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/ikonka_fe120dd4.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover ring-1 ring-white/15 shrink-0"
            />
            <span className="text-sm font-extrabold tracking-wider font-display text-white">
              PULSEFORGE
            </span>
          </div>
          <div className="h-8 w-24 rounded-xl pf-skeleton" />
        </div>
      </header>

      {/* Main Content Skeleton */}
      <main
        aria-hidden="true"
        className="relative z-10 flex-1 lg:pl-64 pb-24 lg:pb-12"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-8 space-y-6">
          {/* Heading + Day Mode Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-2">
              <div className="h-7 w-48 rounded-xl pf-skeleton" />
              <div className="h-4 w-64 rounded-lg pf-skeleton" />
            </div>
            <div className="h-11 w-56 rounded-2xl pf-skeleton" />
          </div>

          {/* Hero Rings Card Skeleton */}
          <div className="glass-card rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="w-40 h-40 rounded-full pf-skeleton shrink-0 border border-white/[0.07]" />
              <div className="w-full flex-1 space-y-3.5">
                <div className="h-5 w-44 rounded-lg pf-skeleton" />
                <div className="grid grid-cols-3 gap-3">
                  <div className="h-20 rounded-2xl pf-skeleton" />
                  <div className="h-20 rounded-2xl pf-skeleton" />
                  <div className="h-20 rounded-2xl pf-skeleton" />
                </div>
                <div className="h-10 w-full rounded-2xl pf-skeleton" />
              </div>
            </div>
          </div>

          {/* 2-Column Secondary Cards Skeleton */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="glass-card rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="h-5 w-36 rounded-lg pf-skeleton" />
                <div className="h-5 w-16 rounded-lg pf-skeleton" />
              </div>
              <div className="h-3 w-full rounded-full pf-skeleton" />
              <div className="grid grid-cols-2 gap-2.5">
                <div className="h-12 rounded-2xl pf-skeleton" />
                <div className="h-12 rounded-2xl pf-skeleton" />
              </div>
            </div>

            <div className="glass-card rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="h-5 w-40 rounded-lg pf-skeleton" />
                <div className="h-5 w-20 rounded-lg pf-skeleton" />
              </div>
              <div className="h-14 w-full rounded-2xl pf-skeleton" />
              <div className="h-11 w-full rounded-2xl pf-skeleton" />
            </div>
          </div>
        </div>
      </main>

      {/* Mobile Bottom Nav Skeleton */}
      <div
        aria-hidden="true"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-20 glass-bar border-t border-white/[0.08] pb-safe"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-3 items-center gap-3">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div key={idx} className="h-8 rounded-xl pf-skeleton" />
          ))}
        </div>
      </div>

      <span className="sr-only">{ariaLabel}</span>
    </div>
  );
};

export const TabViewSkeleton: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Wczytywanie widoku PULSEFORGE"
    className="space-y-6 min-w-0"
  >
    <div className="space-y-2">
      <div className="h-7 w-40 rounded-xl pf-skeleton" />
      <div className="h-4 w-60 rounded-lg pf-skeleton" />
    </div>
    <div className="glass-card rounded-3xl p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="h-5 w-44 rounded-lg pf-skeleton" />
        <div className="h-5 w-16 rounded-lg pf-skeleton" />
      </div>
      <div className="h-14 w-full rounded-2xl pf-skeleton" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-12 rounded-2xl pf-skeleton" />
        <div className="h-12 rounded-2xl pf-skeleton" />
      </div>
    </div>
    <div className="glass-card rounded-3xl p-5 space-y-3">
      <div className="h-5 w-36 rounded-lg pf-skeleton" />
      <div className="h-14 w-full rounded-2xl pf-skeleton" />
      <div className="h-14 w-full rounded-2xl pf-skeleton" />
    </div>
    <span className="sr-only">Wczytywanie widoku PULSEFORGE</span>
  </div>
);

export const PlanListSkeleton: React.FC = () => (
  <section
    role="status"
    aria-busy="true"
    aria-label="Wczytywanie planów treningowych"
    className="glass-card rounded-3xl p-5 space-y-4"
  >
    <div className="flex items-center justify-between gap-3">
      <div className="h-5 w-44 rounded-lg pf-skeleton" />
      <div className="h-9 w-24 rounded-xl pf-skeleton" />
    </div>
    <div className="space-y-2.5">
      <div className="h-16 w-full rounded-2xl pf-skeleton" />
      <div className="h-16 w-full rounded-2xl pf-skeleton" />
    </div>
    <span className="sr-only">Wczytywanie planów treningowych</span>
  </section>
);
