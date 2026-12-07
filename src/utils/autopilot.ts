import type {
  ActivityLevel,
  AdaptedExercise,
  AutopilotState,
  AutopilotTrigger,
  DayType,
  DeloadModeState,
  MacroTargets,
  PrimaryGoal,
  SleepLog,
  UserGender,
  UserProfile,
  WeightLog,
  WorkoutAdaptation,
  WorkoutDay,
} from '../types/app';
import { sanitizeMacroTargets } from './dayType';
import { normalizeDateKey, safeFiniteNumber } from './firestoreSanitize';
import { getTodayDateKey, type DailyNutritionSummary } from './nutrition';
import { isDeloadModeActive } from './plateauDeload';
import { calculateRollingWeightStats, shiftCalendarDateKey } from './weightProgress';

export const AUTOPILOT_SLEEP_READINESS_THRESHOLD_PCT = 65;
export const AUTOPILOT_LOW_CALORIE_PCT_THRESHOLD = 55;
export const AUTOPILOT_WEEKLY_RECALC_DAYS = 7;

const BASE_ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  niska: 1.3,
  srednia: 1.45,
  wysoka: 1.6,
  bardzo_wysoka: 1.75,
};

const VALID_AUTOPILOT_TRIGGERS = new Set<AutopilotTrigger>([
  'toggle',
  'weight',
  'goal',
  'weekly',
  'ai_sync',
]);

/**
 * Computes BMR using the verified Mifflin-St Jeor equation (1990).
 * Men:   10 * weight(kg) + 6.25 * height(cm) - 5 * age + 5
 * Women: 10 * weight(kg) + 6.25 * height(cm) - 5 * age - 161
 */
export function calculateMifflinStJeorBmr(params: {
  gender: UserGender;
  weightKg: number;
  heightCm: number;
  age: number;
}): number {
  const safeWeight = Math.max(30, Math.min(300, Number(params.weightKg) || 75));
  const safeHeight = Math.max(120, Math.min(240, Number(params.heightCm) || 175));
  const safeAge = Math.max(14, Math.min(100, Number(params.age) || 28));
  const base = 10 * safeWeight + 6.25 * safeHeight - 5 * safeAge;
  const sexOffset = params.gender === 'kobieta' ? -161 : 5;
  return Math.max(800, Math.min(5000, Math.round(base + sexOffset)));
}

/**
 * Computes the user's real 7-day average steps from Firestore dailyStepsByDate.
 * Uses days with logged steps in the last 7 days; falls back to dailyStepsGoal when no logs exist.
 */
export function calculate7DayAverageSteps(
  dailyStepsByDate: Record<string, number> | null | undefined,
  todayKey: string,
  fallbackGoalSteps = 10000
): { avgSteps7d: number; loggedDaysCount: number } {
  const safeStepsMap = dailyStepsByDate && typeof dailyStepsByDate === 'object' ? dailyStepsByDate : {};
  let total = 0;
  let count = 0;
  for (let offset = 0; offset < 7; offset++) {
    const key = shiftCalendarDateKey(todayKey, -offset);
    const val = safeStepsMap[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      total += Math.max(0, Math.min(150000, Math.round(val)));
      count += 1;
    }
  }
  if (count === 0) {
    return {
      avgSteps7d: Math.max(1000, Math.min(50000, Math.round(Number(fallbackGoalSteps) || 10000))),
      loggedDaysCount: 0,
    };
  }
  return {
    avgSteps7d: Math.round(total / count),
    loggedDaysCount: count,
  };
}

/**
 * Adjusts the base activity multiplier using real 7-day average steps (NEAT).
 * Baseline reference is 7,500 steps/day.
 */
export function calculateStepAdjustedActivityMultiplier(
  activityLevel: ActivityLevel,
  avgSteps7d: number
): number {
  const base = BASE_ACTIVITY_MULTIPLIERS[activityLevel] ?? 1.45;
  const safeSteps = Math.max(0, Math.min(60000, Number(avgSteps7d) || 7500));
  const stepsDelta = (safeSteps - 7500) / 2500;
  const neatShift = Math.max(-0.12, Math.min(0.22, stepsDelta * 0.055));
  const multiplier = Math.max(1.2, Math.min(1.95, base + neatShift));
  return Math.round(multiplier * 100) / 100;
}

