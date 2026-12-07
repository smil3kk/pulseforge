import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Dumbbell,
  Flame,
  Footprints,
  Loader2,
  Scale,
  Sparkles,
  Target,
  Trophy,
  Utensils,
} from 'lucide-react';
import { generateWeeklyReportApi } from '../services/aiApi';
import type {
  DailyDayType,
  ExerciseStat,
  MealEntry,
  SleepLog,
  UserProfile,
  WeeklyReportResponse,
  WeightLog,
  WorkoutAdaptation,
} from '../types/app';
import {
  build30DayConsistencyHeatmap,
  build7DayAuditMetrics,
  formatStreakDaysPolish,
  type HeatmapDayCell,
  type HeatmapIntensityLevel,
} from '../utils/consistency';
import { formatPolishNumber } from '../utils/steps';
import { formatWeightDeltaPolish } from '../utils/weightProgress';

interface ConsistencyWeeklyCardProps {
  todayKey: string;
  profile: UserProfile;
  meals: MealEntry[];
  sleepLogs: SleepLog[];
  weightLogs: WeightLog[];
  dailyStepsByDate: Record<string, number>;
  dailyDayTypesByDate: Record<string, DailyDayType>;
  adaptations: Record<string, WorkoutAdaptation>;
  exerciseStats: Record<string, ExerciseStat>;
  onApplyCalorieGoal: (nextCaloriesGoal: number) => Promise<void>;
}

const WEEKDAY_AXIS_LABELS = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];

const HEATMAP_TILE_STYLES: Record<HeatmapIntensityLevel, string> = {
  0: 'bg-white/[0.04] border-white/[0.07] hover:border-white/25',
  1: 'bg-[#10B981]/20 border-[#10B981]/30 hover:border-[#34D399]/60',
  2: 'bg-[#10B981]/42 border-[#10B981]/55 hover:border-[#6EE7B7]/80',
  3: 'bg-[#10B981]/70 border-[#34D399]/80 hover:border-[#A7F3D0]',
  4: 'bg-[#10B981] border-[#6EE7B7] shadow-[0_0_12px_rgba(16,185,129,0.5)] hover:border-white',
};

const LEVEL_DESCRIPTIONS: Record<HeatmapIntensityLevel, string> = {
  0: 'Brak zalogowanej aktywności',
  1: 'Częściowa aktywność dnia',
  2: '1 główny cel domknięty',
  3: '2 główne cele domknięte',
  4: 'Komplet celów dnia!',
};

