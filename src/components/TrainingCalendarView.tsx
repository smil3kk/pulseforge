import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Play,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
} from 'lucide-react';
import type {
  AutoScheduleConfig,
  CalendarDayOverride,
  DailyDayType,
  ExerciseStat,
  TrainingCalendarState,
  WorkoutAdaptation,
  WorkoutDay,
  WorkoutPlan,
} from '../types/app';
import { formatWeightKg } from '../utils/exerciseStats';
import {
  buildMonthCalendarCells,
  buildRepeatWorkoutDayFromSummary,
  collectCompletedWorkoutDateKeys,
  formatPolishFullDate,
  POLISH_MONTH_NAMES,
  POLISH_WEEKDAY_SHORT,
  resolvePastWorkoutSummary,
  resolveScheduledDay,
  ROTATION_FREQUENCY_LABELS,
} from '../utils/trainingCalendar';
import { AutoSchedulerModal } from './AutoSchedulerModal';

interface TrainingCalendarViewProps {
  todayKey: string;
  plans: WorkoutPlan[];
  calendarState: TrainingCalendarState;
  exerciseStats: Record<string, ExerciseStat>;
  dailyDayTypesByDate: Record<string, DailyDayType>;
  adaptations: Record<string, WorkoutAdaptation>;
  onSaveAutoSchedule: (config: AutoScheduleConfig) => Promise<void>;
  onSetCalendarOverride: (dateKey: string, override: CalendarDayOverride | null) => Promise<void>;
  onStartScheduledWorkout: (planId: string, dayIndex: number) => Promise<void> | void;
  onRepeatPastWorkoutToday: (repeatDay: WorkoutDay) => void;
}

