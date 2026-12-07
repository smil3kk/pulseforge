import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Calculator, Check, Flame, Minus, Plus, X } from 'lucide-react';
import { formatWeightKg, sanitizeWeightKg } from '../utils/exerciseStats';
import { triggerHaptic } from '../utils/haptics';
import {
  BARBELL_WEIGHT_OPTIONS,
  calculatePlatesPerSide,
  calculateWarmupSteps,
  formatPlateWeightKg,
  inferDefaultBarbellWeight,
  PLATE_VISUAL_STYLES,
  type BarbellWeightKg,
} from '../utils/plateCalculator';

interface PlateCalculatorSheetProps {
  open: boolean;
  exerciseName: string;
  initialWeightKg: number;
  onClose: () => void;
  onApplyWeight?: (weightKg: number) => void;
}

export const PlateCalculatorSheet: React.FC<PlateCalculatorSheetProps> = ({
  open,
  exerciseName,
  initialWeightKg,
  onClose,
  onApplyWeight,
}) => {
  const [weightInput, setWeightInput] = useState<string>(formatWeightKg(initialWeightKg));
  const [barbellWeight, setBarbellWeight] = useState<BarbellWeightKg>(() =>
    inferDefaultBarbellWeight(exerciseName, initialWeightKg)
  );

  // Sync pre-filled weight and inferred barbell each time sheet opens
  useEffect(() => {
    if (!open) return;
    const safeInitial = sanitizeWeightKg(initialWeightKg);
    setWeightInput(formatWeightKg(safeInitial));
    setBarbellWeight(inferDefaultBarbellWeight(exerciseName, safeInitial));
  }, [open, exerciseName, initialWeightKg]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const parsedTargetWeight = useMemo(() => {
    const num = parseFloat(weightInput.replace(',', '.'));
    return Number.isFinite(num) && num >= 0 ? Math.min(500, num) : 0;
  }, [weightInput]);

  const plateLoad = useMemo(
    () => calculatePlatesPerSide(parsedTargetWeight, barbellWeight),
    [parsedTargetWeight, barbellWeight]
  );

  const warmupSteps = useMemo(
    () => calculateWarmupSteps(parsedTargetWeight, barbellWeight),
    [parsedTargetWeight, barbellWeight]
  );

  const adjustWeight = (delta: number) => {
    triggerHaptic(10);
    const next = sanitizeWeightKg(Math.max(0, parsedTargetWeight + delta));
    setWeightInput(formatWeightKg(next));
  };

  const handleSelectBarbell = (weight: BarbellWeightKg) => {
    triggerHaptic(10);
    setBarbellWeight(weight);
  };

  const hasWeightChanged =
    Math.abs(parsedTargetWeight - sanitizeWeightKg(initialWeightKg)) > 0.01;

  const sheetNode = (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kalkulator talerzy"
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-4"
        >
          {/* Dimmed Glass Backdrop */}
          <motion.div
            key="plate-calc-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/72 backdrop-blur-sm"
            aria-hidden="true"
          />

          {/* Glassmorphism Bottom Sheet */}
          <motion.div
            key="plate-calc-sheet"
            initial={{ opacity: 0, y: '100%' }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            className="relative z-10 w-full max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#111116]/94 backdrop-blur-2xl border-t sm:border border-white/[0.12] shadow-[0_-18px_54px_rgba(0,0,0,0.8)] overflow-hidden"
          >
            {/* Mobile Drag Handle Affordance */}
            <div className="pt-2.5 pb-1 flex justify-center sm:hidden" aria-hidden="true">
              <div className="w-10 h-1.5 rounded-full bg-white/20" />
            </div>

            {/* Header */}
            <div className="px-5 pt-3 pb-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-[#A855F7]/15 border border-[#A855F7]/40 flex items-center justify-center shrink-0">
                  <Calculator className="w-4 h-4 text-[#C084FC]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-white leading-tight">
                    Kalkulator talerzy
                  </h2>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">{exerciseName}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Zamknij kalkulator talerzy"
                className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-zinc-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {/* Target Weight Stepper */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="plate-calc-target-weight"
                    className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400"
                  >
                    Ciężar roboczy (całość)
                  </label>
                  <span className="font-mono tabular-nums text-[11px] text-zinc-400">
                    krok ±2.5 kg
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjustWeight(-2.5)}
                    aria-label="Zmniejsz ciężar o 2.5 kg"
                    className="min-h-[46px] min-w-[54px] rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 border border-white/[0.10] flex items-center justify-center text-white transition-all shrink-0"
                  >
                    <Minus className="w-4 h-4" aria-hidden="true" />
                  </button>

                  <div className="flex-1 flex items-center justify-center gap-1.5 min-h-[46px] rounded-2xl bg-black/45 border border-white/[0.12] px-3 focus-within:border-[#A855F7]">
                    <input
                      id="plate-calc-target-weight"
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min={0}
                      max={500}
                      value={weightInput}
                      onChange={(e) => setWeightInput(e.target.value)}
                      className="w-24 bg-transparent text-center font-mono tabular-nums text-xl font-extrabold text-white focus:outline-none"
                    />
                    <span className="text-xs font-mono text-zinc-400">kg</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => adjustWeight(2.5)}
                    aria-label="Zwiększ ciężar o 2.5 kg"
                    className="min-h-[46px] min-w-[54px] rounded-2xl bg-[#A855F7]/18 hover:bg-[#A855F7]/28 active:scale-95 border border-[#A855F7]/45 flex items-center justify-center text-white transition-all shrink-0"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Barbell Weight Selector */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  Masa gryfu / maszyny
                </p>
                <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Wybór masy gryfu">
                  {BARBELL_WEIGHT_OPTIONS.map((opt) => {
                    const active = barbellWeight === opt.weightKg;
                    return (
                      <button
                        key={opt.weightKg}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => handleSelectBarbell(opt.weightKg)}
                        className={`min-h-[50px] px-2 py-2 rounded-2xl border text-center transition-all active:scale-[0.97] flex flex-col items-center justify-center gap-0.5 ${
                          active
                            ? 'bg-[#A855F7]/20 border-[#A855F7]/65 text-white shadow-[0_0_18px_-6px_rgba(168,85,247,0.65)]'
                            : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
                        }`}
                      >
                        <span className="font-mono tabular-nums text-xs sm:text-sm font-bold leading-none">
                          {opt.label}
                        </span>
                        <span
                          className={`text-[10px] leading-tight truncate max-w-full ${
                            active ? 'text-[#E9D5FF]' : 'text-zinc-500'
                          }`}
                        >
                          {opt.sublabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Plates Per Side Visual + Color-Coded Chips */}
              <div className="rounded-2xl bg-black/40 border border-white/[0.08] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-200">
                    Załóż na każdą stronę
                  </span>
                  <span className="font-mono tabular-nums text-xs font-bold text-[#22D3EE]">
                    {formatPlateWeightKg(plateLoad.perSideWeightKg)} kg / str.
                  </span>
                </div>

                {plateLoad.isBelowBarbell ? (
                  <p className="text-xs text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-xl px-3 py-2.5 leading-relaxed">
                    Ciężar docelowy ({formatPlateWeightKg(plateLoad.targetWeightKg)} kg) jest niższy niż wybrany gryf ({plateLoad.barbellWeightKg} kg). Wybierz lżejszy gryf lub tryb 0 kg / Maszyna.
                  </p>
                ) : plateLoad.isBarbellOnly ? (
                  <p className="text-xs text-zinc-300 bg-white/[0.04] border border-white/[0.07] rounded-xl px-3 py-2.5 text-center">
                    Sam gryf ({plateLoad.barbellWeightKg} kg) — bez dodatkowych talerzy.
                  </p>
                ) : plateLoad.platesPerSide.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-2">
                    Wpisz ciężar powyżej {plateLoad.barbellWeightKg} kg, aby zobaczyć rozkład talerzy.
                  </p>
                ) : (
                  <>
                    {/* Minimalist Barbell Sleeve Visual */}
                    <div
                      aria-hidden="true"
                      className="flex items-center justify-center py-2 overflow-x-auto"
                    >
                      <div className="flex items-center">
                        {/* Barbell shaft + collar */}
                        <div className="w-8 h-2.5 rounded-l-full bg-zinc-600/80" />
                        <div className="w-2.5 h-6 rounded-sm bg-zinc-400/80 mr-1" />
                        {/* Stacked proportionally sized color-coded plates */}
                        <div className="flex items-center gap-[3px]">
                          {plateLoad.platesPerSide.map((plate, index) => {
                            const style = PLATE_VISUAL_STYLES[plate];
                            return (
                              <div
                                key={`${plate}_${index}`}
                                className="w-3.5 rounded-[4px] border flex items-center justify-center"
                                style={{
                                  height: `${style.heightPx}px`,
                                  backgroundColor: style.bgTint,
                                  borderColor: style.accentHex,
                                  boxShadow: `0 0 10px -2px ${style.accentHex}88`,
                                }}
                              />
                            );
                          })}
                        </div>
                        {/* Sleeve end */}
                        <div className="w-6 h-2.5 rounded-r-full bg-zinc-600/70 ml-1" />
                      </div>
                    </div>

                    {/* Color-coded plate chips */}
                    <div className="flex flex-wrap items-center gap-2">
                      {plateLoad.platesPerSide.map((plate, idx) => {
                        const style = PLATE_VISUAL_STYLES[plate];
                        return (
                          <span
                            key={`chip_${plate}_${idx}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono tabular-nums text-xs font-bold"
                            style={{
                              backgroundColor: style.bgTint,
                              borderColor: style.borderTint,
                              color: style.textHex,
                            }}
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: style.accentHex }}
                              aria-hidden="true"
                            />
                            <span>{style.label}</span>
                          </span>
                        );
                      })}
                    </div>

                    {plateLoad.remainderTotalKg > 0 && (
                      <p className="text-[11px] text-[#F59E0B] leading-relaxed">
                        Najbliższy możliwy ciężar z talerzami od 1.25 kg:{' '}
                        <strong className="font-mono tabular-nums">
                          {formatPlateWeightKg(plateLoad.achievedTotalKg)} kg
                        </strong>{' '}
                        (różnica {formatPlateWeightKg(plateLoad.remainderTotalKg)} kg).
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Quick 3-Step Rozgrzewka Suggestion */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Flame className="w-4 h-4 text-[#FF5E3A]" aria-hidden="true" />
                    <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-zinc-200">
                      Rozgrzewka (3 serie)
                    </h3>
                  </div>
                  <span className="text-[11px] text-zinc-500">zaokr. do 2.5 kg</span>
                </div>

                {parsedTargetWeight <= 0 ? (
                  <p className="text-xs text-zinc-400 rounded-2xl bg-white/[0.03] border border-white/[0.06] px-3.5 py-3">
                    Wpisz ciężar roboczy powyżej 0 kg, aby wyliczyć serie rozgrzewkowe.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {warmupSteps.map((step) => (
                      <div
                        key={step.stepNumber}
                        className="rounded-2xl bg-white/[0.035] border border-white/[0.07] px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-[#FF5E3A]/15 border border-[#FF5E3A]/35 font-mono tabular-nums text-[11px] font-bold text-[#FF8C73] flex items-center justify-center shrink-0">
                            {step.stepNumber}
                          </span>
                          <div className="min-w-0">
                            <p className="font-mono tabular-nums text-sm font-bold text-white">
                              {formatPlateWeightKg(step.weightKg)} kg{' '}
                              <span className="text-zinc-400 font-normal">× {step.reps}</span>
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              {step.percent}% roboczego
                              {step.perSideKg !== null && (
                                <span className="font-mono tabular-nums text-zinc-300">
                                  {' '}· po {formatPlateWeightKg(step.perSideKg)} kg/str.
                                </span>
                              )}
                              {step.perSideKg === null && barbellWeight > 0 && step.weightKg > 0 && (
                                <span className="text-zinc-400">
                                  {' '}· sam gryf / rozgrzewka lekka
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <span className="font-mono tabular-nums text-xs font-semibold text-[#FF8C73] shrink-0">
                          {step.percent}% × {step.reps}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional Apply Changed Weight CTA */}
              {onApplyWeight && hasWeightChanged && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(15);
                    onApplyWeight(sanitizeWeightKg(parsedTargetWeight));
                    onClose();
                  }}
                  className="pf-primary-btn w-full min-h-[48px] rounded-2xl text-sm font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Ustaw {formatWeightKg(sanitizeWeightKg(parsedTargetWeight))} kg w serii</span>
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return sheetNode;
  return createPortal(sheetNode, document.body);
};
