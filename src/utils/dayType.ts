import type { DailyDayType, DayType, MacroTargets, UserProfile } from '../types/app';

export const DEFAULT_DAY_TYPE: DayType = 'training';
export const DEFAULT_REST_DAY_CALORIE_ADJUSTMENT = -350;
export const MIN_REST_DAY_CALORIE_ADJUSTMENT = -1500;
export const MAX_REST_DAY_CALORIE_ADJUSTMENT = 1500;
export const MIN_EFFECTIVE_CALORIES_GOAL = 800;
export const MAX_EFFECTIVE_CALORIES_GOAL = 10000;

export const DEFAULT_TRAINING_MACROS: MacroTargets = {
  calories: 2700,
  protein: 175,
  carbs: 320,
  fat: 80,
};

export const DEFAULT_REST_MACROS: MacroTargets = {
  calories: 2350,
  protein: 175,
  carbs: 220,
  fat: 85,
};

export interface ActiveMacroTargets extends MacroTargets {
  dayType: DayType;
  label: string;
  shortLabel: string;
  pillText: string;
}

export function normalizeDayType(value: unknown): DayType {
  return value === 'rest' ? 'rest' : 'training';
}

export function clampRestDayCalorieAdjustment(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(
    MIN_REST_DAY_CALORIE_ADJUSTMENT,
    Math.min(MAX_REST_DAY_CALORIE_ADJUSTMENT, Math.round(num))
  );
}

function clampMacroNumber(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

/**
 * Safely sanitizes any partial/untrusted MacroTargets object so undefined/NaN never leak into UI or Firestore.
 */
export function sanitizeMacroTargets(
  raw: Partial<MacroTargets> | undefined | null,
  fallback: MacroTargets = DEFAULT_TRAINING_MACROS
): MacroTargets {
  return {
    calories: clampMacroNumber(raw?.calories, fallback.calories, 800, 10000),
    protein: clampMacroNumber(raw?.protein, fallback.protein, 20, 600),
    carbs: clampMacroNumber(raw?.carbs, fallback.carbs, 0, 1200),
    fat: clampMacroNumber(raw?.fat, fallback.fat, 10, 400),
  };
}

/**
 * Derives safe Rest Day macros for legacy single-target profiles that have not saved explicit restMacros yet.
 */
export function deriveDefaultRestMacros(
  training: MacroTargets,
  legacyRestDayCalorieAdjustment?: number
): MacroTargets {
  const safeTraining = sanitizeMacroTargets(training, DEFAULT_TRAINING_MACROS);
  const rawAdj = Number(legacyRestDayCalorieAdjustment);
  const hasExplicitAdj = Number.isFinite(rawAdj) && Math.round(rawAdj) !== 0;
  const deltaKcal = hasExplicitAdj
    ? clampRestDayCalorieAdjustment(rawAdj)
    : safeTraining.calories >= 1300
      ? -300
      : 0;

  const restCalories = Math.max(
    MIN_EFFECTIVE_CALORIES_GOAL,
    Math.min(MAX_EFFECTIVE_CALORIES_GOAL, safeTraining.calories + deltaKcal)
  );
  const actualDelta = restCalories - safeTraining.calories;

  // Keep protein steady on rest days; shift calories primarily via carbs with a slight fat cushion if carbs are lowered
  const restProtein = safeTraining.protein;
  const fatShift = actualDelta < -150 ? 5 : 0;
  const restFat = Math.max(10, Math.min(400, safeTraining.fat + fatShift));
  const remainingForCarbs = restCalories - restProtein * 4 - restFat * 9;
  const derivedCarbs = Math.round(remainingForCarbs / 4);
  const restCarbs = Math.max(0, Math.min(1200, Number.isFinite(derivedCarbs) ? derivedCarbs : safeTraining.carbs));

  return {
    calories: restCalories,
    protein: restProtein,
    carbs: restCarbs,
    fat: restFat,
  };
}

/**
 * Resolves both Training Day and Rest Day targets from a full or legacy partial UserProfile.
 */
export function resolveProfileDualMacros(
  profile: Partial<
    Pick<
      UserProfile,
      | 'dailyCaloriesGoal'
      | 'proteinGoal'
      | 'carbsGoal'
      | 'fatGoal'
      | 'restDayCalorieAdjustment'
      | 'trainingMacros'
      | 'restMacros'
    >
  > | null | undefined
): { trainingMacros: MacroTargets; restMacros: MacroTargets } {
  const legacyTrainingFallback = sanitizeMacroTargets(
    {
      calories: profile?.dailyCaloriesGoal,
      protein: profile?.proteinGoal,
      carbs: profile?.carbsGoal,
      fat: profile?.fatGoal,
    },
    DEFAULT_TRAINING_MACROS
  );

  const trainingMacros = profile?.trainingMacros
    ? sanitizeMacroTargets(profile.trainingMacros, legacyTrainingFallback)
    : legacyTrainingFallback;

  const restFallback = deriveDefaultRestMacros(trainingMacros, profile?.restDayCalorieAdjustment);
  const restMacros = profile?.restMacros
    ? sanitizeMacroTargets(profile.restMacros, restFallback)
    : restFallback;

  return { trainingMacros, restMacros };
}

export function formatActiveTargetPillText(dayType: DayType, calories: number): string {
  const safeKcal = Math.max(0, Math.round(Number.isFinite(calories) ? calories : 0));
  return dayType === 'rest'
    ? `Cel: Nietreningowy (${safeKcal} kcal)`
    : `Cel: Dzień Treningowy (${safeKcal} kcal)`;
}

/**
 * Single shared source of truth returning active macro targets for the selected DayType.
 */
export function getActiveMacroTargets(
  profile: Partial<
    Pick<
      UserProfile,
      | 'dailyCaloriesGoal'
      | 'proteinGoal'
      | 'carbsGoal'
      | 'fatGoal'
      | 'restDayCalorieAdjustment'
      | 'trainingMacros'
      | 'restMacros'
    >
  > | null | undefined,
  dayType: DayType
): ActiveMacroTargets {
  const safeDayType = normalizeDayType(dayType);
  const { trainingMacros, restMacros } = resolveProfileDualMacros(profile);
  const chosen = safeDayType === 'rest' ? restMacros : trainingMacros;

  return {
    ...chosen,
    dayType: safeDayType,
    label: safeDayType === 'rest' ? 'Dzień Nietreningowy' : 'Dzień Treningowy',
    shortLabel: safeDayType === 'rest' ? 'Nietreningowy' : 'Dzień Treningowy',
    pillText: formatActiveTargetPillText(safeDayType, chosen.calories),
  };
}

export function normalizeWorkoutIndex(index: unknown, totalDays: number): number {
  if (!Number.isFinite(totalDays) || totalDays <= 0) return 0;
  const num = Number(index);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num) % Math.floor(totalDays);
}

