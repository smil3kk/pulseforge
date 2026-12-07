import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ClipboardList,
  Clock,
  Flame,
  Loader2,
  RefreshCw,
  Snowflake,
  Sparkles,
  Thermometer,
  UtensilsCrossed,
  Wallet,
  Wind,
  X,
} from 'lucide-react';
import { calculateRemainingMacros } from '../data/quickMacroProducts';
import { generateQuickRecipeApi } from '../services/aiApi';
import type { DayType, MealEntry, MealType } from '../types/app';
import { MEAL_TYPE_LABELS } from '../types/app';
import { triggerHaptic } from '../utils/haptics';
import { calculateMealTotals, type DailyNutritionSummary } from '../utils/nutrition';
import {
  QUICK_RECIPE_METHOD_LABELS,
  QUICK_RECIPE_METHOD_OPTIONS,
  QUICK_RECIPE_TIME_OPTIONS,
  buildMealInputFromQuickRecipe,
  copyTextToClipboardSafe,
  formatQuickRecipeShoppingChecklist,
  type QuickRecipeData,
  type QuickRecipeMaxMinutes,
  type QuickRecipeMethod,
} from '../utils/quickRecipe';
import { ActiveMacroTargetPill } from './ActiveMacroTargetPill';

interface QuickRecipeModalProps {
  open: boolean;
  todayKey: string;
  dayType?: DayType;
  mealType: MealType;
  nutritionSummary: DailyNutritionSummary;
  onClose: () => void;
  onAddMeal: (meal: Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'>) => Promise<void>;
  onLoggedSuccess: (title: string) => void;
}

function MethodIcon({ method, className }: { method: QuickRecipeMethod; className?: string }) {
  switch (method) {
    case 'air_fryer':
      return <Wind className={className} />;
    case 'patelnia':
      return <Flame className={className} />;
    case 'na_zimno':
      return <Snowflake className={className} />;
    case 'piekarnik':
      return <Thermometer className={className} />;
  }
}

export const QuickRecipeModal: React.FC<QuickRecipeModalProps> = ({
  open,
  todayKey,
  dayType = 'training',
  mealType,
  nutritionSummary,
  onClose,
  onAddMeal,
  onLoggedSuccess,
}) => {
  const [selectedMethod, setSelectedMethod] = useState<QuickRecipeMethod>('air_fryer');
  const [selectedMaxMinutes, setSelectedMaxMinutes] = useState<QuickRecipeMaxMinutes>(15);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recipe, setRecipe] = useState<QuickRecipeData | null>(null);
  const [copiedChecklist, setCopiedChecklist] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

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

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const remaining = useMemo(
    () => calculateRemainingMacros(nutritionSummary),
    [nutritionSummary]
  );

  const recipeTotals = useMemo(
    () => (recipe ? calculateMealTotals(recipe.ingredients) : null),
    [recipe]
  );

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    setCopyError(null);
    setCopiedChecklist(false);
    triggerHaptic(10);

