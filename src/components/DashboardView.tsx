import React, { useMemo } from 'react';
import { ArrowRight, Dumbbell, Moon, Sparkles, Utensils, Zap } from 'lucide-react';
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
import { calculateDayVolume } from '../utils/workout';
import type { AutopilotWorkoutReadiness, ScienceMacroPlan } from '../utils/autopilot';
import { AutopilotStatusCard } from './AutopilotStatusCard';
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

  const queuedIdx =
    workoutPlan && workoutPlan.days.length > 0
      ? normalizeWorkoutIndex(profile.nextWorkoutIndex, workoutPlan.days.length)
      : 0;
  const activeDay =
    workoutPlan && workoutPlan.days.length > 0 ? workoutPlan.days[queuedIdx] : null;
  const isRestDay = todayDayType.dayType === 'rest';

  const activeDayVolume = activeDay ? calculateDayVolume(activeDay) : null;
  const recoveryMeta = latestSleep ? getRecoveryMeta(latestSleep.recoveryScore) : null;

  const ringRadius = 30;
  const ringCirc = 2 * Math.PI * ringRadius;
  const recoveryOffset = latestSleep
    ? ringCirc - (latestSleep.recoveryScore / 10) * ringCirc
    : ringCirc;

  return (
    <div className="space-y-6">
      {/* Top Day-Type Toggle (Training / Rest Day) */}
      <DayTypeToggle
        dayType={todayDayType.dayType}
        restDayCalorieAdjustment={profile.restDayCalorieAdjustment}
        trainingMacros={profile.trainingMacros}
        restMacros={profile.restMacros}
        queuedVariantName={activeDay?.name}
        onChange={onSetDayType}
      />

      {/* PULSEFORGE Hero Banner */}
      <section
        aria-label="Powitanie i podsumowanie dnia PULSEFORGE"
        data-day-mode={isRestDay ? 'rest' : 'training'}
        className="relative overflow-hidden rounded-3xl border border-white/[0.08] min-h-[210px] sm:min-h-[240px] flex flex-col justify-end"
      >
        <img
          src="/assets/aistudio/baner_9be092c0.jpg"
          alt="Baner PULSEFORGE"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-70"
        />
        {/* Clean dark bottom fade into #0B0B0E for crisp readability */}
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11, 11, 14, 0.35) 0%, rgba(11, 11, 14, 0.78) 52%, rgba(11, 11, 14, 0.96) 85%, #0B0B0E 100%)',
          }}
        />

        <div className="relative z-10 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-zinc-400 capitalize">{formattedDate}</p>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              Cześć, {profile.displayName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-zinc-300 pt-1">
              <span className="text-white font-semibold">
                {nutritionSummary.eatenKcal} / {nutritionSummary.goalKcal} kcal
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span className="text-zinc-300">B {nutritionSummary.eatenProtein}g</span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span className={latestSleep ? 'text-emerald-400' : 'text-zinc-400'}>
                {latestSleep ? `Regeneracja ${latestSleep.recoveryScore}/10` : 'Sen: brak wpisu'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenQuickFill}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#141418]/90 hover:bg-[#1C1C22] border border-white/[0.12] text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <Zap className="w-4 h-4 text-zinc-300 shrink-0" />
              <span>Szybkie Dopięcie</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('food')}
              className="pf-primary-btn min-h-[46px] px-5 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <Utensils className="w-4 h-4" />
              <span>Dodaj posiłek AI</span>
            </button>
          </div>
        </div>
      </section>

      {/* Animated Apple Fitness Progress Rings */}
      <FitnessRings
        summary={nutritionSummary}
        latestSleep={latestSleep}
        dayType={todayDayType.dayType}
        upcomingAdjustments={upcomingCalorieAdjustments}
        onResetCalorieAdjustments={onResetCalorieAdjustments}
      />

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

      {/* 2-Column Core Performance Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Workout & AI Coach Card */}
        <section className="lg:col-span-7 glass-card rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-zinc-400">
                  {isRestDay
                    ? 'Kolejka FBW wstrzymana · Dzień Nietreningowy'
                    : todayDayType.workoutCompleted
                      ? 'Trening ukończony dziś · Następny w kolejce FBW'
                      : todayAdaptation
                        ? 'Trening dopasowany przez AI Coach'
                        : 'Następny w kolejce FBW'}
                </p>
                <h2 className="text-lg sm:text-xl font-bold text-white mt-1">
                  {!isRestDay && todayAdaptation
                    ? todayAdaptation.baseDayName
                    : activeDay
                      ? activeDay.name
                      : 'Brak aktywnego planu'}
                </h2>
                {isRestDay && activeDay && (
                  <p className="text-xs text-[#67E8F9] mt-1">
                    Ten wariant czeka bez przesunięcia na kolejny Dzień Treningowy.
                  </p>
                )}
              </div>
              <Dumbbell className={`w-5 h-5 shrink-0 mt-1 ${isRestDay ? 'text-[#22D3EE]' : 'text-[#FF5E3A]'}`} />
            </div>

            {todayAdaptation ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-300">
                  <span className="font-semibold text-[#FF5E3A]">
                    {INTENSITY_LABELS[todayAdaptation.intensityLevel]}
                  </span>
                  <span aria-hidden="true" className="text-zinc-500">·</span>
                  <span className="font-mono tabular-nums">
                    {todayAdaptation.adaptedExercises.length} ćwiczeń
                  </span>
                  <span aria-hidden="true" className="text-zinc-500">·</span>
                  <span>
                    Status:{' '}
                    {todayAdaptation.status === 'completed'
                      ? 'Ukończony'
                      : todayAdaptation.status === 'accepted'
                        ? 'Zaakceptowany'
                        : 'Propozycja AI'}
                  </span>
                </div>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  {todayAdaptation.rationale}
                </p>
              </div>
            ) : activeDay ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                  <span>{activeDay.focus}</span>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="font-mono tabular-nums">{activeDay.exercises.length} ćwiczeń</span>
                  {activeDayVolume && (
                    <>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span className="font-mono tabular-nums">{activeDayVolume.totalSets} serii</span>
                    </>
                  )}
                </div>
                <ul className="divide-y divide-white/[0.06] text-sm">
                  {activeDay.exercises.slice(0, 4).map((ex) => (
                    <li key={ex.id} className="py-2.5 flex items-center justify-between gap-3">
                      <span className="text-zinc-200 truncate">{ex.name}</span>
                      <span className="font-mono tabular-nums text-xs text-zinc-400 whitespace-nowrap shrink-0">
                        {ex.sets}×{ex.reps} · {ex.weightKg} kg
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-zinc-400">
                Dodaj lub wklej własny plan treningowy, aby AI Coach mógł dopasowywać go każdego dnia.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={() => onNavigate('workout')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-sm font-medium text-white flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-[#FF5E3A]" />
              <span>{todayAdaptation ? 'Zobacz korekty AI' : 'Dopasuj trening przez AI'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* Sleep & Recovery Card */}
        <section className="lg:col-span-5 glass-card rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-zinc-400">Ostatnia regeneracja i sen</p>
                <h2 className="text-lg sm:text-xl font-bold text-white mt-1">
                  {latestSleep ? recoveryMeta?.label : 'Brak wpisu o śnie'}
                </h2>
              </div>
              <Moon className="w-5 h-5 text-[#10B981] shrink-0 mt-1" />
            </div>

            {latestSleep ? (
              <div className="space-y-4">
                <div className="flex items-center gap-4">
                  <div className="relative w-[76px] h-[76px] shrink-0 flex items-center justify-center">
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
                    <span className="absolute font-mono tabular-nums text-lg font-bold text-white">
                      {latestSleep.recoveryScore}/10
                    </span>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <p className="font-mono tabular-nums text-xl font-bold text-white">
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

                <div className="rounded-2xl bg-black/30 border border-white/[0.07] p-3.5 space-y-1">
                  <p className="text-xs font-medium text-[#10B981]">Wskazówka dla treningu</p>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {latestSleep.trainingRecommendation}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-zinc-400 leading-relaxed">
                Zapisz godziny snu lub wgraj zrzut ekranu z aplikacji monitorującej sen, aby ocenić regenerację (1–10) i zasilić AI Coacha.
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={() => onNavigate('sleep')}
              className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-sm font-medium text-white flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <span>{latestSleep ? 'Zaktualizuj sen' : 'Dodaj wpis o śnie'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </div>

      {/* Today's Meals Quick List */}
      <section className="glass-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-white">Dzisiejsze posiłki</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {todayMeals.length === 0
                ? 'Nie zapisano jeszcze żadnego posiłku dzisiaj'
                : `${formatMealCountPolish(todayMeals.length, 'saved')} w dzienniku`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('food')}
            className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-[#FF5E3A] hover:underline whitespace-nowrap"
          >
            Pełny dziennik
          </button>
        </div>

        {todayMeals.length > 0 && (
          <ul className="divide-y divide-white/[0.07]">
            {todayMeals.map((meal) => (
              <li key={meal.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{meal.title}</p>
                  <p className="text-xs text-zinc-400 mt-0.5">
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

      {/* Bottom Section: Konsekwencja (30 dni) Heatmap + Raport Tygodnia (AI) */}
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
    </div>
  );
};
