import type {
  ExerciseStat,
  MealEntry,
  MealIngredient,
  MealType,
} from '../types/app';
import { calculateMealTotals } from './nutrition';

export interface RecentMealQuickItem {
  id: string;
  title: string;
  mealType: MealType;
  baseGrams: number;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  ingredients: MealIngredient[];
  rawInput: string;
  source: MealEntry['source'];
  aiNotes: string;
}

export interface LastSessionSetHint {
  weightKg: number;
  reps: number;
  dateKey: string;
  isFromToday: boolean;
}

export interface CopyPreviousSetTarget {
  weightKg: number;
  reps: number;
  source: 'session' | 'last_session';
}

function round1(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 10) / 10;
}

function normalizeMealTitleKey(title: string): string {
  return String(title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Extracts up to `maxItems` unique recently logged meals/foods ordered newest-first,
 * computing a clean total base gram weight so users can 1-tap re-add and edit grams.
 */
export function extractRecentMeals(
  meals: MealEntry[],
  maxItems = 8
): RecentMealQuickItem[] {
  if (!Array.isArray(meals) || meals.length === 0) return [];

  const sorted = [...meals].sort((a, b) => {
    const timeDiff = (b.createdAtMs || 0) - (a.createdAtMs || 0);
    if (timeDiff !== 0) return timeDiff;
    return String(b.dateKey || '').localeCompare(String(a.dateKey || ''));
  });

  const seen = new Set<string>();
  const result: RecentMealQuickItem[] = [];

  for (const meal of sorted) {
    const cleanTitle = String(meal.title || '').trim();
    if (!cleanTitle) continue;
    const key = normalizeMealTitleKey(cleanTitle);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const ingredients = Array.isArray(meal.ingredients) ? meal.ingredients : [];
    const summedGrams = ingredients.reduce(
      (sum, ing) => sum + (Number.isFinite(ing.grams) && ing.grams > 0 ? ing.grams : 0),
      0
    );
    const baseGrams = summedGrams > 0 ? Math.round(summedGrams) : 100;

    result.push({
      id: meal.id,
      title: cleanTitle,
      mealType: meal.mealType || 'obiad',
      baseGrams,
      totalCalories: Math.max(0, Math.round(Number(meal.totalCalories) || 0)),
      totalProtein: Math.max(0, round1(Number(meal.totalProtein) || 0)),
      totalCarbs: Math.max(0, round1(Number(meal.totalCarbs) || 0)),
      totalFat: Math.max(0, round1(Number(meal.totalFat) || 0)),
      ingredients,
      rawInput: String(meal.rawInput || cleanTitle),
      source: meal.source || 'manual',
      aiNotes: String(meal.aiNotes || ''),
    });

    if (result.length >= maxItems) break;
  }

  return result;
}

/**
 * Scales a recent meal proportionally to a user-edited target gram weight and produces
 * a Firestore-safe MealEntry payload (zero undefined / NaN values).
 */
export function scaleRecentMealByGrams(
  item: RecentMealQuickItem,
  targetGrams: number,
  dateKey: string,
  overrideMealType?: MealType
): Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'> {
  const safeBase = Math.max(1, Math.round(Number(item.baseGrams) || 100));
  const safeTarget = Math.max(1, Math.min(5000, Math.round(Number(targetGrams) || safeBase)));
  const ratio = safeTarget / safeBase;

  const scaledIngredients: MealIngredient[] =
    item.ingredients.length > 0
      ? item.ingredients.map((ing, idx) => ({
          id: `recent_${idx}_${Date.now()}`,
          name: String(ing.name || item.title).trim().slice(0, 80) || item.title,
          grams: Math.max(1, Math.round((Number(ing.grams) || 100) * ratio)),
          calories: Math.max(0, Math.round((Number(ing.calories) || 0) * ratio)),
          protein: Math.max(0, round1((Number(ing.protein) || 0) * ratio)),
          carbs: Math.max(0, round1((Number(ing.carbs) || 0) * ratio)),
          fat: Math.max(0, round1((Number(ing.fat) || 0) * ratio)),
        }))
      : [
          {
            id: `recent_0_${Date.now()}`,
            name: item.title.slice(0, 80),
            grams: safeTarget,
            calories: Math.max(0, Math.round(item.totalCalories * ratio)),
            protein: Math.max(0, round1(item.totalProtein * ratio)),
            carbs: Math.max(0, round1(item.totalCarbs * ratio)),
            fat: Math.max(0, round1(item.totalFat * ratio)),
          },
        ];

  const totals = calculateMealTotals(scaledIngredients);

  return {
    dateKey,
    mealType: overrideMealType || item.mealType || 'obiad',
    title: item.title,
    rawInput: `${item.title} (${safeTarget} g)`,
    source: 'manual',
    ingredients: scaledIngredients,
    totalCalories: totals.totalCalories,
    totalProtein: totals.totalProtein,
    totalCarbs: totals.totalCarbs,
    totalFat: totals.totalFat,
    aiNotes: `Dodano z Ostatnich (${safeTarget} g).`,
  };
}

/**
 * Resolves the quiet last-session weight & reps hint for an exercise.
 * Prefers the most recent set from a prior day (dateKey !== todayKey) so the user
 * sees their previous workout's target even after logging set 1 today.
 */
export function resolveLastSessionSetHint(
  stat: ExerciseStat | undefined,
  todayKey: string
): LastSessionSetHint | null {
  if (!stat) return null;

  if (Array.isArray(stat.recentSets) && stat.recentSets.length > 0) {
    const priorDaySet = stat.recentSets.find(
      (s) => s.dateKey && s.dateKey !== todayKey && Number.isFinite(s.weightKg) && Number.isFinite(s.reps)
    );
    if (priorDaySet) {
      return {
        weightKg: priorDaySet.weightKg,
        reps: priorDaySet.reps,
        dateKey: priorDaySet.dateKey,
        isFromToday: false,
      };
    }
  }

  if (Number.isFinite(stat.lastWeightKg) && Number.isFinite(stat.lastReps) && stat.lastReps > 0) {
    return {
      weightKg: stat.lastWeightKg,
      reps: stat.lastReps,
      dateKey: stat.lastDateKey || todayKey,
      isFromToday: stat.lastDateKey === todayKey,
    };
  }

  return null;
}

/**
 * Resolves what 1-tap "Kopiuj z poprzedniej serii" should fill into weight/reps inputs:
 * - If the user already logged a set for this exercise in the current session, copies that set.
 * - Otherwise falls back to the last recorded set from previous sessions (`stat`).
 */
export function resolveCopyPreviousSetTarget(
  sessionLastSet: { weightKg: number; reps: number } | null | undefined,
  stat: ExerciseStat | undefined
): CopyPreviousSetTarget | null {
  if (
    sessionLastSet &&
    Number.isFinite(sessionLastSet.weightKg) &&
    Number.isFinite(sessionLastSet.reps) &&
    sessionLastSet.reps > 0
  ) {
    return {
      weightKg: sessionLastSet.weightKg,
      reps: sessionLastSet.reps,
      source: 'session',
    };
  }

  if (stat && Number.isFinite(stat.lastWeightKg) && Number.isFinite(stat.lastReps) && stat.lastReps > 0) {
    return {
      weightKg: stat.lastWeightKg,
      reps: stat.lastReps,
      source: 'last_session',
    };
  }

  return null;
}
