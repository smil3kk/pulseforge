import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChefHat, Loader2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { calculateRemainingMacros } from '../data/quickMacroProducts';
import { composeFridgeMealApi } from '../services/aiApi';
import type { DayType, FridgeMealRecipe, MealEntry, MealType } from '../types/app';
import { MEAL_TYPE_LABELS } from '../types/app';
import { buildMealInputFromFridgeRecipe, sanitizeFridgeIngredients } from '../utils/foodHelpers';
import { calculateMealTotals, type DailyNutritionSummary } from '../utils/nutrition';
import { ActiveMacroTargetPill } from './ActiveMacroTargetPill';

interface FridgeMealModalProps {
  open: boolean;
  todayKey: string;
  dayType?: DayType;
  mealType: MealType;
  nutritionSummary: DailyNutritionSummary;
  onClose: () => void;
  onAddMeal: (meal: Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'>) => Promise<void>;
  onLoggedSuccess: (title: string) => void;
}

const PLACEHOLDERS = [
  'np. pierś z kurczaka',
  'np. ryż basmati lub ziemniaki',
  'np. jajka lub twaróg',
  'np. brokuły lub papryka',
  'np. oliwa z oliwek lub awokado',
];

export const FridgeMealModal: React.FC<FridgeMealModalProps> = ({
  open,
  todayKey,
  dayType = 'training',
  mealType,
  nutritionSummary,
  onClose,
  onAddMeal,
  onLoggedSuccess,
}) => {
  const [inputs, setInputs] = useState<string[]>(['', '', '']);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recipe, setRecipe] = useState<FridgeMealRecipe | null>(null);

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

  const remaining = useMemo(
    () => calculateRemainingMacros(nutritionSummary),
    [nutritionSummary]
  );

  const validIngredients = useMemo(() => sanitizeFridgeIngredients(inputs), [inputs]);

  const recipeTotals = useMemo(
    () => (recipe ? calculateMealTotals(recipe.ingredients) : null),
    [recipe]
  );

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const handleInputChange = (index: number, value: string) => {
    setInputs((prev) => prev.map((item, i) => (i === index ? value.slice(0, 60) : item)));
    setError(null);
  };

  const handleAddSlot = () => {
    if (inputs.length >= 5) return;
    setInputs((prev) => [...prev, '']);
  };

  const handleRemoveSlot = (index: number) => {
    if (inputs.length <= 2) return;
    setInputs((prev) => prev.filter((_, i) => i !== index));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validIngredients.length < 2) {
      setError('Wpisz co najmniej 2 składniki, które masz w lodówce (maksymalnie 5).');
      return;
    }

    setLoading(true);
    setError(null);
    setRecipe(null);

