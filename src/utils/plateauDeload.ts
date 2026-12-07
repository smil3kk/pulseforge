import type {
  DailyDayType,
  DeloadModeState,
  ExerciseStat,
  SleepLog,
  WorkoutAdaptation,
  WorkoutExercise,
} from '../types/app';

import { normalizeDateKey, safeFiniteNumber } from './firestoreSanitize';
import { getTodayDateKey } from './nutrition';

export const DEFAULT_DELOAD_DURATION_DAYS = 7;
export const DEFAULT_DELOAD_REDUCTION_PCT = 28; // ~25-30% reduction

export interface ExerciseSessionBest {
  dateKey: string;
  weightKg: number;
  reps: number;
  setsLogged: number;
}

export interface ExercisePlateauInfo {
  exerciseKey: string;
  exerciseName: string;
  stagnantSessionsCount: number;
  recentSessions: ExerciseSessionBest[]; // chronological (oldest -> newest, last 3-5)
  latestSession: ExerciseSessionBest;
  summaryPolish: string;
}

export interface SystemicFatigueReport {
  shouldSuggestDeload: boolean;
  avgSleepReadinessPct: number | null;
  avgSleepScore: number | null;
  sleepLogsCount7d: number;
  workoutsLast7Days: number;
  workoutsLast14Days: number;
  highWorkoutFrequency: boolean;
  reasonPolish: string;
}