export const ConsistencyWeeklyCard: React.FC<ConsistencyWeeklyCardProps> = ({
  todayKey,
  profile,
  meals,
  sleepLogs,
  weightLogs,
  dailyStepsByDate,
  dailyDayTypesByDate,
  adaptations,
  exerciseStats,
  onApplyCalorieGoal,
}) => {
  const heatmap = useMemo(
    () =>
      build30DayConsistencyHeatmap({
        todayKey,
        profile,
        meals,
        dailyStepsByDate,
        dailyDayTypesByDate,
        adaptations,
        exerciseStats,
      }),
    [todayKey, profile, meals, dailyStepsByDate, dailyDayTypesByDate, adaptations, exerciseStats]
  );

  const weeklyMetrics = useMemo(
    () =>
      build7DayAuditMetrics({
        todayKey,
        profile,
        heatmap,
        sleepLogs,
        weightLogs,
      }),
    [todayKey, profile, heatmap, sleepLogs, weightLogs]
  );

  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [report, setReport] = useState<WeeklyReportResponse | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [applyingAdjustment, setApplyingAdjustment] = useState(false);
  const [appliedCaloriesGoal, setAppliedCaloriesGoal] = useState<number | null>(null);

  const selectedCell: HeatmapDayCell =
    heatmap.days.find((d) => d.dateKey === selectedDateKey) ||
    heatmap.days[heatmap.days.length - 1];

  const handleGenerateReport = async () => {
    if (generatingReport) return;
    setGeneratingReport(true);
    setReportError(null);
    setAppliedCaloriesGoal(null);
    try {
      const result = await generateWeeklyReportApi(weeklyMetrics);
      setReport(result);
    } catch (err) {
      setReportError(
        err instanceof Error
          ? err.message
          : 'Nie udało się wygenerować Raportu Tygodnia (AI). Spróbuj ponownie.'
      );
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleApplyAdjustment = async () => {
    if (!report || applyingAdjustment) return;
    const targetKcal = report.calorieAdjustment.proposedDailyCalories;
    setApplyingAdjustment(true);
    try {
      await onApplyCalorieGoal(targetKcal);
      setAppliedCaloriesGoal(targetKcal);
    } finally {
      setApplyingAdjustment(false);
    }
  };

  const showApplyButton =
    Boolean(report) &&
    report!.calorieAdjustment.deltaKcal !== 0 &&
    appliedCaloriesGoal !== report!.calorieAdjustment.proposedDailyCalories;

  return (
    <section
      aria-label="Konsekwencja (30 dni) i Raport Tygodnia AI"
      className="glass-card rounded-3xl p-5 sm:p-6 space-y-5"
    >
      {/* Header + Flame Streak */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-base sm:text-lg font-bold text-white">Konsekwencja (30 dni)</h2>
          <p className="text-xs text-zinc-400">
            Intensywność koloru odzwierciedla realizację makro, celu kroków oraz ukończonych treningów.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            data-testid="consistency-streak-badge"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-gradient-to-r from-[#FF5E3A]/18 to-[#F59E0B]/15 border border-[#FF5E3A]/40 shadow-[0_0_20px_-6px_rgba(255,94,58,0.45)]"
          >
            <Flame
              className={`w-4 h-4 shrink-0 ${
                heatmap.currentStreak > 0 ? 'text-[#FF5E3A]' : 'text-zinc-500'
              }`}
              aria-hidden="true"
            />
            <div className="leading-tight">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                Seria
              </p>
              <p className="font-mono tabular-nums text-xs sm:text-sm font-extrabold text-white">
                {formatStreakDaysPolish(heatmap.currentStreak)} z rzędu
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* GitHub-Style 30-Day Activity Heatmap + Selected Day Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Heatmap Calendar Grid */}
        <div className="lg:col-span-7 rounded-2xl bg-black/35 border border-white/[0.07] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-zinc-300 font-medium">
              Aktywne dni:{' '}
              <strong className="font-mono tabular-nums text-white">
                {heatmap.activeDaysCount}/30
              </strong>
            </span>
            <span className="text-zinc-400 font-mono tabular-nums text-[11px]">
              Rekord serii: <strong className="text-[#34D399]">{formatStreakDaysPolish(heatmap.bestStreak)}</strong>
            </span>
          </div>

          <div
            role="grid"
            aria-label="Mapa aktywności z ostatnich 30 dni"
            className="flex items-start justify-center sm:justify-start gap-2 overflow-x-auto pb-1"
          >
            {/* Mon..Sun Row Axis */}
            <div className="grid grid-rows-7 gap-1.5 pr-1 shrink-0" aria-hidden="true">
              {WEEKDAY_AXIS_LABELS.map((label) => (
                <span
                  key={label}
                  className="h-6 sm:h-7 flex items-center text-[10px] font-mono text-zinc-500"
                >
                  {label}
                </span>
              ))}
            </div>

            {/* Week Columns */}
            <div className="flex items-start gap-1.5">
              {heatmap.weeks.map((weekCol, wIdx) => (
                <div key={`week_${wIdx}`} className="grid grid-rows-7 gap-1.5" role="rowgroup">
                  {weekCol.map((cell, rIdx) => {
                    if (!cell) {
                      return (
                        <div
                          key={`empty_${wIdx}_${rIdx}`}
                          className="w-6 h-6 sm:w-7 sm:h-7 rounded-md bg-transparent"
                          aria-hidden="true"
                        />
                      );
                    }
                    const isSelected = selectedCell?.dateKey === cell.dateKey;
                    return (
                      <button
                        key={cell.dateKey}
                        type="button"
                        onClick={() => setSelectedDateKey(cell.dateKey)}
                        title={`${cell.shortDateLabel}: ${LEVEL_DESCRIPTIONS[cell.level]} (${cell.eatenKcal} kcal, ${formatPolishNumber(cell.steps)} kroków)`}
                        aria-label={`${cell.shortDateLabel} (${cell.weekdayShort}) — ${LEVEL_DESCRIPTIONS[cell.level]}`}
                        aria-pressed={isSelected}
                        className={`w-6 h-6 sm:w-7 sm:h-7 rounded-md border transition-all ${
                          HEATMAP_TILE_STYLES[cell.level]
                        } ${
                          isSelected
                            ? 'ring-2 ring-white ring-offset-1 ring-offset-[#09090B] scale-105'
                            : ''
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Intensity Legend */}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-[11px] text-zinc-400">
            <span className="truncate">Kliknij dzień, aby sprawdzić szczegóły</span>
            <div className="flex items-center gap-1 shrink-0" aria-label="Skala intensywności">
              <span className="text-[10px] text-zinc-500 mr-0.5">Mniej</span>
              {([0, 1, 2, 3, 4] as HeatmapIntensityLevel[]).map((lvl) => (
                <span
                  key={lvl}
                  className={`w-3 h-3 rounded-[4px] border ${HEATMAP_TILE_STYLES[lvl].split(' ')[0]} ${HEATMAP_TILE_STYLES[lvl].split(' ')[1]}`}
                  aria-hidden="true"
                />
              ))}
              <span className="text-[10px] text-zinc-500 ml-0.5">Więcej</span>
            </div>
          </div>
        </div>

        {/* Selected Day Details Panel */}
        {selectedCell && (
          <div className="lg:col-span-5 rounded-2xl bg-black/35 border border-white/[0.07] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] text-zinc-400 uppercase tracking-wider font-semibold">
                    {selectedCell.isToday ? 'Dzisiaj' : selectedCell.weekdayShort}
                  </p>
                  <p className="text-sm font-bold text-white">{selectedCell.shortDateLabel}</p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                    selectedCell.level >= 3
                      ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#34D399]'
                      : selectedCell.level === 2
                        ? 'bg-[#22D3EE]/12 border-[#22D3EE]/35 text-[#67E8F9]'
                        : 'bg-white/[0.05] border-white/[0.10] text-zinc-400'
                  }`}
                >
                  {LEVEL_DESCRIPTIONS[selectedCell.level]}
                </span>
              </div>

              <ul className="space-y-2 text-xs pt-1">
                <li className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-zinc-300">
                    <Utensils
                      className={`w-3.5 h-3.5 ${
                        selectedCell.hitMacros ? 'text-[#10B981]' : 'text-zinc-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span>Makro</span>
                  </span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {selectedCell.eatenKcal > 0
                      ? `${selectedCell.eatenKcal} / ${selectedCell.targetKcal} kcal · B ${selectedCell.eatenProtein}g`
                      : 'Brak wpisów'}
                  </span>
                </li>

                <li className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-zinc-300">
                    <Footprints
                      className={`w-3.5 h-3.5 ${
                        selectedCell.hitSteps ? 'text-[#10B981]' : 'text-zinc-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span>Kroki</span>
                  </span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {formatPolishNumber(selectedCell.steps)} / {formatPolishNumber(selectedCell.stepsGoal)}
                  </span>
                </li>

                <li className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-zinc-300">
                    <Dumbbell
                      className={`w-3.5 h-3.5 ${
                        selectedCell.completedWorkout
                          ? 'text-[#10B981]'
                          : selectedCell.isRestDay
                            ? 'text-[#22D3EE]'
                            : 'text-zinc-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span>Trening</span>
                  </span>
                  <span
                    className={`font-medium ${
                      selectedCell.completedWorkout
                        ? 'text-[#34D399]'
                        : selectedCell.isRestDay
                          ? 'text-[#67E8F9]'
                          : 'text-zinc-400'
                    }`}
                  >
                    {selectedCell.completedWorkout
                      ? 'Ukończony'
                      : selectedCell.isRestDay
                        ? 'Dzień nietreningowy'
                        : 'Nie ukończono'}
                  </span>
                </li>
              </ul>
            </div>

            <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-zinc-400">
              <span>Idealne dni (30 dni)</span>
              <span className="font-mono tabular-nums font-semibold text-white">
                {heatmap.perfectDaysCount}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 7-Day AI Weekly Report Section */}
      <div className="pt-4 border-t border-white/[0.08] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#22D3EE]" aria-hidden="true" />
              <span>Audyt ostatnich 7 dni</span>
            </h3>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums text-zinc-400">
              <span>
                Śr. <strong className="text-zinc-200">{weeklyMetrics.avgCalories} kcal</strong>
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span>
                B <strong className="text-[#A855F7]">{weeklyMetrics.avgProtein}g</strong>
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span>
                Treningi <strong className="text-[#10B981]">{weeklyMetrics.completedWorkouts}</strong>
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span>
                Kroki <strong className="text-[#22D3EE]">{formatPolishNumber(weeklyMetrics.avgSteps)}</strong>
              </span>
              {weeklyMetrics.avgSleepHours !== null && (
                <>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span>
                    Sen <strong className="text-zinc-200">{weeklyMetrics.avgSleepHours} h</strong>
                  </span>
                </>
              )}
              {weeklyMetrics.weightDeltaKg !== null && (
                <>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span>
                    Waga{' '}
                    <strong className="text-[#F59E0B]">
                      {formatWeightDeltaPolish(weeklyMetrics.weightDeltaKg)}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={generatingReport}
            onClick={() => void handleGenerateReport()}
            className="pf-primary-btn min-h-[44px] px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {generatingReport ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Gemini analizuje 7 dni...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{report ? 'Odśwież Raport Tygodnia (AI)' : 'Generuj Raport Tygodnia (AI)'}</span>
              </>
            )}
          </button>
        </div>

        {reportError && (
          <div
            role="alert"
            className="rounded-2xl bg-[#FF5E3A]/12 border border-[#FF5E3A]/35 px-4 py-3 text-xs text-[#FF8C73] flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{reportError}</span>
          </div>
        )}

        {report && (
          <div
            role="region"
            aria-label="Wygenerowany Raport Tygodnia AI"
            className="rounded-2xl bg-black/40 border border-[#22D3EE]/30 p-4 sm:p-5 space-y-4"
          >
            <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">{report.summary}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* 2 Wins */}
              <div className="rounded-2xl bg-[#10B981]/8 border border-[#10B981]/28 p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#34D399]">
                  <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>2 Sukcesy tygodnia</span>
                </div>
                <ul className="space-y-1.5 text-xs text-zinc-200 leading-relaxed">
                  {report.wins.map((win, idx) => (
                    <li key={`win_${idx}`} className="flex items-start gap-2">
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{win}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* 2 Areas to Improve */}
              <div className="rounded-2xl bg-[#F59E0B]/8 border border-[#F59E0B]/28 p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#FBBF24]">
                  <Target className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>2 Obszary do poprawy</span>
                </div>
                <ul className="space-y-1.5 text-xs text-zinc-200 leading-relaxed">
                  {report.improvements.map((imp, idx) => (
                    <li key={`imp_${idx}`} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0 mt-1.5"
                      />
                      <span>{imp}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Optional Calorie Adjustment Proposal + One-Tap "Zastosuj korektę" */}
            <div className="rounded-2xl bg-white/[0.04] border border-white/[0.09] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white">
                  <Scale className="w-4 h-4 text-[#A855F7] shrink-0" aria-hidden="true" />
                  <span>Propozycja korekty kalorii</span>
                  <span className="font-mono tabular-nums px-2 py-0.5 rounded-lg bg-[#A855F7]/15 border border-[#A855F7]/35 text-[#D8B4FE]">
                    {report.calorieAdjustment.deltaKcal === 0
                      ? `Utrzymaj ${profile.dailyCaloriesGoal} kcal`
                      : `${report.calorieAdjustment.deltaKcal > 0 ? '+' : ''}${
                          report.calorieAdjustment.deltaKcal
                        } kcal → ${report.calorieAdjustment.proposedDailyCalories} kcal`}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {report.calorieAdjustment.reason}
                </p>
              </div>

              {appliedCaloriesGoal === report.calorieAdjustment.proposedDailyCalories ? (
                <span
                  role="status"
                  className="shrink-0 min-h-[38px] px-3.5 rounded-xl bg-[#10B981]/15 border border-[#10B981]/40 text-xs font-bold text-[#34D399] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Zastosowano ({appliedCaloriesGoal} kcal)</span>
                </span>
              ) : showApplyButton ? (
                <button
                  type="button"
                  disabled={applyingAdjustment}
                  onClick={() => void handleApplyAdjustment()}
                  className="shrink-0 min-h-[40px] px-4 rounded-xl bg-[#22D3EE]/18 hover:bg-[#22D3EE]/28 border border-[#22D3EE]/45 text-xs font-bold text-[#A5F3FC] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {applyingAdjustment ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Zapisuję...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Zastosuj korektę</span>
                    </>
                  )}
                </button>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
