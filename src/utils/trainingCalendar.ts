import type {
  AutoScheduleConfig,
  AutoScheduleMode,
  CalendarDayOverride,
  CalendarPlanTarget,
  DailyDayType,
  ExerciseStat,
  MuscleGroup,
  RotationFrequency,
  TrainingCalendarState,
  WorkoutAdaptation,
  WorkoutDay,
  WorkoutExercise,
  WorkoutPlan,
} from '../types/app';
import { MUSCLE_GROUP_EMOJIS } from '../types/app';
import { classifyExercise } from './exerciseClassifier';
import { normalizeDateKey, safeFiniteNumber } from './firestoreSanitize';
import { getTodayDateKey } from './nutrition';
import { makeSafeId } from './workout';
import { shiftCalendarDateKey } from './weightProgress';

export const CALENDAR_STORE_DOC_ID = 'pf_calendar_state';

export const POLISH_MONTH_NAMES: readonly string[] = [
  'Styczeń',
  'Luty',
  'Marzec',
  'Kwiecień',
  'Maj',
  'Czerwiec',
  'Lipiec',
  'Sierpień',
  'Wrzesień',
  'Październik',
  'Listopad',
  'Grudzień',
] as const;

export const POLISH_WEEKDAY_SHORT: readonly string[] = [
  'Pn',
  'Wt',
  'Śr',
  'Cz',
  'Pt',
  'Sb',
  'Nd',
] as const;

export const POLISH_WEEKDAY_FULL: readonly string[] = [
  'Poniedziałek',
  'Wtorek',
  'Środa',
  'Czwartek',
  'Piątek',
  'Sobota',
  'Niedziela',
] as const;

export const ROTATION_FREQUENCY_LABELS: Record<RotationFrequency, string> = {
  every_2_days: 'Co 2 dni',
  '3x_week': '3× w tygodniu (Pn / Śr / Pt)',
  '4x_week': '4× w tygodniu (Pn / Wt / Cz / Pt)',
  '5x_week': '5× w tygodniu (Pn–Pt)',
};

const VALID_SCHEDULE_MODES = new Set<AutoScheduleMode>([
  'off',
  'fixed_weekdays',
  'smart_rotation',
]);

const VALID_ROTATION_FREQUENCIES = new Set<RotationFrequency>([
  'every_2_days',
  '3x_week',
  '4x_week',
  '5x_week',
]);

export function createDefaultTrainingCalendarState(todayKey?: string): TrainingCalendarState {
  const safeToday = normalizeDateKey(todayKey, getTodayDateKey());
  return {
    autoSchedule: {
      mode: 'off',
      fixedWeekdays: {},
      rotationSequence: [],
      rotationFrequency: '3x_week',
      startDateKey: safeToday,
    },
    overrides: {},
  };
}

function sanitizePlanTarget(raw: unknown): CalendarPlanTarget | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<CalendarPlanTarget>;
  const planId = String(obj.planId || '').trim().slice(0, 128);
  if (!planId) return null;
  const dayIndex = safeFiniteNumber(obj.dayIndex, 0, 0, 13, 0);
  const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 80) : '';
  return label ? { planId, dayIndex, label } : { planId, dayIndex };
}

