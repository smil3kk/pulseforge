import React, { useMemo } from 'react';
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Droplets,
  Dumbbell,
  Footprints,
  Moon,
  Play,
  Plus,
  SlidersHorizontal,
  Utensils,
  Zap,
} from 'lucide-react';
import type {
  AppTab,
  DailyCalorieAdjustment,
  DailyDayType,
  DailyHydration,
  DayType,
  ExerciseStat,
  MealEntry,
  SleepLog,
  SupplementKey,
  UserProfile,
  WeightLog,
  WorkoutAdaptation,
  WorkoutPlan,
} from '../types/app';
import { INTENSITY_LABELS, MEAL_TYPE_LABELS } from '../types/app';
import { getUpcomingCalorieAdjustments } from '../utils/calorieBalance';
import { normalizeWorkoutIndex } from '../utils/dayType';
import { formatMealCountPolish } from '../utils/firestoreSanitize';
import type { DailyNutritionSummary } from '../utils/nutrition';
import { getRecoveryMeta } from '../utils/sleep';
import type { ResolvedCalendarSchedule } from '../utils/trainingCalendar';
import { calculateDayVolume } from '../utils/workout';
import type { AutopilotWorkoutReadiness, ScienceMacroPlan } from '../utils/autopilot';
import { AutopilotStatusCard } from './AutopilotStatusCard';
import { CollapsibleSection } from './CollapsibleSection';
import { ConsistencyWeeklyCard } from './ConsistencyWeeklyCard';
import { DayTypeToggle } from './DayTypeToggle';
import { FitnessRings } from './FitnessRings';
import { HydrationSupplementsCard } from './HydrationSupplementsCard';
import { StepsActivityCard } from './StepsActivityCard';

