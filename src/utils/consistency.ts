import type {
  DailyDayType,
  ExerciseStat,
  MealEntry,
  PrimaryGoal,
  SleepLog,
  UserProfile,
  WeightLog,
  WorkoutAdaptation,
} from '../types/app';
import { getActiveMacroTargets } from './dayType';
import { calculateRollingWeightStats } from './weightProgress';

export type HeatmapIntensityLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatmapDayCell {
  dateKey: string;
  weekdayIndex: number; // 0 = Mon ... 6 = Sun
  shortDateLabel: string; // e.g. "5 gru"
  weekdayShort: string; // e.g. "sob."
  eatenKcal: number;
  targetKcal: number;
  eatenProtein: number;
  proteinGoal: number;
  steps: number;
  stepsGoal: number;
  isRestDay: boolean;
  hitMacros: boolean;
  hitSteps: boolean;
  completedWorkout: boolean;
  goalsHitCount: number;
  level: HeatmapIntensityLevel;
  isToday: boolean;
}

export interface Consistency30DaySummary {
  days: HeatmapDayCell[];
  weeks: Array<Array<HeatmapDayCell | null>>; // Columns of 7 rows (Mon..Sun) for GitHub-style calendar
  currentStreak: number;
  bestStreak: number;
  activeDaysCount: number;
  perfectDaysCount: number;
}

export interface WeeklyAuditMetrics {
  windowStartDate: string;
  windowEndDate: string;
  loggedFoodDays: number;
  avgCalories: number;
  avgProtein: number;
  calorieGoal: number;
  proteinGoal: number;
  primaryGoal: PrimaryGoal;
  completedWorkouts: number;
  avgSteps: number;
  stepsGoal: number;
  stepGoalHitDays: number;
  sleepLoggedDays: number;
  avgSleepHours: number | null;
  avgRecoveryScore: number | null;
  current7DayWeightAvg: number | null;
  previous7DayWeightAvg: number | null;
  weightDeltaKg: number | null;
  latestWeightKg: number | null;
  currentStreak: number;
}

const POLISH_MONTHS_SHORT = [
  'sty',
  'lut',
  'mar',
  'kwi',
  'maj',
  'cze',
  'lip',
  'sie',
  'wrz',
  'paź',
  'lis',
  'gru',
];

const POLISH_WEEKDAYS_SHORT = ['pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.', 'niedz.'];

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return new Date();
  }
  return new Date(y, m - 1, d);
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = parseDateKeyLocal(dateKey);
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns 0 for Monday ... 6 for Sunday.
 */
function getMondayBasedWeekday(dateKey: string): number {
  const jsDay = parseDateKeyLocal(dateKey).getDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7;
}

function formatShortPolishDate(dateKey: string): string {
  const d = parseDateKeyLocal(dateKey);
  return `${d.getDate()} ${POLISH_MONTHS_SHORT[d.getMonth()] || ''}`;
}

export function formatStreakDaysPolish(days: number): string {
  const safe = Math.max(0, Math.round(days));
  if (safe === 1) return '1 dzień';
  return `${safe} dni`;
}

/**
 * Collects all YYYY-MM-DD keys on which the user completed a workout according to Firestore records.
 */
function buildCompletedWorkoutDateSet(
  dailyDayTypesByDate: Record<string, DailyDayType>,
  adaptations: Record<string, WorkoutAdaptation>,
  exerciseStats: Record<string, ExerciseStat>
): Set<string> {
  const dates = new Set<string>();

  for (const [dateKey, entry] of Object.entries(dailyDayTypesByDate)) {
    if (entry?.workoutCompleted) {
      dates.add(entry.dateKey || dateKey);
    }
  }

  for (const [dateKey, adapt] of Object.entries(adaptations)) {
    if (adapt?.status === 'completed') {
      dates.add(adapt.dateKey || dateKey);
    }
  }

  for (const stat of Object.values(exerciseStats)) {
    if (Array.isArray(stat?.recentSets)) {
      for (const s of stat.recentSets) {
        if (s?.dateKey) dates.add(s.dateKey);
      }
    }
  }

  return dates;
}

/**
 * Builds the 30-day GitHub-style activity heatmap and consecutive-day streak from Firestore data.
 */
