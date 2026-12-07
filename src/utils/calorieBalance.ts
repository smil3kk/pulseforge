import type { DailyCalorieAdjustment, SurplusSpreadDays } from '../types/app';

export const SURPLUS_SPREAD_THRESHOLD_KCAL = 150;
export const SURPLUS_SPREAD_DAY_OPTIONS: readonly SurplusSpreadDays[] = [2, 3, 5] as const;
export const MIN_SAFE_DAILY_CALORIES = 800;
export const MAX_ABS_CALORIE_ADJUSTMENT = 2000;

export interface PlannedDailyCalorieAdjustment {
  dateKey: string;
  deltaKcal: number;
  sourceDateKey: string;
  sourceSurplusKcal: number;
  spreadDays: SurplusSpreadDays;
}

/**
 * Shifts a YYYY-MM-DD local date string by N days safely without timezone drift.
 */
export function addDaysToDateKey(dateKey: string, offsetDays: number): string {
  const parts = dateKey.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateKey;
  }
  const [year, month, day] = parts;
  const date = new Date(year, month - 1, day + offsetDays, 12, 0, 0, 0);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function clampCalorieDelta(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(
    -MAX_ABS_CALORIE_ADJUSTMENT,
    Math.min(MAX_ABS_CALORIE_ADJUSTMENT, Math.round(value))
  );
}

/**
 * Returns today's surplus in kcal (> 0 only when eaten exceeds goal).
 */
export function calculateCalorieSurplus(eatenKcal: number, goalKcal: number): number {
  const eaten = Number.isFinite(eatenKcal) ? Math.round(eatenKcal) : 0;
  const goal = Number.isFinite(goalKcal) ? Math.round(goalKcal) : 0;
  return Math.max(0, eaten - goal);
}

/**
 * True whenever today's logged calories exceed the daily target by strictly more than 150 kcal.
 */
export function shouldOfferSurplusSpread(eatenKcal: number, goalKcal: number): boolean {
  return calculateCalorieSurplus(eatenKcal, goalKcal) > SURPLUS_SPREAD_THRESHOLD_KCAL;
}

/**
 * Splits a positive surplus evenly across the next N days (tomorrow .. +N days)
 * as negative daily calorie adjustments summing exactly to -surplusKcal (within safety clamp).
 * Example: +600 kcal over 3 days -> [-200, -200, -200].
 */
export function buildSurplusSpreadPlan(
  sourceDateKey: string,
  surplusKcal: number,
  spreadDays: SurplusSpreadDays
): PlannedDailyCalorieAdjustment[] {
  const safeSurplus = Math.max(0, Math.min(10000, Math.round(Number(surplusKcal) || 0)));
  if (safeSurplus <= 0) return [];

  const basePerDay = Math.floor(safeSurplus / spreadDays);
  const remainder = safeSurplus - basePerDay * spreadDays;

  const plan: PlannedDailyCalorieAdjustment[] = [];
  for (let i = 1; i <= spreadDays; i++) {
    const extra = i <= remainder ? 1 : 0;
    const rawDelta = -(basePerDay + extra);
    plan.push({
      dateKey: addDaysToDateKey(sourceDateKey, i),
      deltaKcal: clampCalorieDelta(rawDelta),
      sourceDateKey,
      sourceSurplusKcal: safeSurplus,
      spreadDays,
    });
  }
  return plan;
}

/**
 * Normalizes a raw Firestore document into a valid DailyCalorieAdjustment.
 */
export function normalizeDailyCalorieAdjustment(
  raw: Partial<DailyCalorieAdjustment> | null | undefined,
  uid: string,
  dateKey: string
): DailyCalorieAdjustment | null {
  if (!raw || typeof raw !== 'object') return null;
  const deltaKcal = clampCalorieDelta(Number(raw.deltaKcal ?? 0));
  if (deltaKcal === 0) return null;

  const rawSpread = Number(raw.spreadDays);
  const spreadDays: SurplusSpreadDays =
    rawSpread === 2 || rawSpread === 3 || rawSpread === 5 ? rawSpread : 3;

  return {
    userId: String(raw.userId || uid),
    dateKey: String(raw.dateKey || dateKey),
    deltaKcal,
    sourceDateKey:
      typeof raw.sourceDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.sourceDateKey)
        ? raw.sourceDateKey
        : dateKey,
    sourceSurplusKcal: Math.max(
      0,
      Math.min(10000, Math.round(Number(raw.sourceSurplusKcal ?? Math.abs(deltaKcal)) || 0))
    ),
    spreadDays,
  };
}

/**
 * Formats a short Polish date label like "7 gru (pon.)" from YYYY-MM-DD.
 */
export function formatShortPolishDate(dateKey: string): string {
  const parts = dateKey.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateKey;
  }
  const date = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  try {
    return new Intl.DateTimeFormat('pl-PL', {
      day: 'numeric',
      month: 'short',
      weekday: 'short',
    }).format(date);
  } catch {
    return dateKey;
  }
}

/**
 * Formats signed kcal adjustment for Polish UI badges, e.g. "-200 kcal" or "+150 kcal".
 */
export function formatSignedKcal(deltaKcal: number): string {
  const rounded = Math.round(deltaKcal);
  if (rounded > 0) return `+${rounded} kcal`;
  return `${rounded} kcal`;
}

/**
 * Returns active upcoming adjustments (strictly after todayKey), sorted ascending by dateKey.
 */
export function getUpcomingCalorieAdjustments(
  byDate: Record<string, DailyCalorieAdjustment>,
  todayKey: string
): DailyCalorieAdjustment[] {
  return Object.values(byDate)
    .filter((item) => item && item.deltaKcal !== 0 && item.dateKey > todayKey)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

/**
 * Returns Polish pluralized days count, e.g. "1 dzień", "2 dni", "3 dni", "5 dni".
 */
export function formatDaysCountPolish(days: number): string {
  return days === 1 ? '1 dzień' : `${days} dni`;
}
