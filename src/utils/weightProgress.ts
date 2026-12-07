import type { ExerciseStat, WeightLog } from '../types/app';

export const MIN_WEIGHT_KG = 30;
export const MAX_WEIGHT_KG = 300;

export function clampWeightKg(value: number): number {
  if (!Number.isFinite(value)) return 75;
  const clamped = Math.max(MIN_WEIGHT_KG, Math.min(MAX_WEIGHT_KG, value));
  return Math.round(clamped * 10) / 10;
}

export function shiftCalendarDateKey(dateKey: string, deltaDays: number): string {
  const parts = dateKey.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateKey;
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatShortPolishDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}.${parts[1]}`;
}

export interface RollingWeightStats {
  current7DayAvg: number | null;
  current7DayCount: number;
  previous7DayAvg: number | null;
  previous7DayCount: number;
  deltaKg: number | null;
  latestEntry: WeightLog | null;
}

/**
 * Calculates the 7-day rolling average (referenceDateKey - 6 days .. referenceDateKey)
 * and compares it with the previous 7-day window (referenceDateKey - 13 days .. referenceDateKey - 7 days).
 */
export function calculateRollingWeightStats(
  logs: WeightLog[],
  referenceDateKey: string
): RollingWeightStats {
  const sortedDesc = [...logs].sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  const latestEntry = sortedDesc[0] ?? null;

  const currentStart = shiftCalendarDateKey(referenceDateKey, -6);
  const prevStart = shiftCalendarDateKey(referenceDateKey, -13);
  const prevEnd = shiftCalendarDateKey(referenceDateKey, -7);

  const currentWindow = logs.filter(
    (entry) => entry.dateKey >= currentStart && entry.dateKey <= referenceDateKey
  );
  const previousWindow = logs.filter(
    (entry) => entry.dateKey >= prevStart && entry.dateKey <= prevEnd
  );

  const current7DayAvg =
    currentWindow.length > 0
      ? Math.round(
          (currentWindow.reduce((sum, item) => sum + item.weightKg, 0) / currentWindow.length) * 10
        ) / 10
      : null;

  const previous7DayAvg =
    previousWindow.length > 0
      ? Math.round(
          (previousWindow.reduce((sum, item) => sum + item.weightKg, 0) / previousWindow.length) * 10
        ) / 10
      : null;

  const deltaKg =
    current7DayAvg !== null && previous7DayAvg !== null
      ? Math.round((current7DayAvg - previous7DayAvg) * 10) / 10
      : null;

  return {
    current7DayAvg,
    current7DayCount: currentWindow.length,
    previous7DayAvg,
    previous7DayCount: previousWindow.length,
    deltaKg,
    latestEntry,
  };
}

export function formatWeightDeltaPolish(deltaKg: number | null): string {
  if (deltaKg === null || !Number.isFinite(deltaKg)) return 'Brak danych';
  const rounded = Math.round(deltaKg * 10) / 10;
  if (rounded > 0) return `+${rounded.toFixed(1)} kg`;
  if (rounded < 0) return `${rounded.toFixed(1)} kg`;
  return '0.0 kg';
}

export interface WeightChartPoint {
  dateKey: string;
  label: string;
  weightKg: number;
  rollingAvg7d: number;
}

/**
 * Returns chronologically sorted weight measurements within the last 30 calendar days
 * along with the 7-day rolling average at each plotted date.
 */
export function build30DayWeightSeries(
  logs: WeightLog[],
  referenceDateKey: string
): WeightChartPoint[] {
  const windowStart = shiftCalendarDateKey(referenceDateKey, -29);
  const byDate = new Map<string, WeightLog>();
  for (const log of logs) {
    if (log.dateKey <= referenceDateKey) {
      byDate.set(log.dateKey, log);
    }
  }

  const allSortedAsc = Array.from(byDate.values()).sort((a, b) =>
    a.dateKey.localeCompare(b.dateKey)
  );
  const in30Days = allSortedAsc.filter((item) => item.dateKey >= windowStart);

  return in30Days.map((item) => {
    const subStart = shiftCalendarDateKey(item.dateKey, -6);
    const windowItems = allSortedAsc.filter(
      (candidate) => candidate.dateKey >= subStart && candidate.dateKey <= item.dateKey
    );
    const avg =
      windowItems.length > 0
        ? Math.round(
            (windowItems.reduce((sum, w) => sum + w.weightKg, 0) / windowItems.length) * 10
          ) / 10
        : item.weightKg;

    return {
      dateKey: item.dateKey,
      label: formatShortPolishDate(item.dateKey),
      weightKg: item.weightKg,
      rollingAvg7d: avg,
    };
  });
}

export interface ExercisePrChartPoint {
  dateKey: string;
  label: string;
  prWeightKg: number;
  sessionMaxWeightKg: number;
  reps: number;
  isNewPr: boolean;
}

export interface ExerciseHistoryOption {
  exerciseKey: string;
  exerciseName: string;
  prWeightKg: number;
  prReps: number;
  prDateKey: string;
  pointsCount: number;
}

/**
 * Builds the chronological PR weight progression series for a given exercise
 * from its logged workout history (`recentSets` + recorded PR).
 */
export function buildExercisePrProgressionSeries(
  stat: ExerciseStat | null | undefined
): ExercisePrChartPoint[] {
  if (!stat) return [];

  const dailyBest = new Map<string, { weightKg: number; reps: number }>();

  const consider = (dateKey: string, weightKg: number, reps: number) => {
    if (!dateKey || !Number.isFinite(weightKg) || weightKg < 0) return;
    const prev = dailyBest.get(dateKey);
    if (!prev || weightKg > prev.weightKg || (weightKg === prev.weightKg && reps > prev.reps)) {
      dailyBest.set(dateKey, {
        weightKg: Math.round(weightKg * 10) / 10,
        reps: Math.max(1, Math.round(reps || 1)),
      });
    }
  };

  for (const s of stat.recentSets || []) {
    consider(s.dateKey, s.weightKg, s.reps);
  }
  if (stat.prDateKey && Number.isFinite(stat.prWeightKg)) {
    consider(stat.prDateKey, stat.prWeightKg, stat.prReps);
  }
  if (stat.lastDateKey && Number.isFinite(stat.lastWeightKg)) {
    consider(stat.lastDateKey, stat.lastWeightKg, stat.lastReps);
  }

  const datesAsc = Array.from(dailyBest.keys()).sort((a, b) => a.localeCompare(b));
  let runningPr = -1;

  return datesAsc.map((dateKey) => {
    const entry = dailyBest.get(dateKey)!;
    const isNewPr = runningPr < 0 || entry.weightKg > runningPr;
    if (entry.weightKg > runningPr) {
      runningPr = entry.weightKg;
    }
    return {
      dateKey,
      label: formatShortPolishDate(dateKey),
      prWeightKg: Math.max(0, runningPr),
      sessionMaxWeightKg: entry.weightKg,
      reps: entry.reps,
      isNewPr,
    };
  });
}

export function getExerciseHistoryOptions(
  exerciseStats: Record<string, ExerciseStat>
): ExerciseHistoryOption[] {
  return Object.values(exerciseStats)
    .map((stat) => {
      const series = buildExercisePrProgressionSeries(stat);
      return {
        exerciseKey: stat.exerciseKey,
        exerciseName: stat.exerciseName,
        prWeightKg: stat.prWeightKg,
        prReps: stat.prReps,
        prDateKey: stat.prDateKey,
        pointsCount: series.length,
      };
    })
    .filter((item) => item.pointsCount > 0)
    .sort((a, b) => b.pointsCount - a.pointsCount || a.exerciseName.localeCompare(b.exerciseName, 'pl'));
}