/**
 * Goal calorie delta tuned by real 7-day weight trend:
 * - Redukcja: -300 to -500 kcal
 * - Masa: +200 to +350 kcal
 * - Utrzymanie: 0 kcal
 */
export function calculateGoalCalorieDelta(
  primaryGoal: PrimaryGoal,
  weightTrendKg: number | null
): number {
  if (primaryGoal === 'redukcja') {
    if (weightTrendKg !== null && Number.isFinite(weightTrendKg)) {
      if (weightTrendKg >= -0.05) return -500; // Stalled or gaining on cut -> stronger deficit
      if (weightTrendKg <= -0.9) return -300; // Dropping too rapidly -> protect muscle mass
    }
    return -400;
  }

  if (primaryGoal === 'masa') {
    if (weightTrendKg !== null && Number.isFinite(weightTrendKg)) {
      if (weightTrendKg <= 0.05) return 350; // Stalled on bulk -> nudge surplus up
      if (weightTrendKg >= 0.6) return 200; // Gaining too rapidly -> tighten surplus
    }
    return 275;
  }

  // Utrzymanie (or safe default fallback)
  return 0;
}

export interface ScienceMacroPlan {
  bmrKcal: number;
  activityMultiplier: number;
  tdeeKcal: number;
  avgSteps7d: number;
  loggedStepDays: number;
  weightTrendKg: number | null;
  goalDeltaKcal: number;
  trainingMacros: MacroTargets;
  restMacros: MacroTargets;
  proteinPerKg: number;
  fatPerKg: number;
}

/**
 * Verified evidence-based sports nutrition calculation engine:
 * - BMR: Mifflin-St Jeor
 * - TDEE: Activity multiplier adjusted by real 7-day average steps
 * - Goal delta: Redukcja (-300..-500), Masa (+200..+350), Utrzymanie (0) tuned by weight trend
 * - Protein: ISSN guidelines (1.8-2.2 g/kg)
 * - Fat: ~0.8-1.0 g/kg
 * - Carbs: Remainder, cycled higher on Training Days and lower on Rest Days
 */
