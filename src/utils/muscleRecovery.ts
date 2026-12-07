import { BUILTIN_EXERCISE_LIBRARY } from '../data/exerciseLibrary';
import type {
  DailyDayType,
  ExerciseLibraryItem,
  ExerciseStat,
  MuscleGroup,
  SleepLog,
  WorkoutAdaptation,
  WorkoutPlan,
} from '../types/app';
import {
  classifyExercise,
  isRearDeltExerciseName,
  normalizePolishExerciseText,
} from './exerciseClassifier';
import { normalizePolishText } from './exercises';
import { normalizeExerciseKey } from './exerciseStats';

export type UpperBodyMuscleGroup =
  | 'klatka'
  | 'plecy'
  | 'barki'
  | 'biceps'
  | 'triceps'
  | 'kaptury'
  | 'przedramie'
  | 'brzuch';

export type RecoveryStatus = 'fatigued' | 'recovering' | 'ready';

export const UPPER_BODY_MUSCLE_ORDER: UpperBodyMuscleGroup[] = [
  'klatka',
  'plecy',
  'barki',
  'biceps',
  'triceps',
  'kaptury',
  'przedramie',
  'brzuch',
];

export const UPPER_BODY_SHORT_LABELS: Record<UpperBodyMuscleGroup, string> = {
  klatka: 'Klatka',
  plecy: 'Plecy',
  barki: 'Barki',
  biceps: 'Biceps',
  triceps: 'Triceps',
  kaptury: 'Kaptury',
  przedramie: 'Przedramię',
  brzuch: 'Brzuch',
};

export const RECOVERY_STATUS_META: Record<
  RecoveryStatus,
  { color: string; label: string; bgTint: string; borderTint: string }
> = {
  fatigued: {
    color: '#FF5E3A',
    label: 'Zmęczona',
    bgTint: 'rgba(255, 94, 58, 0.14)',
    borderTint: 'rgba(255, 94, 58, 0.42)',
  },
  recovering: {
    color: '#F59E0B',
    label: 'Regeneruje',
    bgTint: 'rgba(245, 158, 11, 0.14)',
    borderTint: 'rgba(245, 158, 11, 0.42)',
  },
  ready: {
    color: '#10B981',
    label: 'Gotowa',
    bgTint: 'rgba(16, 185, 129, 0.14)',
    borderTint: 'rgba(16, 185, 129, 0.40)',
  },
};

export interface MuscleRecoveryState {
  muscle: UpperBodyMuscleGroup;
  label: string;
  recoveryPct: number;
  status: RecoveryStatus;
  statusLabel: string;
  color: string;
  hoursSinceTrained: number | null;
  lastTrainedAtMs: number | null;
  lastTrainedLabel: string;
  lastExerciseName: string | null;
  isSecondaryOnly: boolean;
  hasLog: boolean;
}

export interface MuscleRecoveryMapSummary {
  muscles: Record<UpperBodyMuscleGroup, MuscleRecoveryState>;
  ordered: MuscleRecoveryState[];
  averageRecoveryPct: number;
  readyCount: number;
  recoveringCount: number;
  fatiguedCount: number;
  sleepScore: number | null;
  sleepMultiplier: number;
}

export interface CalculateMuscleRecoveryInput {
  exerciseStats: Record<string, ExerciseStat>;
  workoutPlan: WorkoutPlan | null;
  customExercises?: ExerciseLibraryItem[];
  latestSleep: SleepLog | null;
  dailyDayTypesByDate?: Record<string, DailyDayType>;
  adaptations?: Record<string, WorkoutAdaptation>;
  nowMs?: number;
}

const UPPER_BODY_SET = new Set<string>(UPPER_BODY_MUSCLE_ORDER);

function isUpperBodyMuscle(group: MuscleGroup | undefined): group is UpperBodyMuscleGroup {
  return typeof group === 'string' && UPPER_BODY_SET.has(group);
}

/**
 * Computes recovery speed multiplier based on latest sleep readiness (1-10).
 * 7/10 = ~1.00 baseline; 1/10 = 0.78 (slower); 10/10 = 1.15 (faster).
 */
export function getSleepReadinessMultiplier(latestSleep: SleepLog | null | undefined): number {
  const rawScore = latestSleep?.recoveryScore;
  if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) {
    return 1;
  }
  const score = Math.max(1, Math.min(10, rawScore));
  // Piecewise smooth around baseline 7 => 1.00
  if (score <= 7) {
    // 1 => 0.78, 7 => 1.00
    return Number((0.78 + ((score - 1) / 6) * 0.22).toFixed(3));
  }
  // 7 => 1.00, 10 => 1.15
  return Number((1 + ((score - 7) / 3) * 0.15).toFixed(3));
}

