import React, { useState } from 'react';
import { BatteryCharging, Dumbbell } from 'lucide-react';
import type { DayType, MacroTargets } from '../types/app';

interface DayTypeToggleProps {
  dayType: DayType;
  restDayCalorieAdjustment: number;
  trainingMacros?: MacroTargets;
  restMacros?: MacroTargets;
  queuedVariantName?: string | null;
  onChange: (nextDayType: DayType) => Promise<void> | void;
}

export const DayTypeToggle: React.FC<DayTypeToggleProps> = ({
  dayType,
  restDayCalorieAdjustment,
  trainingMacros,
  restMacros,
  queuedVariantName,
  onChange,
}) => {
  const [saving, setSaving] = useState(false);
  const isTraining = dayType === 'training';
  const activeMacros = isTraining ? trainingMacros : restMacros;
  const adjustmentLabel =
    restDayCalorieAdjustment > 0
      ? `+${restDayCalorieAdjustment} kcal`
      : `${restDayCalorieAdjustment} kcal`;

  const handleSelect = async (nextDayType: DayType) => {
    if (saving || dayType === nextDayType) return;
    setSaving(true);
    try {
      await onChange(nextDayType);
    } catch {
      // Błąd zapisu typu dnia jest obsługiwany i wyświetlany jako komunikat toast w App.tsx
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label="Tryb dzisiejszego dnia"
      className="glass-card rounded-3xl p-3 sm:p-3.5 space-y-2.5"
    >
      <div
        role="group"
        aria-label="Przełącznik typu dnia"
        className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#09090B] border border-white/[0.08]"
      >
        <button
          type="button"
          aria-pressed={isTraining}
          disabled={saving}
          onClick={() => void handleSelect('training')}
          className={`min-h-[44px] min-w-0 px-2.5 sm:px-3 py-2 rounded-xl border text-xs sm:text-sm leading-tight text-center font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-[0.98] disabled:opacity-70 ${
            isTraining
              ? 'bg-white/[0.11] border-white/15 text-white shadow-sm'
              : 'bg-transparent border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Dumbbell
            className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${isTraining ? 'text-[var(--pf-accent)]' : 'text-zinc-500'}`}
            aria-hidden="true"
          />
          <span>Dzień Treningowy</span>
        </button>

        <button
          type="button"
          aria-pressed={!isTraining}
          disabled={saving}
          onClick={() => void handleSelect('rest')}
          className={`min-h-[44px] min-w-0 px-2.5 sm:px-3 py-2 rounded-xl border text-xs sm:text-sm leading-tight text-center font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-[0.98] disabled:opacity-70 ${
            !isTraining
              ? 'bg-white/[0.11] border-white/15 text-white shadow-sm'
              : 'bg-transparent border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <BatteryCharging
            className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${!isTraining ? 'text-[#10B981]' : 'text-zinc-500'}`}
            aria-hidden="true"
          />
          <span>Dzień Nietreningowy</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1.5 text-[11px] sm:text-xs">
        {isTraining ? (
          <p className="text-zinc-400">
            Kolejka FBW aktywna
            {queuedVariantName ? (
              <>
                {' '}
                · <span className="text-zinc-200 font-medium">{queuedVariantName}</span>
              </>
            ) : null}
          </p>
        ) : (
          <p className="text-[#10B981]">
            Kolejka FBW wstrzymana
            {queuedVariantName ? (
              <>
                {' '}
                · <span className="text-zinc-200 font-medium">{queuedVariantName} czeka</span>
              </>
            ) : null}
          </p>
        )}

        {activeMacros ? (
          <span className="font-mono tabular-nums font-medium text-zinc-300">
            {activeMacros.calories} kcal · B {activeMacros.protein}g · W {activeMacros.carbs}g · T{' '}
            {activeMacros.fat}g
          </span>
        ) : !isTraining && restDayCalorieAdjustment !== 0 ? (
          <span className="font-mono tabular-nums text-[#10B981] font-medium">
            Korekta kalorii: {adjustmentLabel}
          </span>
        ) : null}
      </div>
    </section>
  );
};