export function calculateScienceBackedMacros(params: {
  profile: Partial<
    Pick<
      UserProfile,
      'gender' | 'age' | 'heightCm' | 'weightKg' | 'activityLevel' | 'primaryGoal' | 'dailyStepsGoal'
    >
  >;
  dailyStepsByDate?: Record<string, number> | null;
  weightLogs?: WeightLog[] | null;
  todayKey: string;
}): ScienceMacroPlan {
  const { profile, dailyStepsByDate, weightLogs, todayKey } = params;
  const safeGender: UserGender = profile?.gender === 'kobieta' ? 'kobieta' : 'mezczyzna';
  const safeWeight = Math.max(35, Math.min(250, Number(profile?.weightKg) || 75));
  const safeHeight = Math.max(120, Math.min(240, Number(profile?.heightCm) || 175));
  const safeAge = Math.max(14, Math.min(100, Number(profile?.age) || 28));
  const safeActivity: ActivityLevel =
    profile?.activityLevel && profile.activityLevel in BASE_ACTIVITY_MULTIPLIERS
      ? profile.activityLevel
      : 'srednia';
  const safeGoal: PrimaryGoal =
    profile?.primaryGoal === 'redukcja' ||
    profile?.primaryGoal === 'masa' ||
    profile?.primaryGoal === 'utrzymanie'
      ? profile.primaryGoal
      : 'utrzymanie';
  const safeStepsGoal = Math.max(1000, Math.min(50000, Math.round(Number(profile?.dailyStepsGoal) || 10000)));
  const safeWeightLogs = Array.isArray(weightLogs) ? weightLogs : [];

  const bmrKcal = calculateMifflinStJeorBmr({
    gender: safeGender,
    weightKg: safeWeight,
    heightCm: safeHeight,
    age: safeAge,
  });

  const { avgSteps7d, loggedDaysCount } = calculate7DayAverageSteps(
    dailyStepsByDate,
    todayKey,
    safeStepsGoal
  );
  const activityMultiplier = calculateStepAdjustedActivityMultiplier(
    safeActivity,
    avgSteps7d
  );
  const tdeeKcal = Math.max(1000, Math.min(10000, Math.round(bmrKcal * activityMultiplier)));

  const weightStats = calculateRollingWeightStats(safeWeightLogs, todayKey);
  const weightTrendKg = weightStats.deltaKg;
  const goalDeltaKcal = calculateGoalCalorieDelta(safeGoal, weightTrendKg);

  const baselineDailyKcal = Math.max(1200, Math.min(9500, tdeeKcal + goalDeltaKcal));

  // ISSN Protein (1.8-2.2 g/kg): highest on cut to spare lean mass
  const proteinPerKg =
    safeGoal === 'redukcja' ? 2.1 : safeGoal === 'utrzymanie' ? 1.95 : 1.85;
  const fatPerKg =
    safeGoal === 'redukcja' ? 0.85 : safeGoal === 'utrzymanie' ? 0.9 : 0.95;

  const proteinGrams = Math.max(50, Math.min(350, Math.round(safeWeight * proteinPerKg)));
  const fatGrams = Math.max(35, Math.min(220, Math.round(safeWeight * fatPerKg)));

  // Cycle carbs: +175 kcal on Training Days, -175 kcal on Rest Days (~350 kcal spread)
  const rawTrainingKcal = Math.max(1200, Math.round((baselineDailyKcal + 175) / 10) * 10);
  const rawRestKcal = Math.max(1050, Math.round((baselineDailyKcal - 175) / 10) * 10);

  const fixedKcal = proteinGrams * 4 + fatGrams * 9;
  const trainingCarbs = Math.max(35, Math.round((rawTrainingKcal - fixedKcal) / 4));
  const restCarbs = Math.max(20, Math.round((rawRestKcal - fixedKcal) / 4));

  const trainingCalories = Math.max(
    1100,
    Math.round((fixedKcal + trainingCarbs * 4) / 5) * 5
  );
  const restCalories = Math.max(1000, Math.round((fixedKcal + restCarbs * 4) / 5) * 5);

  return {
    bmrKcal,
    activityMultiplier,
    tdeeKcal,
    avgSteps7d,
    loggedStepDays: loggedDaysCount,
    weightTrendKg,
    goalDeltaKcal,
    trainingMacros: sanitizeMacroTargets({
      calories: trainingCalories,
      protein: proteinGrams,
      carbs: trainingCarbs,
      fat: fatGrams,
    }),
    restMacros: sanitizeMacroTargets({
      calories: restCalories,
      protein: proteinGrams,
      carbs: restCarbs,
      fat: fatGrams,
    }),
    proteinPerKg,
    fatPerKg,
  };
}

/**
 * Builds a Firestore-safe AutopilotState record (zero undefined/null fields).
 */
export function buildAutopilotState(params: {
  todayKey: string;
  trigger: AutopilotTrigger;
  notePl: string;
  plan: ScienceMacroPlan;
}): AutopilotState {
  const safeDateKey = normalizeDateKey(params.todayKey, getTodayDateKey());
  return {
    lastRecalcDateKey: safeDateKey,
    lastTrigger: VALID_AUTOPILOT_TRIGGERS.has(params.trigger) ? params.trigger : 'toggle',
    lastNote: String(params.notePl || '').trim().slice(0, 260) || 'Autopilot: zaktualizowano cele żywieniowe.',
    bmrKcal: safeFiniteNumber(params.plan?.bmrKcal, 1800, 800, 5000, 0),
    tdeeKcal: safeFiniteNumber(params.plan?.tdeeKcal, 2500, 1000, 10000, 0),
    avgSteps7d: safeFiniteNumber(params.plan?.avgSteps7d, 8000, 0, 150000, 0),
    weightTrendKg:
      params.plan?.weightTrendKg !== null &&
      params.plan?.weightTrendKg !== undefined &&
      Number.isFinite(params.plan.weightTrendKg)
        ? safeFiniteNumber(params.plan.weightTrendKg, 0, -30, 30, 1)
        : 0,
    goalDeltaKcal: safeFiniteNumber(params.plan?.goalDeltaKcal, 0, -1000, 1000, 0),
  };
}

