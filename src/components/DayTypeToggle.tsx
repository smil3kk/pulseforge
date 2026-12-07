import React from 'react';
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
  const isTraining = dayType === 'training';
  const activeMacros = isTraining ? trainingMacros : restMacros;
  const adjustmentLabel =
    restDayCalorieAdjustment > 0
      ? `+${restDayCalorieAdjustment} kcal`
      : `${restDayCalorieAdjustment} kcal`;

  return (
    <section
      aria-label="Tryb dzisiejszego dnia"
      className="glass-card rounded-3xl p-3 sm:p-3.5 space-y-2.5"
    >
      <div
        role="group"
        aria-label="Przełącznik typu dnia"
        className="grid grid-cols-2 gap-2"
      >
        <button
          type="button"
          aria-pressed={isTraining}
          onClick={() => void onChange('training')}
          className={`min-h-[46px] min-w-0 px-2 sm:px-3 py-2 rounded-2xl border text-[11px] sm:text-sm leading-tight text-center font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-colors active:scale-[0.98] ${
            isTraining
              ? 'bg-white/[0.08] border-white/[0.18] text-white'
              : 'bg-[#0B0B0E]/70 border-white/[0.06] text-zinc-400 hover:text-white hover:bg-white/[0.04]'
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
          onClick={() => void onChange('rest')}
          className={`min-h-[46px] min-w-0 px-2 sm:px-3 py-2 rounded-2xl border text-[11px] sm:text-sm leading-tight text-center font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-colors active:scale-[0.98] ${
            !isTraining
              ? 'bg-emerald-500/12 border-emerald-500/35 text-white'
              : 'bg-[#0B0B0E]/70 border-white/[0.06] text-zinc-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <BatteryCharging
            className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${!isTraining ? 'text-emerald-400' : 'text-zinc-500'}`}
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
          <p className="text-emerald-400">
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
          <span className="font-mono tabular-nums text-emerald-400 font-medium">
            Korekta kalorii: {adjustmentLabel}
          </span>
        ) : null}
      </div>
    </section>
  );
};