export function sanitizeTrainingCalendarState(
  raw: unknown,
  fallbackDateKey?: string
): TrainingCalendarState {
  const safeFallback = normalizeDateKey(fallbackDateKey, getTodayDateKey());
  const defaults = createDefaultTrainingCalendarState(safeFallback);
  if (!raw || typeof raw !== 'object') return defaults;

  const obj = raw as Partial<TrainingCalendarState>;
  const rawAuto =
    obj.autoSchedule && typeof obj.autoSchedule === 'object'
      ? (obj.autoSchedule as Partial<AutoScheduleConfig>)
      : {};

  const mode: AutoScheduleMode =
    rawAuto.mode && VALID_SCHEDULE_MODES.has(rawAuto.mode) ? rawAuto.mode : 'off';
  const rotationFrequency: RotationFrequency =
    rawAuto.rotationFrequency && VALID_ROTATION_FREQUENCIES.has(rawAuto.rotationFrequency)
      ? rawAuto.rotationFrequency
      : '3x_week';

  const fixedWeekdays: Record<string, CalendarPlanTarget> = {};
  if (rawAuto.fixedWeekdays && typeof rawAuto.fixedWeekdays === 'object') {
    for (const key of ['1', '2', '3', '4', '5', '6', '7']) {
      const target = sanitizePlanTarget((rawAuto.fixedWeekdays as Record<string, unknown>)[key]);
      if (target) fixedWeekdays[key] = target;
    }
  }

  const rotationSequence: CalendarPlanTarget[] = Array.isArray(rawAuto.rotationSequence)
    ? rawAuto.rotationSequence
        .slice(0, 14)
        .map((item) => sanitizePlanTarget(item))
        .filter((item): item is CalendarPlanTarget => item !== null)
    : [];

  const overrides: Record<string, CalendarDayOverride> = {};
  if (obj.overrides && typeof obj.overrides === 'object') {
    const entries = Object.entries(obj.overrides as Record<string, unknown>)
      .filter(([key]) => /^\d{4}-\d{2}-\d{2}$/.test(key))
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 180);

    for (const [dateKey, val] of entries) {
      if (!val || typeof val !== 'object') continue;
      const item = val as Partial<CalendarDayOverride>;
      const kind: 'plan' | 'rest' = item.kind === 'rest' ? 'rest' : 'plan';
      const note = typeof item.note === 'string' ? item.note.trim().slice(0, 160) : '';
      if (kind === 'rest') {
        overrides[dateKey] = {
          dateKey,
          kind: 'rest',
          ...(note ? { note } : {}),
        };
      } else {
        const planId = String(item.planId || '').trim().slice(0, 128);
        if (!planId) continue;
        overrides[dateKey] = {
          dateKey,
          kind: 'plan',
          planId,
          dayIndex: safeFiniteNumber(item.dayIndex, 0, 0, 13, 0),
          ...(note ? { note } : {}),
        };
      }
    }
  }

  return {
    autoSchedule: {
      mode,
      fixedWeekdays,
      rotationSequence,
      rotationFrequency,
      startDateKey: normalizeDateKey(rawAuto.startDateKey, safeFallback),
    },
    overrides,
  };
}

/**
 * Returns ISO weekday 1 (Monday) .. 7 (Sunday) for a YYYY-MM-DD local date key.
 */
export function getIsoWeekday(dateKey: string): number {
  const parts = dateKey.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 1;
  const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  const jsDay = d.getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay;
}

export function diffDateKeys(fromKey: string, toKey: string): number {
  const p1 = fromKey.split('-').map((n) => parseInt(n, 10));
  const p2 = toKey.split('-').map((n) => parseInt(n, 10));
  if (p1.length !== 3 || p2.length !== 3 || [...p1, ...p2].some((n) => !Number.isFinite(n))) {
    return 0;
  }
  const a = Date.UTC(p1[0], p1[1] - 1, p1[2]);
  const b = Date.UTC(p2[0], p2[1] - 1, p2[2]);
  return Math.round((b - a) / 86_400_000);
}

export function formatPolishFullDate(dateKey: string): string {
  const parts = dateKey.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  try {
    return new Intl.DateTimeFormat('pl-PL', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(d);
  } catch {
    return dateKey;
  }
}

export interface CalendarGridCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  weekdayIso: number; // 1..7 (Pn..Nd)
}

/**
 * Builds Monday-first calendar cells for a given year & 0-based monthIndex.
 */
export function buildMonthCalendarCells(year: number, monthIndex: number): CalendarGridCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const firstJsDay = firstOfMonth.getDay();
  const leadingOffset = firstJsDay === 0 ? 6 : firstJsDay - 1; // Monday = 0

  const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0, 0).getDate();
  const totalSlots = leadingOffset + daysInMonth <= 35 ? 35 : 42;

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const dt = new Date(year, monthIndex, 1 - leadingOffset + i, 12, 0, 0, 0);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const dayNum = dt.getDate();
    const dateKey = `${y}-${m}-${String(dayNum).padStart(2, '0')}`;
    const jsDay = dt.getDay();
    cells.push({
      dateKey,
      dayNumber: dayNum,
      inCurrentMonth: dt.getMonth() === monthIndex,
      weekdayIso: jsDay === 0 ? 7 : jsDay,
    });
  }
  return cells;
}

export interface PastWorkoutExerciseSummary {
  exerciseKey: string;
  exerciseName: string;
  muscleGroup: MuscleGroup;
  emoji: string;
  setsCount: number;
  sets: Array<{ weightKg: number; reps: number; isPr: boolean }>;
  topWeightKg: number;
  topReps: number;
  hadPr: boolean;
}