/**
 * Normalizes raw Firestore autopilotState safely.
 */
export function normalizeAutopilotState(
  raw: Partial<AutopilotState> | null | undefined,
  fallbackDateKey: string
): AutopilotState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const dateKey =
    typeof raw.lastRecalcDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastRecalcDateKey)
      ? raw.lastRecalcDateKey
      : fallbackDateKey;
  const trigger: AutopilotTrigger =
    raw.lastTrigger && VALID_AUTOPILOT_TRIGGERS.has(raw.lastTrigger) ? raw.lastTrigger : 'toggle';

  return {
    lastRecalcDateKey: dateKey,
    lastTrigger: trigger,
    lastNote: String(raw.lastNote || '').trim().slice(0, 260),
    bmrKcal: Math.max(800, Math.min(5000, Math.round(Number(raw.bmrKcal) || 1800))),
    tdeeKcal: Math.max(1000, Math.min(10000, Math.round(Number(raw.tdeeKcal) || 2500))),
    avgSteps7d: Math.max(0, Math.min(150000, Math.round(Number(raw.avgSteps7d) || 8000))),
    weightTrendKg: Number.isFinite(Number(raw.weightTrendKg))
      ? Math.max(-30, Math.min(30, Math.round(Number(raw.weightTrendKg) * 10) / 10))
      : 0,
    goalDeltaKcal: Math.max(-1000, Math.min(1000, Math.round(Number(raw.goalDeltaKcal) || 0))),
  };
}

/**
 * Computes calendar days difference (dateKeyB - dateKeyA).
 */
export function diffCalendarDays(earlierDateKey: string, laterDateKey: string): number {
  const p1 = earlierDateKey.split('-').map(Number);
  const p2 = laterDateKey.split('-').map(Number);
  if (p1.length !== 3 || p2.length !== 3 || [...p1, ...p2].some((n) => !Number.isFinite(n))) {
    return 0;
  }
  const d1 = Date.UTC(p1[0], p1[1] - 1, p1[2]);
  const d2 = Date.UTC(p2[0], p2[1] - 1, p2[2]);
  return Math.round((d2 - d1) / 86400000);
}

/**
 * Returns true if Autopilot is enabled and at least 7 days elapsed since the last recalculation.
 */
export function shouldRunWeeklyAutopilotRecalc(
  profile: Pick<UserProfile, 'autopilotEnabled' | 'autopilotState'> | null | undefined,
  todayKey: string
): boolean {
  if (!profile?.autopilotEnabled) return false;
  const lastKey = profile.autopilotState?.lastRecalcDateKey;
  if (!lastKey) return true;
  return diffCalendarDays(lastKey, todayKey) >= AUTOPILOT_WEEKLY_RECALC_DAYS;
}

export interface AutopilotWorkoutReadiness {
  status: 'optimal' | 'lighter' | 'rest' | 'deload';
  needsAdjustment: boolean;
  sleepReadinessPct: number | null;
  lowSleepFlag: boolean;
  lowCaloriesFlag: boolean;
  intensityLevel: WorkoutAdaptation['intensityLevel'];
  volumeReductionPct: number;
  headlinePl: string;
  reasonPl: string;
}

/**
 * Evaluates today's live workout readiness from Sleep Readiness + Daily Nutrition + Day Type.
 * If Sleep Readiness < 65% or calories are significantly low on a Training Day,
 * flags lighter volume/intensity so Autopilot can offer a 1-tap "Zastosuj korektę treningu".
 */
