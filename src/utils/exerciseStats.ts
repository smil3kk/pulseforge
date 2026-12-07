import type { ExerciseStat, LoggedExerciseSet } from '../types/app';

const POLISH_DIACRITIC_MAP: Record<string, string> = {
  ą: 'a',
  ć: 'c',
  ę: 'e',
  ł: 'l',
  ń: 'n',
  ó: 'o',
  ś: 's',
  ź: 'z',
  ż: 'z',
};

/**
 * Generates a deterministic Firestore-safe document ID (matching ^[a-zA-Z0-9_\-]+$)
 * from a Polish exercise name so the same exercise shares PR & history across FBW days.
 */
export function normalizeExerciseKey(exerciseName: string): string {
  const lowered = String(exerciseName || '')
    .trim()
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (ch) => POLISH_DIACRITIC_MAP[ch] || ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const slug = lowered
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);

  return `ex_${slug || 'cwiczenie'}`;
}

export function sanitizeWeightKg(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(500, Math.round(num * 4) / 4);
}

export function sanitizeReps(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1) return 1;
  return Math.min(200, Math.round(num));
}

export function formatWeightKg(weightKg: number): string {
  const clean = sanitizeWeightKg(weightKg);
  return Number.isInteger(clean) ? String(clean) : String(clean).replace(/\.0+$/, '');
}

/**
 * Returns true if the newly logged set beats the stored personal record:
 * - heavier weight than current PR, OR
 * - more reps at the exact same weight as current PR, OR
 * - first ever logged set for this exercise (establishes initial PR).
 */
export function isNewPersonalRecord(
  existing: Pick<ExerciseStat, 'prWeightKg' | 'prReps'> | null | undefined,
  weightKg: number,
  reps: number
): boolean {
  const w = sanitizeWeightKg(weightKg);
  const r = sanitizeReps(reps);
  if (!existing) {
    return r > 0;
  }
  const prevW = sanitizeWeightKg(existing.prWeightKg);
  const prevR = sanitizeReps(existing.prReps);
  if (w > prevW) return true;
  if (w === prevW && r > prevR) return true;
  return false;
}

export function applyLoggedSetToStat(
  existing: ExerciseStat | null | undefined,
  input: {
    userId: string;
    exerciseName: string;
    weightKg: number;
    reps: number;
    dateKey: string;
    loggedAtMs?: number;
  }
): { nextStat: ExerciseStat; isNewPr: boolean } {
  const cleanName = String(input.exerciseName || 'Ćwiczenie').trim().slice(0, 100) || 'Ćwiczenie';
  const exerciseKey = normalizeExerciseKey(cleanName);
  const weightKg = sanitizeWeightKg(input.weightKg);
  const reps = sanitizeReps(input.reps);
  const dateKey = input.dateKey;
  const loggedAtMs = typeof input.loggedAtMs === 'number' && Number.isFinite(input.loggedAtMs)
    ? Math.round(input.loggedAtMs)
    : Date.now();

  const isNewPr = isNewPersonalRecord(existing, weightKg, reps);
  const newEntry: LoggedExerciseSet = {
    dateKey,
    weightKg,
    reps,
    loggedAtMs,
  };

  const prevSets = Array.isArray(existing?.recentSets) ? existing.recentSets : [];
  const recentSets = [newEntry, ...prevSets].slice(0, 30);

  const nextStat: ExerciseStat = {
    userId: input.userId,
    exerciseKey,
    exerciseName: cleanName,
    lastWeightKg: weightKg,
    lastReps: reps,
    lastDateKey: dateKey,
    prWeightKg: isNewPr ? weightKg : sanitizeWeightKg(existing?.prWeightKg ?? weightKg),
    prReps: isNewPr ? reps : sanitizeReps(existing?.prReps ?? reps),
    prDateKey: isNewPr ? dateKey : (existing?.prDateKey || dateKey),
    recentSets,
  };

  return { nextStat, isNewPr };
}

/**
 * Extracts a numeric starting rep count from strings like "8-10", "12", or "45-60s".
 */
export function parseDefaultRepsNumber(repsRange: string): number {
  const match = String(repsRange || '').match(/(\d+)/);
  if (!match) return 8;
  return sanitizeReps(parseInt(match[1], 10));
}

export function formatRestTimer(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
