import React, { useEffect, useState } from 'react';
import { Flame, Footprints, Plus } from 'lucide-react';
import {
  calculateDailyCalorieBalance,
  calculateStepProgress,
  formatPolishNumber,
} from '../utils/steps';

interface StepsActivityCardProps {
  todaySteps: number;
  dailyStepsGoal: number;
  eatenKcal: number;
  baseCaloriesGoal: number;
  includeStepsInBudget: boolean;
  onAddSteps: (delta: number) => Promise<void>;
  onSetSteps: (steps: number) => Promise<void>;
  onToggleIncludeSteps: (enabled: boolean) => Promise<void>;
}

const QUICK_ADD_PRESETS = [1000, 2500, 5000] as const;

export const StepsActivityCard: React.FC<StepsActivityCardProps> = ({
  todaySteps,
  dailyStepsGoal,
  eatenKcal,
  baseCaloriesGoal,
  includeStepsInBudget,
  onAddSteps,
  onSetSteps,
  onToggleIncludeSteps,
}) => {
  const [mounted, setMounted] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const stepStats = calculateStepProgress(todaySteps, dailyStepsGoal);
  const balance = calculateDailyCalorieBalance(
    eatenKcal,
    baseCaloriesGoal,
    stepStats.burnedKcal,
    includeStepsInBudget
  );

  const handleQuickAdd = async (delta: number) => {
    if (busy) return;
    setBusy(true);
    try {
      await onAddSteps(delta);
    } finally {
      setBusy(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualInput.trim();
    if (!trimmed) return;
    const parsed = Number(trimmed.replace(/\s+/g, ''));
    if (!Number.isFinite(parsed) || parsed < 0) return;

    setBusy(true);
    try {
      await onSetSteps(parsed);
      setManualInput('');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleIncludeSteps = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onToggleIncludeSteps(!includeStepsInBudget);
    } catch {
      // Błąd zapisu jest logowany przez warstwę Firestore
    } finally {
      setBusy(false);
    }
  };

  const overBudget = balance.remainingKcal < 0;

  return (
    <section
      aria-label="Dzisiejsze Kroki i Ruch"
      className="glass-card rounded-3xl p-5 sm:p-6 space-y-5 border border-[#22D3EE]/20"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#22D3EE]/12 border border-[#22D3EE]/30 flex items-center justify-center shrink-0">
            <Footprints className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-white leading-tight">
              Dzisiejsze Kroki i Ruch
            </h2>
            <p className="font-mono tabular-nums text-sm sm:text-base mt-1 flex flex-wrap items-baseline gap-x-1.5">
              <span className="text-xl sm:text-2xl font-bold text-white">
                {formatPolishNumber(stepStats.steps)}
              </span>
              <span className="text-zinc-400 text-xs sm:text-sm">
                / {formatPolishNumber(stepStats.goalSteps)} kroków
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-4 rounded-2xl bg-black/35 border border-white/[0.07] px-4 py-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#84CC16] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-[11px] text-zinc-400 leading-none">Spalone z kroków</p>
              <p className="font-mono tabular-nums text-sm font-bold text-[#84CC16] mt-1">
                ~{formatPolishNumber(stepStats.burnedKcal)} kcal
              </p>
            </div>
          </div>
          <div className="h-7 w-px bg-white/[0.08]" aria-hidden="true" />
          <div className="text-right">
            <p className="text-[11px] text-zinc-400 leading-none">Cel dnia</p>
            <p className="font-mono tabular-nums text-sm font-bold text-[#22D3EE] mt-1">
              {stepStats.pct}%
            </p>
          </div>
        </div>
      </div>

      {/* Animated Progress Bar */}
      <div className="space-y-1.5">
        <div
          role="progressbar"
          aria-label="Postęp dziennego celu kroków"
          aria-valuenow={stepStats.steps}
          aria-valuemin={0}
          aria-valuemax={stepStats.goalSteps}
          className="h-3 w-full rounded-full bg-white/[0.07] overflow-hidden border border-white/[0.05]"
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${mounted ? stepStats.pct : 0}%`,
              backgroundColor: '#84CC16',
              transition: 'width 700ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 font-mono tabular-nums">
          <span className="truncate">
            {stepStats.remainingSteps > 0
              ? `Pozostało ${formatPolishNumber(stepStats.remainingSteps)} kroków`
              : 'Cel kroków osiągnięty!'}
          </span>
          <span className="whitespace-nowrap shrink-0">~0.04 kcal/krok</span>
        </div>
      </div>

      {/* Thumb-friendly Quick Add + Exact Manual Entry */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 grid grid-cols-3 gap-2">
          {QUICK_ADD_PRESETS.map((delta) => (
            <button
              key={delta}
              type="button"
              disabled={busy}
              onClick={() => void handleQuickAdd(delta)}
              aria-label={`Dodaj ${formatPolishNumber(delta)} kroków`}
              className="min-h-[44px] px-2.5 py-2 rounded-2xl bg-[#22D3EE]/10 hover:bg-[#22D3EE]/20 active:scale-[0.98] border border-[#22D3EE]/30 text-xs sm:text-sm font-mono tabular-nums font-semibold text-[#67E8F9] flex items-center justify-center gap-1 transition-all disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#84CC16] shrink-0" aria-hidden="true" />
              <span>{formatPolishNumber(delta)}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleManualSubmit} className="md:col-span-6 flex items-center gap-2">
          <label htmlFor="manual-steps-input" className="sr-only">
            Wpisz dokładną liczbę kroków
          </label>
          <input
            id="manual-steps-input"
            type="number"
            inputMode="numeric"
            min={0}
            max={150000}
            step={1}
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Wpisz liczbę kroków..."
            className="flex-1 min-w-0 min-h-[44px] rounded-2xl bg-black/45 border border-white/[0.10] px-3.5 text-sm font-mono tabular-nums text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#22D3EE]/70"
          />
          <button
            type="submit"
            disabled={busy || !manualInput.trim()}
            className="min-h-[44px] px-4 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] active:scale-[0.98] border border-white/[0.12] text-xs sm:text-sm font-semibold text-white transition-all disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Ustaw
          </button>
        </form>
      </div>

      {/* Daily Calorie Balance Integration Row */}
      <div className="pt-4 border-t border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="space-y-1 min-w-0">
          <p className="text-xs font-medium text-zinc-400">
            Bilans dnia: Zjedzone vs Cel{includeStepsInBudget ? ' + bonus za kroki' : ''}
          </p>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-mono tabular-nums text-sm">
            <span className="text-[#FF5E3A] font-bold">
              {formatPolishNumber(balance.eatenKcal)} kcal
            </span>
            <span className="text-zinc-500">/</span>
            <span className="text-white font-semibold">
              {formatPolishNumber(balance.effectiveGoalKcal)} kcal
            </span>
            <span
              className={`text-xs ${
                includeStepsInBudget ? 'text-[#84CC16]' : 'text-zinc-400'
              }`}
            >
              {includeStepsInBudget
                ? `(${formatPolishNumber(balance.baseGoalKcal)} + ${formatPolishNumber(balance.stepsBurnedKcal)} bonus)`
                : `(podgląd bonusu: +${formatPolishNumber(balance.stepsBurnedKcal)} kcal)`}
            </span>
          </div>
          <p
            className={`text-xs font-mono tabular-nums font-medium ${
              overBudget ? 'text-[#FF5E3A]' : 'text-[#10B981]'
            }`}
          >
            {overBudget
              ? `Przekroczono limit o ${formatPolishNumber(Math.abs(balance.remainingKcal))} kcal`
              : `Pozostało ${formatPolishNumber(balance.remainingKcal)} kcal w dzisiejszym limicie`}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={includeStepsInBudget}
          aria-label="Wliczaj spalone kalorie z kroków do dziennego limitu"
          disabled={busy}
          onClick={() => void handleToggleIncludeSteps()}
          className={`min-h-[44px] px-3.5 py-2 rounded-2xl border flex items-center justify-between sm:justify-start gap-3 transition-all shrink-0 disabled:opacity-60 ${
            includeStepsInBudget
              ? 'bg-[#84CC16]/12 border-[#84CC16]/40 text-white'
              : 'bg-white/[0.04] border-white/[0.10] text-zinc-300 hover:bg-white/[0.08]'
          }`}
        >
          <span className="text-xs font-medium text-left whitespace-nowrap">
            {includeStepsInBudget ? 'Bonus wliczony w limit' : 'Wlicz kroki do limitu'}
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0 ${
              includeStepsInBudget ? 'bg-[#84CC16]' : 'bg-zinc-700'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-[#09090B] transition-transform ${
                includeStepsInBudget ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </span>
        </button>
      </div>
    </section>
  );
};
