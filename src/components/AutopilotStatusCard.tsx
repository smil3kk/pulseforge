import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Dumbbell,
  Loader2,
  RefreshCw,
  Sparkles,
  Utensils,
} from 'lucide-react';
import type { DayType, UserProfile, WorkoutAdaptation } from '../types/app';
import type { AutopilotWorkoutReadiness, ScienceMacroPlan } from '../utils/autopilot';
import type { DailyNutritionSummary } from '../utils/nutrition';

interface AutopilotStatusCardProps {
  profile: UserProfile;
  dayType: DayType;
  nutritionSummary: DailyNutritionSummary;
  todayAdaptation: WorkoutAdaptation | null;
  scienceMacroPlan: ScienceMacroPlan | null;
  autopilotReadiness: AutopilotWorkoutReadiness;
  syncing: boolean;
  syncMessage: string | null;
  syncError: string | null;
  onToggleAutopilot: (enabled: boolean) => Promise<void>;
  onRunAutopilotSync: () => Promise<void>;
  onApplyAutopilotWorkoutAdjustment: () => Promise<void>;
}

export const AutopilotStatusCard: React.FC<AutopilotStatusCardProps> = ({
  profile,
  dayType,
  nutritionSummary,
  todayAdaptation,
  scienceMacroPlan,
  autopilotReadiness,
  syncing,
  syncMessage,
  syncError,
  onToggleAutopilot,
  onRunAutopilotSync,
  onApplyAutopilotWorkoutAdjustment,
}) => {
  const [toggling, setToggling] = useState(false);
  const [applyingWorkout, setApplyingWorkout] = useState(false);

  const enabled = Boolean(profile.autopilotEnabled);
  const isRestDay = dayType === 'rest';
  const adaptationApplied =
    todayAdaptation?.status === 'accepted' || todayAdaptation?.status === 'completed';

  const handleToggle = async () => {
    if (toggling || syncing) return;
    setToggling(true);
    try {
      await onToggleAutopilot(!enabled);
    } catch {
      // Błąd zapisu jest obsługiwany i wyświetlany jako komunikat toast w App.tsx
    } finally {
      setToggling(false);
    }
  };

  const handleApplyWorkout = async () => {
    if (applyingWorkout || adaptationApplied) return;
    setApplyingWorkout(true);
    try {
      await onApplyAutopilotWorkoutAdjustment();
    } finally {
      setApplyingWorkout(false);
    }
  };

  const nutritionAdjustmentsParts: string[] = [];
  if (nutritionSummary.bonusKcal > 0) {
    nutritionAdjustmentsParts.push(`+${nutritionSummary.bonusKcal} kcal za kroki`);
  }
  if (nutritionSummary.balanceAdjustmentKcal !== 0) {
    const sign = nutritionSummary.balanceAdjustmentKcal > 0 ? '+' : '';
    nutritionAdjustmentsParts.push(
      `korekta bilansu ${sign}${nutritionSummary.balanceAdjustmentKcal} kcal`
    );
  }
  const nutritionAdjustmentSuffix =
    nutritionAdjustmentsParts.length > 0 ? ` (${nutritionAdjustmentsParts.join(', ')})` : '';

  const scienceBullet =
    profile.autopilotState?.lastNote ||
    (scienceMacroPlan
      ? `Silnik Mifflin-St Jeor + ISSN: BMR ${scienceMacroPlan.bmrKcal} kcal · TDEE ${scienceMacroPlan.tdeeKcal} kcal przy śr. ${scienceMacroPlan.avgSteps7d.toLocaleString('pl-PL')} kroków/d.`
      : 'Włącz Autopilota, aby automatycznie kalibrować kalorie i intensywność na bazie wagi, kroków i snu.');

  return (
    <section
      aria-label="Status Autopilota AI"
      className="glass-card rounded-3xl p-5 space-y-4 transition-colors"
    >
      {/* Header + Master Toggle */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Cpu className={`w-4 h-4 shrink-0 ${enabled ? 'text-emerald-400' : 'text-zinc-400'}`} />
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
              Status Autopilota AI
            </h2>
          </div>
          <p className="text-xs text-zinc-400">
            Tryb Autopilot AI (Auto-przeliczanie):{' '}
            <span className={enabled ? 'text-emerald-400 font-semibold' : 'text-zinc-300 font-medium'}>
              {enabled ? 'Włączony' : 'Wyłączony'}
            </span>
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Przełącz Tryb Autopilot AI (Auto-przeliczanie)"
          disabled={toggling || syncing}
          onClick={handleToggle}
          className={`relative shrink-0 w-14 h-8 rounded-xl border transition-colors duration-200 flex items-center px-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-60 ${
            enabled
              ? 'bg-emerald-500/20 border-emerald-500/50'
              : 'bg-[#0B0B0E] border-white/[0.12]'
          }`}
        >
          <span
            className={`w-6 h-6 rounded-lg flex items-center justify-center transition-transform duration-200 ${
              enabled
                ? 'translate-x-6 bg-emerald-400 text-[#0B0B0E]'
                : 'translate-x-0 bg-zinc-500 text-[#0B0B0E]'
            }`}
          >
            {toggling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          </span>
        </button>
      </div>

      {/* 3 Compact Live Automated Decision Bullets */}
      <ul className="space-y-2 text-xs sm:text-[13px] text-zinc-300">
        {/* Bullet 1: Nutrition target today */}
        <li className="flex items-start gap-2.5 rounded-2xl bg-[#0B0B0E]/75 border border-white/[0.06] px-3.5 py-2.5">
          <Utensils className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
          <div className="min-w-0 leading-relaxed">
            <span className="font-semibold text-white">
              {isRestDay ? 'Cel na Dzień Nietreningowy: ' : 'Cel na Dzień Treningowy: '}
            </span>
            <span className="font-mono tabular-nums text-white font-semibold">
              {nutritionSummary.goalKcal} kcal
            </span>
            <span className="text-zinc-400 font-mono tabular-nums">
              {' '}
              (B {nutritionSummary.goalProtein}g · W {nutritionSummary.goalCarbs}g · T {nutritionSummary.goalFat}g)
            </span>
            {nutritionAdjustmentSuffix && (
              <span className="text-zinc-300">{nutritionAdjustmentSuffix}</span>
            )}
            .
          </div>
        </li>

        {/* Bullet 2: Workout readiness decision + 1-tap adjustment */}
        <li className="flex items-start gap-2.5 rounded-2xl bg-[#0B0B0E]/75 border border-white/[0.06] px-3.5 py-2.5">
          <Dumbbell
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              autopilotReadiness.needsAdjustment
                ? 'text-amber-400'
                : isRestDay
                  ? 'text-zinc-400'
                  : 'text-emerald-400'
            }`}
          />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="leading-relaxed">
              <span className="font-semibold text-white">{autopilotReadiness.headlinePl}. </span>
              <span className="text-zinc-400">{autopilotReadiness.reasonPl}</span>
            </p>

            {autopilotReadiness.needsAdjustment && (
              <div className="flex flex-wrap items-center gap-2">
                {adaptationApplied ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Lżejsza korekta jest już aktywna w zakładce Trening</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleApplyWorkout}
                    disabled={applyingWorkout}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5 transition-colors active:scale-[0.98] disabled:opacity-60"
                  >
                    {applyingWorkout ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>Zastosuj korektę treningu</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </li>

        {/* Bullet 3: Science engine / latest recalculation note */}
        <li className="flex items-start gap-2.5 rounded-2xl bg-[#0B0B0E]/75 border border-white/[0.06] px-3.5 py-2.5">
          <Activity className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
          <p className="min-w-0 leading-relaxed text-zinc-400">{scienceBullet}</p>
        </li>
      </ul>

      {/* One-Click Gemini Full Sync Footer */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-0.5">
        <span className="text-[11px] text-zinc-400">
          {enabled
            ? 'Auto-korekta aktywna przy zmianie wagi, celu i co 7 dni.'
            : 'Włącz przełącznik lub uruchom jednorazową synchronizację AI.'}
        </span>

        <button
          type="button"
          onClick={onRunAutopilotSync}
          disabled={syncing || toggling}
          className="min-h-[42px] px-4 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.10] border border-white/[0.10] text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          {syncing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-300" />
              <span>Przeliczam wszystko (AI)…</span>
            </>
          ) : (
            <>
              <RefreshCw className="w-3.5 h-3.5 text-zinc-300" />
              <span>Przelicz wszystko teraz (AI)</span>
            </>
          )}
        </button>
      </div>

      {syncMessage && (
        <div className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/30 px-3.5 py-2 text-xs text-[#6EE7B7] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{syncMessage}</span>
        </div>
      )}

      {syncError && (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/30 px-3.5 py-2 text-xs text-red-200">
          {syncError}
        </div>
      )}
    </section>
  );
};