export function build30DayConsistencyHeatmap(params: {
  todayKey: string;
  profile: Pick<
    UserProfile,
    'dailyCaloriesGoal' | 'proteinGoal' | 'dailyStepsGoal' | 'restDayCalorieAdjustment'
  > &
    Partial<Pick<UserProfile, 'carbsGoal' | 'fatGoal' | 'trainingMacros' | 'restMacros'>>;
  meals: MealEntry[];
  dailyStepsByDate: Record<string, number>;
  dailyDayTypesByDate: Record<string, DailyDayType>;
  adaptations: Record<string, WorkoutAdaptation>;
  exerciseStats: Record<string, ExerciseStat>;
}): Consistency30DaySummary {
  const {
    todayKey,
    profile,
    meals,
    dailyStepsByDate,
    dailyDayTypesByDate,
    adaptations,
    exerciseStats,
  } = params;

  const mealsByDate = new Map<string, { kcal: number; protein: number }>();
  for (const meal of meals) {
    if (!meal?.dateKey) continue;
    const prev = mealsByDate.get(meal.dateKey) || { kcal: 0, protein: 0 };
    mealsByDate.set(meal.dateKey, {
      kcal: prev.kcal + (Number(meal.totalCalories) || 0),
      protein: prev.protein + (Number(meal.totalProtein) || 0),
    });
  }

  const completedWorkoutDates = buildCompletedWorkoutDateSet(
    dailyDayTypesByDate,
    adaptations,
    exerciseStats
  );

  const days: HeatmapDayCell[] = [];
  const stepsGoal = Math.max(1000, Math.round(profile.dailyStepsGoal || 10000));

  for (let offset = -29; offset <= 0; offset += 1) {
    const dateKey = shiftDateKey(todayKey, offset);
    const dayTypeRec = dailyDayTypesByDate[dateKey];
    const isRestDay = dayTypeRec?.dayType === 'rest';
    const dayTargets = getActiveMacroTargets(profile, isRestDay ? 'rest' : 'training');
    const targetKcal = dayTargets.calories;
    const proteinGoal = Math.max(30, Math.round(dayTargets.protein || 150));

    const food = mealsByDate.get(dateKey) || { kcal: 0, protein: 0 };
    const eatenKcal = Math.round(food.kcal);
    const eatenProtein = Math.round(food.protein * 10) / 10;
    const steps = Math.max(0, Math.round(dailyStepsByDate[dateKey] || 0));

    const hitCalories =
      eatenKcal > 0 && eatenKcal >= targetKcal * 0.85 && eatenKcal <= targetKcal * 1.15;
    const hitProtein = eatenProtein >= proteinGoal * 0.85;
    const hitMacros = hitCalories && hitProtein;
    const hitSteps = steps >= stepsGoal;
    const completedWorkout = completedWorkoutDates.has(dateKey);

    const goalsHitCount = (hitMacros ? 1 : 0) + (hitSteps ? 1 : 0) + (completedWorkout ? 1 : 0);
    const hasPartialActivity = eatenKcal > 0 || steps >= stepsGoal * 0.5;

    let level: HeatmapIntensityLevel = 0;
    if (goalsHitCount === 3 || (isRestDay && hitMacros && hitSteps)) {
      level = 4;
    } else if (goalsHitCount === 2) {
      level = 3;
    } else if (goalsHitCount === 1) {
      level = 2;
    } else if (hasPartialActivity) {
      level = 1;
    }

    const weekdayIndex = getMondayBasedWeekday(dateKey);

    days.push({
      dateKey,
      weekdayIndex,
      shortDateLabel: formatShortPolishDate(dateKey),
      weekdayShort: POLISH_WEEKDAYS_SHORT[weekdayIndex] || '',
      eatenKcal,
      targetKcal,
      eatenProtein,
      proteinGoal,
      steps,
      stepsGoal,
      isRestDay,
      hitMacros,
      hitSteps,
      completedWorkout,
      goalsHitCount,
      level,
      isToday: dateKey === todayKey,
    });
  }

  // Group into GitHub-style Monday..Sunday columns
  const weeks: Array<Array<HeatmapDayCell | null>> = [];
  let currentWeek: Array<HeatmapDayCell | null> = Array(7).fill(null);

  days.forEach((cell, idx) => {
    if (idx > 0 && cell.weekdayIndex === 0) {
      weeks.push(currentWeek);
      currentWeek = Array(7).fill(null);
    }
    currentWeek[cell.weekdayIndex] = cell;
  });
  weeks.push(currentWeek);

  // Streak calculation: day counts toward streak when level >= 2 (at least 1 full daily pillar hit)
  const isStreakDay = (cell: HeatmapDayCell) => cell.level >= 2;

  let currentStreak = 0;
  const lastIdx = days.length - 1;
  // If today hasn't hit a pillar yet, keep yesterday's active streak alive until end of day
  let cursor = lastIdx;
  if (cursor >= 0 && !isStreakDay(days[cursor]) && cursor - 1 >= 0 && isStreakDay(days[cursor - 1])) {
    cursor = cursor - 1;
  }
  while (cursor >= 0 && isStreakDay(days[cursor])) {
    currentStreak += 1;
    cursor -= 1;
  }

  let bestStreak = 0;
  let running = 0;
  let activeDaysCount = 0;
  let perfectDaysCount = 0;
  for (const cell of days) {
    if (isStreakDay(cell)) {
      activeDaysCount += 1;
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 0;
    }
    if (cell.level === 4) {
      perfectDaysCount += 1;
    }
  }

  return {
    days,
    weeks,
    currentStreak,
    bestStreak,
    activeDaysCount,
    perfectDaysCount,
  };
}

