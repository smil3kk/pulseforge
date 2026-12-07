import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { DailyCalorieAdjustment, DayType, SleepLog } from '../types/app';
import { formatDaysCountPolish, formatSignedKcal } from '../utils/calorieBalance';
import { triggerHaptic } from '../utils/haptics';
import type { DailyNutritionSummary } from '../utils/nutrition';
import { ActiveMacroTargetPill } from './ActiveMacroTargetPill';

interface FitnessRingsProps {
  summary: DailyNutritionSummary;
  latestSleep: SleepLog | null;
  dayType?: DayType;
  upcomingAdjustments?: DailyCalorieAdjustment[];
  onResetCalorieAdjustments?: (scope: 'today' | 'upcoming' | 'all') => Promise<void>;
}

interface RingMetric {
  id: string;
  label: string;
  valueText: string;
  targetText: string;
  pct: number;
  color: string;
  trackColor: string;
}

export const FitnessRings: React.FC<FitnessRingsProps> = ({
  summary,
  latestSleep,
  dayType = 'training',
  upcomingAdjustments = [],
  onResetCalorieAdjustments,
}) => {
  const [mounted, setMounted] = useState(false);
  const [resettingAdjustment, setResettingAdjustment] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const handleResetAdjustment = async (scope: 'today' | 'upcoming' | 'all') => {
    if (!onResetCalorieAdjustments || resettingAdjustment) return;
    setResettingAdjustment(true);
    try {
      await onResetCalorieAdjustments(scope);
      triggerHaptic(10);
    } finally {
      setResettingAdjustment(false);
    }
  };

  const recoveryPct = latestSleep ? Math.min(100, Math.round((latestSleep.recoveryScore / 10) * 100)) : 0;

  const metrics: RingMetric[] = [
    {
      id: 'kcal',
      label: 'Kalorie',
      valueText: `${summary.eatenKcal}`,
      targetText: `/ ${summary.goalKcal} kcal`,
      pct: summary.kcalPct,
      color: '#FF5E3A',
      trackColor: 'rgba(255, 94, 58, 0.16)',
    },
    {
      id: 'protein',
      label: 'Białko',
      valueText: `${summary.eatenProtein}g`,
      targetText: `/ ${summary.goalProtein}g`,
      pct: summary.proteinPct,
      color: '#A855F7',
      trackColor: 'rgba(168, 85, 247, 0.16)',
    },
    {
      id: 'carbs',
      label: 'Węgle',
      valueText: `${summary.eatenCarbs}g`,
      targetText: `/ ${summary.goalCarbs}g`,
      pct: summary.carbsPct,
      color: '#06B6D4',
      trackColor: 'rgba(6, 182, 212, 0.16)',
    },
    {
      id: 'fat',
      label: 'Tłuszcze',
      valueText: `${summary.eatenFat}g`,
      targetText: `/ ${summary.goalFat}g`,
      pct: summary.fatPct,
      color: '#F59E0B',
      trackColor: 'rgba(245, 158, 11, 0.16)',
    },
    {
      id: 'recovery',
      label: 'Regeneracja',
      valueText: latestSleep ? `${latestSleep.recoveryScore}/10` : '—',
      targetText: latestSleep ? `${latestSleep.durationHours} h snu` : 'Brak wpisu',
      pct: recoveryPct,
      color: '#10B981',
      trackColor: 'rgba(16, 185, 129, 0.16)',
    },
  ];

  // Concentric 3-ring centerpiece (Kalorie #FF5E3A, Białko #A855F7, Regeneracja #10B981)
  const concentricRings = [
    { r: 54, pct: summary.kcalPct, color: '#FF5E3A', track: 'rgba(255, 94, 58, 0.16)' },
    { r: 41, pct: summary.proteinPct, color: '#A855F7', track: 'rgba(168, 85, 247, 0.16)' },
    { r: 28, pct: recoveryPct, color: '#10B981', track: 'rgba(16, 185, 129, 0.16)' },
  ];

  const overCalories = summary.remainingKcal < 0;

  return (
    <section
      aria-label="Pierścienie postępu dnia"
      className="glass-card rounded-3xl p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-hidden"
    >
      {/* Top Header with Title & Active Day Mode Target Pill (full width so it never clips on narrow mobile) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-zinc-400">Pierścienie aktywności dnia</p>
        <ActiveMacroTargetPill dayType={dayType} calories={summary.goalKcal} />
      </div>

      {/* Concentric Apple Fitness Summary Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-5">
        <div className="flex items-center gap-4 sm:gap-5 min-w-0">
          <div className="relative w-[112px] h-[112px] sm:w-[132px] sm:h-[132px] shrink-0 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
              {concentricRings.map((ring) => {
                const circ = 2 * Math.PI * ring.r;
                const offset = mounted ? circ - (Math.min(100, ring.pct) / 100) * circ : circ;
                return (
                  <g key={ring.r}>
                    <circle
                      cx="66"
                      cy="66"
                      r={ring.r}
                      fill="none"
                      stroke={ring.track}
                      strokeWidth="9.5"
                    />
                    <circle
                      cx="66"
                      cy="66"
                      r={ring.r}
                      fill="none"
                      stroke={ring.color}
                      strokeWidth="9.5"
                      strokeLinecap="round"
                      strokeDasharray={circ}
                      strokeDashoffset={offset}
                      style={{
                        transition: 'stroke-dashoffset 900ms cubic-bezier(0.16, 1, 0.3, 1)',
                        filter: `drop-shadow(0 0 6px ${ring.color}66)`,
                      }}
                    />
                  </g>
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="font-mono tabular-nums text-sm sm:text-base font-bold text-white leading-none">
                {summary.kcalPct}%
              </span>
              <span className="text-[10px] text-zinc-400 mt-0.5">celu</span>
            </div>
          </div>

          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5 sm:gap-2 flex-wrap">
              <span className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-white">
                {summary.eatenKcal}
              </span>
              <span className="font-mono tabular-nums text-xs sm:text-sm text-zinc-400">
                / {summary.goalKcal} kcal
              </span>
            </div>
            <p
              className={`font-mono tabular-nums text-xs sm:text-sm font-semibold ${
                overCalories ? 'text-[#FF5E3A]' : 'text-[#10B981]'
              }`}
            >
              {overCalories
                ? `+${Math.abs(summary.remainingKcal)} kcal ponad cel`
                : `${summary.remainingKcal} kcal do końca dnia`}
            </p>
            {summary.balanceAdjustmentKcal !== 0 && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-xs">
                <span className="font-mono tabular-nums text-[#FCD34D] font-medium">
                  Korekta bilansu: {formatSignedKcal(summary.balanceAdjustmentKcal)}
                </span>
                {onResetCalorieAdjustments && (
                  <button
                    type="button"
                    disabled={resettingAdjustment}
                    onClick={() => void handleResetAdjustment('today')}
                    className="inline-flex items-center gap-1 text-zinc-400 hover:text-white underline underline-offset-2 transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Resetuj</span>
                  </button>
                )}
              </div>
            )}
            {summary.balanceAdjustmentKcal === 0 && upcomingAdjustments.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-xs">
                <span className="font-mono tabular-nums text-zinc-400">
                  Bilans tygodniowy: {formatSignedKcal(upcomingAdjustments[0].deltaKcal)}/d (
                  {formatDaysCountPolish(upcomingAdjustments.length)} od jutra)
                </span>
                {onResetCalorieAdjustments && (
                  <button
                    type="button"
                    disabled={resettingAdjustment}
                    onClick={() => void handleResetAdjustment('upcoming')}
                    className="inline-flex items-center gap-1 text-zinc-400 hover:text-white underline underline-offset-2 transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Resetuj</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Concise legend on desktop */}
        <div className="hidden md:flex flex-col gap-1.5 text-xs text-zinc-400 font-mono tabular-nums shrink-0">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#FF5E3A]">Energia</span>
            <span className="text-zinc-200">{summary.kcalPct}%</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#A855F7]">Białko</span>
            <span className="text-zinc-200">{summary.proteinPct}%</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#10B981]">Regeneracja</span>
            <span className="text-zinc-200">{recoveryPct}%</span>
          </div>
        </div>
      </div>

      {/* 5 Individual Animated Progress Rings */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-4 border-t border-white/[0.07]">
        {metrics.map((metric, idx) => {
          const r = 24;
          const circ = 2 * Math.PI * r;
          const offset = mounted ? circ - (Math.min(100, metric.pct) / 100) * circ : circ;
          const isLastOddMobile = idx === 4 ? 'col-span-2 sm:col-span-1' : '';

          return (
            <div
              key={metric.id}
              className={`rounded-2xl bg-white/[0.03] border border-white/[0.06] p-3 sm:p-3.5 flex items-center gap-2.5 sm:gap-3 ${isLastOddMobile}`}
            >
              <div className="relative w-12 h-12 sm:w-14 sm:h-14 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
                  <circle
                    cx="30"
                    cy="30"
                    r={r}
                    fill="none"
                    stroke={metric.trackColor}
                    strokeWidth="5.5"
                  />
                  <circle
                    cx="30"
                    cy="30"
                    r={r}
                    fill="none"
                    stroke={metric.color}
                    strokeWidth="5.5"
                    strokeLinecap="round"
                    strokeDasharray={circ}
                    strokeDashoffset={offset}
                    style={{
                      transition: `stroke-dashoffset ${750 + idx * 90}ms cubic-bezier(0.16, 1, 0.3, 1)`,
                      filter: `drop-shadow(0 0 5px ${metric.color}55)`,
                    }}
                  />
                </svg>
                <span className="absolute font-mono tabular-nums text-[11px] font-bold text-white">
                  {metric.pct}%
                </span>
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium" style={{ color: metric.color }}>
                  {metric.label}
                </p>
                <p className="font-mono tabular-nums text-sm font-bold text-white truncate mt-0.5">
                  {metric.valueText}
                </p>
                <p className="font-mono tabular-nums text-[11px] text-zinc-400 truncate">
                  {metric.targetText}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
