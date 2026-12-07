import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AppShell } from './components/AppShell';
import { BackgroundScanBanner } from './components/BackgroundScanBanner';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShellSkeleton, TabViewSkeleton } from './components/SkeletonLoaders';
import { UndoToast } from './components/UndoToast';
import { BackgroundScanProvider } from './context/BackgroundScanContext';
import { UndoProvider, useUndo } from './context/UndoContext';

const AuthScreen = lazy(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const FoodView = lazy(() =>
  import('./components/FoodView').then((m) => ({ default: m.FoodView }))
);
const WorkoutView = lazy(() =>
  import('./components/WorkoutView').then((m) => ({ default: m.WorkoutView }))
);
const SleepView = lazy(() =>
  import('./components/SleepView').then((m) => ({ default: m.SleepView }))
);
const ProfileView = lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const AICoachChat = lazy(() =>
  import('./components/AICoachChat').then((m) => ({ default: m.AICoachChat }))
);
import { useAppData } from './hooks/useAppData';
import { runAutopilotSyncApi } from './services/aiApi';
import type {
  AppTab,
  AutoScheduleConfig,
  CalendarDayOverride,
  DayType,
  FoodSubTab,
  MealEntry,
  WorkoutSubTab,
} from './types/app';
import {
  buildAutopilotState,
  buildAutopilotWorkoutAdaptation,
  calculateScienceBackedMacros,
  evaluateAutopilotWorkoutReadiness,
} from './utils/autopilot';
import { getActiveMacroTargets, normalizeWorkoutIndex } from './utils/dayType';
import { applyNeonThemeToDom, normalizeNeonTheme, saveStoredNeonTheme } from './utils/neonTheme';
import { calculateDailySummary } from './utils/nutrition';
import { estimateStepsBurnedKcal } from './utils/steps';
import {
  collectCompletedWorkoutDateKeys,
  resolveScheduledDay,
} from './utils/trainingCalendar';
import { shiftCalendarDateKey } from './utils/weightProgress';

function mapFirestoreSyncErrorToPolish(error: unknown, featureLabel: string): string {
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  let detail = rawMessage;
  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        detail = parsed.error;
      }
    } catch {
      // Keep rawMessage for pattern matching
    }
  }

  if (/permission[-_]denied|Missing or insufficient permissions/i.test(detail)) {
    return `Nie udało się zapisać zmian (${featureLabel} — brak uprawnień Firestore). Odśwież aplikację lub zaloguj się ponownie.`;
  }
  if (/unavailable|client is offline|offline|network|Failed to get document/i.test(detail)) {
    return `Brak połączenia z bazą Firestore. Sprawdź dostęp do internetu i spróbuj ponownie zapisać (${featureLabel}).`;
  }
  if (/unauthenticated|auth/i.test(detail)) {
    return `Twoja sesja wygasła. Zaloguj się ponownie, aby zapisać ustawienia (${featureLabel}).`;
  }
  if (/resource[-_]exhausted|quota/i.test(detail)) {
    return 'Przekroczono dzienny limit zapisów w bazie Firestore. Spróbuj ponownie później.';
  }
  return `Nie udało się zapisać ustawień (${featureLabel}) w bazie danych. Spróbuj ponownie za chwilę.`;
}