export function evaluateAutopilotWorkoutReadiness(params: {
  dayType: DayType;
  todayKey: string;
  latestSleep: SleepLog | null;
  nutritionSummary: DailyNutritionSummary;
  deloadMode?: DeloadModeState;
}): AutopilotWorkoutReadiness {
  const { dayType, todayKey, latestSleep, nutritionSummary, deloadMode } = params;

  const sleepReadinessPct =
    latestSleep && Number.isFinite(latestSleep.recoveryScore)
      ? Math.max(0, Math.min(100, Math.round((latestSleep.recoveryScore / 10) * 100)))
      : null;

  const deloadActive = isDeloadModeActive(deloadMode, todayKey);
  if (dayType === 'rest') {
    return {
      status: 'rest',
      needsAdjustment: false,
      sleepReadinessPct,
      lowSleepFlag: sleepReadinessPct !== null && sleepReadinessPct < AUTOPILOT_SLEEP_READINESS_THRESHOLD_PCT,
      lowCaloriesFlag: false,
      intensityLevel: 'regeneracja',
      volumeReductionPct: 0,
      headlinePl: 'Dzień Nietreningowy · priorytet regeneracja i kroki',
      reasonPl: 'Kolejka FBW czeka na kolejny Dzień Treningowy — skup się na białku, śnie i lekkim ruchu.',
    };
  }

  if (deloadActive) {
    return {
      status: 'deload',
      needsAdjustment: false,
      sleepReadinessPct,
      lowSleepFlag: sleepReadinessPct !== null && sleepReadinessPct < AUTOPILOT_SLEEP_READINESS_THRESHOLD_PCT,
      lowCaloriesFlag: false,
      intensityLevel: 'niska',
      volumeReductionPct: deloadMode?.reductionPct ?? 25,
      headlinePl: 'Aktywny Tryb Deload · odciążenie układu nerwowego',
      reasonPl: 'Ciężary i serie są już automatycznie obniżone w trybie Deload.',
    };
  }

  const lowSleepFlag =
    sleepReadinessPct !== null && sleepReadinessPct < AUTOPILOT_SLEEP_READINESS_THRESHOLD_PCT;
  const lowCaloriesFlag =
    (nutritionSummary.eatenKcal > 0 && nutritionSummary.kcalPct < AUTOPILOT_LOW_CALORIE_PCT_THRESHOLD) ||
    nutritionSummary.balanceAdjustmentKcal <= -350;

  if (lowSleepFlag && lowCaloriesFlag) {
    return {
      status: 'lighter',
      needsAdjustment: true,
      sleepReadinessPct,
      lowSleepFlag,
      lowCaloriesFlag,
      intensityLevel: 'niska',
      volumeReductionPct: 25,
      headlinePl: 'Zalecany lżejszy trening (-25% objętości)',
      reasonPl: `Niska gotowość po śnie (${sleepReadinessPct}%) i obniżona podaż energii (${nutritionSummary.kcalPct}% celu) — ogranicz ciężar o ~10% i odejmij 1 serię w głównych ćwiczeniach.`,
    };
  }

  if (lowSleepFlag) {
    return {
      status: 'lighter',
      needsAdjustment: true,
      sleepReadinessPct,
      lowSleepFlag,
      lowCaloriesFlag,
      intensityLevel: 'umiarkowana',
      volumeReductionPct: 20,
      headlinePl: 'Zalecana lżejsza objętość (-20%)',
      reasonPl: `Gotowość po śnie wynosi ${sleepReadinessPct}% (<65%) — Autopilot proponuje zmniejszenie objętości i ciężaru o ~10%, by nie pogłębiać zmęczenia.`,
    };
  }

  if (lowCaloriesFlag) {
    return {
      status: 'lighter',
      needsAdjustment: true,
      sleepReadinessPct,
      lowSleepFlag,
      lowCaloriesFlag,
      intensityLevel: 'umiarkowana',
      volumeReductionPct: 15,
      headlinePl: 'Umiarkowana intensywność (-15% objętości)',
      reasonPl:
        nutritionSummary.balanceAdjustmentKcal <= -350
          ? `Aktywna korekta bilansu (${nutritionSummary.balanceAdjustmentKcal} kcal) — trzymaj zapas 2 powtórzeń (RIR 2) i lekko zetnij objętość.`
          : `Niski stan paliwa dziś (${nutritionSummary.eatenKcal}/${nutritionSummary.goalKcal} kcal) — przed treningiem dorzuć węglowodany lub zastosuj lżejszy wariant.`,
    };
  }

  return {
    status: 'optimal',
    needsAdjustment: false,
    sleepReadinessPct,
    lowSleepFlag: false,
    lowCaloriesFlag: false,
    intensityLevel: 'wysoka',
    volumeReductionPct: 0,
    headlinePl: 'Pełna gotowość · realizuj 100% planu',
    reasonPl:
      sleepReadinessPct !== null
        ? `Gotowość po śnie ${sleepReadinessPct}% i stabilna energia — możesz bezpiecznie progresować ciężarem.`
        : 'Brak oznak przemęczenia — realizuj zaplanowane serie i dąż do progresji.',
  };
}

