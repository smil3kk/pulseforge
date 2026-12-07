import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, Check, Loader2, RotateCcw, Scale, X } from 'lucide-react';
import type { DailyCalorieAdjustment, SurplusSpreadDays } from '../types/app';
import {
  SURPLUS_SPREAD_DAY_OPTIONS,
  buildSurplusSpreadPlan,
  calculateCalorieSurplus,
  formatDaysCountPolish,
  formatShortPolishDate,
  formatSignedKcal,
} from '../utils/calorieBalance';
import { triggerHaptic } from '../utils/haptics';
import type { DailyNutritionSummary } from '../utils/nutrition';

interface SurplusSpreadModalProps {
  open: boolean;
  todayKey: string;
  nutritionSummary: DailyNutritionSummary;
  upcomingAdjustments: DailyCalorieAdjustment[];
  onClose: () => void;
  onApplySpread: (surplusKcal: number, spreadDays: SurplusSpreadDays) => Promise<void>;
  onResetAdjustments: (scope: 'today' | 'upcoming' | 'all') => Promise<void>;
  onAppliedSuccess: (surplusKcal: number, spreadDays: SurplusSpreadDays, perDayDelta: number) => void;
  onResetSuccess: () => void;
}

export const SurplusSpreadModal: React.FC<SurplusSpreadModalProps> = ({
  open,
  todayKey,
  nutritionSummary,
  upcomingAdjustments,
  onClose,
  onApplySpread,
  onResetAdjustments,
  onAppliedSuccess,
  onResetSuccess,
}) => {
  const [selectedDays, setSelectedDays] = useState<SurplusSpreadDays>(3);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const surplusKcal = useMemo(
    () => calculateCalorieSurplus(nutritionSummary.eatenKcal, nutritionSummary.goalKcal),
    [nutritionSummary.eatenKcal, nutritionSummary.goalKcal]
  );

  const previewPlan = useMemo(
    () => buildSurplusSpreadPlan(todayKey, surplusKcal, selectedDays),
    [todayKey, surplusKcal, selectedDays]
  );

  const avgDelta = previewPlan.length > 0 ? previewPlan[0].deltaKcal : 0;

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const handleApply = async () => {
    if (surplusKcal <= 0 || previewPlan.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await onApplySpread(surplusKcal, selectedDays);
      triggerHaptic(15);
      onAppliedSuccess(surplusKcal, selectedDays, avgDelta);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nie udało się zapisać korekty bilansu. Spróbuj ponownie.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setError(null);
    try {
      await onResetAdjustments('upcoming');
      triggerHaptic(10);
      onResetSuccess();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Nie udało się zresetować korekt kalorycznych.'
      );
    } finally {
      setResetting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] bg-black/75 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="surplus-spread-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl bg-[#111116] border border-white/[0.12] shadow-2xl p-5 sm:p-6 space-y-5 max-h-[88dvh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F59E0B]/15 border border-[#F59E0B]/35 flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5 text-[#F59E0B]" />
            </div>
            <div>
              <h2 id="surplus-spread-modal-title" className="text-lg font-bold text-white">
                Rozłóż nadwyżkę (Bilans Tygodniowy)
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                Podziel dzisiejszą nadwyżkę równomiernie na kolejne dni — Twój cel na Pulpicie automatycznie uwzględni korektę.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij Rozłóż nadwyżkę"
            className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Today's Surplus Overview */}
        <div className="rounded-2xl bg-black/45 border border-white/[0.08] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <p className="text-zinc-400">Dzisiejszy bilans</p>
            <p className="font-mono tabular-nums text-zinc-200">
              {nutritionSummary.eatenKcal} / {nutritionSummary.goalKcal} kcal
            </p>
          </div>
          <div className="text-right">
            <p className="text-zinc-400">Nadwyżka do rozłożenia</p>
            <p className="font-mono tabular-nums text-base font-bold text-[#F59E0B]">
              +{surplusKcal} kcal
            </p>
          </div>
        </div>

        {/* Spread Horizon Selector (2, 3, or 5 days) */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">Na ile kolejnych dni rozłożyć?</p>
          <div
            role="radiogroup"
            aria-label="Liczba dni rozłożenia nadwyżki"
            className="grid grid-cols-3 gap-2.5"
          >
            {SURPLUS_SPREAD_DAY_OPTIONS.map((days) => {
              const active = selectedDays === days;
              const perDay = Math.round(surplusKcal / days);
              return (
                <button
                  key={days}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setSelectedDays(days);
                    setError(null);
                  }}
                  className={`min-h-[58px] px-3 py-2.5 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-all ${
                    active
                      ? 'bg-[#F59E0B]/18 border-[#F59E0B]/60 text-white shadow-[0_0_18px_rgba(245,158,11,0.18)]'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
                  }`}
                >
                  <span className="text-sm font-bold whitespace-nowrap">
                    {formatDaysCountPolish(days)}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] font-semibold whitespace-nowrap ${
                      active ? 'text-[#FCD34D]' : 'text-zinc-400'
                    }`}
                  >
                    -{perDay} kcal/d
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Schedule Preview */}
        {previewPlan.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400 font-medium inline-flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Plan tymczasowej korekty celu</span>
              </span>
              <span className="font-mono tabular-nums text-zinc-400">
                Suma: -{surplusKcal} kcal
              </span>
            </div>
            <ul className="divide-y divide-white/[0.06] rounded-2xl bg-white/[0.03] border border-white/[0.07] px-3.5">
              {previewPlan.map((item) => (
                <li
                  key={item.dateKey}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="text-zinc-200 capitalize">
                    {formatShortPolishDate(item.dateKey)}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#F59E0B] whitespace-nowrap">
                    {formatSignedKcal(item.deltaKcal)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Korekty zapisują się tymczasowo dla wybranych dat. W każdej chwili możesz je zresetować na Pulpicie lub w zakładce Jedzenie.
            </p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        {/* Primary & Optional Reset Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={saving || resetting || surplusKcal <= 0}
            onClick={() => void handleApply()}
            className="pf-primary-btn flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50 whitespace-nowrap"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Zapisywanie korekty...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>
                  Rozłóż na {formatDaysCountPolish(selectedDays)} ({formatSignedKcal(avgDelta)}/d)
                </span>
              </>
            )}
          </button>

          {upcomingAdjustments.length > 0 && (
            <button
              type="button"
              disabled={saving || resetting}
              onClick={() => void handleReset()}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-xs font-semibold text-zinc-300 hover:text-white flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {resetting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5" />
              )}
              <span>Resetuj korekty</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