    try {
      const result = await composeFridgeMealApi({
        availableIngredients: validIngredients,
        remainingMacros: {
          kcal: Math.max(150, remaining.kcal),
          protein: Math.max(0, remaining.protein),
          carbs: Math.max(0, remaining.carbs),
          fat: Math.max(0, remaining.fat),
        },
        mealType: MEAL_TYPE_LABELS[mealType],
      });
      setRecipe(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nie udało się ułożyć przepisu przez AI. Spróbuj ponownie za chwilę.'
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
      const payload = buildMealInputFromFridgeRecipe(recipe, mealType, todayKey, validIngredients);
      await onAddMeal(payload);
      onLoggedSuccess(payload.title);
      setRecipe(null);
      setInputs(['', '', '']);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Nie udało się dodać posiłku do dziennika.'
      );
    } finally {
      setSaving(false);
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
        aria-labelledby="fridge-meal-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-3xl bg-[#111116] border border-white/[0.12] shadow-2xl p-5 sm:p-6 space-y-4 max-h-[88dvh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/35 flex items-center justify-center shrink-0">
              <ChefHat className="w-5 h-5 text-[#10B981]" />
            </div>
            <div>
              <h2 id="fridge-meal-modal-title" className="text-lg font-bold text-white">
                Złóż posiłek z lodówki (AI)
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Podaj 2–5 składników, które masz w domu — Gemini dobierze dokładne gramatury pod Twoje pozostałe makro.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij generator posiłku z lodówki"
            className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Today's Remaining Macros Context */}
        <div className="rounded-2xl bg-black/45 border border-white/[0.08] px-3.5 py-2.5 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-zinc-400 font-medium">Pozostało dzisiaj:</span>
            <ActiveMacroTargetPill dayType={dayType} calories={nutritionSummary.goalKcal} />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums font-semibold">
            <span className="text-[#FF5E3A]">{Math.max(0, remaining.kcal)} kcal</span>
            <span className="text-[#A855F7]">B {Math.max(0, remaining.protein)}g</span>
            <span className="text-[#06B6D4]">W {Math.max(0, remaining.carbs)}g</span>
            <span className="text-[#F59E0B]">T {Math.max(0, remaining.fat)}g</span>
          </div>
        </div>

        {/* Ingredients Form (2–5 items) */}
        <form onSubmit={handleGenerate} className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">
              Twoje składniki ({validIngredients.length}/5 · minimum 2)
            </span>
            {inputs.length < 5 && (
              <button
                type="button"
                onClick={handleAddSlot}
                className="text-xs font-semibold text-[#10B981] hover:text-[#34D399] inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Dodaj pole</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {inputs.map((val, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label={`Składnik ${idx + 1}`}
                  value={val}
                  onChange={(e) => handleInputChange(idx, e.target.value)}
                  placeholder={PLACEHOLDERS[idx] || 'Wpisz składnik'}
                  maxLength={60}
                  className="flex-1 min-h-[42px] rounded-2xl bg-black/50 border border-white/[0.10] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10B981]/60"
                />
                {inputs.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveSlot(idx)}
                    aria-label={`Usuń pole składnika ${idx + 1}`}
                    className="w-10 h-10 rounded-xl bg-white/[0.04] hover:bg-red-500/15 text-zinc-400 hover:text-red-300 flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || validIngredients.length < 2}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#10B981]/20 hover:bg-[#10B981]/30 border border-[#10B981]/50 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#10B981]" />
                <span>Gemini dobiera gramatury i przepis...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#10B981]" />
                <span>{recipe ? 'Wygeneruj inną propozycję' : 'Złóż przepis z AI'}</span>
              </>
            )}
          </button>
        </form>

        {/* Generated Recipe Preview */}
        {recipe && recipeTotals && (
          <section
            aria-label="Wygenerowany przepis z lodówki"
            className="rounded-2xl bg-black/45 border border-[#10B981]/35 p-4 space-y-3.5"
          >
            <div className="space-y-1">
              <h3 className="text-base font-bold text-white">{recipe.title}</h3>
              {recipe.aiNotes && (
                <p className="text-xs text-zinc-300 leading-relaxed">{recipe.aiNotes}</p>
              )}
            </div>

            {/* Exact Gram Weights */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#10B981]">
                Dokładne gramatury
              </p>
              <ul className="divide-y divide-white/[0.06] rounded-xl bg-white/[0.03] border border-white/[0.06] px-3">
                {recipe.ingredients.map((ing) => (
                  <li
                    key={ing.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs"
                  >
                    <span className="text-zinc-100 font-medium min-w-0">
                      {ing.name}{' '}
                      <span className="font-mono tabular-nums text-[#10B981] font-semibold">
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

            {/* Simple Preparation Steps */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Przygotowanie
              </p>
              <ol className="space-y-1.5 text-xs text-zinc-200 list-decimal list-inside">
                {recipe.steps.map((step, i) => (
                  <li key={i} className="leading-relaxed">
                    {step}
                  </li>
                ))}
              </ol>
            </div>

            {/* Totals + One-Click Add to Journal */}
            <div className="pt-3 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-xs">
                <span className="text-sm font-bold text-[#FF5E3A]">
                  {recipeTotals.totalCalories} kcal
                </span>
                <span className="text-[#A855F7]">B {recipeTotals.totalProtein}g</span>
                <span className="text-[#06B6D4]">W {recipeTotals.totalCarbs}g</span>
                <span className="text-[#F59E0B]">T {recipeTotals.totalFat}g</span>
              </div>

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
                    <span>Dodaj ten posiłek do dziennika</span>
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
