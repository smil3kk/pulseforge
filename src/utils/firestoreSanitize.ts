import type {
  AdaptedExercise,
  MealEntry,
  MealIngredient,
  MealType,
  MuscleGroup,
  SleepLog,
  WorkoutAdaptation,
  WorkoutDay,
  WorkoutExercise,
} from '../types/app';
import { makeSafeId } from './workout';

const VALID_MEAL_TYPES = new Set<MealType>(['sniadanie', 'obiad', 'kolacja', 'przekaska']);
const VALID_MEAL_SOURCES = new Set<MealEntry['source']>(['text', 'photo', 'manual']);
const VALID_SLEEP_SOURCES = new Set<SleepLog['source']>(['text', 'screenshot']);
const VALID_INTENSITY_LEVELS = new Set<WorkoutAdaptation['intensityLevel']>([
  'niska',
  'umiarkowana',
  'wysoka',
  'regeneracja',
]);
const VALID_MUSCLE_GROUPS = new Set<MuscleGroup>([
  'klatka',
  'plecy',
  'nogi',
  'barki',
  'biceps',
  'triceps',
  'kaptury',
  'przedramie',
  'brzuch',
  'kardio',
]);

/**
 * Safely parses a finite number, applies fallback on NaN/Infinity/undefined,
 * clamps to [min, max], and rounds to the requested decimal precision.
 */
export function safeFiniteNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  decimals = 0
): number {
  const num = typeof value === 'number' ? value : Number(value);
  const base = Number.isFinite(num) ? num : fallback;
  const clamped = Math.max(min, Math.min(max, base));
  if (decimals <= 0) {
    return Math.round(clamped);
  }
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Ensures every Firestore dateKey strictly follows YYYY-MM-DD format,
 * falling back cleanly when missing or malformed.
 */
export function normalizeDateKey(value: unknown, fallbackDateKey: string): string {
  const nowFallback = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const safeFallback = DATE_KEY_PATTERN.test(fallbackDateKey) ? fallbackDateKey : nowFallback();
  if (typeof value !== 'string') return safeFallback;
  const trimmed = value.trim().slice(0, 10);
  return DATE_KEY_PATTERN.test(trimmed) ? trimmed : safeFallback;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively strips `undefined` properties from plain objects and arrays
 * while preserving Firestore sentinel objects (e.g., serverTimestamp()).
 * Prevents Firestore "Unsupported field value: undefined" runtime errors.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined && !(typeof item === 'number' && !Number.isFinite(item)))
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue;
      if (typeof entry === 'number' && !Number.isFinite(entry)) continue;
      out[key] = stripUndefinedDeep(entry);
    }
    return out as T;
  }
  return value;
}

export function normalizeMealType(value: unknown): MealType {
  return VALID_MEAL_TYPES.has(value as MealType) ? (value as MealType) : 'obiad';
}

export function normalizeMealSource(value: unknown): MealEntry['source'] {
  return VALID_MEAL_SOURCES.has(value as MealEntry['source'])
    ? (value as MealEntry['source'])
    : 'manual';
}

export function normalizeSleepSource(value: unknown): SleepLog['source'] {
  return VALID_SLEEP_SOURCES.has(value as SleepLog['source'])
    ? (value as SleepLog['source'])
    : 'text';
}

export function normalizeIntensityLevel(value: unknown): WorkoutAdaptation['intensityLevel'] {
  return VALID_INTENSITY_LEVELS.has(value as WorkoutAdaptation['intensityLevel'])
    ? (value as WorkoutAdaptation['intensityLevel'])
    : 'umiarkowana';
}

export function sanitizeMealIngredients(ingredients: unknown): MealIngredient[] {
  if (!Array.isArray(ingredients)) return [];
  return ingredients.slice(0, 30).map((raw, idx) => {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Partial<MealIngredient>;
    return {
      id: String(item.id || makeSafeId(`ing_${idx}`)).trim().slice(0, 80),
      name: String(item.name ?? 'Składnik').trim().slice(0, 100) || 'Składnik',
      grams: safeFiniteNumber(item.grams, 0, 0, 5000, 0),
      calories: safeFiniteNumber(item.calories, 0, 0, 10000, 0),
      protein: safeFiniteNumber(item.protein, 0, 0, 600, 1),
      carbs: safeFiniteNumber(item.carbs, 0, 0, 1200, 1),
      fat: safeFiniteNumber(item.fat, 0, 0, 500, 1),
    };
  });
}