interface DashboardViewProps {
  todayKey: string;
  profile: UserProfile;
  effectiveBaseCaloriesGoal: number;
  todayDayType: DailyDayType;
  nutritionSummary: DailyNutritionSummary;
  todayCalorieAdjustment?: DailyCalorieAdjustment | null;
  dailyCalorieAdjustmentsByDate?: Record<string, DailyCalorieAdjustment>;
  meals: MealEntry[];
  todayMeals: MealEntry[];
  workoutPlan: WorkoutPlan | null;
  adaptations: Record<string, WorkoutAdaptation>;
  todayAdaptation: WorkoutAdaptation | null;
  sleepLogs: SleepLog[];
  latestSleep: SleepLog | null;
  weightLogs: WeightLog[];
  dailyStepsByDate: Record<string, number>;
  dailyDayTypesByDate: Record<string, DailyDayType>;
  exerciseStats: Record<string, ExerciseStat>;
  todaySteps: number;
  todayHydration: DailyHydration;
  scienceMacroPlan: ScienceMacroPlan | null;
  autopilotReadiness: AutopilotWorkoutReadiness;
  autopilotSyncing: boolean;
  autopilotSyncMessage: string | null;
  autopilotSyncError: string | null;
  onToggleAutopilot: (enabled: boolean) => Promise<void>;
  onRunAutopilotSync: () => Promise<void>;
  onApplyAutopilotWorkoutAdjustment: () => Promise<void>;
  onSetDayType: (dayType: DayType) => Promise<void>;
  onAddSteps: (delta: number) => Promise<void>;
  onSetSteps: (steps: number) => Promise<void>;
  onToggleIncludeSteps: (enabled: boolean) => Promise<void>;
  onAddWater: (deltaMl: number) => Promise<void>;
  onAddCaffeine: (mg: number) => Promise<void>;
  onToggleSupplement: (supplement: SupplementKey) => Promise<void>;
  onApplyCalorieGoal: (nextCaloriesGoal: number) => Promise<void>;
  onResetCalorieAdjustments?: (scope: 'today' | 'upcoming' | 'all') => Promise<void>;
  onNavigate: (tab: AppTab) => void;
  onOpenQuickFill: () => void;
  todaySchedule?: ResolvedCalendarSchedule | null;
  onStartTodayWorkout?: () => Promise<void> | void;
  onOpenCalendar?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  todayKey,
  profile,
  effectiveBaseCaloriesGoal,
  todayDayType,
  nutritionSummary,
  dailyCalorieAdjustmentsByDate = {},
  meals,
  todayMeals,
  workoutPlan,
  adaptations,
  todayAdaptation,
  sleepLogs,
  latestSleep,
  weightLogs,
  dailyStepsByDate,
  dailyDayTypesByDate,
  exerciseStats,
  todaySteps,
  todayHydration,
  scienceMacroPlan,
  autopilotReadiness,
  autopilotSyncing,
  autopilotSyncMessage,
  autopilotSyncError,
  onToggleAutopilot,
  onRunAutopilotSync,
  onApplyAutopilotWorkoutAdjustment,
  onSetDayType,
  onAddSteps,
  onSetSteps,
  onToggleIncludeSteps,
  onAddWater,
  onAddCaffeine,
  onToggleSupplement,
  onApplyCalorieGoal,
  onResetCalorieAdjustments,
  onNavigate,
  onOpenQuickFill,
  todaySchedule,
  onStartTodayWorkout,
  onOpenCalendar,
}) => {
  const upcomingCalorieAdjustments = useMemo(
    () => getUpcomingCalorieAdjustments(dailyCalorieAdjustmentsByDate, todayKey),
    [dailyCalorieAdjustmentsByDate, todayKey]
  );
  const formattedDate = new Intl.DateTimeFormat('pl-PL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  const waterTargetMl = 3000;
  const waterPct = Math.min(100, Math.round(((todayHydration.waterMl || 0) / waterTargetMl) * 100));
  const stepsGoal = Math.max(1000, profile.dailyStepsGoal || 10000);
  const stepsPct = Math.min(100, Math.round(((todaySteps || 0) / stepsGoal) * 100));

  const queuedIdx =
    workoutPlan && workoutPlan.days.length > 0
      ? normalizeWorkoutIndex(profile.nextWorkoutIndex, workoutPlan.days.length)
      : 0;
  const activeDay =
    workoutPlan && workoutPlan.days.length > 0 ? workoutPlan.days[queuedIdx] : null;
  const isRestDay = todayDayType.dayType === 'rest';

  const scheduledDay = todaySchedule?.kind === 'plan' ? todaySchedule.day || null : null;
  const displayDay = scheduledDay || activeDay;
  const activeDayVolume = displayDay ? calculateDayVolume(displayDay) : null;
  const recoveryMeta = latestSleep ? getRecoveryMeta(latestSleep.recoveryScore) : null;

  const ringRadius = 30;
  const ringCirc = 2 * Math.PI * ringRadius;
  const recoveryOffset = latestSleep
    ? ringCirc - (latestSleep.recoveryScore / 10) * ringCirc
    : ringCirc;

  return (
    <div className="space-y-7 min-w-0">
      {/* Calm Header + Day-Type Segmented Control */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-medium text-zinc-400 capitalize">{formattedDate}</p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white truncate">
              Cześć, {profile.displayName}
            </h1>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('food')}
              className="pf-primary-btn min-h-[46px] px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] whitespace-nowrap"
            >
              <Utensils className="w-4 h-4 shrink-0" />
              <span>Dodaj posiłek</span>
            </button>
            <button
              type="button"
              onClick={onOpenQuickFill}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#121216] hover:bg-white/[0.07] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap"
            >
              <Zap className="w-4 h-4 text-[var(--pf-accent)] shrink-0" />
              <span>Dopnij makro</span>
            </button>
          </div>
        </div>

        <DayTypeToggle
          dayType={todayDayType.dayType}
          restDayCalorieAdjustment={profile.restDayCalorieAdjustment}
          trainingMacros={profile.trainingMacros}
          restMacros={profile.restMacros}
          queuedVariantName={displayDay?.name}
          onChange={onSetDayType}
        />
      </div>

      {/* 1. Core Essential: Main Calorie & Macro Summary */}
      <FitnessRings
        summary={nutritionSummary}
        latestSleep={latestSleep}
        dayType={todayDayType.dayType}
        upcomingAdjustments={upcomingCalorieAdjustments}
        onResetCalorieAdjustments={onResetCalorieAdjustments}
      />

      {/* 2. Core Essential: Today's Workout + 1-Tap Start */}
      <section className="glass-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-zinc-400">
              {isRestDay
                ? todaySchedule?.kind === 'rest'
                  ? 'Dzisiejszy trening · Dzień wolny'
                  : 'Dzień Nietreningowy'
                : todayDayType.workoutCompleted
                  ? 'Dzisiejszy trening · Ukończony'
                  : todaySchedule?.kind === 'plan'
                    ? `Dzisiejszy trening · ${todaySchedule.planName || 'Z kalendarza'}`
                    : 'Dzisiejszy trening'}
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-white mt-1 flex items-center gap-2 min-w-0">
              {todaySchedule?.kind === 'plan' && todaySchedule.muscleEmojis.length > 0 && (
                <span className="text-base shrink-0" aria-hidden="true">
                  {todaySchedule.muscleEmojis.slice(0, 2).join('')}
                </span>
              )}
              <span className="truncate">
                {!isRestDay && todayAdaptation
                  ? todayAdaptation.baseDayName
                  : displayDay
                    ? displayDay.name
                    : isRestDay
                      ? 'Dzień wolny (Regeneracja)'
                      : 'Brak aktywnego planu'}
              </span>
            </h2>
            {displayDay && !isRestDay && (
              <p className="text-xs text-zinc-400 mt-1 font-mono tabular-nums">
                {displayDay.exercises.length} ćwiczeń
                {activeDayVolume ? ` · ${activeDayVolume.totalSets} serii` : ''}
                {todayAdaptation ? ` · ${INTENSITY_LABELS[todayAdaptation.intensityLevel]}` : ''}
              </p>
            )}
            {isRestDay && (
              <p className="text-xs text-zinc-400 mt-1">
                {todaySchedule?.note || 'Czas na regenerację — kolejka treningowa czeka bez zmian.'}
              </p>
            )}
          </div>
          <Dumbbell className={`w-5 h-5 shrink-0 mt-1 ${isRestDay ? 'text-[#22D3EE]' : 'text-[#FF5E3A]'}`} />
        </div>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void (onStartTodayWorkout ? onStartTodayWorkout() : onNavigate('workout'))}
            className="pf-primary-btn flex-1 sm:flex-initial min-h-[48px] px-5 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
            <span>Rozpocznij</span>
          </button>
          {onOpenCalendar && (
            <button
              type="button"
              onClick={onOpenCalendar}
              className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 text-xs sm:text-sm font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <CalendarDays className="w-4 h-4 text-zinc-300 shrink-0" aria-hidden="true" />
              <span>Kalendarz</span>
            </button>
          )}
        </div>
      </section>

      {/* 3. Core Essential: Compact Water & Steps Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <section className="glass-card rounded-3xl p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
                <Droplets className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" aria-hidden="true" />
                <span>Woda</span>
              </p>
              <p className="font-mono tabular-nums text-lg font-bold text-white whitespace-nowrap">
                {todayHydration.waterMl} ml
                <span className="text-xs font-normal text-zinc-400 ml-1.5">{waterPct}%</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onAddWater(250)}
              className="min-h-[42px] px-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/10 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
              <span>250 ml</span>
            </button>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#22D3EE] transition-all duration-500"
              style={{ width: `${waterPct}%` }}
            />
          </div>
        </section>

        <section className="glass-card rounded-3xl p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
                <Footprints className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
                <span>Kroki</span>
              </p>
              <p className="font-mono tabular-nums text-lg font-bold text-white whitespace-nowrap">
                {todaySteps.toLocaleString('pl-PL')}
                <span className="text-xs font-normal text-zinc-400 ml-1.5">{stepsPct}%</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onAddSteps(1000)}
              className="min-h-[42px] px-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/10 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
              <span>1 000</span>
            </button>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#10B981] transition-all duration-500"
              style={{ width: `${stepsPct}%` }}
            />
          </div>
        </section>
      </div>

      {/* Progressive Disclosure: Secondary Daily Tools & Details */}
      <CollapsibleSection
        title="Więcej opcji"
        subtitle="Autopilot AI, kroki, nawodnienie, suplementy, sen i posiłki"
        icon={<SlidersHorizontal className="w-4 h-4" />}
        contentClassName="space-y-5 pt-3"
      >
        {/* Live Autopilot AI Status & Master Toggle Card */}
        <AutopilotStatusCard
          profile={profile}
          dayType={todayDayType.dayType}
          nutritionSummary={nutritionSummary}
          todayAdaptation={todayAdaptation}
          scienceMacroPlan={scienceMacroPlan}
          autopilotReadiness={autopilotReadiness}
          syncing={autopilotSyncing}
          syncMessage={autopilotSyncMessage}
          syncError={autopilotSyncError}
          onToggleAutopilot={onToggleAutopilot}
          onRunAutopilotSync={onRunAutopilotSync}
          onApplyAutopilotWorkoutAdjustment={onApplyAutopilotWorkoutAdjustment}
        />

        {/* Daily Steps & Activity Balance Card */}
        <StepsActivityCard
          todaySteps={todaySteps}
          dailyStepsGoal={profile.dailyStepsGoal}
          eatenKcal={nutritionSummary.eatenKcal}
          baseCaloriesGoal={effectiveBaseCaloriesGoal}
          includeStepsInBudget={profile.includeStepsInCalorieBudget}
          onAddSteps={onAddSteps}
          onSetSteps={onSetSteps}
          onToggleIncludeSteps={onToggleIncludeSteps}
        />

        {/* Daily Hydration, Caffeine & Supplements Card */}
        <HydrationSupplementsCard
          hydration={todayHydration}
          onAddWater={onAddWater}
          onAddCaffeine={onAddCaffeine}
          onToggleSupplement={onToggleSupplement}
        />

        {/* Sleep & Recovery Card */}
        <section className="glass-card rounded-3xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-zinc-400">Ostatnia regeneracja i sen</p>
              <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">
                {latestSleep ? recoveryMeta?.label : 'Brak wpisu o śnie'}
              </h3>
            </div>
            <Moon className="w-5 h-5 text-[#10B981] shrink-0 mt-1" />
          </div>

          {latestSleep ? (
            <div className="space-y-3">
              <div className="flex items-center gap-4">
                <div className="relative w-[72px] h-[72px] shrink-0 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 72 72" aria-hidden="true">
                    <circle
                      cx="36"
                      cy="36"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(16, 185, 129, 0.16)"
                      strokeWidth="6"
                    />
                    <circle
                      cx="36"
                      cy="36"
                      r={ringRadius}
                      fill="none"
                      stroke={
                        latestSleep.recoveryScore >= 7
                          ? '#10B981'
                          : latestSleep.recoveryScore >= 5
                            ? '#F59E0B'
                            : '#FF5E3A'
                      }
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={ringCirc}
                      strokeDashoffset={recoveryOffset}
                    />
                  </svg>
                  <span className="absolute font-mono tabular-nums text-base font-bold text-white">
                    {latestSleep.recoveryScore}/10
                  </span>
                </div>

                <div className="space-y-1 min-w-0">
                  <p className="font-mono tabular-nums text-lg font-bold text-white">
                    {latestSleep.durationHours} h
                    <span className="text-xs font-normal text-zinc-400 ml-1.5">
                      / cel {profile.sleepHoursGoal} h
                    </span>
                  </p>
                  <p className="text-xs text-zinc-400 font-mono tabular-nums">
                    {latestSleep.bedTime} – {latestSleep.wakeTime} · {latestSleep.dateKey}
                  </p>
                </div>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                {latestSleep.trainingRecommendation}
              </p>
            </div>
          ) : (
            <p className="text-xs text-zinc-400 leading-relaxed">
              Zapisz godziny snu, aby ocenić regenerację (1–10) i zasilić Trenera AI.
            </p>
          )}

          <button
            type="button"
            onClick={() => onNavigate('sleep')}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-white inline-flex items-center gap-2 transition-colors"
          >
            <span>{latestSleep ? 'Zaktualizuj sen' : 'Dodaj wpis o śnie'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>

        {/* Today's Meals Quick List */}
        <section className="glass-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-white">Dzisiejsze posiłki</h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                {todayMeals.length === 0
                  ? 'Brak zapisanych posiłków dzisiaj'
                  : `${formatMealCountPolish(todayMeals.length, 'saved')} w dzienniku`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('food')}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-[#FF5E3A] hover:underline whitespace-nowrap"
            >
              Pełny dziennik
            </button>
          </div>

          {todayMeals.length > 0 && (
            <ul className="divide-y divide-white/[0.07]">
              {todayMeals.map((meal) => (
                <li key={meal.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{meal.title}</p>
                    <p className="text-xs text-zinc-400">
                      {MEAL_TYPE_LABELS[meal.mealType]} · {meal.ingredients.length} składn.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono tabular-nums text-xs shrink-0">
                    <span className="text-[#FF5E3A] font-semibold">{meal.totalCalories} kcal</span>
                    <span className="text-[#A855F7]">B {meal.totalProtein}g</span>
                    <span className="text-[#06B6D4]">W {meal.totalCarbs}g</span>
                    <span className="text-[#F59E0B]">T {meal.totalFat}g</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </CollapsibleSection>

      {/* Progressive Disclosure: 30-Day Consistency & Weekly AI Report */}
      <CollapsibleSection
        title="Raport tygodnia AI i konsekwencja"
        subtitle="Mapa 30 dni, seria dni i podsumowanie AI"
        icon={<BarChart3 className="w-4 h-4" />}
        contentClassName="pt-3"
      >
        <ConsistencyWeeklyCard
          todayKey={todayKey}
          profile={profile}
          meals={meals}
          sleepLogs={sleepLogs}
          weightLogs={weightLogs}
          dailyStepsByDate={dailyStepsByDate}
          dailyDayTypesByDate={dailyDayTypesByDate}
          adaptations={adaptations}
          exerciseStats={exerciseStats}
          onApplyCalorieGoal={onApplyCalorieGoal}
        />
      </CollapsibleSection>
    </div>
  );
};
