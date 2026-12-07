import type { CaffeineLogEntry, DailyHydration, MealEntry } from '../types/app';

export const DEFAULT_WATER_GOAL_ML = 3000;
export const MAX_WATER_ML = 15000;
export const MAX_CAFFEINE_LOGS_PER_DAY = 20;
export const LATE_CAFFEINE_CUTOFF_HOUR = 16;

export const WPC_SERVING_MACROS = {
  title: 'Białko WPC (1 miarka)',
  grams: 30,
  calories: 120,
  protein: 24,
  carbs: 2,
  fat: 2,
} as const;

export function createDefaultDailyHydration(userId: string, dateKey: string): DailyHydration {
  return {
    userId: String(userId || ''),
    dateKey: String(dateKey || ''),
    waterMl: 0,
    waterGoalMl: DEFAULT_WATER_GOAL_ML,
    caffeineLogs: [],
    creatineTaken: false,
    citrullineTaken: false,
    wpcTaken: false,
    wpcMealId: '',
  };
}

export function clampWaterMl(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_WATER_ML, Math.round(value)));
}

export function clampWaterGoalMl(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_WATER_GOAL_ML;
  return Math.max(500, Math.min(10000, Math.round(value)));
}

export function normalizeDailyHydration(
  raw: Partial<DailyHydration> | null | undefined,
  userId: string,
  dateKey: string
): DailyHydration {
  const base = createDefaultDailyHydration(userId, dateKey);
  if (!raw || typeof raw !== 'object') {
    return base;
  }

  const rawLogs = Array.isArray(raw.caffeineLogs) ? raw.caffeineLogs : [];
  const cleanLogs: CaffeineLogEntry[] = rawLogs
    .slice(-MAX_CAFFEINE_LOGS_PER_DAY)
    .map((entry, idx) => {
      const mg = Math.max(10, Math.min(1000, Math.round(Number(entry?.mg) || 100)));
      const loggedAtIso =
        typeof entry?.loggedAtIso === 'string' && entry.loggedAtIso.trim()
          ? entry.loggedAtIso.trim().slice(0, 40)
          : new Date().toISOString();
      const parsedDate = new Date(loggedAtIso);
      const fallbackHour = Number.isNaN(parsedDate.getTime()) ? 12 : parsedDate.getHours();
      const fallbackMinute = Number.isNaN(parsedDate.getTime()) ? 0 : parsedDate.getMinutes();

      const hour =
        typeof entry?.hour === 'number' && Number.isFinite(entry.hour)
          ? Math.max(0, Math.min(23, Math.floor(entry.hour)))
          : fallbackHour;
      const minute =
        typeof entry?.minute === 'number' && Number.isFinite(entry.minute)
          ? Math.max(0, Math.min(59, Math.floor(entry.minute)))
          : fallbackMinute;
      const timeLabel =
        typeof entry?.timeLabel === 'string' && /^\d{2}:\d{2}$/.test(entry.timeLabel)
          ? entry.timeLabel
          : formatTimeLabel(hour, minute);

      return {
        id:
          typeof entry?.id === 'string' && entry.id.trim()
            ? entry.id.trim().slice(0, 64)
            : `caf_${idx + 1}`,
        mg,
        loggedAtIso,
        timeLabel,
        hour,
        minute,
      };
    });

  return {
    userId: String(raw.userId || base.userId),
    dateKey: String(raw.dateKey || base.dateKey),
    waterMl: clampWaterMl(Number(raw.waterMl) || 0),
    waterGoalMl: clampWaterGoalMl(Number(raw.waterGoalMl) || DEFAULT_WATER_GOAL_ML),
    caffeineLogs: cleanLogs,
    creatineTaken: Boolean(raw.creatineTaken),
    citrullineTaken: Boolean(raw.citrullineTaken),
    wpcTaken: Boolean(raw.wpcTaken),
    wpcMealId: typeof raw.wpcMealId === 'string' ? raw.wpcMealId.slice(0, 128) : '',
  };
}