export interface PastWorkoutDaySummary {
  dateKey: string;
  completed: boolean;
  variantName: string;
  totalSets: number;
  totalVolumeKg: number;
  prCount: number;
  exercises: PastWorkoutExerciseSummary[];
}

/**
 * Aggregates logged workout sets, PRs, and completion flags for a specific YYYY-MM-DD date.
 */
export function resolvePastWorkoutSummary(
  dateKey: string,
  exerciseStats: Record<string, ExerciseStat>,
  dailyDayTypesByDate: Record<string, DailyDayType>,
  adaptations: Record<string, WorkoutAdaptation>
): PastWorkoutDaySummary | null {
  const dayTypeEntry = dailyDayTypesByDate[dateKey];
  const adaptEntry = adaptations[dateKey];
  const exercises: PastWorkoutExerciseSummary[] = [];

  for (const stat of Object.values(exerciseStats || {})) {
    if (!stat || !Array.isArray(stat.recentSets)) continue;
    const daySets = stat.recentSets
      .filter((s) => s && s.dateKey === dateKey)
      .sort((a, b) => (a.loggedAtMs || 0) - (b.loggedAtMs || 0));
    if (daySets.length === 0) continue;

    const classified = classifyExercise(stat.exerciseName);
    let topWeightKg = 0;
    let topReps = 0;
    let hadPr = false;

    const mappedSets = daySets.map((s) => {
      const w = Number.isFinite(s.weightKg) ? s.weightKg : 0;
      const r = Number.isFinite(s.reps) ? s.reps : 1;
      const isPr =
        stat.prDateKey === dateKey &&
        w === stat.prWeightKg &&
        r === stat.prReps;
      if (isPr) hadPr = true;
      if (w > topWeightKg || (w === topWeightKg && r > topReps)) {
        topWeightKg = w;
        topReps = r;
      }
      return { weightKg: w, reps: r, isPr };
    });

    exercises.push({
      exerciseKey: stat.exerciseKey,
      exerciseName: stat.exerciseName,
      muscleGroup: classified.primary,
      emoji: classified.emoji,
      setsCount: mappedSets.length,
      sets: mappedSets,
      topWeightKg,
      topReps,
      hadPr,
    });
  }

  const completed =
    Boolean(dayTypeEntry?.workoutCompleted) ||
    adaptEntry?.status === 'completed' ||
    exercises.length > 0;

  if (!completed) return null;

  const totalSets = exercises.reduce((sum, ex) => sum + ex.setsCount, 0);
  const totalVolumeKg = Math.round(
    exercises.reduce(
      (sum, ex) =>
        sum + ex.sets.reduce((sAcc, s) => sAcc + Math.max(0, s.weightKg) * Math.max(1, s.reps), 0),
      0
    )
  );
  const prCount = exercises.filter((ex) => ex.hadPr).length;
  const variantName =
    dayTypeEntry?.completedVariantName ||
    adaptEntry?.baseDayName ||
    (exercises.length > 0 ? 'Ukończony trening' : 'Trening');

  return {
    dateKey,
    completed: true,
    variantName,
    totalSets,
    totalVolumeKg,
    prCount,
    exercises,
  };
}

/**
 * Collects unique YYYY-MM-DD dates with completed workouts.
 */
export function collectCompletedWorkoutDateKeys(
  exerciseStats: Record<string, ExerciseStat>,
  dailyDayTypesByDate: Record<string, DailyDayType>,
  adaptations: Record<string, WorkoutAdaptation>
): Set<string> {
  const keys = new Set<string>();
  for (const entry of Object.values(dailyDayTypesByDate || {})) {
    if (entry?.workoutCompleted && /^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey)) {
      keys.add(entry.dateKey);
    }
  }
  for (const adapt of Object.values(adaptations || {})) {
    if (adapt?.status === 'completed' && /^\d{4}-\d{2}-\d{2}$/.test(adapt.dateKey)) {
      keys.add(adapt.dateKey);
    }
  }
  for (const stat of Object.values(exerciseStats || {})) {
    for (const s of stat?.recentSets || []) {
      if (s?.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(s.dateKey)) {
        keys.add(s.dateKey);
      }
    }
  }
  return keys;
}

export function extractDayMuscleEmojis(day: WorkoutDay | null | undefined, maxCount = 3): string[] {
  if (!day || !Array.isArray(day.exercises)) return [];
  const seen = new Set<string>();
  for (const ex of day.exercises) {
    const group = classifyExercise(ex.name, ex.muscleGroup).primary;
    seen.add(MUSCLE_GROUP_EMOJIS[group]);
    if (seen.size >= maxCount) break;
  }
  return Array.from(seen);
}