    try {
      const result = await generateQuickRecipeApi({
        method: selectedMethod,
        maxMinutes: selectedMaxMinutes,
        remainingMacros: {
          kcal: Math.max(200, remaining.kcal),
          protein: Math.max(20, remaining.protein),
          carbs: Math.max(0, remaining.carbs),
          fat: Math.max(5, remaining.fat),
        },
        mealType: MEAL_TYPE_LABELS[mealType],
      });
      setRecipe(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nie udało się wygenerować szybkiego przepisu. Spróbuj ponownie za chwilę.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogRecipe = async () => {
    if (!recipe) return;
    setSaving(true);
    setError(null);
    try {
      const payload = buildMealInputFromQuickRecipe(recipe, mealType, todayKey);
      await onAddMeal(payload);
      triggerHaptic(15);
      onLoggedSuccess(payload.title);
      setRecipe(null);
      setCopiedChecklist(false);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Nie udało się dodać posiłku do dziennika.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopyIngredients = async () => {
    if (!recipe) return;
    setCopyError(null);
    const checklist = formatQuickRecipeShoppingChecklist(recipe);
    const ok = await copyTextToClipboardSafe(checklist);
    if (ok) {
      triggerHaptic(10);
      setCopiedChecklist(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedChecklist(false);
      }, 2500);
    } else {
      setCopyError('Nie udało się skopiować listy do schowka. Spróbuj ręcznie.');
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
        aria-labelledby="quick-recipe-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-3xl bg-[#111116] border border-white/[0.12] shadow-2xl p-5 sm:p-6 space-y-4 max-h-[88dvh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#FF5E3A]/15 border border-[#FF5E3A]/35 flex items-center justify-center shrink-0">
              <UtensilsCrossed className="w-5 h-5 text-[#FF5E3A]" />
            </div>
            <div>
              <h2 id="quick-recipe-modal-title" className="text-lg font-bold text-white">
                Szybki Przepis (AI)
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Wybierz sposób przygotowania i limit czasu — Gemini dopasuje prosty, wysokobiałkowy i budżetowy posiłek pod Twoje pozostałe makro.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij Szybki Przepis (AI)"
            className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Today's Remaining Macros Context */}
        <div className="rounded-2xl bg-black/45 border border-white/[0.08] px-3.5 py-2.5 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-zinc-400 font-medium">
              Pozostało dzisiaj ({MEAL_TYPE_LABELS[mealType]}):
            </span>
            <ActiveMacroTargetPill dayType={dayType} calories={nutritionSummary.goalKcal} />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums font-semibold">
            <span className="text-[#FF5E3A]">{Math.max(0, remaining.kcal)} kcal</span>
            <span className="text-[#A855F7]">B {Math.max(0, remaining.protein)}g</span>
            <span className="text-[#06B6D4]">W {Math.max(0, remaining.carbs)}g</span>
            <span className="text-[#F59E0B]">T {Math.max(0, remaining.fat)}g</span>
          </div>
        </div>

        {/* Cooking Method Chips */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">Metoda przygotowania</p>
          <div
            role="radiogroup"
            aria-label="Wybierz metodę przygotowania"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2"
          >
            {QUICK_RECIPE_METHOD_OPTIONS.map((option) => {
              const active = selectedMethod === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setSelectedMethod(option.id);
                    setError(null);
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                    active
                      ? 'bg-[#FF5E3A]/18 border-[#FF5E3A]/60 text-white shadow-[0_0_18px_rgba(255,94,58,0.18)]'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
                  }`}
                >
                  <MethodIcon
                    method={option.id}
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-[#FF5E3A]' : 'text-zinc-400'
                    }`}
                  />
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Max Time Chips */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">Maksymalny czas</p>
          <div
            role="radiogroup"
            aria-label="Wybierz maksymalny czas przygotowania"
            className="grid grid-cols-3 gap-2"
          >
            {QUICK_RECIPE_TIME_OPTIONS.map((minutes) => {
              const active = selectedMaxMinutes === minutes;
              return (
                <button
                  key={minutes}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setSelectedMaxMinutes(minutes);
                    setError(null);
                  }}
                  className={`min-h-[42px] px-3 py-2 rounded-2xl border text-xs font-semibold font-mono tabular-nums flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                    active
                      ? 'bg-[#A855F7]/18 border-[#A855F7]/60 text-white shadow-[0_0_16px_rgba(168,85,247,0.18)]'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
                  }`}
                >
                  <Clock
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-[#C084FC]' : 'text-zinc-400'
                    }`}
                  />
                  <span>{minutes} min</span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        {/* Generate CTA */}
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleGenerate()}
          className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#FF5E3A]/20 hover:bg-[#FF5E3A]/28 border border-[#FF5E3A]/50 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-all disabled:opacity-55 active:scale-[0.99]"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#FF5E3A]" />
              <span>Gemini układa przepis i gramatury...</span>
            </>
          ) : recipe ? (
            <>
              <RefreshCw className="w-4 h-4 text-[#FF5E3A]" />
              <span>Wygeneruj inny przepis</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-[#FF5E3A]" />
              <span>Generuj Szybki Przepis (AI)</span>
            </>
          )}
        </button>

        {/* Dark-Mode Skeleton Loader */}
        {loading && !recipe && (
          <div
            aria-label="Generowanie szybkiego przepisu"
            className="rounded-2xl bg-black/45 border border-white/[0.08] p-4 space-y-3 animate-pulse"
          >
            <div className="h-5 w-2/3 rounded-lg bg-white/[0.08]" />
            <div className="flex gap-2">
              <div className="h-6 w-24 rounded-lg bg-white/[0.06]" />
              <div className="h-6 w-28 rounded-lg bg-white/[0.06]" />
            </div>
            <div className="space-y-2 pt-1">
              <div className="h-8 w-full rounded-xl bg-white/[0.05]" />
              <div className="h-8 w-full rounded-xl bg-white/[0.05]" />
              <div className="h-8 w-5/6 rounded-xl bg-white/[0.05]" />
            </div>
            <div className="space-y-1.5 pt-1">
              <div className="h-3.5 w-full rounded bg-white/[0.05]" />
              <div className="h-3.5 w-4/5 rounded bg-white/[0.05]" />
            </div>
          </div>
        )}

        {/* Generated Recipe Result */}
        {recipe && recipeTotals && (
          <section
            aria-label="Wygenerowany szybki przepis"
            className="rounded-2xl bg-black/45 border border-[#FF5E3A]/35 p-4 space-y-4"
          >
            {/* Title + Method / Time / Temp Badges */}
            <div className="space-y-2">
              <h3 className="text-base font-bold text-white leading-snug">{recipe.title}</h3>

              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/[0.07] border border-white/[0.10] text-zinc-200">
                  <MethodIcon method={recipe.method} className="w-3.5 h-3.5 text-[#FF5E3A]" />
                  <span>{QUICK_RECIPE_METHOD_LABELS[recipe.method]}</span>
                </span>

                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/[0.07] border border-white/[0.10] text-zinc-200 font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-[#C084FC]" />
                  <span>ok. {recipe.prepMinutes} min</span>
                </span>

                {recipe.temperatureC !== null && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#FCD34D] font-mono tabular-nums">
                    <Thermometer className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>
                      {recipe.temperatureC}°C
                      {recipe.cookMinutes ? ` · ${recipe.cookMinutes} min` : ''}
                    </span>
                  </span>
                )}
              </div>

              {(recipe.budgetNote || recipe.aiNotes) && (
                <div className="space-y-1 pt-0.5 text-xs text-zinc-300 leading-relaxed">
                  {recipe.budgetNote && (
                    <p className="flex items-start gap-1.5 text-emerald-300/95">
                      <Wallet className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#10B981]" />
                      <span>{recipe.budgetNote}</span>
                    </p>
                  )}
                  {recipe.aiNotes && <p className="text-zinc-400">{recipe.aiNotes}</p>}
                </div>
              )}
            </div>

            {/* Exact Gram Weights */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FF5E3A]">
                Składniki i dokładne gramatury
              </p>
              <ul className="divide-y divide-white/[0.06] rounded-xl bg-white/[0.03] border border-white/[0.06] px-3">
                {recipe.ingredients.map((ing) => (
                  <li
                    key={ing.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs"
                  >
                    <span className="text-zinc-100 font-medium min-w-0">
                      {ing.name}{' '}
                      <span className="font-mono tabular-nums text-[#FF5E3A] font-semibold">
                        {ing.grams} g
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-zinc-400">
                      {ing.calories} kcal · B{ing.protein} W{ing.carbs} T{ing.fat}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Step-by-step Instructions */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Przygotowanie krok po kroku
              </p>
              <ol className="space-y-2 text-xs text-zinc-200">
                {recipe.steps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                    <span className="w-5 h-5 rounded-lg bg-white/[0.08] border border-white/[0.10] text-[11px] font-mono font-bold text-zinc-300 flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Macro Breakdown Summary */}
            <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Makro posiłku
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-xs font-semibold">
                <span className="text-sm font-bold text-[#FF5E3A]">
                  {recipeTotals.totalCalories} kcal
                </span>
                <span className="text-[#A855F7]">B {recipeTotals.totalProtein}g</span>
                <span className="text-[#06B6D4]">W {recipeTotals.totalCarbs}g</span>
                <span className="text-[#F59E0B]">T {recipeTotals.totalFat}g</span>
              </div>
            </div>

            {copyError && (
              <p className="text-xs text-amber-300" role="status">
                {copyError}
              </p>
            )}

            {/* Action Buttons: Dodaj do dziennika + Kopiuj listę składników */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleLogRecipe()}
                className="pf-primary-btn min-h-[46px] px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50 whitespace-nowrap"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Dodawanie...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Dodaj do dziennika</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleCopyIngredients()}
                className={`min-h-[46px] px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
                  copiedChecklist
                    ? 'bg-[#10B981]/20 border-[#10B981]/50 text-[#6EE7B7]'
                    : 'bg-white/[0.06] hover:bg-white/[0.11] border-white/[0.12] text-zinc-100'
                }`}
              >
                {copiedChecklist ? (
                  <>
                    <Check className="w-4 h-4 text-[#10B981]" />
                    <span>Skopiowano listę!</span>
                  </>
                ) : (
                  <>
                    <ClipboardList className="w-4 h-4 text-zinc-300" />
                    <span>Kopiuj listę składników</span>
                  </>
                )}
              </button>
            </div>
          </section>
        )}
      </div>
    </div>,
    document.body
  );
};