export function formatTimeLabel(hour: number, minute: number): string {
  const safeH = Math.max(0, Math.min(23, Math.floor(hour)));
  const safeM = Math.max(0, Math.min(59, Math.floor(minute)));
  return `${String(safeH).padStart(2, '0')}:${String(safeM).padStart(2, '0')}`;
}

export function createCaffeineLogEntry(mg: number, now: Date = new Date()): CaffeineLogEntry {
  const safeMg = Math.max(10, Math.min(1000, Math.round(Number(mg) || 100)));
  const hour = now.getHours();
  const minute = now.getMinutes();
  const timeLabel = formatTimeLabel(hour, minute);
  return {
    id: `caf_${now.getTime().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    mg: safeMg,
    loggedAtIso: now.toISOString(),
    timeLabel,
    hour,
    minute,
  };
}

export function calculateWaterProgress(waterMl: number, goalMl: number = DEFAULT_WATER_GOAL_ML) {
  const safeMl = clampWaterMl(waterMl);
  const safeGoal = clampWaterGoalMl(goalMl);
  const pct = Math.min(100, Math.round((safeMl / safeGoal) * 100));
  const remainingMl = Math.max(0, safeGoal - safeMl);
  return {
    waterMl: safeMl,
    goalMl: safeGoal,
    waterLiters: Math.round((safeMl / 1000) * 100) / 100,
    goalLiters: Math.round((safeGoal / 1000) * 10) / 10,
    pct,
    remainingMl,
  };
}

export function formatLitersPolish(ml: number): string {
  const liters = Math.max(0, ml) / 1000;
  const fixed = liters % 1 === 0 ? liters.toFixed(1) : Number(liters.toFixed(2)).toString();
  return fixed.replace('.', ',');
}

export function getTotalCaffeineMg(logs: CaffeineLogEntry[]): number {
  return logs.reduce((acc, item) => acc + (Number(item.mg) || 0), 0);
}

export function isLateCaffeineEntry(
  entry: Pick<CaffeineLogEntry, 'hour' | 'minute'>,
  cutoffHour: number = LATE_CAFFEINE_CUTOFF_HOUR
): boolean {
  return entry.hour >= cutoffHour;
}

export function getLateCaffeineSummary(
  logs: CaffeineLogEntry[],
  cutoffHour: number = LATE_CAFFEINE_CUTOFF_HOUR
) {
  const lateLogs = logs.filter((entry) => isLateCaffeineEntry(entry, cutoffHour));
  const totalLateMg = getTotalCaffeineMg(lateLogs);
  const latestEntry = lateLogs.length > 0 ? lateLogs[lateLogs.length - 1] : null;
  return {
    hasLateCaffeine: lateLogs.length > 0,
    lateLogs,
    totalLateMg,
    latestTimeLabel: latestEntry ? latestEntry.timeLabel : '',
  };
}

export function createWpcMealInput(
  dateKey: string
): Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'> {
  return {
    dateKey,
    mealType: 'przekaska',
    title: WPC_SERVING_MACROS.title,
    rawInput: 'Białko WPC (1 miarka) – automatyczny wpis z modułu Nawodnienie i Suple',
    source: 'manual',
    ingredients: [
      {
        id: 'wpc_serving_1',
        name: WPC_SERVING_MACROS.title,
        grams: WPC_SERVING_MACROS.grams,
        calories: WPC_SERVING_MACROS.calories,
        protein: WPC_SERVING_MACROS.protein,
        carbs: WPC_SERVING_MACROS.carbs,
        fat: WPC_SERVING_MACROS.fat,
      },
    ],
    totalCalories: WPC_SERVING_MACROS.calories,
    totalProtein: WPC_SERVING_MACROS.protein,
    totalCarbs: WPC_SERVING_MACROS.carbs,
    totalFat: WPC_SERVING_MACROS.fat,
    aiNotes: 'Zapisano automatycznie po oznaczeniu suplementu Białko WPC (1 miarka).',
  };
}