export const TrainingCalendarView: React.FC<TrainingCalendarViewProps> = ({
  todayKey,
  plans,
  calendarState,
  exerciseStats,
  dailyDayTypesByDate,
  adaptations,
  onSaveAutoSchedule,
  onSetCalendarOverride,
  onStartScheduledWorkout,
  onRepeatPastWorkoutToday,
}) => {
  const initialParts = todayKey.split('-').map((n) => parseInt(n, 10));
  const [viewYear, setViewYear] = useState(initialParts[0] || new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState((initialParts[1] || new Date().getMonth() + 1) - 1);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [schedulerOpen, setSchedulerOpen] = useState(false);

  // Selected-day editing state
  const [selectedPlanOptionKey, setSelectedPlanOptionKey] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [savingDay, setSavingDay] = useState(false);

  const planDayOptions = useMemo(() => {
    const out: Array<{ key: string; planId: string; dayIndex: number; label: string }> = [];
    for (const plan of plans) {
      plan.days.forEach((day, idx) => {
        const shortName = day.name.trim() || `Dzień ${idx + 1}`;
        out.push({
          key: `${plan.id}::${idx}`,
          planId: plan.id,
          dayIndex: idx,
          label: plans.length > 1 ? `${plan.name} · ${shortName}` : shortName,
        });
      });
    }
    return out;
  }, [plans]);

  const completedDateKeys = useMemo(
    () => collectCompletedWorkoutDateKeys(exerciseStats, dailyDayTypesByDate, adaptations),
    [exerciseStats, dailyDayTypesByDate, adaptations]
  );

  const cells = useMemo(
    () => buildMonthCalendarCells(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const cellDataByKey = useMemo(() => {
    const map: Record<
      string,
      {
        completed: boolean;
        schedule: ReturnType<typeof resolveScheduledDay>;
        hasNote: boolean;
      }
    > = {};
    for (const cell of cells) {
      const schedule = resolveScheduledDay({
        dateKey: cell.dateKey,
        todayKey,
        calendarState,
        plans,
        completedDateKeys,
      });
      map[cell.dateKey] = {
        completed: completedDateKeys.has(cell.dateKey),
        schedule,
        hasNote: Boolean(calendarState.overrides[cell.dateKey]?.note),
      };
    }
    return map;
  }, [cells, todayKey, calendarState, plans, completedDateKeys]);

  const handleSelectDay = (dateKey: string) => {
    setSelectedDateKey(dateKey);
    const existingOverride = calendarState.overrides[dateKey];
    setNoteDraft(existingOverride?.note || '');
    if (existingOverride?.kind === 'plan' && existingOverride.planId) {
      setSelectedPlanOptionKey(`${existingOverride.planId}::${existingOverride.dayIndex ?? 0}`);
    } else {
      const resolved = resolveScheduledDay({
        dateKey,
        todayKey,
        calendarState,
        plans,
        completedDateKeys,
      });
      if (resolved.kind === 'plan' && resolved.planId) {
        setSelectedPlanOptionKey(`${resolved.planId}::${resolved.dayIndex ?? 0}`);
      } else {
        setSelectedPlanOptionKey(planDayOptions[0]?.key || '');
      }
    }
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const parts = todayKey.split('-').map((n) => parseInt(n, 10));
    if (parts.length === 3) {
      setViewYear(parts[0]);
      setViewMonth(parts[1] - 1);
    }
    handleSelectDay(todayKey);
  };

  const selectedSchedule = useMemo(
    () =>
      resolveScheduledDay({
        dateKey: selectedDateKey,
        todayKey,
        calendarState,
        plans,
        completedDateKeys,
      }),
    [selectedDateKey, todayKey, calendarState, plans, completedDateKeys]
  );

  const selectedPastSummary = useMemo(
    () =>
      resolvePastWorkoutSummary(
        selectedDateKey,
        exerciseStats,
        dailyDayTypesByDate,
        adaptations
      ),
    [selectedDateKey, exerciseStats, dailyDayTypesByDate, adaptations]
  );

  const selectedOverride = calendarState.overrides[selectedDateKey];

  const handleAssignPlanToSelectedDay = async () => {
    const chosenKey = selectedPlanOptionKey || planDayOptions[0]?.key;
    if (!chosenKey) return;
    const [planId, idxStr] = chosenKey.split('::');
    if (!planId) return;
    setSavingDay(true);
    try {
      await onSetCalendarOverride(selectedDateKey, {
        dateKey: selectedDateKey,
        kind: 'plan',
        planId,
        dayIndex: Math.max(0, parseInt(idxStr || '0', 10) || 0),
        ...(noteDraft.trim() ? { note: noteDraft.trim().slice(0, 160) } : {}),
      });
    } finally {
      setSavingDay(false);
    }
  };

  const handleMarkRestDay = async () => {
    setSavingDay(true);
    try {
      await onSetCalendarOverride(selectedDateKey, {
        dateKey: selectedDateKey,
        kind: 'rest',
        ...(noteDraft.trim() ? { note: noteDraft.trim().slice(0, 160) } : {}),
      });
    } finally {
      setSavingDay(false);
    }
  };

  const handleClearDay = async () => {
    setSavingDay(true);
    try {
      await onSetCalendarOverride(selectedDateKey, null);
      setNoteDraft('');
    } finally {
      setSavingDay(false);
    }
  };

  const autoScheduleBadge =
    calendarState.autoSchedule.mode === 'fixed_weekdays'
      ? 'Stałe dni'
      : calendarState.autoSchedule.mode === 'smart_rotation'
        ? ROTATION_FREQUENCY_LABELS[calendarState.autoSchedule.rotationFrequency].split(' ')[0] === 'Co'
          ? 'Rotacja · co 2 dni'
          : `Rotacja · ${calendarState.autoSchedule.rotationFrequency.replace('_week', '/tydz.')}`
        : null;

  const isSelectedToday = selectedDateKey === todayKey;

  return (
    <div className="space-y-4 min-w-0">
      {/* Calendar Card */}
      <section
        aria-label="Kalendarz Treningowy"
        className="glass-card rounded-3xl p-5 sm:p-6 space-y-4 min-w-0 overflow-hidden"
      >
        {/* Top Bar: Month Nav + Auto-Scheduler Button */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Poprzedni miesiąc"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-zinc-200 flex items-center justify-center transition-colors shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-sm sm:text-base font-bold text-white px-1.5 whitespace-nowrap">
              {POLISH_MONTH_NAMES[viewMonth]} {viewYear}
            </h2>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Następny miesiąc"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-zinc-200 flex items-center justify-center transition-colors shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleJumpToday}
              className="min-h-[34px] px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11px] font-semibold text-zinc-300 transition-colors shrink-0"
            >
              Dziś
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSchedulerOpen(true)}
            className="min-h-[40px] px-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/10 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            {autoScheduleBadge && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <CalendarClock className="w-3.5 h-3.5 text-zinc-300 shrink-0" aria-hidden="true" />
            <span>Automatyczny grafik</span>
            {autoScheduleBadge && (
              <span className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded-md bg-white/[0.07] text-emerald-300">
                {autoScheduleBadge}
              </span>
            )}
          </button>
        </div>

        {/* Polish Weekday Header (Pn–Nd) */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
          {POLISH_WEEKDAY_SHORT.map((dayShort) => (
            <div
              key={dayShort}
              className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-zinc-500 py-1"
            >
              {dayShort}
            </div>
          ))}
        </div>

        {/* Monthly Grid */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {cells.map((cell) => {
            const info = cellDataByKey[cell.dateKey];
            const isToday = cell.dateKey === todayKey;
            const isSelected = cell.dateKey === selectedDateKey;
            const isPast = cell.dateKey < todayKey;
            const isCompleted = Boolean(info?.completed);
            const schedule = info?.schedule;

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => handleSelectDay(cell.dateKey)}
                aria-label={`${formatPolishFullDate(cell.dateKey)}${
                  isCompleted
                    ? ' — ukończony trening'
                    : schedule?.kind === 'plan'
                      ? ` — zaplanowano ${schedule.dayName}`
                      : schedule?.kind === 'rest'
                        ? ' — dzień wolny'
                        : ''
                }`}
                className={`min-h-[58px] sm:min-h-[68px] p-1 sm:p-1.5 rounded-xl border flex flex-col items-center justify-between transition-all min-w-0 overflow-hidden ${
                  isSelected
                    ? 'bg-white/[0.11] border-white/35 ring-1 ring-white/20'
                    : isToday
                      ? 'bg-white/[0.06] border-[var(--pf-accent)]/60'
                      : isCompleted
                        ? 'bg-emerald-500/[0.07] border-emerald-500/25 hover:border-emerald-500/45'
                        : 'bg-[#0E0E12] border-white/[0.07] hover:border-white/15'
                } ${cell.inCurrentMonth ? 'opacity-100' : 'opacity-35'}`}
              >
                <div className="w-full flex items-center justify-between gap-0.5">
                  <span
                    className={`font-mono tabular-nums text-[11px] sm:text-xs font-bold leading-none ${
                      isToday
                        ? 'text-[var(--pf-accent)]'
                        : isSelected
                          ? 'text-white'
                          : 'text-zinc-200'
                    }`}
                  >
                    {cell.dayNumber}
                  </span>
                  {info?.hasNote && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </div>

                {/* Day Indicator: Completed Green Dot OR Scheduled Muscle Emoji / Rest */}
                <div className="w-full flex flex-col items-center justify-end gap-0.5 min-w-0">
                  {isCompleted ? (
                    <span
                      className="inline-flex items-center justify-center w-5 h-5 sm:w-5 sm:h-5 rounded-full bg-emerald-500/25 border border-emerald-400/60"
                      title="Ukończony trening"
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    </span>
                  ) : !isPast && schedule?.kind === 'plan' ? (
                    <>
                      <span className="text-xs sm:text-sm leading-none" aria-hidden="true">
                        {schedule.muscleEmojis[0] || '🏋️'}
                      </span>
                      <span className="w-full text-[9px] sm:text-[10px] font-medium text-zinc-300 truncate text-center leading-tight">
                        {schedule.dayName}
                      </span>
                    </>
                  ) : !isPast && schedule?.kind === 'rest' ? (
                    <span className="text-[9px] sm:text-[10px] font-medium text-zinc-500 leading-none">
                      Wolne
                    </span>
                  ) : (
                    <span className="h-3" aria-hidden="true" />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Minimalist Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Ukończony trening</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true">🏋️</span>
            <span>Zaplanowany trening</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            <span>Notatka</span>
          </span>
        </div>
      </section>

      {/* Selected Day Interactive Detail Panel */}
      <section
        aria-label="Szczegóły wybranego dnia"
        className="glass-card rounded-3xl p-5 sm:p-6 space-y-4 min-w-0"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              {isSelectedToday
                ? 'Dzisiaj'
                : selectedDateKey < todayKey
                  ? 'Historia treningu'
                  : 'Zaplanowany dzień'}
            </p>
            <h3 className="text-base sm:text-lg font-bold text-white capitalize truncate mt-0.5">
              {formatPolishFullDate(selectedDateKey)}
            </h3>
          </div>

          {selectedOverride && (
            <button
              type="button"
              disabled={savingDay}
              onClick={() => void handleClearDay()}
              className="min-h-[34px] px-2.5 rounded-xl bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.08] text-xs font-medium text-zinc-400 hover:text-red-300 inline-flex items-center gap-1 transition-colors shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Wyczyść dzień</span>
            </button>
          )}
        </div>

        {/* Past Completed Workout Summary + 1-tap "Powtórz ten trening dziś" */}
        {selectedPastSummary && (
          <div className="rounded-2xl bg-emerald-500/[0.07] border border-emerald-500/30 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="text-sm font-bold text-white truncate">
                  {selectedPastSummary.variantName}
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono tabular-nums text-[11px] text-emerald-200">
                {selectedPastSummary.totalSets > 0 && (
                  <span>{selectedPastSummary.totalSets} serii</span>
                )}
                {selectedPastSummary.totalVolumeKg > 0 && (
                  <span>· {selectedPastSummary.totalVolumeKg.toLocaleString('pl-PL')} kg</span>
                )}
                {selectedPastSummary.prCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 font-semibold">
                    <Trophy className="w-3 h-3" aria-hidden="true" />
                    {selectedPastSummary.prCount} PR
                  </span>
                )}
              </div>
            </div>

            {selectedPastSummary.exercises.length > 0 ? (
              <ul className="space-y-1.5">
                {selectedPastSummary.exercises.map((ex) => (
                  <li
                    key={ex.exerciseKey}
                    className="rounded-xl bg-[#0B0B0E]/80 border border-white/[0.07] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm shrink-0" aria-hidden="true">
                        {ex.emoji}
                      </span>
                      <span className="text-xs font-semibold text-white truncate">
                        {ex.exerciseName}
                      </span>
                      {ex.hadPr && (
                        <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-[10px] font-bold text-amber-300 shrink-0">
                          PR
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums text-[11px] text-zinc-300 shrink-0">
                      {ex.sets.map((s, sIdx) => (
                        <span
                          key={sIdx}
                          className={`px-1.5 py-0.5 rounded-md border ${
                            s.isPr
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                              : 'bg-white/[0.04] border-white/[0.08] text-zinc-300'
                          }`}
                        >
                          {formatWeightKg(s.weightKg)}kg×{s.reps}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-zinc-300">
                Sesja oznaczona jako ukończona (brak zapisanych szczegółów serii).
              </p>
            )}

            {selectedPastSummary.exercises.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onRepeatPastWorkoutToday(buildRepeatWorkoutDayFromSummary(selectedPastSummary))
                }
                className="pf-primary-btn w-full min-h-[44px] px-4 rounded-2xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
              >
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Powtórz ten trening dziś</span>
              </button>
            )}
          </div>
        )}

        {/* Current Schedule Preview for Today / Future */}
        {selectedDateKey >= todayKey && (
          <div className="rounded-2xl bg-[#0B0B0E] border border-white/[0.08] p-3.5 space-y-2.5">
            {selectedSchedule.kind === 'plan' && selectedSchedule.day ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base" aria-hidden="true">
                      {selectedSchedule.muscleEmojis.join(' ') || '🏋️'}
                    </span>
                    <span className="text-sm font-bold text-white truncate">
                      {selectedSchedule.dayName}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    {selectedSchedule.planName} · {selectedSchedule.day.exercises.length} ćwiczeń
                    {selectedSchedule.source === 'manual'
                      ? ' · przypisano ręcznie'
                      : ' · z automatycznego grafiku'}
                  </p>
                </div>

                {isSelectedToday && selectedSchedule.planId !== undefined && (
                  <button
                    type="button"
                    onClick={() =>
                      void onStartScheduledWorkout(
                        selectedSchedule.planId!,
                        selectedSchedule.dayIndex ?? 0
                      )
                    }
                    className="pf-primary-btn min-h-[42px] px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                    <span>Rozpocznij</span>
                  </button>
                )}
              </div>
            ) : selectedSchedule.kind === 'rest' ? (
              <div className="flex items-center gap-2.5 text-emerald-300">
                <BatteryCharging className="w-4 h-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">Dzień wolny (Regeneracja)</p>
                  <p className="text-xs text-zinc-400">
                    {selectedSchedule.source === 'manual'
                      ? 'Oznaczony ręcznie — automatyczna rotacja przesuwa kolejne treningi.'
                      : 'Z automatycznego grafiku — cele kaloryczne dopasowane do dnia nietreningowego.'}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-zinc-400">
                Brak zaplanowanego treningu na ten dzień. Przypisz plan poniżej lub ustaw Automatyczny grafik.
              </p>
            )}

            {selectedOverride?.note && (
              <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2">
                Notatka: {selectedOverride.note}
              </p>
            )}
          </div>
        )}

        {/* Manual Day Assignment Controls (Any Day) */}
        <div className="space-y-3 pt-1 border-t border-white/[0.07]">
          <p className="text-xs font-semibold text-zinc-300">Zarządzaj tym dniem</p>

          {planDayOptions.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                aria-label="Wybierz plan na ten dzień"
                value={selectedPlanOptionKey || planDayOptions[0]?.key || ''}
                onChange={(e) => setSelectedPlanOptionKey(e.target.value)}
                className="flex-1 min-w-0 min-h-[42px] rounded-xl bg-[#0B0B0E] border border-white/[0.10] px-3 text-xs sm:text-sm text-white focus:outline-none focus:border-white/30"
              >
                {planDayOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={savingDay}
                onClick={() => void handleAssignPlanToSelectedDay()}
                className="min-h-[42px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.14] text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Dumbbell className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Przypisz plan</span>
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              maxLength={160}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Krótka notatka (np. Rano przed pracą, deload...)"
              aria-label="Notatka do dnia w kalendarzu"
              className="flex-1 min-w-0 min-h-[42px] rounded-xl bg-[#0B0B0E] border border-white/[0.10] px-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
            />
            <button
              type="button"
              disabled={savingDay}
              onClick={() => void handleMarkRestDay()}
              className="min-h-[42px] px-3.5 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/35 text-xs font-semibold text-emerald-300 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <BatteryCharging className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Dzień wolny (Regeneracja)</span>
            </button>
          </div>

          {(selectedOverride
            ? noteDraft.trim() !== (selectedOverride.note || '')
            : noteDraft.trim().length > 0) && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingDay}
                onClick={() => {
                  const cleanNote = noteDraft.trim().slice(0, 160);
                  let nextOverride: CalendarDayOverride;
                  if (selectedOverride) {
                    nextOverride = {
                      dateKey: selectedOverride.dateKey,
                      kind: selectedOverride.kind,
                      ...(selectedOverride.kind === 'plan' && selectedOverride.planId
                        ? {
                            planId: selectedOverride.planId,
                            dayIndex: selectedOverride.dayIndex ?? 0,
                          }
                        : {}),
                      ...(cleanNote ? { note: cleanNote } : {}),
                    };
                  } else if (selectedSchedule.kind === 'plan' && selectedSchedule.planId) {
                    nextOverride = {
                      dateKey: selectedDateKey,
                      kind: 'plan',
                      planId: selectedSchedule.planId,
                      dayIndex: selectedSchedule.dayIndex ?? 0,
                      ...(cleanNote ? { note: cleanNote } : {}),
                    };
                  } else {
                    nextOverride = {
                      dateKey: selectedDateKey,
                      kind: 'rest',
                      ...(cleanNote ? { note: cleanNote } : {}),
                    };
                  }
                  void onSetCalendarOverride(selectedDateKey, nextOverride);
                }}
                className="min-h-[36px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Zapisz notatkę</span>
              </button>
            </div>
          )}
        </div>
      </section>

      <AutoSchedulerModal
        open={schedulerOpen}
        todayKey={todayKey}
        plans={plans}
        initialConfig={calendarState.autoSchedule}
        onClose={() => setSchedulerOpen(false)}
        onSave={onSaveAutoSchedule}
      />
    </div>
  );
};