/**
 * Parses YYYY-MM-DD into a safe local timestamp (18:00 fallback for day-level logs),
 * clamped so it never exceeds nowMs.
 */
export function parseDateKeyToFallbackMs(
  dateKey: string | undefined,
  nowMs: number,
  fallbackHour = 18
): number | null {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map((part) => Number.parseInt(part, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  const candidate = new Date(y, m - 1, d, fallbackHour, 0, 0, 0).getTime();
  if (!Number.isFinite(candidate)) return null;
  if (candidate > nowMs) {
    // Same day logged earlier than fallbackHour: treat as ~2h ago
    const startOfDay = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
    if (nowMs >= startOfDay) {
      return Math.max(startOfDay, nowMs - 2 * 3_600_000);
    }
    return nowMs;
  }
  return candidate;
}

/**
 * Formats hours elapsed since last workout in natural Polish.
 */
export function formatHoursSincePolish(hoursSince: number | null): string {
  if (hoursSince === null || !Number.isFinite(hoursSince) || hoursSince < 0) {
    return 'Brak logu';
  }
  if (hoursSince < 1) {
    return 'Przed chwilą';
  }
  if (hoursSince < 48) {
    const roundedHours = Math.max(1, Math.round(hoursSince));
    return `${roundedHours} godz. temu`;
  }
  const days = Math.floor(hoursSince / 24);
  if (days > 30) {
    return 'Ponad 30 dni temu';
  }
  if (days === 1) {
    return '1 dzień temu';
  }
  return `${days} dni temu`;
}

/**
 * Returns secondary synergist upper-body muscles loaded by the movement,
 * powered by the single unified anatomical exercise classifier.
 */
export function getSecondarySynergistMuscles(
  primary: UpperBodyMuscleGroup,
  exerciseName: string
): UpperBodyMuscleGroup[] {
  const classification = classifyExercise(exerciseName, primary);
  return classification.secondary.filter((g): g is UpperBodyMuscleGroup => isUpperBodyMuscle(g));
}

/**
 * Converts hours since trained + sleep multiplier (+ optional secondary load flag)
 * into a 0-100% recovery score and semantic status.
 *
 * Thresholds at baseline sleep (1.0x) for primary muscle:
 * - <24h => 10..49%  (fatigued, #FF5E3A)
 * - 24..48h => 50..84% (recovering, #F59E0B)
 * - >=48h => 85..100% (ready, #10B981)
 */
export function computeRecoveryScoreFromHours(
  hoursSince: number,
  sleepMultiplier: number,
  isSecondary = false
): { recoveryPct: number; status: RecoveryStatus } {
  const safeHours = Math.max(0, Number.isFinite(hoursSince) ? hoursSince : 0);
  const safeMult = Math.max(0.65, Math.min(1.25, Number.isFinite(sleepMultiplier) ? sleepMultiplier : 1));

  // Secondary synergists absorb ~50% fatigue, giving a +20h recovery head start
  const adjustedHours = isSecondary ? safeHours + 20 : safeHours;
  const effectiveHours = adjustedHours * safeMult;

  let pct: number;
  if (effectiveHours < 24) {
    pct = 10 + (effectiveHours / 24) * 39;
  } else if (effectiveHours < 48) {
    pct = 50 + ((effectiveHours - 24) / 24) * 34;
  } else {
    pct = 85 + Math.min(1, (effectiveHours - 48) / 16) * 15;
  }

  const recoveryPct = Math.max(5, Math.min(100, Math.round(pct)));

  let status: RecoveryStatus;
  if (effectiveHours < 24) {
    status = 'fatigued';
  } else if (effectiveHours < 48) {
    status = 'recovering';
  } else {
    status = 'ready';
  }

  return { recoveryPct, status };
}

function sanitizeLookupGroup(exerciseName: string, storedGroup?: MuscleGroup): MuscleGroup {
  // Guardrail: legacy Firestore entries may have misclassified rear delts as 'klatka'.
  if (storedGroup === 'klatka' && isRearDeltExerciseName(normalizePolishExerciseText(exerciseName))) {
    return 'barki';
  }
  return classifyExercise(exerciseName, storedGroup).primary;
}

function buildExerciseGroupLookup(
  workoutPlan: WorkoutPlan | null,
  customExercises: ExerciseLibraryItem[] = []
): Map<string, MuscleGroup> {
  const map = new Map<string, MuscleGroup>();

  for (const item of BUILTIN_EXERCISE_LIBRARY) {
    map.set(normalizeExerciseKey(item.name), sanitizeLookupGroup(item.name, item.muscleGroup));
  }
  for (const item of customExercises) {
    if (item.name && item.muscleGroup) {
      map.set(normalizeExerciseKey(item.name), sanitizeLookupGroup(item.name, item.muscleGroup));
    }
  }
  if (workoutPlan?.days) {
    for (const day of workoutPlan.days) {
      for (const ex of day.exercises || []) {
        if (ex.name && ex.muscleGroup) {
          map.set(normalizeExerciseKey(ex.name), sanitizeLookupGroup(ex.name, ex.muscleGroup));
        }
        for (const bkp of ex.backupExercises || []) {
          if (bkp.name && bkp.muscleGroup) {
            map.set(normalizeExerciseKey(bkp.name), sanitizeLookupGroup(bkp.name, bkp.muscleGroup));
          }
        }
      }
    }
  }

  return map;
}

function resolveMuscleGroup(
  exerciseName: string,
  lookup: Map<string, MuscleGroup>
): MuscleGroup {
  const key = normalizeExerciseKey(exerciseName);
  const direct = lookup.get(key);
  if (direct) return sanitizeLookupGroup(exerciseName, direct);
  return classifyExercise(exerciseName).primary;
}

interface CandidateStimulus {
  trainedAtMs: number;
  hoursSince: number;
  recoveryPct: number;
  status: RecoveryStatus;
  exerciseName: string;
  isSecondary: boolean;
}

export function calculateUpperBodyMuscleRecovery(
  input: CalculateMuscleRecoveryInput
): MuscleRecoveryMapSummary {
  const nowMs = typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const sleepMultiplier = getSleepReadinessMultiplier(input.latestSleep);
  const sleepScore =
    typeof input.latestSleep?.recoveryScore === 'number' &&
    Number.isFinite(input.latestSleep.recoveryScore)
      ? Math.max(1, Math.min(10, Math.round(input.latestSleep.recoveryScore)))
      : null;

  const lookup = buildExerciseGroupLookup(input.workoutPlan, input.customExercises);
  const candidates = new Map<UpperBodyMuscleGroup, CandidateStimulus[]>();

  for (const muscle of UPPER_BODY_MUSCLE_ORDER) {
    candidates.set(muscle, []);
  }

  const recordStimulus = (
    muscle: UpperBodyMuscleGroup,
    trainedAtMs: number,
    exerciseName: string,
    isSecondary: boolean
  ) => {
    const clampedAt = Math.min(nowMs, trainedAtMs);
    const hoursSince = Math.max(0, (nowMs - clampedAt) / 3_600_000);
    const { recoveryPct, status } = computeRecoveryScoreFromHours(
      hoursSince,
      sleepMultiplier,
      isSecondary
    );
    candidates.get(muscle)?.push({
      trainedAtMs: clampedAt,
      hoursSince,
      recoveryPct,
      status,
      exerciseName,
      isSecondary,
    });
  };

  // 1. Primary source: Firestore exerciseStats (exact loggedAtMs timestamps)
  for (const stat of Object.values(input.exerciseStats || {})) {
    if (!stat || !stat.exerciseName) continue;

    let latestMs: number | null = null;
    if (Array.isArray(stat.recentSets) && stat.recentSets.length > 0) {
      for (const s of stat.recentSets) {
        if (typeof s?.loggedAtMs === 'number' && Number.isFinite(s.loggedAtMs) && s.loggedAtMs > 0) {
          if (latestMs === null || s.loggedAtMs > latestMs) {
            latestMs = s.loggedAtMs;
          }
        }
      }
    }
    if (latestMs === null && stat.lastDateKey) {
      latestMs = parseDateKeyToFallbackMs(stat.lastDateKey, nowMs);
    }
    if (latestMs === null) continue;

    const primaryGroup = resolveMuscleGroup(stat.exerciseName, lookup);
    if (!isUpperBodyMuscle(primaryGroup)) continue;

    recordStimulus(primaryGroup, latestMs, stat.exerciseName, false);

    const synergists = getSecondarySynergistMuscles(primaryGroup, stat.exerciseName);
    for (const sec of synergists) {
      recordStimulus(sec, latestMs, stat.exerciseName, true);
    }
  }

  // 2. Fallback source: completed workout days (dailyDayTypesByDate + workoutPlan variants)
  if (input.workoutPlan?.days && input.dailyDayTypesByDate) {
    for (const dayEntry of Object.values(input.dailyDayTypesByDate)) {
      if (!dayEntry?.workoutCompleted || !dayEntry.dateKey) continue;
      const dayMs = parseDateKeyToFallbackMs(dayEntry.dateKey, nowMs);
      if (dayMs === null) continue;

      const normalizedVariant = normalizePolishText(dayEntry.completedVariantName || '');
      const matchedDay =
        input.workoutPlan.days.find(
          (d) => normalizePolishText(d.name) === normalizedVariant
        ) ||
        input.workoutPlan.days.find(
          (d) =>
            normalizedVariant &&
            normalizePolishText(d.name).includes(normalizedVariant)
        );

      if (!matchedDay) continue;

      for (const ex of matchedDay.exercises || []) {
        const group = ex.muscleGroup
          ? sanitizeLookupGroup(ex.name, ex.muscleGroup)
          : resolveMuscleGroup(ex.name, lookup);
        if (!isUpperBodyMuscle(group)) continue;
        recordStimulus(group, dayMs, ex.name, false);
        for (const sec of getSecondarySynergistMuscles(group, ex.name)) {
          recordStimulus(sec, dayMs, ex.name, true);
        }
      }
    }
  }

  // 3. Fallback source: completed AI workout adaptations
  if (input.adaptations) {
    for (const adaptation of Object.values(input.adaptations)) {
      if (!adaptation || adaptation.status !== 'completed' || !adaptation.dateKey) continue;
      const adaptMs = parseDateKeyToFallbackMs(adaptation.dateKey, nowMs);
      if (adaptMs === null) continue;

      for (const ex of adaptation.adaptedExercises || []) {
        const group = resolveMuscleGroup(ex.name, lookup);
        if (!isUpperBodyMuscle(group)) continue;
        recordStimulus(group, adaptMs, ex.name, false);
        for (const sec of getSecondarySynergistMuscles(group, ex.name)) {
          recordStimulus(sec, adaptMs, ex.name, true);
        }
      }
    }
  }

  const muscles = {} as Record<UpperBodyMuscleGroup, MuscleRecoveryState>;
  const ordered: MuscleRecoveryState[] = [];

  let sumPct = 0;
  let readyCount = 0;
  let recoveringCount = 0;
  let fatiguedCount = 0;

  for (const muscle of UPPER_BODY_MUSCLE_ORDER) {
    const list = candidates.get(muscle) || [];
    if (list.length === 0) {
      const meta = RECOVERY_STATUS_META.ready;
      const item: MuscleRecoveryState = {
        muscle,
        label: UPPER_BODY_SHORT_LABELS[muscle],
        recoveryPct: 100,
        status: 'ready',
        statusLabel: meta.label,
        color: meta.color,
        hoursSinceTrained: null,
        lastTrainedAtMs: null,
        lastTrainedLabel: 'Brak logu',
        lastExerciseName: null,
        isSecondaryOnly: false,
        hasLog: false,
      };
      muscles[muscle] = item;
      ordered.push(item);
      sumPct += 100;
      readyCount += 1;
      continue;
    }

    // Pick the most fatiguing (lowest recoveryPct) stimulus; break ties by most recent timestamp
    list.sort((a, b) => {
      if (a.recoveryPct !== b.recoveryPct) return a.recoveryPct - b.recoveryPct;
      return b.trainedAtMs - a.trainedAtMs;
    });
    const limiting = list[0];

    // Also track the genuinely most recent direct (or any) trained time for accurate tooltip label
    const mostRecentDirect = list
      .filter((c) => !c.isSecondary)
      .sort((a, b) => b.trainedAtMs - a.trainedAtMs)[0];
    const mostRecentAny = [...list].sort((a, b) => b.trainedAtMs - a.trainedAtMs)[0];
    const displayRef = mostRecentDirect || mostRecentAny;

    const meta = RECOVERY_STATUS_META[limiting.status];
    const item: MuscleRecoveryState = {
      muscle,
      label: UPPER_BODY_SHORT_LABELS[muscle],
      recoveryPct: limiting.recoveryPct,
      status: limiting.status,
      statusLabel: meta.label,
      color: meta.color,
      hoursSinceTrained: displayRef.hoursSince,
      lastTrainedAtMs: displayRef.trainedAtMs,
      lastTrainedLabel: formatHoursSincePolish(displayRef.hoursSince),
      lastExerciseName: limiting.exerciseName,
      isSecondaryOnly: !mostRecentDirect,
      hasLog: true,
    };

    muscles[muscle] = item;
    ordered.push(item);
    sumPct += item.recoveryPct;
    if (item.status === 'ready') readyCount += 1;
    else if (item.status === 'recovering') recoveringCount += 1;
    else fatiguedCount += 1;
  }

  return {
    muscles,
    ordered,
    averageRecoveryPct: Math.round(sumPct / UPPER_BODY_MUSCLE_ORDER.length),
    readyCount,
    recoveringCount,
    fatiguedCount,
    sleepScore,
    sleepMultiplier,
  };
}
