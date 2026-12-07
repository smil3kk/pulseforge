import type { ExerciseLibraryItem, MuscleGroup, WorkoutDay, WorkoutExercise } from '../types/app';
import {
  classifyExercise,
  classifyExerciseByName,
  encodeEquipmentInCue,
  extractEquipmentFromCue,
  inferExerciseEquipment,
  normalizePolishExerciseText,
  resolveImportedExerciseMuscleGroup,
  type ExerciseClassification,
  type MuscleSubTag,
} from './exerciseClassifier';
import { makeSafeId } from './workout';

export {
  classifyExercise,
  classifyExerciseByName,
  encodeEquipmentInCue,
  extractEquipmentFromCue,
  inferExerciseEquipment,
  resolveImportedExerciseMuscleGroup,
};
export type { ExerciseClassification, MuscleSubTag };

export interface ExerciseFilterOptions {
  query?: string;
  muscleGroup?: MuscleGroup | 'all';
  subTag?: MuscleSubTag | 'all';
}

export function normalizePolishText(text: string): string {
  return normalizePolishExerciseText(text);
}

export function filterExercises(
  exercises: ExerciseLibraryItem[],
  options: ExerciseFilterOptions
): ExerciseLibraryItem[] {
  const normalizedQuery = normalizePolishText(options.query || '');
  const group = options.muscleGroup && options.muscleGroup !== 'all' ? options.muscleGroup : null;
  const subTag = options.subTag && options.subTag !== 'all' ? options.subTag : null;

  return exercises.filter((item) => {
    if (group && item.muscleGroup !== group) return false;
    const classified = classifyExercise(item.name, item.muscleGroup);
    if (subTag && classified.subTag !== subTag) return false;
    if (!normalizedQuery) return true;
    const equipment = inferExerciseEquipment(item.name, item.cue, item.equipment);
    const haystack = normalizePolishText(
      `${item.name} ${item.cue} ${equipment} ${classified.label} ${classified.subTag || ''}`
    );
    return haystack.includes(normalizedQuery);
  });
}

export function inferMuscleGroupFromName(name: string): MuscleGroup {
  return classifyExerciseByName(name).primary;
}

export function createWorkoutExerciseFromLibrary(
  item: ExerciseLibraryItem,
  weightKg = 0
): WorkoutExercise {
  return {
    id: makeSafeId('ex'),
    name: item.name,
    muscleGroup: item.muscleGroup,
    cue: item.cue,
    sets: Math.max(1, Math.min(20, Math.round(item.defaultSets || 3))),
    reps: item.defaultReps || '8-12',
    weightKg: Math.max(0, Math.min(500, weightKg)),
    restSec: Math.max(15, Math.min(600, Math.round(item.defaultRestSec || 90))),
  };
}

export function replaceExerciseInDay(
  day: WorkoutDay,
  targetExerciseId: string,
  replacement: ExerciseLibraryItem
): WorkoutDay {
  return {
    ...day,
    exercises: day.exercises.map((ex) => {
      if (ex.id !== targetExerciseId) return ex;
      return {
        ...ex,
        name: replacement.name,
        muscleGroup: replacement.muscleGroup,
        cue: replacement.cue,
        reps: replacement.defaultReps || ex.reps,
        restSec: replacement.defaultRestSec || ex.restSec,
      };
    }),
  };
}