export function getNextWorkoutIndex(currentIndex: number, totalDays: number): number {
  if (!Number.isFinite(totalDays) || totalDays <= 0) return 0;
  const normalized = normalizeWorkoutIndex(currentIndex, totalDays);
  return (normalized + 1) % Math.floor(totalDays);
}

export function calculateEffectiveDailyCaloriesGoal(
  baseCaloriesGoal: number,
  dayType: DayType,
  restDayCalorieAdjustment: number
): number {
  const safeBase = Number.isFinite(baseCaloriesGoal) && baseCaloriesGoal > 0 ? Math.round(baseCaloriesGoal) : 2000;
  if (dayType !== 'rest') {
    return Math.max(MIN_EFFECTIVE_CALORIES_GOAL, Math.min(MAX_EFFECTIVE_CALORIES_GOAL, safeBase));
  }
  const adjustment = clampRestDayCalorieAdjustment(restDayCalorieAdjustment);
  return Math.max(
    MIN_EFFECTIVE_CALORIES_GOAL,
    Math.min(MAX_EFFECTIVE_CALORIES_GOAL, safeBase + adjustment)
  );
}

export function createDefaultDailyDayType(userId: string, dateKey: string): DailyDayType {
  return {
    userId,
    dateKey,
    dayType: DEFAULT_DAY_TYPE,
    workoutCompleted: false,
    completedVariantName: '',
  };
}

export function normalizeDailyDayType(
  raw: Partial<DailyDayType> | undefined | null,
  userId: string,
  dateKey: string
): DailyDayType {
  return {
    userId: typeof raw?.userId === 'string' && raw.userId.length > 0 ? raw.userId : userId,
    dateKey: typeof raw?.dateKey === 'string' && raw.dateKey.length > 0 ? raw.dateKey : dateKey,
    dayType: normalizeDayType(raw?.dayType),
    workoutCompleted: raw?.workoutCompleted === true,
    completedVariantName:
      typeof raw?.completedVariantName === 'string'
        ? raw.completedVariantName.trim().slice(0, 100)
        : '',
  };
}