function isRotationSlotDate(
  dateKey: string,
  frequency: RotationFrequency,
  anchorDateKey: string
): boolean {
  const weekday = getIsoWeekday(dateKey);
  if (frequency === '3x_week') return weekday === 1 || weekday === 3 || weekday === 5;
  if (frequency === '4x_week') return weekday === 1 || weekday === 2 || weekday === 4 || weekday === 5;
  if (frequency === '5x_week') return weekday >= 1 && weekday <= 5;
  // every_2_days
  const delta = diffDateKeys(anchorDateKey, dateKey);
  return delta >= 0 && delta % 2 === 0;
}

export interface ResolvedCalendarSchedule {
  dateKey: string;
  kind: 'plan' | 'rest' | 'none';
  source: 'manual' | 'auto_fixed' | 'auto_rotation' | 'none';
  planId?: string;
  planName?: string;
  dayIndex?: number;
  dayName?: string;
  day?: WorkoutDay;
  muscleEmojis: string[];
  note?: string;
}

function resolveTargetDetails(
  target: CalendarPlanTarget | undefined | null,
  plans: WorkoutPlan[]
): {
  plan: WorkoutPlan;
  day: WorkoutDay;
  dayIndex: number;
  muscleEmojis: string[];
} | null {
  if (!target || plans.length === 0) return null;
  const plan = plans.find((p) => p.id === target.planId);
  if (!plan || plan.days.length === 0) return null;
  const safeDayIdx = Math.max(0, Math.min(plan.days.length - 1, target.dayIndex || 0));
  const day = plan.days[safeDayIdx] || plan.days[0];
  return {
    plan,
    day,
    dayIndex: safeDayIdx,
    muscleEmojis: extractDayMuscleEmojis(day, 3),
  };
}

/**
 * Resolves what is scheduled on `dateKey` combining:
 * 1. Manual per-day overrides (plan assignment, rest day, note)
 * 2. Auto-Scheduler Mode A (Stałe dni tygodnia)
 * 3. Auto-Scheduler Mode B (Inteligentna rotacja — automatically shifts remaining workouts forward if any prior session was skipped or marked as rest!)
 */