export function sanitizeBackupExercises(
  backups: unknown,
  primaryExerciseName?: string
): import('../types/app').BackupExercise[] {
  if (!Array.isArray(backups)) return [];
  const primaryNorm = (primaryExerciseName || '').trim().toLowerCase();
  const seen = new Set<string>(primaryNorm ? [primaryNorm] : []);
  const result: import('../types/app').BackupExercise[] = [];

  for (let idx = 0; idx < backups.length; idx++) {
    if (result.length >= 3) break;
    const raw = backups[idx];
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<import('../types/app').BackupExercise>;
    const cleanName = String(item.name ?? '').trim().slice(0, 100);
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const cleanBackup: import('../types/app').BackupExercise = {
      id: String(item.id || makeSafeId(`bkp_${idx}`)).trim().slice(0, 80),
      name: cleanName,
    };
    if (item.muscleGroup && VALID_MUSCLE_GROUPS.has(item.muscleGroup)) {
      cleanBackup.muscleGroup = item.muscleGroup;
    }
    const cleanCue = typeof item.cue === 'string' ? item.cue.trim().slice(0, 220) : '';
    if (cleanCue) {
      cleanBackup.cue = cleanCue;
    }
    result.push(cleanBackup);
  }
  return result;
}

export function sanitizeWorkoutDays(days: unknown): WorkoutDay[] {
  if (!Array.isArray(days)) return [];
  return days.slice(0, 14).map((rawDay, dIdx) => {
    const d = (rawDay && typeof rawDay === 'object' ? rawDay : {}) as Partial<WorkoutDay>;
    const rawExercises = Array.isArray(d.exercises) ? d.exercises : [];
    const exercises: WorkoutExercise[] = rawExercises.slice(0, 25).map((rawEx, eIdx) => {
      const ex = (rawEx && typeof rawEx === 'object' ? rawEx : {}) as Partial<WorkoutExercise>;
      const cleanName = String(ex.name ?? 'Ćwiczenie').trim().slice(0, 100) || 'Ćwiczenie';
      const cleanEx: WorkoutExercise = {
        id: String(ex.id || makeSafeId(`ex_${dIdx}_${eIdx}`)).trim().slice(0, 80),
        name: cleanName,
        sets: safeFiniteNumber(ex.sets, 3, 1, 20, 0),
        reps: String(ex.reps ?? '8-12').trim().slice(0, 30) || '8-12',
        weightKg: safeFiniteNumber(ex.weightKg, 0, 0, 600, 1),
        restSec: safeFiniteNumber(ex.restSec, 90, 15, 600, 0),
      };
      if (ex.muscleGroup && VALID_MUSCLE_GROUPS.has(ex.muscleGroup)) {
        cleanEx.muscleGroup = ex.muscleGroup;
      }
      const cleanCue = typeof ex.cue === 'string' ? ex.cue.trim().slice(0, 300) : '';
      if (cleanCue) {
        cleanEx.cue = cleanCue;
      }
      const cleanBackups = sanitizeBackupExercises(ex.backupExercises, cleanName);
      if (cleanBackups.length > 0) {
        cleanEx.backupExercises = cleanBackups;
      }
      return cleanEx;
    });

    return {
      id: String(d.id || makeSafeId(`day_${dIdx}`)).trim().slice(0, 80),
      name: String(d.name ?? `Dzień ${dIdx + 1}`).trim().slice(0, 80) || `Dzień ${dIdx + 1}`,
      focus: String(d.focus ?? '').trim().slice(0, 120),
      exercises,
    };
  });
}

export function sanitizeAdaptedExercises(exercises: unknown): AdaptedExercise[] {
  if (!Array.isArray(exercises)) return [];
  return exercises.slice(0, 30).map((rawEx) => {
    const ex = (rawEx && typeof rawEx === 'object' ? rawEx : {}) as Partial<AdaptedExercise>;
    return {
      name: String(ex.name ?? 'Ćwiczenie').trim().slice(0, 100) || 'Ćwiczenie',
      sets: safeFiniteNumber(ex.sets, 3, 1, 20, 0),
      reps: String(ex.reps ?? '8-12').trim().slice(0, 30) || '8-12',
      weightKg: safeFiniteNumber(ex.weightKg, 0, 0, 600, 1),
      restSec: safeFiniteNumber(ex.restSec, 90, 15, 600, 0),
      adjustmentNote: String(ex.adjustmentNote ?? 'Bez zmian').trim().slice(0, 200) || 'Bez zmian',
    };
  });
}

/**
 * Formats Polish meal count with proper declension:
 * 1 -> "1 posiłek", 2-4 -> "2 posiłki", 5+ -> "5 posiłków" (also 12-14 -> "posiłków").
 */
export function formatMealCountPolish(count: number, variant: 'saved' | 'copied'): string {
  const n = Math.max(0, Math.round(count));
  const mod10 = n % 10;
  const mod100 = n % 100;

  if (variant === 'saved') {
    if (n === 1) return '1 posiłek zapisany';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return `${n} posiłki zapisane`;
    }
    return `${n} posiłków zapisanych`;
  }

  if (n === 1) return '1 posiłek';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${n} posiłki`;
  }
  return `${n} posiłków`;
}
