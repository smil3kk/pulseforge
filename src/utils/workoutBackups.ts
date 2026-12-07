import type {
  BackupExercise,
  ExerciseStat,
  MuscleGroup,
  SessionExerciseSwap,
  WorkoutDay,
  WorkoutExercise,
} from '../types/app';
import { normalizeExerciseKey } from './exerciseStats';
import { classifyExercise } from './exerciseClassifier';
import { makeSafeId } from './workout';

export const MAX_BACKUP_EXERCISES = 3;
export const MAX_WORKOUT_DAYS = 14;

/**
 * Adds a backup exercise (max 3) to a planned exercise, preventing duplicates
 * against both the primary exercise name and existing backups.
 */
export function addBackupExerciseToExercise(
  exercise: WorkoutExercise,
  candidate: { name: string; muscleGroup?: MuscleGroup; cue?: string }
): WorkoutExercise {
  const cleanName = candidate.name.trim().slice(0, 100);
  if (!cleanName) return exercise;

  const existing = Array.isArray(exercise.backupExercises) ? exercise.backupExercises : [];
  if (existing.length >= MAX_BACKUP_EXERCISES) return exercise;

  const candidateKey = normalizeExerciseKey(cleanName);
  const primaryKey = normalizeExerciseKey(exercise.name);
  if (candidateKey === primaryKey) return exercise;
  if (existing.some((b) => normalizeExerciseKey(b.name) === candidateKey)) {
    return exercise;
  }

  const nextItem: BackupExercise = {
    id: makeSafeId('bkp'),
    name: cleanName,
  };
  if (candidate.muscleGroup) {
    nextItem.muscleGroup = candidate.muscleGroup;
  }
  const cleanCue = typeof candidate.cue === 'string' ? candidate.cue.trim().slice(0, 220) : '';
  if (cleanCue) {
    nextItem.cue = cleanCue;
  }

  return {
    ...exercise,
    backupExercises: [...existing, nextItem],
  };
}

/**
 * Removes a backup exercise by id from a planned exercise.
 */
export function removeBackupExerciseFromExercise(
  exercise: WorkoutExercise,
  backupId: string
): WorkoutExercise {
  const existing = Array.isArray(exercise.backupExercises) ? exercise.backupExercises : [];
  const next = existing.filter((b) => b.id !== backupId);
  if (next.length === 0) {
    const rest = { ...exercise };
    delete rest.backupExercises;
    return rest;
  }
  return {
    ...exercise,
    backupExercises: next,
  };
}

/**
 * Builds a today-only session swap targeting the specified backup exercise index.
 * Preserves planned sets, reps, and rest duration while resolving working weight
 * from the backup exercise's own logged history (or 0 kg if never logged before).
 */
export function buildBackupSessionSwap(
  original: WorkoutExercise,
  backupIndex: number,
  exerciseStats: Record<string, ExerciseStat>
): SessionExerciseSwap | null {
  const backups = Array.isArray(original.backupExercises) ? original.backupExercises : [];
  const target = backups[backupIndex];
  if (!target) return null;

  const backupKey = normalizeExerciseKey(target.name);
  const backupStat = exerciseStats[backupKey];
  const resolvedWeightKg = backupStat ? backupStat.lastWeightKg : 0;
  const resolvedGroup = classifyExercise(
    target.name,
    target.muscleGroup || original.muscleGroup
  ).primary;

  const swapped: WorkoutExercise = {
    ...original,
    name: target.name,
    muscleGroup: resolvedGroup,
    cue: target.cue || original.cue,
    sets: original.sets,
    reps: original.reps,
    restSec: original.restSec,
    weightKg: resolvedWeightKg,
    backupExercises: backups,
  };

  return {
    original,
    swapped,
    equipment: 'Zapasowe',
    reason: `Zapasowe ${backupIndex + 1}/${backups.length}`,
    source: 'backup',
    backupIndex,
    backupTotal: backups.length,
  };
}

/**
 * Instant 1-tap cycling: Original -> Backup 1 -> Backup 2 -> Backup 3 -> Original.
 * Returns null when cycling back to the original planned exercise.
 */
export function cycleBackupSwap(
  original: WorkoutExercise,
  currentSwap: SessionExerciseSwap | undefined,
  exerciseStats: Record<string, ExerciseStat>
): SessionExerciseSwap | null {
  const backups = Array.isArray(original.backupExercises) ? original.backupExercises : [];
  if (backups.length === 0) return null;

  if (!currentSwap || currentSwap.source !== 'backup') {
    return buildBackupSessionSwap(original, 0, exerciseStats);
  }

  const nextIdx = (currentSwap.backupIndex ?? 0) + 1;
  if (nextIdx >= backups.length) {
    return null;
  }

  return buildBackupSessionSwap(original, nextIdx, exerciseStats);
}

/**
 * Merges imported workout days with existing plan days according to user choice:
 * - 'replace': replaces existing days with imported days (capped at 14)
 * - 'append': appends imported days after existing days (capped at 14 total)
 */
export function mergeImportedWorkoutDays(
  existingDays: WorkoutDay[],
  importedDays: WorkoutDay[],
  mode: 'replace' | 'append',
  maxDays = MAX_WORKOUT_DAYS
): { days: WorkoutDay[]; addedCount: number; truncatedCount: number } {
  const cleanImported = importedDays
    .filter((d) => Array.isArray(d.exercises) && d.exercises.length > 0)
    .map((d) => ({
      ...d,
      id: d.id || makeSafeId('day'),
      exercises: d.exercises.map((ex) => ({
        ...ex,
        id: ex.id || makeSafeId('ex'),
      })),
    }));

  if (mode === 'replace') {
    const sliced = cleanImported.slice(0, maxDays);
    return {
      days: sliced,
      addedCount: sliced.length,
      truncatedCount: Math.max(0, cleanImported.length - sliced.length),
    };
  }

  const base = existingDays.slice(0, maxDays);
  const availableSlots = Math.max(0, maxDays - base.length);
  const toAppend = cleanImported.slice(0, availableSlots);
  return {
    days: [...base, ...toAppend],
    addedCount: toAppend.length,
    truncatedCount: Math.max(0, cleanImported.length - toAppend.length),
  };
}