export function resolveScheduledDay(params: {
  dateKey: string;
  todayKey: string;
  calendarState: TrainingCalendarState;
  plans: WorkoutPlan[];
  completedDateKeys: Set<string>;
}): ResolvedCalendarSchedule {
  const { dateKey, todayKey, calendarState, plans, completedDateKeys } = params;
  const override = calendarState.overrides[dateKey];

  // 1. Manual override always takes precedence
  if (override) {
    if (override.kind === 'rest') {
      return {
        dateKey,
        kind: 'rest',
        source: 'manual',
        muscleEmojis: [],
        note: override.note,
      };
    }
    const resolved = resolveTargetDetails(
      { planId: override.planId || '', dayIndex: override.dayIndex ?? 0 },
      plans
    );
    if (resolved) {
      return {
        dateKey,
        kind: 'plan',
        source: 'manual',
        planId: resolved.plan.id,
        planName: resolved.plan.name,
        dayIndex: resolved.dayIndex,
        dayName: resolved.day.name,
        day: resolved.day,
        muscleEmojis: resolved.muscleEmojis,
        note: override.note,
      };
    }
  }

  const auto = calendarState.autoSchedule;
  if (!auto || auto.mode === 'off') {
    return {
      dateKey,
      kind: 'none',
      source: 'none',
      muscleEmojis: [],
    };
  }

  // 2. Mode A — Stałe dni tygodnia (applies to today and future dates)
  if (auto.mode === 'fixed_weekdays') {
    const hasAnyConfigured = Object.keys(auto.fixedWeekdays || {}).length > 0;
    if (!hasAnyConfigured) {
      return { dateKey, kind: 'none', source: 'none', muscleEmojis: [] };
    }
    if (dateKey < todayKey) {
      return { dateKey, kind: 'none', source: 'none', muscleEmojis: [] };
    }
    const weekday = String(getIsoWeekday(dateKey));
    const target = auto.fixedWeekdays[weekday];
    const resolved = resolveTargetDetails(target, plans);
    if (resolved) {
      return {
        dateKey,
        kind: 'plan',
        source: 'auto_fixed',
        planId: resolved.plan.id,
        planName: resolved.plan.name,
        dayIndex: resolved.dayIndex,
        dayName: resolved.day.name,
        day: resolved.day,
        muscleEmojis: resolved.muscleEmojis,
      };
    }
    return {
      dateKey,
      kind: 'rest',
      source: 'auto_fixed',
      muscleEmojis: [],
    };
  }

  // 3. Mode B — Inteligentna rotacja (smart sequence shifting on skip/rest)
  if (auto.mode === 'smart_rotation') {
    const validSeq = (auto.rotationSequence || [])
      .map((target) => resolveTargetDetails(target, plans))
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (validSeq.length === 0 || dateKey < todayKey) {
      return { dateKey, kind: 'none', source: 'none', muscleEmojis: [] };
    }

    const anchor = normalizeDateKey(auto.startDateKey, todayKey);

    // Count completed workouts since anchor strictly before todayKey so skipped past days DO NOT advance the sequence!
    let completedBeforeToday = 0;
    for (const key of completedDateKeys) {
      if (key >= anchor && key < todayKey) {
        completedBeforeToday += 1;
      }
    }

    // For every_2_days, align next anchor to todayKey if the last completed workout shifted the rhythm
    let rotationAnchor = anchor;
    if (auto.rotationFrequency === 'every_2_days') {
      const completedBeforeSorted = Array.from(completedDateKeys)
        .filter((k) => k >= anchor && k < todayKey)
        .sort();
      const lastCompleted = completedBeforeSorted[completedBeforeSorted.length - 1];
      if (lastCompleted) {
        const nextDue = shiftCalendarDateKey(lastCompleted, 2);
        rotationAnchor = nextDue < todayKey ? todayKey : nextDue;
      } else if (anchor < todayKey) {
        // Skipped start day -> shift forward to today!
        rotationAnchor = todayKey;
      }
    }

    const totalForwardDays = Math.min(180, Math.max(0, diffDateKeys(todayKey, dateKey)));
    let seqCursor = completedBeforeToday % validSeq.length;

    for (let offset = 0; offset <= totalForwardDays; offset++) {
      const cursorKey = shiftCalendarDateKey(todayKey, offset);
      const cursorOverride = calendarState.overrides[cursorKey];

      if (cursorOverride) {
        // Manual rest day shifts remaining rotation workouts forward without consuming sequence
        // Manual plan day consumes 1 sequence step only if it matches or replaces a training slot
        if (cursorKey === dateKey) {
          break;
        }
        if (cursorOverride.kind === 'plan') {
          seqCursor = (seqCursor + 1) % validSeq.length;
        }
        continue;
      }

      const isSlot = isRotationSlotDate(cursorKey, auto.rotationFrequency, rotationAnchor);
      if (cursorKey === dateKey) {
        if (!isSlot) {
          return {
            dateKey,
            kind: 'rest',
            source: 'auto_rotation',
            muscleEmojis: [],
          };
        }
        const chosen = validSeq[seqCursor];
        return {
          dateKey,
          kind: 'plan',
          source: 'auto_rotation',
          planId: chosen.plan.id,
          planName: chosen.plan.name,
          dayIndex: chosen.dayIndex,
          dayName: chosen.day.name,
          day: chosen.day,
          muscleEmojis: chosen.muscleEmojis,
        };
      }

      if (isSlot) {
        seqCursor = (seqCursor + 1) % validSeq.length;
      }
    }
  }

  return {
    dateKey,
    kind: 'none',
    source: 'none',
    muscleEmojis: [],
  };
}

/**
 * Converts a past workout day summary into a ready-to-run WorkoutDay for "Powtórz ten trening dziś".
 */
export function buildRepeatWorkoutDayFromSummary(summary: PastWorkoutDaySummary): WorkoutDay {
  const exercises: WorkoutExercise[] = summary.exercises.map((ex, idx) => ({
    id: makeSafeId(`rep_${idx}`),
    name: ex.exerciseName,
    muscleGroup: ex.muscleGroup,
    sets: Math.max(1, Math.min(20, ex.setsCount || 3)),
    reps: String(Math.max(1, ex.topReps || 8)),
    weightKg: Math.max(0, Math.min(500, ex.topWeightKg || 0)),
    restSec: 90,
  }));

  return {
    id: makeSafeId('repeat_day'),
    name: summary.variantName || 'Powtórzony trening',
    focus: `Powtórka z ${summary.dateKey}`,
    exercises,
  };
}