/**
 * Aggregates the last 7 days of Firestore data for Gemini's "Raport Tygodnia (AI)".
 */
export function build7DayAuditMetrics(params: {
  todayKey: string;
  profile: UserProfile;
  heatmap: Consistency30DaySummary;
  sleepLogs: SleepLog[];
  weightLogs: WeightLog[];
}): WeeklyAuditMetrics {
  const { todayKey, profile, heatmap, sleepLogs, weightLogs } = params;
  const last7Days = heatmap.days.slice(-7);
  const windowStartDate = last7Days[0]?.dateKey || shiftDateKey(todayKey, -6);
  const windowEndDate = todayKey;

  const foodDays = last7Days.filter((d) => d.eatenKcal > 0);
  const avgCalories =
    foodDays.length > 0
      ? Math.round(foodDays.reduce((acc, d) => acc + d.eatenKcal, 0) / foodDays.length)
      : 0;
  const avgProtein =
    foodDays.length > 0
      ? Math.round((foodDays.reduce((acc, d) => acc + d.eatenProtein, 0) / foodDays.length) * 10) /
        10
      : 0;

  const completedWorkouts = last7Days.filter((d) => d.completedWorkout).length;

  const stepDays = last7Days.filter((d) => d.steps > 0);
  const avgSteps =
    stepDays.length > 0
      ? Math.round(stepDays.reduce((acc, d) => acc + d.steps, 0) / stepDays.length)
      : 0;
  const stepGoalHitDays = last7Days.filter((d) => d.hitSteps).length;

  const windowDateSet = new Set(last7Days.map((d) => d.dateKey));
  const recentSleeps = sleepLogs.filter((s) => windowDateSet.has(s.dateKey));
  const avgSleepHours =
    recentSleeps.length > 0
      ? Math.round(
          (recentSleeps.reduce((acc, s) => acc + (Number(s.durationHours) || 0), 0) /
            recentSleeps.length) *
            10
        ) / 10
      : null;
  const avgRecoveryScore =
    recentSleeps.length > 0
      ? Math.round(
          (recentSleeps.reduce((acc, s) => acc + (Number(s.recoveryScore) || 0), 0) /
            recentSleeps.length) *
            10
        ) / 10
      : null;

  const weightStats = calculateRollingWeightStats(weightLogs, todayKey);
  const sortedWeights = [...weightLogs]
    .filter((w) => w && typeof w.weightKg === 'number' && Number.isFinite(w.weightKg))
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  const latestWeightKg = sortedWeights.length > 0 ? sortedWeights[0].weightKg : null;

  return {
    windowStartDate,
    windowEndDate,
    loggedFoodDays: foodDays.length,
    avgCalories,
    avgProtein,
    calorieGoal: profile.dailyCaloriesGoal,
    proteinGoal: profile.proteinGoal,
    primaryGoal: profile.primaryGoal,
    completedWorkouts,
    avgSteps,
    stepsGoal: profile.dailyStepsGoal,
    stepGoalHitDays,
    sleepLoggedDays: recentSleeps.length,
    avgSleepHours,
    avgRecoveryScore,
    current7DayWeightAvg: weightStats.current7DayAvg,
    previous7DayWeightAvg: weightStats.previous7DayAvg,
    weightDeltaKg: weightStats.deltaKg,
    latestWeightKg,
    currentStreak: heatmap.currentStreak,
  };
}
