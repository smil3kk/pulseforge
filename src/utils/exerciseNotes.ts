import type {
  ExerciseAlternativeOption,
  SessionExerciseSwap,
  WorkoutExercise,
} from '../types/app';
import { inferMuscleGroupFromName } from './exercises';

export const MAX_TECHNICAL_NOTE_LENGTH = 300;

/**
 * Sanitizes a technical exercise note for Firestore storage (max 300 chars, single-line friendly).
 */
export function sanitizeTechnicalNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n?/g, ' ')
    .replace(/\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, MAX_TECHNICAL_NOTE_LENGTH);
}

/**
 * Builds a temporary, session-only replacement WorkoutExercise targeting the same muscle group.
 * Keeps the original exercise id so sets completed and swap restoration stay bound cleanly.
 */
export function buildSessionSwappedExercise(
  original: WorkoutExercise,
  alternative: ExerciseAlternativeOption
): WorkoutExercise {
  const muscleGroup = original.muscleGroup || inferMuscleGroupFromName(original.name);
  const cleanName = alternative.name.trim().slice(0, 100) || original.name;
  const cleanCue = alternative.cue.trim().slice(0, 220) || original.cue;
  const cleanReps = (alternative.defaultReps || '').trim().slice(0, 24) || original.reps;

  return {
    ...original,
    name: cleanName,
    muscleGroup,
    cue: cleanCue,
    reps: cleanReps,
  };
}

/**
 * Resolves the effective exercise list for today's workout session without mutating the saved plan.
 */
export function resolveSessionExercises(
  exercises: WorkoutExercise[],
  sessionSwaps: Record<string, SessionExerciseSwap>
): WorkoutExercise[] {
  return exercises.map((ex) => {
    const swap = sessionSwaps[ex.id];
    return swap ? swap.swapped : ex;
  });
}
