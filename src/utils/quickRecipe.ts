import type { MealEntry, MealIngredient, MealType } from '../types/app';
import { calculateMealTotals } from './nutrition';
import { makeSafeId } from './workout';

export type QuickRecipeMethod = 'air_fryer' | 'patelnia' | 'na_zimno' | 'piekarnik';
export type QuickRecipeMaxMinutes = 10 | 15 | 30;

export interface QuickRecipeMethodOption {
  id: QuickRecipeMethod;
  label: string;
  needsTemp: boolean;
}

export const QUICK_RECIPE_METHOD_OPTIONS: readonly QuickRecipeMethodOption[] = [
  { id: 'air_fryer', label: 'Air Fryer', needsTemp: true },
  { id: 'patelnia', label: 'Patelnia', needsTemp: false },
  { id: 'na_zimno', label: 'Na zimno', needsTemp: false },
  { id: 'piekarnik', label: 'Piekarnik', needsTemp: true },
] as const;

export const QUICK_RECIPE_TIME_OPTIONS: readonly QuickRecipeMaxMinutes[] = [10, 15, 30] as const;

export const QUICK_RECIPE_METHOD_LABELS: Record<QuickRecipeMethod, string> = {
  air_fryer: 'Air Fryer',
  patelnia: 'Patelnia',
  na_zimno: 'Na zimno',
  piekarnik: 'Piekarnik',
};

export interface QuickRecipeData {
  title: string;
  method: QuickRecipeMethod;
  prepMinutes: number;
  temperatureC: number | null;
  cookMinutes: number | null;
  budgetNote: string;
  aiNotes: string;
  ingredients: MealIngredient[];
  steps: string[];
}

/**
 * Formats a clean Polish shopping checklist for clipboard export.
 */
export function formatQuickRecipeShoppingChecklist(recipe: QuickRecipeData): string {
  const methodLabel = QUICK_RECIPE_METHOD_LABELS[recipe.method] || 'Szybki przepis';
  const totals = calculateMealTotals(recipe.ingredients);

  const lines: string[] = [
    `Lista składników: ${recipe.title}`,
    `Metoda: ${methodLabel} · ok. ${recipe.prepMinutes} min${
      recipe.temperatureC ? ` · ${recipe.temperatureC}°C` : ''
    }${recipe.cookMinutes ? ` (${recipe.cookMinutes} min obróbki)` : ''}`,
    '',
    ...recipe.ingredients.map((ing) => `- [ ] ${ing.name} — ${Math.round(ing.grams)} g`),
    '',
    `Makro łącznie: ${totals.totalCalories} kcal · B ${totals.totalProtein}g · W ${totals.totalCarbs}g · T ${totals.totalFat}g`,
  ];

  return lines.join('\n');
}

/**
 * Converts a generated Quick Recipe into a Firestore-safe MealEntry payload.
 */
export function buildMealInputFromQuickRecipe(
  recipe: QuickRecipeData,
  mealType: MealType,
  dateKey: string
): Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'> {
  const ingredients = recipe.ingredients.slice(0, 30).map((item) => ({
    ...item,
    id: item.id || makeSafeId('qrp'),
  }));
  const totals = calculateMealTotals(ingredients);
  const methodLabel = QUICK_RECIPE_METHOD_LABELS[recipe.method] || 'Szybki przepis';
  const tempInfo = recipe.temperatureC ? `, ${recipe.temperatureC}°C` : '';
  const stepsSummary = recipe.steps.length > 0 ? ` Kroki: ${recipe.steps.join(' ')}` : '';

  return {
    dateKey,
    mealType,
    title: recipe.title.trim().slice(0, 120) || 'Szybki Przepis (AI)',
    rawInput: `Szybki Przepis (AI) · ${methodLabel} (${recipe.prepMinutes} min${tempInfo})`.slice(0, 1000),
    source: 'text',
    ingredients,
    totalCalories: totals.totalCalories,
    totalProtein: totals.totalProtein,
    totalCarbs: totals.totalCarbs,
    totalFat: totals.totalFat,
    aiNotes: `${recipe.aiNotes || recipe.budgetNote}${stepsSummary}`.trim().slice(0, 600),
  };
}

/**
 * Copies text to clipboard safely with a fallback for iOS Safari / restricted iframes.
 */
export async function copyTextToClipboardSafe(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea fallback
  }

  try {
    if (typeof document === 'undefined') return false;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