/**
 * Rounds weight cleanly to nearest 2.5 kg plate increment.
 */
function roundToNearest2_5(kg: number): number {
  if (!Number.isFinite(kg) || kg <= 0) return 0;
  return Math.max(0, Math.round(kg / 2.5) * 2.5);
}

/**
 * Builds a deterministic, Firestore-safe lighter WorkoutAdaptation from the active day
 * when the user taps 1-click "Zastosuj korektę treningu".
 */
export function buildAutopilotWorkoutAdaptation(params: {
  activeDay: WorkoutDay;
  readiness: AutopilotWorkoutReadiness;
  nutritionSummary: DailyNutritionSummary;
  latestSleep: SleepLog | null;
}): Omit<WorkoutAdaptation, 'id' | 'userId' | 'dateKey' | 'status'> {
  const { activeDay, readiness, nutritionSummary, latestSleep } = params;
  const weightFactor = readiness.volumeReductionPct >= 25 ? 0.88 : 0.92;
  const reduceSet = readiness.volumeReductionPct >= 15;

  const adaptedExercises: AdaptedExercise[] = activeDay.exercises.slice(0, 30).map((ex) => {
    const nextSets = reduceSet && ex.sets > 2 ? ex.sets - 1 : ex.sets;
    const nextWeight = ex.weightKg > 0 ? roundToNearest2_5(ex.weightKg * weightFactor) : 0;
    const noteParts: string[] = [];
    if (nextSets < ex.sets) {
      noteParts.push(`-${ex.sets - nextSets} seria`);
    }
    if (ex.weightKg > 0 && nextWeight < ex.weightKg) {
      noteParts.push(`ciężar ${ex.weightKg} → ${nextWeight} kg`);
    }
    const adjustmentNote =
      noteParts.length > 0
        ? `Autopilot AI: ${noteParts.join(', ')} (RIR 2, kontrola techniki).`
        : 'Autopilot AI: utrzymaj zapas 2 powtórzeń (RIR 2).';

    return {
      name: ex.name,
      sets: nextSets,
      reps: ex.reps,
      weightKg: nextWeight,
      restSec: Math.min(600, ex.restSec + 15),
      adjustmentNote,
    };
  });

  const nutritionContext = `Dziś: ${nutritionSummary.eatenKcal}/${nutritionSummary.goalKcal} kcal (B ${nutritionSummary.eatenProtein}g, W ${nutritionSummary.eatenCarbs}g).`.slice(
    0,
    400
  );
  const sleepContext = latestSleep
    ? `Sen: ${latestSleep.durationHours} h · gotowość ${Math.round((latestSleep.recoveryScore / 10) * 100)}% (${latestSleep.recoveryScore}/10).`.slice(
        0,
        400
      )
    : 'Sen: brak dzisiejszego wpisu.'.slice(0, 400);

  return {
    baseDayName: activeDay.name.slice(0, 100) || 'Trening FBW',
    intensityLevel: readiness.intensityLevel,
    rationale: `Autopilot AI: ${readiness.reasonPl}`.slice(0, 1200),
    nutritionContext,
    sleepContext,
    adaptedExercises,
  };
}
