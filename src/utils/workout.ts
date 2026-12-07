import type { WorkoutDay, WorkoutExercise } from '../types/app';
import { classifyExerciseByName } from './exerciseClassifier';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function createEmptyExercise(name = 'Nowe ćwiczenie'): WorkoutExercise {
  return {
    id: makeSafeId('ex'),
    name,
    sets: 3,
    reps: '8-10',
    weightKg: 20,
    restSec: 90,
  };
}

export function createEmptyDay(index: number): WorkoutDay {
  return {
    id: makeSafeId('day'),
    name: `Dzień ${index + 1}`,
    focus: 'Trening siłowy',
    exercises: [createEmptyExercise()],
  };
}

/**
 * Deterministic parser for Polish/English plain-text workout plans.
 * Example input:
 * Dzień 1: Push (Klatka i barki)
 * - Wyciskanie sztangi leżąc 4x8 80kg
 * - Wyciskanie hantli skos 3x10-12 28kg 90s
 */
export function parsePlainTextWorkoutPlan(rawText: string): WorkoutDay[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const days: WorkoutDay[] = [];
  let currentDay: WorkoutDay | null = null;

  const dayHeaderRegex = /^(dzie[nń]\s*\d+|day\s*\d+|trening\s*[a-z0-9]+|push|pull|legs|fbw|g[oó]ra|d[oó][łl]|poniedzia[łl]ek|wtorek|[śs]roda|czwartek|pi[ąa]tek|sobota|niedziela)\b/i;

  for (const line of lines) {
    const cleaned = line.replace(/^[-•*]\s*/, '').trim();
    const looksLikeExercise = /\d+\s*[x×]\s*\d+/i.test(cleaned);

    if (!looksLikeExercise && (dayHeaderRegex.test(cleaned) || cleaned.endsWith(':'))) {
      const noTrailingColon = cleaned.replace(/:$/, '').trim();
      const parts = noTrailingColon.split(/[:\-–—]/);
      const name = (parts[0] || noTrailingColon).trim().slice(0, 80);
      const focus = (parts.slice(1).join(' - ').trim() || 'Trening siłowy').slice(0, 80);
      currentDay = {
        id: makeSafeId('day'),
        name,
        focus,
        exercises: [],
      };
      days.push(currentDay);
      continue;
    }

    if (!currentDay) {
      currentDay = {
        id: makeSafeId('day'),
        name: 'Dzień 1',
        focus: 'Własny trening',
        exercises: [],
      };
      days.push(currentDay);
    }

    const setsRepsMatch = cleaned.match(/(\d{1,2})\s*[x×]\s*(\d{1,3}(?:\s*-\s*\d{1,3})?)/i);
    const weightMatch = cleaned.match(/(\d+(?:[.,]\d+)?)\s*kg\b/i);
    const restMatch = cleaned.match(/(\d{2,3})\s*(?:s|sek|sec)\b/i);

    let exName = cleaned;
    if (setsRepsMatch) {
      exName = exName.replace(setsRepsMatch[0], ' ');
    }
    if (weightMatch) {
      exName = exName.replace(weightMatch[0], ' ');
    }
    if (restMatch) {
      exName = exName.replace(restMatch[0], ' ');
    }
    exName = exName
      .replace(/[,|@]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/[-–—:]\s*$/, '')
      .trim()
      .slice(0, 100);

    if (!exName) continue;

    currentDay.exercises.push({
      id: makeSafeId('ex'),
      name: exName,
      muscleGroup: classifyExerciseByName(exName).primary,
      sets: setsRepsMatch ? Math.max(1, Math.min(20, parseInt(setsRepsMatch[1], 10))) : 3,
      reps: setsRepsMatch ? setsRepsMatch[2].replace(/\s+/g, '') : '8-12',
      weightKg: weightMatch ? Math.max(0, Math.min(500, parseFloat(weightMatch[1].replace(',', '.')))) : 0,
      restSec: restMatch ? Math.max(15, Math.min(600, parseInt(restMatch[1], 10))) : 90,
    });
  }

  return days.filter((d) => d.exercises.length > 0).slice(0, 14);
}

export function calculateDayVolume(day: WorkoutDay): { totalSets: number; estimatedTonnageKg: number } {
  let totalSets = 0;
  let estimatedTonnageKg = 0;

  for (const ex of day.exercises) {
    const sets = Math.max(0, Number(ex.sets) || 0);
    totalSets += sets;
    const repsMatch = String(ex.reps).match(/\d+/);
    const avgReps = repsMatch ? parseInt(repsMatch[0], 10) : 0;
    const weight = Math.max(0, Number(ex.weightKg) || 0);
    estimatedTonnageKg += sets * avgReps * weight;
  }

  return {
    totalSets,
    estimatedTonnageKg: Math.round(estimatedTonnageKg),
  };
}
