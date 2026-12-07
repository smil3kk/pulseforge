import type {
  FavoriteMeal,
  FridgeMealRecipe,
  MealEntry,
  MealType,
} from '../types/app';
import { calculateMealTotals } from './nutrition';
import { makeSafeId } from './workout';

/**
 * Computes YYYY-MM-DD for the calendar day immediately preceding dateKey.
 */
export function getYesterdayDateKey(todayKey: string): string {
  const parts = todayKey.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() - 1);
    const y = fallback.getFullYear();
    const m = String(fallback.getMonth() + 1).padStart(2, '0');
    const d = String(fallback.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const dt = new Date(parts[0], parts[1] - 1, parts[2] - 1);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Deterministic key used to match a logged meal with its saved FavoriteMeal entry.
 */
export function buildFavoriteMealKey(
  meal: Pick<MealEntry, 'title' | 'totalCalories' | 'totalProtein' | 'totalCarbs' | 'totalFat'>
): string {
  const normTitle = String(meal.title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 90);
  const kcal = Math.round(Number(meal.totalCalories) || 0);
  const prot = Math.round((Number(meal.totalProtein) || 0) * 10);
  const carbs = Math.round((Number(meal.totalCarbs) || 0) * 10);
  const fat = Math.round((Number(meal.totalFat) || 0) * 10);
  return `${normTitle}|${kcal}|${prot}|${carbs}|${fat}`.slice(0, 140);
}

export function findFavoriteForMeal(
  favorites: FavoriteMeal[],
  meal: Pick<MealEntry, 'title' | 'totalCalories' | 'totalProtein' | 'totalCarbs' | 'totalFat'>
): FavoriteMeal | undefined {
  const key = buildFavoriteMealKey(meal);
  return favorites.find((fav) => fav.sourceMealKey === key);
}

export function buildFavoriteInputFromMeal(
  meal: MealEntry
): Omit<FavoriteMeal, 'id' | 'userId' | 'createdAtMs'> {
  return {
    sourceMealKey: buildFavoriteMealKey(meal),
    mealType: meal.mealType,
    title: String(meal.title || 'Ulubiony posiłek').trim().slice(0, 120) || 'Ulubiony posiłek',
    rawInput: String(meal.rawInput || '').trim().slice(0, 1000),
    source: meal.source,
    ingredients: Array.isArray(meal.ingredients) ? meal.ingredients.slice(0, 30) : [],
    totalCalories: Math.max(0, Math.min(10000, Math.round(Number(meal.totalCalories) || 0))),
    totalProtein: Math.max(0, Math.min(600, Math.round((Number(meal.totalProtein) || 0) * 10) / 10)),
    totalCarbs: Math.max(0, Math.min(1200, Math.round((Number(meal.totalCarbs) || 0) * 10) / 10)),
    totalFat: Math.max(0, Math.min(500, Math.round((Number(meal.totalFat) || 0) * 10) / 10)),
    aiNotes: String(meal.aiNotes || '').trim().slice(0, 600),
  };
}

export function buildMealInputFromFavorite(
  favorite: FavoriteMeal,
  dateKey: string
): Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'> {
  return {
    dateKey,
    mealType: favorite.mealType,
    title: favorite.title.trim().slice(0, 120) || 'Ulubiony posiłek',
    rawInput: favorite.rawInput.trim().slice(0, 1000) || `Ulubione: ${favorite.title}`,
    source: favorite.source,
    ingredients: favorite.ingredients.slice(0, 30).map((ing) => ({
      ...ing,
      id: makeSafeId('fav_ing'),
    })),
    totalCalories: favorite.totalCalories,
    totalProtein: favorite.totalProtein,
    totalCarbs: favorite.totalCarbs,
    totalFat: favorite.totalFat,
    aiNotes: favorite.aiNotes || 'Dodano ponownie z Ulubionych.',
  };
}

export function buildCopiedMealForToday(
  yesterdayMeal: MealEntry,
  todayKey: string
): Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'> {
  return {
    dateKey: todayKey,
    mealType: yesterdayMeal.mealType,
    title: yesterdayMeal.title.trim().slice(0, 120) || 'Skopiowany posiłek',
    rawInput: yesterdayMeal.rawInput.trim().slice(0, 1000),
    source: yesterdayMeal.source,
    ingredients: yesterdayMeal.ingredients.slice(0, 30).map((ing) => ({
      ...ing,
      id: makeSafeId('cp_ing'),
    })),
    totalCalories: yesterdayMeal.totalCalories,
    totalProtein: yesterdayMeal.totalProtein,
    totalCarbs: yesterdayMeal.totalCarbs,
    totalFat: yesterdayMeal.totalFat,
    aiNotes: yesterdayMeal.aiNotes || 'Skopiowano z wczorajszego dziennika.',
  };
}

export function sanitizeFridgeIngredients(rawList: string[]): string[] {
  return rawList
    .map((item) => item.trim().slice(0, 60))
    .filter((item) => item.length > 0)
    .slice(0, 5);
}

export function buildMealInputFromFridgeRecipe(
  recipe: FridgeMealRecipe,
  mealType: MealType,
  dateKey: string,
  sourceIngredients: string[]
): Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'> {
  const ingredients = recipe.ingredients.slice(0, 30).map((item) => ({
    ...item,
    id: item.id || makeSafeId('frg'),
  }));
  const totals = calculateMealTotals(ingredients);
  const stepsSummary = recipe.steps.length > 0 ? ` Przepis: ${recipe.steps.join(' ')}` : '';
  return {
    dateKey,
    mealType,
    title: recipe.title.trim().slice(0, 120) || 'Posiłek z lodówki (AI)',
    rawInput: `Z lodówki: ${sourceIngredients.join(', ')}`.slice(0, 1000),
    source: 'text',
    ingredients,
    totalCalories: totals.totalCalories,
    totalProtein: totals.totalProtein,
    totalCarbs: totals.totalCarbs,
    totalFat: totals.totalFat,
    aiNotes: `${recipe.aiNotes}${stepsSummary}`.trim().slice(0, 600),
  };
}
