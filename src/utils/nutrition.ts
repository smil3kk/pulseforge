import type { MealEntry, MealIngredient, UserProfile } from '../types/app';

export function getTodayDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function scaleIngredientMacros(
  ingredient: MealIngredient,
  newGrams: number
): MealIngredient {
  const safeNewGrams = Math.max(0, Math.min(5000, Number.isFinite(newGrams) ? newGrams : 0));
  if (ingredient.grams <= 0) {
    return { ...ingredient, grams: Math.round(safeNewGrams) };
  }
  const factor = safeNewGrams / ingredient.grams;
  return {
    ...ingredient,
    grams: Math.round(safeNewGrams),
    calories: Math.max(0, Math.round(ingredient.calories * factor)),
    protein: Math.max(0, round1(ingredient.protein * factor)),
    carbs: Math.max(0, round1(ingredient.carbs * factor)),
    fat: Math.max(0, round1(ingredient.fat * factor)),
  };
}

export interface NutritionPer100g {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface PortionMacrosResult {
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

/**
 * Live-calculates exact macros for an entered portion weight (in grams)
 * from per-100g nutrition label values.
 */
export function calculatePortionMacrosFromPer100g(
  per100g: NutritionPer100g,
  portionGrams: number
): PortionMacrosResult {
  const safeGrams = Math.max(0, Math.min(5000, Number.isFinite(portionGrams) ? Math.round(portionGrams) : 0));
  const factor = safeGrams / 100;
  const safeCal = Math.max(0, Number.isFinite(per100g.calories) ? per100g.calories : 0);
  const safeProt = Math.max(0, Number.isFinite(per100g.protein) ? per100g.protein : 0);
  const safeCarbs = Math.max(0, Number.isFinite(per100g.carbs) ? per100g.carbs : 0);
  const safeFat = Math.max(0, Number.isFinite(per100g.fat) ? per100g.fat : 0);

  return {
    grams: safeGrams,
    calories: Math.max(0, Math.min(10000, Math.round(safeCal * factor))),
    protein: Math.max(0, Math.min(600, round1(safeProt * factor))),
    carbs: Math.max(0, Math.min(1200, round1(safeCarbs * factor))),
    fat: Math.max(0, Math.min(500, round1(safeFat * factor))),
  };
}

export interface MacroTotals {
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
}

export function calculateMealTotals(ingredients: MealIngredient[]): MacroTotals {
  const sum = ingredients.reduce(
    (acc, item) => ({
      calories: acc.calories + (Number(item.calories) || 0),
      protein: acc.protein + (Number(item.protein) || 0),
      carbs: acc.carbs + (Number(item.carbs) || 0),
      fat: acc.fat + (Number(item.fat) || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  return {
    totalCalories: Math.max(0, Math.min(10000, Math.round(sum.calories))),
    totalProtein: Math.max(0, Math.min(600, round1(sum.protein))),
    totalCarbs: Math.max(0, Math.min(1200, round1(sum.carbs))),
    totalFat: Math.max(0, Math.min(500, round1(sum.fat))),
  };
}

export interface DailyNutritionSummary {
  eatenKcal: number;
  baseGoalKcal: number;
  bonusKcal: number;
  balanceAdjustmentKcal: number;
  goalKcal: number;
  remainingKcal: number;
  kcalPct: number;
  eatenProtein: number;
  goalProtein: number;
  proteinPct: number;
  eatenCarbs: number;
  goalCarbs: number;
  carbsPct: number;
  eatenFat: number;
  goalFat: number;
  fatPct: number;
}

export function calculateDailySummary(
  meals: MealEntry[],
  goals: Pick<UserProfile, 'dailyCaloriesGoal' | 'proteinGoal' | 'carbsGoal' | 'fatGoal'>,
  bonusKcal = 0,
  balanceAdjustmentKcal = 0
): DailyNutritionSummary {
  const totals = meals.reduce(
    (acc, meal) => ({
      kcal: acc.kcal + (Number(meal.totalCalories) || 0),
      protein: acc.protein + (Number(meal.totalProtein) || 0),
      carbs: acc.carbs + (Number(meal.totalCarbs) || 0),
      fat: acc.fat + (Number(meal.totalFat) || 0),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const eatenKcal = Math.round(totals.kcal);
  const eatenProtein = round1(totals.protein);
  const eatenCarbs = round1(totals.carbs);
  const eatenFat = round1(totals.fat);

  const safeBonusKcal = Math.max(0, Math.round(Number.isFinite(bonusKcal) ? bonusKcal : 0));
  const safeBalanceAdjustment = Math.max(
    -2000,
    Math.min(2000, Math.round(Number.isFinite(balanceAdjustmentKcal) ? balanceAdjustmentKcal : 0))
  );
  const baseGoalKcal = goals.dailyCaloriesGoal;
  const effectiveGoalKcal = Math.max(800, baseGoalKcal + safeBalanceAdjustment + safeBonusKcal);

  const safeGoalKcal = Math.max(1, effectiveGoalKcal);
  const safeGoalProtein = Math.max(1, goals.proteinGoal);
  const safeGoalCarbs = Math.max(1, goals.carbsGoal);
  const safeGoalFat = Math.max(1, goals.fatGoal);

  return {
    eatenKcal,
    baseGoalKcal,
    bonusKcal: safeBonusKcal,
    balanceAdjustmentKcal: safeBalanceAdjustment,
    goalKcal: effectiveGoalKcal,
    remainingKcal: effectiveGoalKcal - eatenKcal,
    kcalPct: Math.min(100, Math.round((eatenKcal / safeGoalKcal) * 100)),
    eatenProtein,
    goalProtein: goals.proteinGoal,
    proteinPct: Math.min(100, Math.round((eatenProtein / safeGoalProtein) * 100)),
    eatenCarbs,
    goalCarbs: goals.carbsGoal,
    carbsPct: Math.min(100, Math.round((eatenCarbs / safeGoalCarbs) * 100)),
    eatenFat,
    goalFat: goals.fatGoal,
    fatPct: Math.min(100, Math.round((eatenFat / safeGoalFat) * 100)),
  };
}