function FormaAIApp() {
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [foodSubTab, setFoodSubTab] = useState<FoodSubTab>('journal');
  const [workoutSubTab, setWorkoutSubTab] = useState<WorkoutSubTab>('plans');
  const [autopilotSyncing, setAutopilotSyncing] = useState(false);
  const [autopilotSyncMessage, setAutopilotSyncMessage] = useState<string | null>(null);
  const [autopilotSyncError, setAutopilotSyncError] = useState<string | null>(null);
  const [autopilotToastError, setAutopilotToastError] = useState<string | null>(null);
  const manualDayTypeOverrideDateRef = useRef<string | null>(null);
  const data = useAppData();
  const { pushUndo } = useUndo();

  const handleAddMealWithUndo = useCallback(
    async (mealInput: Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'>) => {
      const created = await data.addMeal(mealInput);
      if (created) {
        pushUndo(`Dodano „${created.title}”`, () => data.deleteMeal(created.id));
      }
    },
    [data.addMeal, data.deleteMeal, pushUndo]
  );

  const handleDeleteMealWithUndo = useCallback(
    async (mealId: string) => {
      const snapshot = data.meals.find((m) => m.id === mealId) || null;
      await data.deleteMeal(mealId);
      if (snapshot) {
        pushUndo(`Usunięto „${snapshot.title}”`, () => data.restoreMeal(snapshot));
      }
    },
    [data.deleteMeal, data.meals, data.restoreMeal, pushUndo]
  );

  const handleDeletePlanWithUndo = useCallback(
    async (planId: string) => {
      const snapshot = data.workoutPlans.find((p) => p.id === planId) || null;
      const wasActive = data.activePlanId === planId;
      await data.deleteWorkoutPlan(planId);
      if (snapshot) {
        pushUndo(`Usunięto plan „${snapshot.name}”`, () =>
          data.restoreWorkoutPlan(snapshot, wasActive)
        );
      }
    },
    [data.activePlanId, data.deleteWorkoutPlan, data.restoreWorkoutPlan, data.workoutPlans, pushUndo]
  );

  useEffect(() => {
    if (!autopilotToastError) return;
    const timer = window.setTimeout(() => {
      setAutopilotToastError(null);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [autopilotToastError]);

  useEffect(() => {
    if (!data.profile?.neonTheme) return;
    const theme = normalizeNeonTheme(data.profile.neonTheme);
    applyNeonThemeToDom(theme);
    saveStoredNeonTheme(theme);
  }, [data.profile?.neonTheme]);

  const handleOpenQuickFill = useCallback(() => {
    setFoodSubTab('quick');
    setActiveTab('food');
  }, []);

  const handleApplyCalorieGoal = useCallback(
    (nextCaloriesGoal: number) =>
      data.updateProfileGoals({ dailyCaloriesGoal: nextCaloriesGoal }),
    [data.updateProfileGoals]
  );

  // Silently warm up secondary lazy-loaded tabs during idle time so switching feels instant
  useEffect(() => {
    if (!data.profile) return;
    const warmUp = () => {
      void import('./components/FoodView');
      void import('./components/WorkoutView');
      void import('./components/SleepView');
      void import('./components/ProfileView');
    };
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(warmUp, { timeout: 2500 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warmUp, 1200);
    return () => window.clearTimeout(timer);
  }, [data.profile]);

  const stepsBurnedKcal = useMemo(
    () => estimateStepsBurnedKcal(data.todaySteps),
    [data.todaySteps]
  );

  const activeMacroTargets = useMemo(
    () => getActiveMacroTargets(data.profile, data.todayDayType.dayType),
    [data.profile, data.todayDayType.dayType]
  );

  const todayCalorieAdjustmentKcal = data.todayCalorieAdjustment?.deltaKcal ?? 0;
  const effectiveBaseCaloriesGoal = Math.max(
    800,
    activeMacroTargets.calories + todayCalorieAdjustmentKcal
  );

  const nutritionSummary = useMemo(() => {
    const goals = {
      dailyCaloriesGoal: activeMacroTargets.calories,
      proteinGoal: activeMacroTargets.protein,
      carbsGoal: activeMacroTargets.carbs,
      fatGoal: activeMacroTargets.fat,
    };
    const bonusKcal = data.profile?.includeStepsInCalorieBudget ? stepsBurnedKcal : 0;
    return calculateDailySummary(
      data.todayMeals,
      goals,
      bonusKcal,
      todayCalorieAdjustmentKcal
    );
  }, [
    activeMacroTargets,
    data.profile?.includeStepsInCalorieBudget,
    data.todayMeals,
    stepsBurnedKcal,
    todayCalorieAdjustmentKcal,
  ]);

  const scienceMacroPlan = useMemo(() => {
    if (!data.profile) return null;
    return calculateScienceBackedMacros({
      profile: data.profile,
      dailyStepsByDate: data.dailyStepsByDate,
      weightLogs: data.weightLogs,
      todayKey: data.todayKey,
    });
  }, [data.dailyStepsByDate, data.profile, data.todayKey, data.weightLogs]);

  const autopilotReadiness = useMemo(
    () =>
      evaluateAutopilotWorkoutReadiness({
        dayType: data.todayDayType.dayType,
        todayKey: data.todayKey,
        latestSleep: data.latestSleep,
        nutritionSummary,
        deloadMode: data.profile?.deloadMode,
      }),
    [
      data.latestSleep,
      data.profile?.deloadMode,
      data.todayDayType.dayType,
      data.todayKey,
      nutritionSummary,
    ]
  );

  const activeWorkoutDay = useMemo(() => {
    const days = data.workoutPlan?.days ?? [];
    if (days.length === 0) return null;
    const idx = normalizeWorkoutIndex(data.profile?.nextWorkoutIndex ?? 0, days.length);
    return days[idx] ?? days[0] ?? null;
  }, [data.profile?.nextWorkoutIndex, data.workoutPlan?.days]);

  const handleApplyAutopilotWorkoutAdjustment = useCallback(async () => {
    if (!activeWorkoutDay || data.todayAdaptation?.status === 'completed') return;
    const adaptationInput = buildAutopilotWorkoutAdaptation({
      activeDay: activeWorkoutDay,
      readiness: autopilotReadiness,
      nutritionSummary,
      latestSleep: data.latestSleep,
    });
    await data.applyAutopilotWorkoutAdjustment(adaptationInput);
    setAutopilotSyncMessage('Zastosowano lżejszą korektę dzisiejszego treningu w zakładce Trening.');
    setAutopilotSyncError(null);
  }, [
    activeWorkoutDay,
    autopilotReadiness,
    data,
    nutritionSummary,
  ]);

  const handleToggleAutopilot = useCallback(
    async (enabled: boolean) => {
      setAutopilotSyncError(null);
      setAutopilotToastError(null);
      try {
        await data.toggleAutopilotMode(enabled);
        setAutopilotSyncMessage(
          enabled
            ? 'Tryb Autopilot AI został włączony — cele kaloryczne i makro zostały przeliczone i zapisane.'
            : 'Tryb Autopilot AI został wyłączony.'
        );
      } catch (error) {
        const polishMsg = mapFirestoreSyncErrorToPolish(error, 'Autopilot AI');
        setAutopilotSyncMessage(null);
        setAutopilotSyncError(polishMsg);
        setAutopilotToastError(polishMsg);
      }
    },
    [data]
  );

  const completedWorkoutDateKeys = useMemo(
    () =>
      collectCompletedWorkoutDateKeys(
        data.exerciseStats,
        data.dailyDayTypesByDate,
        data.adaptations
      ),
    [data.adaptations, data.dailyDayTypesByDate, data.exerciseStats]
  );

  const todaySchedule = useMemo(
    () =>
      resolveScheduledDay({
        dateKey: data.todayKey,
        todayKey: data.todayKey,
        calendarState: data.trainingCalendar,
        plans: data.workoutPlans,
        completedDateKeys: completedWorkoutDateKeys,
      }),
    [completedWorkoutDateKeys, data.todayKey, data.trainingCalendar, data.workoutPlans]
  );

  // Auto-sync today's Day Type (Dzień Treningowy / Nietreningowy) from calendar schedule
  // ONLY when user has not manually overridden today's DayType toggle
  const autoSyncedScheduleRef = useRef<string | null>(null);
  useEffect(() => {
    if (data.dataLoading || !data.profile) return;
    if (todaySchedule.kind !== 'plan' && todaySchedule.kind !== 'rest') return;
    if (manualDayTypeOverrideDateRef.current === data.todayKey) return;
    if (data.hasExplicitTodayDayType) return;

    const desiredDayType: DayType = todaySchedule.kind === 'rest' ? 'rest' : 'training';
    if (data.todayDayType.dayType === desiredDayType) return;

    const syncSig = `${data.todayKey}:${desiredDayType}:${todaySchedule.source}`;
    if (autoSyncedScheduleRef.current === syncSig) return;
    autoSyncedScheduleRef.current = syncSig;

    void data.setTodayDayType(desiredDayType).catch(() => {
      // Błąd auto-synchronizacji w tle jest już zalogowany przez warstwę Firestore.
    });
  }, [
    data,
    todaySchedule.kind,
    todaySchedule.source,
  ]);

  const handleSetDayType = useCallback(
    async (nextDayType: DayType) => {
      manualDayTypeOverrideDateRef.current = data.todayKey;
      setAutopilotToastError(null);
      try {
        await data.setTodayDayType(nextDayType);
      } catch (error) {
        const polishMsg = mapFirestoreSyncErrorToPolish(error, 'Dzień Treningowy / Nietreningowy');
        setAutopilotToastError(polishMsg);
      }
    },
    [data]
  );

  const handleSaveAutoSchedule = useCallback(
    async (config: AutoScheduleConfig) => {
      setAutopilotToastError(null);
      try {
        await data.saveAutoScheduleConfig(config);
        const nextResolved = resolveScheduledDay({
          dateKey: data.todayKey,
          todayKey: data.todayKey,
          calendarState: { ...data.trainingCalendar, autoSchedule: config },
          plans: data.workoutPlans,
          completedDateKeys: completedWorkoutDateKeys,
        });
        if (
          (nextResolved.kind === 'plan' || nextResolved.kind === 'rest') &&
          manualDayTypeOverrideDateRef.current !== data.todayKey
        ) {
          const desired: DayType = nextResolved.kind === 'rest' ? 'rest' : 'training';
          if (data.todayDayType.dayType !== desired) {
            await data.setTodayDayType(desired);
          }
        }
      } catch (error) {
        const polishMsg = mapFirestoreSyncErrorToPolish(error, 'Automatyczny grafik');
        setAutopilotToastError(polishMsg);
        throw error;
      }
    },
    [completedWorkoutDateKeys, data]
  );

  const handleSetCalendarOverride = useCallback(
    async (dateKey: string, override: CalendarDayOverride | null) => {
      setAutopilotToastError(null);
      try {
        await data.setCalendarDayOverride(dateKey, override);
        // When user explicitly edits today's calendar entry, sync today's Day Type immediately
        if (dateKey === data.todayKey && override) {
          const desired: DayType = override.kind === 'rest' ? 'rest' : 'training';
          if (data.todayDayType.dayType !== desired) {
            await data.setTodayDayType(desired);
          }
        }
      } catch (error) {
        const polishMsg = mapFirestoreSyncErrorToPolish(error, 'Kalendarz Treningowy');
        setAutopilotToastError(polishMsg);
        throw error;
      }
    },
    [data]
  );

  const handleStartTodayWorkout = useCallback(async () => {
    if (todaySchedule.kind === 'plan' && todaySchedule.planId) {
      if (todaySchedule.planId !== data.activePlanId) {
        await data.selectActiveWorkoutPlan(todaySchedule.planId);
      }
      if (typeof todaySchedule.dayIndex === 'number') {
        await data.setActiveDayIndex(todaySchedule.dayIndex);
      }
    }
    setWorkoutSubTab('plans');
    setActiveTab('workout');
  }, [data, todaySchedule.dayIndex, todaySchedule.kind, todaySchedule.planId]);

  const handleOpenCalendarFromDashboard = useCallback(() => {
    setWorkoutSubTab('calendar');
    setActiveTab('workout');
  }, []);

  const handleRunAutopilotFullSync = useCallback(async () => {
    if (!data.profile || !scienceMacroPlan || autopilotSyncing) return;
    setAutopilotSyncing(true);
    setAutopilotSyncError(null);
    setAutopilotSyncMessage(null);

    try {
      // Count completed workout sessions in the last 7 days
      const sevenDaysAgo = shiftCalendarDateKey(data.todayKey, -6);
      const completedDateKeys = Object.values(data.dailyDayTypesByDate)
        .filter((entry) => entry.workoutCompleted && entry.dateKey >= sevenDaysAgo && entry.dateKey <= data.todayKey)
        .map((entry) => entry.dateKey)
        .sort();

      const aiResult = await runAutopilotSyncApi({
        profile: {
          gender: data.profile.gender,
          age: data.profile.age,
          heightCm: data.profile.heightCm,
          weightKg: data.profile.weightKg,
          activityLevel: data.profile.activityLevel,
          primaryGoal: data.profile.primaryGoal,
        },
        scienceBaseline: {
          bmrKcal: scienceMacroPlan.bmrKcal,
          tdeeKcal: scienceMacroPlan.tdeeKcal,
          avgSteps7d: scienceMacroPlan.avgSteps7d,
          weightTrendKg: scienceMacroPlan.weightTrendKg ?? 0,
          goalDeltaKcal: scienceMacroPlan.goalDeltaKcal,
          trainingMacros: scienceMacroPlan.trainingMacros,
          restMacros: scienceMacroPlan.restMacros,
        },
        dayType: data.todayDayType.dayType,
        nutritionToday: {
          eatenKcal: nutritionSummary.eatenKcal,
          goalKcal: nutritionSummary.goalKcal,
          eatenProtein: nutritionSummary.eatenProtein,
          goalProtein: nutritionSummary.goalProtein,
          eatenCarbs: nutritionSummary.eatenCarbs,
          goalCarbs: nutritionSummary.goalCarbs,
          eatenFat: nutritionSummary.eatenFat,
          goalFat: nutritionSummary.goalFat,
        },
        latestSleep: data.latestSleep
          ? {
              durationHours: data.latestSleep.durationHours,
              recoveryScore: data.latestSleep.recoveryScore,
              feeling: data.latestSleep.feeling,
              trainingRecommendation: data.latestSleep.trainingRecommendation,
            }
          : null,
        recentWorkoutsSummary: {
          sessionsLast7d: completedDateKeys.length,
          latestSessionDateKey: completedDateKeys[completedDateKeys.length - 1] ?? null,
        },
        activeWorkoutDay:
          data.todayDayType.dayType === 'training' && activeWorkoutDay
            ? {
                name: activeWorkoutDay.name,
                focus: activeWorkoutDay.focus,
                exercises: activeWorkoutDay.exercises,
              }
            : null,
      });

      const nextState = buildAutopilotState({
        todayKey: data.todayKey,
        trigger: 'ai_sync',
        notePl: aiResult.notePl,
        plan: scienceMacroPlan,
      });

      await data.applyAutopilotSyncResult({
        trainingMacros: aiResult.trainingMacros,
        restMacros: aiResult.restMacros,
        autopilotState: nextState,
        enableAutopilot: true,
      });

      let workoutSynced = false;
      if (
        data.todayDayType.dayType === 'training' &&
        activeWorkoutDay &&
        aiResult.workoutDecision.shouldAdjust &&
        aiResult.workoutDecision.adaptedExercises.length > 0 &&
        data.todayAdaptation?.status !== 'completed'
      ) {
        await data.applyAutopilotWorkoutAdjustment({
          baseDayName: activeWorkoutDay.name,
          intensityLevel: aiResult.workoutDecision.intensityLevel,
          rationale: `Autopilot AI: ${aiResult.workoutDecision.rationale}`,
          nutritionContext: `Dziś: ${nutritionSummary.eatenKcal}/${nutritionSummary.goalKcal} kcal (B ${nutritionSummary.eatenProtein}g, W ${nutritionSummary.eatenCarbs}g).`,
          sleepContext: data.latestSleep
            ? `Sen: ${data.latestSleep.durationHours} h · gotowość ${Math.round((data.latestSleep.recoveryScore / 10) * 100)}%.`
            : 'Sen: brak dzisiejszego wpisu.',
          adaptedExercises: aiResult.workoutDecision.adaptedExercises,
        });
        workoutSynced = true;
      }

      setAutopilotSyncMessage(
        workoutSynced
          ? 'Autopilot AI zsynchronizował dietę (Treningowy i Nietreningowy) oraz dostosował dzisiejszy trening.'
          : 'Autopilot AI przeliczył i zsynchronizował oba profile makro oraz sprawdził gotowość treningową.'
      );
    } catch (error) {
      setAutopilotSyncError(
        error instanceof Error
          ? error.message
          : 'Nie udało się uruchomić pełnej synchronizacji Autopilota AI.'
      );
    } finally {
      setAutopilotSyncing(false);
    }
  }, [activeWorkoutDay, autopilotSyncing, data, nutritionSummary, scienceMacroPlan]);

  if (!data.authReady && !data.isDemoMode) {
    return <AppShellSkeleton mode="boot" />;
  }

  if (!data.isAuthenticated) {
    return (
      <Suspense fallback={<AppShellSkeleton mode="boot" />}>
        <AuthScreen
          needsEmailVerification={data.needsEmailVerification}
          pendingEmail={data.firebaseUser?.email}
          onLoginEmail={data.loginWithEmail}
          onRegisterEmail={data.registerWithEmail}
          onLoginGoogle={data.loginWithGoogle}
          onResendVerification={data.resendVerificationEmail}
          onRefreshVerification={data.refreshVerificationStatus}
          onLogout={data.logout}
          onEnterDemo={data.enterDemoMode}
        />
      </Suspense>
    );
  }

  if (!data.profile) {
    return <AppShellSkeleton mode="profile-sync" />;
  }

  return (
    <AppShell
      activeTab={activeTab}
      onChangeTab={setActiveTab}
      displayName={data.profile.displayName}
      isDemoMode={data.isDemoMode}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="min-w-0"
        >
          {activeTab === 'dashboard' && (
            <DashboardView
              todayKey={data.todayKey}
              profile={data.profile}
              effectiveBaseCaloriesGoal={effectiveBaseCaloriesGoal}
              todayDayType={data.todayDayType}
              nutritionSummary={nutritionSummary}
              todayCalorieAdjustment={data.todayCalorieAdjustment}
              dailyCalorieAdjustmentsByDate={data.dailyCalorieAdjustmentsByDate}
              meals={data.meals}
              todayMeals={data.todayMeals}
              workoutPlan={data.workoutPlan}
              adaptations={data.adaptations}
              todayAdaptation={data.todayAdaptation}
              sleepLogs={data.sleepLogs}
              latestSleep={data.latestSleep}
              weightLogs={data.weightLogs}
              dailyStepsByDate={data.dailyStepsByDate}
              dailyDayTypesByDate={data.dailyDayTypesByDate}
              exerciseStats={data.exerciseStats}
              todaySteps={data.todaySteps}
              todayHydration={data.todayHydration}
              scienceMacroPlan={scienceMacroPlan}
              autopilotReadiness={autopilotReadiness}
              autopilotSyncing={autopilotSyncing}
              autopilotSyncMessage={autopilotSyncMessage}
              autopilotSyncError={autopilotSyncError}
              onToggleAutopilot={handleToggleAutopilot}
              onRunAutopilotSync={handleRunAutopilotFullSync}
              onApplyAutopilotWorkoutAdjustment={handleApplyAutopilotWorkoutAdjustment}
              onSetDayType={handleSetDayType}
              onAddSteps={data.addTodaySteps}
              onSetSteps={data.setTodaySteps}
              onToggleIncludeSteps={data.toggleIncludeStepsInBudget}
              onAddWater={data.addTodayWater}
              onAddCaffeine={data.addTodayCaffeine}
              onToggleSupplement={data.toggleTodaySupplement}
              onApplyCalorieGoal={handleApplyCalorieGoal}
              onResetCalorieAdjustments={data.resetCalorieAdjustments}
              onNavigate={setActiveTab}
              onOpenQuickFill={handleOpenQuickFill}
              todaySchedule={todaySchedule}
              onStartTodayWorkout={handleStartTodayWorkout}
              onOpenCalendar={handleOpenCalendarFromDashboard}
            />
          )}

          {activeTab === 'food' && (
            <Suspense fallback={<TabViewSkeleton />}>
              <FoodView
                todayKey={data.todayKey}
                dayType={data.todayDayType.dayType}
                allMeals={data.meals}
                todayMeals={data.todayMeals}
                yesterdayMealsCount={data.yesterdayMeals.length}
                favoriteMeals={data.favoriteMeals}
                nutritionSummary={nutritionSummary}
                todayCalorieAdjustment={data.todayCalorieAdjustment}
                dailyCalorieAdjustmentsByDate={data.dailyCalorieAdjustmentsByDate}
                activeSubTab={foodSubTab}
                onChangeSubTab={setFoodSubTab}
                customQuickProducts={data.customQuickProducts}
                onAddCustomQuickProduct={data.addCustomQuickProduct}
                onDeleteCustomQuickProduct={data.deleteCustomQuickProduct}
                onAddMeal={handleAddMealWithUndo}
                onDeleteMeal={handleDeleteMealWithUndo}
                onToggleFavoriteMeal={data.toggleFavoriteMeal}
                onDeleteFavoriteMeal={data.deleteFavoriteMeal}
                onRelogFavoriteMeal={data.relogFavoriteMeal}
                onCopyYesterdayMeals={data.copyYesterdayMeals}
                onApplySurplusSpread={data.applySurplusSpread}
                onResetCalorieAdjustments={data.resetCalorieAdjustments}
              />
            </Suspense>
          )}

          {activeTab === 'workout' && (
            <Suspense fallback={<TabViewSkeleton />}>
              <WorkoutView
                todayKey={data.todayKey}
                workoutPlan={data.workoutPlan}
                workoutPlans={data.workoutPlans}
                workoutPlansLoaded={data.workoutPlansLoaded}
                activePlanId={data.activePlanId}
                nextWorkoutIndex={data.profile.nextWorkoutIndex}
                todayDayType={data.todayDayType}
                restDayCalorieAdjustment={data.profile.restDayCalorieAdjustment}
                trainingMacros={data.profile.trainingMacros}
                restMacros={data.profile.restMacros}
                nutritionSummary={nutritionSummary}
                sleepLogs={data.sleepLogs}
                latestSleep={data.latestSleep}
                todaySteps={data.todaySteps}
                dailyStepsGoal={data.profile.dailyStepsGoal}
                todayAdaptation={data.todayAdaptation}
                adaptations={data.adaptations}
                dailyDayTypesByDate={data.dailyDayTypesByDate}
                deloadMode={data.profile.deloadMode}
                autopilotEnabled={Boolean(data.profile.autopilotEnabled)}
                autopilotReadiness={autopilotReadiness}
                onApplyAutopilotWorkoutAdjustment={handleApplyAutopilotWorkoutAdjustment}
                customExercises={data.customExercises}
                exerciseStats={data.exerciseStats}
                exerciseNotes={data.exerciseNotes}
                onSetDayType={handleSetDayType}
                onCompleteWorkout={data.completeWorkoutAndAdvanceQueue}
                onSelectActiveDay={data.setActiveDayIndex}
                onSavePlan={data.saveWorkoutPlan}
                onSelectPlan={data.selectActiveWorkoutPlan}
                onCreatePlan={data.createWorkoutPlan}
                onUpdatePlan={data.updateWorkoutPlan}
                onDuplicatePlan={data.duplicateWorkoutPlan}
                onDeletePlan={handleDeletePlanWithUndo}
                onSaveAdaptation={data.saveTodayAdaptation}
                onUpdateAdaptationStatus={data.updateAdaptationStatus}
                onAddCustomExercise={data.addCustomExercise}
                onDeleteCustomExercise={data.deleteCustomExercise}
                onLogExerciseSet={data.logExerciseSet}
                onRestoreExerciseStat={data.restoreExerciseStat}
                onSaveExerciseNote={data.saveExerciseNote}
                onActivateDeload={data.activateDeloadMode}
                onDeactivateDeload={data.deactivateDeloadMode}
                trainingCalendar={data.trainingCalendar}
                activeSubTab={workoutSubTab}
                onChangeSubTab={setWorkoutSubTab}
                onSaveAutoSchedule={handleSaveAutoSchedule}
                onSetCalendarOverride={handleSetCalendarOverride}
                onMarkFreestyleCompleted={data.markFreestyleWorkoutCompleted}
              />
            </Suspense>
          )}

          {activeTab === 'sleep' && (
            <Suspense fallback={<TabViewSkeleton />}>
              <SleepView
                todayKey={data.todayKey}
                sleepHoursGoal={data.profile.sleepHoursGoal}
                sleepLogs={data.sleepLogs}
                todayHydration={data.todayHydration}
                onAddSleepLog={data.addSleepLog}
                onDeleteSleepLog={data.deleteSleepLog}
                onNavigate={setActiveTab}
              />
            </Suspense>
          )}

          {activeTab === 'profile' && (
            <Suspense fallback={<TabViewSkeleton />}>
              <ProfileView
                todayKey={data.todayKey}
                profile={data.profile}
                isDemoMode={data.isDemoMode}
                weightLogs={data.weightLogs}
                exerciseStats={data.exerciseStats}
                scienceMacroPlan={scienceMacroPlan}
                autopilotSyncing={autopilotSyncing}
                autopilotSyncMessage={autopilotSyncMessage}
                autopilotSyncError={autopilotSyncError}
                onToggleAutopilot={handleToggleAutopilot}
                onRunAutopilotSync={handleRunAutopilotFullSync}
                onLogTodayWeight={data.logTodayWeight}
                onUpdateGoals={data.updateProfileGoals}
                onUpdateNeonTheme={data.updateNeonTheme}
                onLogout={data.logout}
              />
            </Suspense>
          )}
        </motion.div>
      </AnimatePresence>

      <BackgroundScanBanner onNavigate={setActiveTab} />
      <UndoToast />

      <Suspense fallback={null}>
        <AICoachChat
          todayKey={data.todayKey}
          dayType={data.todayDayType.dayType}
          profile={data.profile}
          nutritionSummary={nutritionSummary}
          todayMeals={data.todayMeals}
          todaySteps={data.todaySteps}
          latestSleep={data.latestSleep}
          workoutPlan={data.workoutPlan}
          todayAdaptation={data.todayAdaptation}
          messages={data.chatMessages}
          onAddMessage={data.addChatMessage}
          onClearHistory={data.clearChatHistory}
        />
      </Suspense>

      {autopilotToastError && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-1.5rem)] max-w-md rounded-2xl border border-red-500/45 bg-[#160B0E]/95 backdrop-blur-xl px-4 py-3 shadow-[0_16px_40px_rgba(0,0,0,0.65)] flex items-start gap-3"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 1rem)' }}
        >
          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-semibold text-red-200">Błąd zapisu w bazie danych</p>
            <p className="text-xs text-red-100/90 leading-relaxed">{autopilotToastError}</p>
          </div>
          <button
            type="button"
            onClick={() => setAutopilotToastError(null)}
            aria-label="Zamknij powiadomienie o błędzie"
            className="w-7 h-7 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-red-200 shrink-0 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <UndoProvider>
          <BackgroundScanProvider>
            <FormaAIApp />
          </BackgroundScanProvider>
        </UndoProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