export function shiftDateKeyDays(dateKey: string, deltaDays: number): string {
  const parts = String(dateKey || '').split('-').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateKey;
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function diffDateKeyDays(fromDateKey: string, toDateKey: string): number {
  const parse = (k: string) => {
    const p = String(k || '').split('-').map((n) => Number.parseInt(n, 10));
    if (p.length !== 3 || p.some((n) => !Number.isFinite(n))) return null;
    return Date.UTC(p[0], p[1] - 1, p[2]);
  };
  const a = parse(fromDateKey);
  const b = parse(toDateKey);
  if (a === null || b === null) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function formatShortPolishDate(dateKey: string): string {
  const parts = String(dateKey || '').split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}.${parts[1]}`;
}

/**
 * Extracts per-session best performance (grouped by YYYY-MM-DD dateKey) sorted chronologically.
 */
export function extractChronologicalSessions(stat: ExerciseStat): ExerciseSessionBest[] {
  const byDate = new Map<string, ExerciseSessionBest>();

  for (const s of stat.recentSets || []) {
    if (!s || !s.dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(s.dateKey)) continue;
    const weightKg = Number.isFinite(Number(s.weightKg)) ? Math.max(0, Number(s.weightKg)) : 0;
    const reps = Number.isFinite(Number(s.reps)) ? Math.max(1, Math.round(Number(s.reps))) : 1;

    const existing = byDate.get(s.dateKey);
    if (!existing) {
      byDate.set(s.dateKey, {
        dateKey: s.dateKey,
        weightKg,
        reps,
        setsLogged: 1,
      });
    } else {
      const isBetter =
        weightKg > existing.weightKg ||
        (weightKg === existing.weightKg && reps > existing.reps);
      byDate.set(s.dateKey, {
        dateKey: s.dateKey,
        weightKg: isBetter ? weightKg : existing.weightKg,
        reps: isBetter ? reps : existing.reps,
        setsLogged: existing.setsLogged + 1,
      });
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

function hasZeroProgression(prev: ExerciseSessionBest, curr: ExerciseSessionBest): boolean {
  // Zero progression means same or lower weight, and if weight is equal, same or fewer reps.
  if (curr.weightKg < prev.weightKg) return true;
  if (curr.weightKg === prev.weightKg && curr.reps <= prev.reps) return true;
  return false;
}

/**
 * Detects a plateau if the exercise shows zero progression (same or lower weight/reps)
 * across at least 3 consecutive distinct training sessions.
 */
export function detectExercisePlateau(stat: ExerciseStat | undefined | null): ExercisePlateauInfo | null {
  if (!stat || !stat.exerciseKey || !stat.exerciseName) return null;
  const sessions = extractChronologicalSessions(stat);
  if (sessions.length < 3) return null;

  // Walk backward from the latest session counting consecutive non-progressing transitions
  let stagnantCount = 1;
  for (let i = sessions.length - 1; i >= 1; i -= 1) {
    if (hasZeroProgression(sessions[i - 1], sessions[i])) {
      stagnantCount += 1;
    } else {
      break;
    }
  }

  if (stagnantCount < 3) return null;

  const recentSessions = sessions.slice(-Math.min(5, stagnantCount));
  const latestSession = recentSessions[recentSessions.length - 1];
  const weightText = latestSession.weightKg > 0 ? `${latestSession.weightKg} kg` : 'masa ciała';

  return {
    exerciseKey: stat.exerciseKey,
    exerciseName: stat.exerciseName,
    stagnantSessionsCount: stagnantCount,
    recentSessions,
    latestSession,
    summaryPolish: `Brak progresu przez ${stagnantCount} kolejne sesje (ostatnio ${weightText} × ${latestSession.reps}).`,
  };
}

export function detectAllExercisePlateaus(
  exerciseStats: Record<string, ExerciseStat>
): Record<string, ExercisePlateauInfo> {
  const result: Record<string, ExercisePlateauInfo> = {};
  for (const [key, stat] of Object.entries(exerciseStats || {})) {
    const info = detectExercisePlateau(stat);
    if (info) {
      result[key] = info;
    }
  }
  return result;
}

/**
 * Monitors multi-week systemic fatigue:
 * Suggests a Deload Week when 7-day average Sleep Readiness drops below 60%
 * alongside high workout frequency (>= 4 workouts in 7 days, or >= 3 in 7 days and >= 6 in 14 days).
 */
export function detectSystemicDeloadNeed(input: {
  todayKey: string;
  sleepLogs: SleepLog[];
  dailyDayTypesByDate: Record<string, DailyDayType>;
  adaptations: Record<string, WorkoutAdaptation>;
  exerciseStats: Record<string, ExerciseStat>;
}): SystemicFatigueReport {
  const { todayKey, sleepLogs, dailyDayTypesByDate, adaptations, exerciseStats } = input;
  const start7d = shiftDateKeyDays(todayKey, -6);
  const start14d = shiftDateKeyDays(todayKey, -13);

  // 1. 7-day Sleep Readiness average (recoveryScore 1-10 => 10%-100%)
  const recentSleep = (sleepLogs || []).filter(
    (s) =>
      s &&
      typeof s.dateKey === 'string' &&
      s.dateKey >= start7d &&
      s.dateKey <= todayKey &&
      typeof s.recoveryScore === 'number' &&
      Number.isFinite(s.recoveryScore)
  );

  // Deduplicate by dateKey (keep latest entry per day)
  const sleepByDate = new Map<string, number>();
  for (const log of recentSleep) {
    if (!sleepByDate.has(log.dateKey)) {
      sleepByDate.set(log.dateKey, Math.max(1, Math.min(10, log.recoveryScore)));
    }
  }

  const sleepScores = Array.from(sleepByDate.values());
  const sleepLogsCount7d = sleepScores.length;
  const avgSleepScore =
    sleepLogsCount7d > 0
      ? Math.round((sleepScores.reduce((acc, v) => acc + v, 0) / sleepLogsCount7d) * 10) / 10
      : null;
  const avgSleepReadinessPct =
    avgSleepScore !== null ? Math.round(avgSleepScore * 10) : null;

  // 2. Multi-week workout frequency (unique training dates across dayTypes, adaptations, exerciseStats)
  const workoutDates14d = new Set<string>();
  const addWorkoutDate = (dateKey: string | undefined) => {
    if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    if (dateKey >= start14d && dateKey <= todayKey) {
      workoutDates14d.add(dateKey);
    }
  };

  for (const dt of Object.values(dailyDayTypesByDate || {})) {
    if (dt?.workoutCompleted) {
      addWorkoutDate(dt.dateKey);
    }
  }
  for (const adapt of Object.values(adaptations || {})) {
    if (adapt?.status === 'completed') {
      addWorkoutDate(adapt.dateKey);
    }
  }
  for (const stat of Object.values(exerciseStats || {})) {
    for (const setEntry of stat?.recentSets || []) {
      addWorkoutDate(setEntry?.dateKey);
    }
  }

  let workoutsLast7Days = 0;
  for (const d of workoutDates14d) {
    if (d >= start7d && d <= todayKey) {
      workoutsLast7Days += 1;
    }
  }
  const workoutsLast14Days = workoutDates14d.size;

  const highWorkoutFrequency =
    workoutsLast7Days >= 4 || (workoutsLast7Days >= 3 && workoutsLast14Days >= 6);

  // Require at least 2 sleep logs in 7 days (avoid triggering on a single bad night)
  const lowSleepReadiness =
    sleepLogsCount7d >= 2 && avgSleepReadinessPct !== null && avgSleepReadinessPct < 60;

  const shouldSuggestDeload = lowSleepReadiness && highWorkoutFrequency;

  const reasonPolish = shouldSuggestDeload
    ? `Średnia gotowość snu z ostatnich 7 dni spadła do ${avgSleepReadinessPct}% (${avgSleepScore}/10) przy wysokiej częstotliwości treningów (${workoutsLast7Days} w 7 dni).`
    : 'Poziom regeneracji i obciążenie treningowe mieszczą się w bezpiecznym zakresie.';

  return {
    shouldSuggestDeload,
    avgSleepReadinessPct,
    avgSleepScore,
    sleepLogsCount7d,
    workoutsLast7Days,
    workoutsLast14Days,
    highWorkoutFrequency,
    reasonPolish,
  };
}

/**
 * Creates a sanitized Firestore-ready 7-day Deload Mode toggle object.
 */
export function createDeloadModeState(
  todayKey: string,
  durationDays = DEFAULT_DELOAD_DURATION_DAYS,
  reductionPct = DEFAULT_DELOAD_REDUCTION_PCT
): DeloadModeState {
  const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
  const safeDuration = safeFiniteNumber(durationDays, DEFAULT_DELOAD_DURATION_DAYS, 1, 14, 0);
  const safeReduction = safeFiniteNumber(reductionPct, DEFAULT_DELOAD_REDUCTION_PCT, 15, 40, 0);
  return {
    active: true,
    startedAtDateKey: safeTodayKey,
    endsAtDateKey: shiftDateKeyDays(safeTodayKey, safeDuration - 1),
    reductionPct: safeReduction,
  };
}

export function createInactiveDeloadModeState(
  existing: DeloadModeState | undefined | null,
  todayKey: string
): DeloadModeState {
  const safeTodayKey = normalizeDateKey(todayKey, getTodayDateKey());
  return {
    active: false,
    startedAtDateKey: normalizeDateKey(existing?.startedAtDateKey, safeTodayKey),
    endsAtDateKey: safeTodayKey,
    reductionPct: safeFiniteNumber(existing?.reductionPct, DEFAULT_DELOAD_REDUCTION_PCT, 15, 40, 0),
  };
}

export function normalizeDeloadModeState(
  raw: Partial<DeloadModeState> | undefined | null
): DeloadModeState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const startedAtDateKey =
    typeof raw.startedAtDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startedAtDateKey)
      ? raw.startedAtDateKey
      : '';
  const endsAtDateKey =
    typeof raw.endsAtDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.endsAtDateKey)
      ? raw.endsAtDateKey
      : '';
  if (!startedAtDateKey || !endsAtDateKey) return undefined;

  const rawPct = Number(raw.reductionPct);
  const reductionPct = Number.isFinite(rawPct)
    ? Math.max(15, Math.min(40, Math.round(rawPct)))
    : DEFAULT_DELOAD_REDUCTION_PCT;

  return {
    active: Boolean(raw.active),
    startedAtDateKey,
    endsAtDateKey,
    reductionPct,
  };
}

export function isDeloadModeActive(
  deloadMode: DeloadModeState | undefined | null,
  todayKey: string
): boolean {
  if (!deloadMode || !deloadMode.active) return false;
  if (!deloadMode.startedAtDateKey || !deloadMode.endsAtDateKey) return false;
  return todayKey >= deloadMode.startedAtDateKey && todayKey <= deloadMode.endsAtDateKey;
}

export function getDeloadDaysRemaining(
  deloadMode: DeloadModeState | undefined | null,
  todayKey: string
): number {
  if (!isDeloadModeActive(deloadMode, todayKey) || !deloadMode) return 0;
  return Math.max(1, diffDateKeyDays(todayKey, deloadMode.endsAtDateKey) + 1);
}

/**
 * Scales target sets and weight down by ~25-30% (default 28%) for Deload Mode
 * without mutating the underlying saved workout plan.
 */
export function scaleExerciseForDeload(
  exercise: WorkoutExercise,
  reductionPct = DEFAULT_DELOAD_REDUCTION_PCT
): WorkoutExercise {
  const safeReduction = Math.max(15, Math.min(40, Math.round(reductionPct)));
  const factor = 1 - safeReduction / 100;

  const baseSets = Math.max(1, Math.round(Number(exercise.sets) || 1));
  const scaledSetsRaw = Math.max(1, Math.round(baseSets * factor));
  const deloadSets = baseSets >= 3 ? Math.min(baseSets - 1, scaledSetsRaw) : scaledSetsRaw;

  const baseWeight = Math.max(0, Number(exercise.weightKg) || 0);
  let deloadWeightKg = 0;
  if (baseWeight > 0) {
    const rawScaled = baseWeight * factor;
    if (baseWeight >= 15) {
      // Round to nearest 2.5 kg for standard barbells/dumbbells/machines
      deloadWeightKg = Math.max(2.5, Math.round(rawScaled / 2.5) * 2.5);
    } else {
      // Round to nearest 0.5 kg for lighter isolation weights
      deloadWeightKg = Math.max(1, Math.round(rawScaled * 2) / 2);
    }
    if (deloadWeightKg >= baseWeight && baseWeight >= 2.5) {
      deloadWeightKg = Math.max(0, baseWeight - 2.5);
    }
  }

  return {
    ...exercise,
    sets: deloadSets,
    weightKg: Math.round(deloadWeightKg * 10) / 10,
  };
}

export function applyDeloadScalingToExercises(
  exercises: WorkoutExercise[],
  deloadMode: DeloadModeState | undefined | null,
  todayKey: string
): WorkoutExercise[] {
  if (!isDeloadModeActive(deloadMode, todayKey) || !deloadMode) {
    return exercises;
  }
  return exercises.map((ex) => scaleExerciseForDeload(ex, deloadMode.reductionPct));
}
