import React, { useState } from 'react';
import { RotateCcw, Scale } from 'lucide-react';
import type { DailyCalorieAdjustment, DayType } from '../types/app';
import {
  calculateCalorieSurplus,
  formatDaysCountPolish,
  formatSignedKcal,
  shouldOfferSurplusSpread,
} from '../utils/calorieBalance';
import { triggerHaptic } from '../utils/haptics';
import type { DailyNutritionSummary } from '../utils/nutrition';
import { ActiveMacroTargetPill } from './ActiveMacroTargetPill';

interface MacroSummaryBarProps {
  summary: DailyNutritionSummary;
  dayType?: DayType;
  compact?: boolean;
  todayKey?: string;
  upcomingAdjustments?: DailyCalorieAdjustment[];
  onOpenSurplusSpread?: () => void;
  onResetCalorieAdjustments?: (scope: 'today' | 'upcoming' | 'all') => Promise<void>;
}

export const MacroSummaryBar: React.FC<MacroSummaryBarProps> = ({
  summary,
  dayType = 'training',
  compact = false,
  todayKey,
  upcomingAdjustments = [],
  onOpenSurplusSpread,
  onResetCalorieAdjustments,
}) => {
  const [resetting, setResetting] = useState(false);
  const overCalories = summary.remainingKcal < 0;
  const surplusKcal = calculateCalorieSurplus(summary.eatenKcal, summary.goalKcal);
  const showSpreadTrigger = Boolean(
    onOpenSurplusSpread && shouldOfferSurplusSpread(summary.eatenKcal, summary.goalKcal)
  );
  const hasTodayAdjustment = summary.balanceAdjustmentKcal !== 0;

  const spreadFromToday = todayKey
    ? upcomingAdjustments.filter((adj) => adj.sourceDateKey === todayKey)
    : [];

  const handleReset = async (scope: 'today' | 'upcoming') => {
    if (!onResetCalorieAdjustments || resetting) return;
    setResetting(true);
    try {
      await onResetCalorieAdjustments(scope);
      triggerHaptic(10);
    } finally {
      setResetting(false);
    }
  };

  return (
    <section
      aria-label="Podsumowanie dzienne kalorii i makroskładników"
      className="glass-card rounded-3xl p-5 sm:p-6 space-y-4 overflow-hidden"
    >
      <div className="flex flex-wrap items-end justify-between gap-2.5 min-w-0">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs text-zinc-400">Bilans dnia · Zjedzone / Cel</p>
            <ActiveMacroTargetPill dayType={dayType} calories={summary.goalKcal} />
          </div>
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-white whitespace-nowrap">
              {summary.eatenKcal}
            </span>
            <span className="font-mono tabular-nums text-sm text-zinc-400 whitespace-nowrap">
              / {summary.goalKcal} kcal
            </span>
          </div>
        </div>
        <div className="text-left sm:text-right min-w-0">
          <p className={`font-mono tabular-nums text-sm font-semibold whitespace-nowrap ${overCalories ? 'text-[#FF5E3A]' : 'text-[#10B981]'}`}>
            {overCalories
              ? `+${Math.abs(summary.remainingKcal)} kcal ponad cel`
              : `${summary.remainingKcal} kcal pozostało`}
          </p>
          <p className="font-mono tabular-nums text-xs text-zinc-400 mt-0.5">
            {summary.kcalPct}% realizacji
          </p>
        </div>
      </div>

      {/* Main Calories Bar (#FF5E3A) */}
      <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
        <div
          className="h-full rounded-full bg-[#FF5E3A] transition-all duration-500"
          style={{
            width: `${Math.min(100, summary.kcalPct)}%`,
          }}
        />
      </div>

      {/* Weekly Balance Active Adjustment Note & Subtle Surplus Spread Trigger (>150 kcal) */}
      {(hasTodayAdjustment || showSpreadTrigger || spreadFromToday.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-zinc-400">
            {hasTodayAdjustment && (
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-amber-300">
                <span>
                  Korekta bilansu: {formatSignedKcal(summary.balanceAdjustmentKcal)}
                </span>
                {onResetCalorieAdjustments && (
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={() => void handleReset('today')}
                    className="inline-flex items-center gap-1 text-zinc-400 hover:text-white underline underline-offset-2 transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Resetuj</span>
                  </button>
                )}
              </span>
            )}

            {spreadFromToday.length > 0 && (
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-zinc-300">
                <span>
                  Bilans tyg.: {formatSignedKcal(spreadFromToday[0].deltaKcal)}/d przez{' '}
                  {formatDaysCountPolish(spreadFromToday.length)}
                </span>
                {onResetCalorieAdjustments && (
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={() => void handleReset('upcoming')}
                    className="inline-flex items-center gap-1 text-zinc-400 hover:text-white underline underline-offset-2 transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Resetuj</span>
                  </button>
                )}
              </span>
            )}
          </div>

          {showSpreadTrigger && (
            <button
              type="button"
              onClick={onOpenSurplusSpread}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F59E0B]/12 hover:bg-[#F59E0B]/20 border border-[#F59E0B]/35 text-xs font-semibold text-[#FCD34D] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 active:scale-[0.99]"
              aria-label={`Rozłóż nadwyżkę +${surplusKcal} kcal na kolejne dni`}
            >
              <Scale className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
              <span>Rozłóż nadwyżkę na kolejne dni</span>
            </button>
          )}
        </div>
      )}

      {/* B (#A855F7) / W (#06B6D4) / T (#F59E0B) Breakdown */}
      <div className={`grid grid-cols-3 gap-2.5 sm:gap-4 ${compact ? 'pt-0.5' : 'pt-1'}`}>
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 text-[11px] sm:text-xs">
            <span className="text-[#A855F7] font-medium">Białko</span>
            <span className="font-mono tabular-nums text-white font-medium whitespace-nowrap">
              {summary.eatenProtein}
              <span className="text-zinc-500">/{summary.goalProtein}g</span>
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#A855F7] transition-all duration-500"
              style={{ width: `${summary.proteinPct}%` }}
            />
          </div>
        </div>

        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 text-[11px] sm:text-xs">
            <span className="text-[#06B6D4] font-medium">Węgle</span>
            <span className="font-mono tabular-nums text-white font-medium whitespace-nowrap">
              {summary.eatenCarbs}
              <span className="text-zinc-500">/{summary.goalCarbs}g</span>
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#06B6D4] transition-all duration-500"
              style={{ width: `${summary.carbsPct}%` }}
            />
          </div>
        </div>

        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 text-[11px] sm:text-xs">
            <span className="text-[#F59E0B] font-medium">Tłuszcze</span>
            <span className="font-mono tabular-nums text-white font-medium whitespace-nowrap">
              {summary.eatenFat}
              <span className="text-zinc-500">/{summary.goalFat}g</span>
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#F59E0B] transition-all duration-500"
              style={{ width: `${summary.fatPct}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
