import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Calculator,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Dumbbell,
  Footprints,
  LayoutGrid,
  Loader2,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  Repeat2,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  createBlankWorkoutPlanDraft,
  summarizeWorkoutPlan,
} from '../data/workoutPlanTemplates';
import {
  adaptWorkoutApi,
  analyzeExercisePlateauApi,
  suggestExerciseAlternativesApi,
  suggestExerciseWeightApi,
} from '../services/aiApi';
import {
  INTENSITY_LABELS,
  MUSCLE_GROUP_COLORS,
  MUSCLE_GROUP_EMOJIS,
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUP_ORDER,
  MUSCLE_GROUP_SHORT_LABELS,
  type AutoScheduleConfig,
  type CalendarDayOverride,
  type DailyDayType,
  type DayType,
  type DeloadModeState,
  type ExerciseAlternativeOption,
  type ExerciseLibraryItem,
  type ExerciseStat,
  type MacroTargets,
  type MuscleGroup,
  type PlateauAuditResponse,
  type SessionExerciseSwap,
  type SleepLog,
  type TrainingCalendarState,
  type WorkoutAdaptation,
  type WorkoutDay,
  type WorkoutExercise,
  type WorkoutPlan,
  type WorkoutSubTab,
} from '../types/app';
import { getNextWorkoutIndex, normalizeWorkoutIndex } from '../utils/dayType';
import {
  buildSessionSwappedExercise,
  resolveSessionExercises,
} from '../utils/exerciseNotes';
import {
  formatWeightKg,
  normalizeExerciseKey,
  parseDefaultRepsNumber,
  sanitizeReps,
  sanitizeWeightKg,
} from '../utils/exerciseStats';
import { triggerHaptic, triggerPrHaptic } from '../utils/haptics';
import {
  classifyExercise,
  createWorkoutExerciseFromLibrary,
  inferMuscleGroupFromName,
  replaceExerciseInDay,
} from '../utils/exercises';
import { isRearDeltExerciseName, normalizePolishExerciseText } from '../utils/exerciseClassifier';
import type { DailyNutritionSummary } from '../utils/nutrition';
import { estimateStepsBurnedKcal, formatPolishNumber } from '../utils/steps';
import {
  calculateDayVolume,
  createEmptyDay,
  createEmptyExercise,
  makeSafeId,
} from '../utils/workout';
import {
  addBackupExerciseToExercise,
  cycleBackupSwap,
  MAX_BACKUP_EXERCISES,
  mergeImportedWorkoutDays,
  removeBackupExerciseFromExercise,
} from '../utils/workoutBackups';
import { useVoiceRecognition } from '../hooks/useVoiceRecognition';
import {
  applyDeloadScalingToExercises,
  detectAllExercisePlateaus,
  detectSystemicDeloadNeed,
  getDeloadDaysRemaining,
  isDeloadModeActive,
  type ExercisePlateauInfo,
} from '../utils/plateauDeload';
import type { AutopilotWorkoutReadiness } from '../utils/autopilot';
import { parsePolishWorkoutSetTranscript } from '../utils/voiceQuickLog';
import {
  resolveCopyPreviousSetTarget,
  resolveLastSessionSetHint,
} from '../utils/convenience';
import { useBackgroundScan } from '../context/BackgroundScanContext';
import { useUndo } from '../context/UndoContext';
import { AiSwapAlternativesPanel } from './AiSwapAlternativesPanel';
import { CollapsibleSection } from './CollapsibleSection';
import { DayTypeToggle } from './DayTypeToggle';
import { DeloadBanner } from './DeloadBanner';
import { ExerciseLibraryModal } from './ExerciseLibraryModal';
import { ExerciseTechNoteField } from './ExerciseTechNoteField';
import { FreestyleWorkoutModal } from './FreestyleWorkoutModal';
import { GymHudMode } from './GymHudMode';
import { MuscleRecoveryMapCard } from './MuscleRecoveryMapCard';
import { PlanLibraryModal } from './PlanLibraryModal';
import { PlanListSkeleton } from './SkeletonLoaders';
import { PlateCalculatorSheet } from './PlateCalculatorSheet';
import { PlateauAuditPanel } from './PlateauAuditPanel';
import { TrainingCalendarView } from './TrainingCalendarView';
import {
  VoiceErrorNotice,
  VoiceListeningIndicator,
  VoiceMicButton,
} from './VoiceMicButton';
import {
  WorkoutPlanEditorModal,
  type WorkoutPlanEditorDraft,
} from './WorkoutPlanEditorModal';
import {
  WorkoutPlanImporterModal,
  type ImportSaveMode,
} from './WorkoutPlanImporterModal';

interface WorkoutViewProps {
  todayKey: string;
  workoutPlan: WorkoutPlan | null;
  workoutPlans: WorkoutPlan[];
  workoutPlansLoaded: boolean;
  activePlanId: string;
  nextWorkoutIndex: number;
  todayDayType: DailyDayType;
  restDayCalorieAdjustment: number;
  trainingMacros?: MacroTargets;
  restMacros?: MacroTargets;
  nutritionSummary: DailyNutritionSummary;
  sleepLogs: SleepLog[];
  latestSleep: SleepLog | null;
  todaySteps: number;
  dailyStepsGoal: number;
  todayAdaptation: WorkoutAdaptation | null;
  adaptations?: Record<string, WorkoutAdaptation>;
  dailyDayTypesByDate?: Record<string, DailyDayType>;
  deloadMode?: DeloadModeState;
  autopilotEnabled?: boolean;
  autopilotReadiness?: AutopilotWorkoutReadiness;
  onApplyAutopilotWorkoutAdjustment?: () => Promise<void>;
  customExercises: ExerciseLibraryItem[];
  exerciseStats: Record<string, ExerciseStat>;
  exerciseNotes: Record<string, string>;
  onSetDayType: (dayType: DayType) => Promise<void>;
  onCompleteWorkout: (
    totalDays: number,
    completedVariantName: string
  ) => Promise<{ advanced: boolean; nextIndex: number }>;
  onSelectActiveDay: (index: number) => Promise<void>;
  onSavePlan: (plan: Pick<WorkoutPlan, 'name' | 'notes' | 'days'>) => Promise<void>;
  onSelectPlan: (planId: string) => Promise<void>;
  onCreatePlan: (plan: Pick<WorkoutPlan, 'name' | 'notes' | 'days'>) => Promise<WorkoutPlan>;
  onUpdatePlan: (
    planId: string,
    plan: Pick<WorkoutPlan, 'name' | 'notes' | 'days'>
  ) => Promise<void>;
  onDuplicatePlan: (planId: string) => Promise<WorkoutPlan | null>;
  onDeletePlan: (planId: string) => Promise<void>;
  onSaveAdaptation: (
    adaptation: Omit<WorkoutAdaptation, 'id' | 'userId' | 'dateKey' | 'status'>
  ) => Promise<void>;
  onUpdateAdaptationStatus: (status: 'accepted' | 'completed') => Promise<void>;
  onAddCustomExercise: (
    input: Omit<ExerciseLibraryItem, 'id' | 'isCustom' | 'userId'>
  ) => Promise<ExerciseLibraryItem>;
  onDeleteCustomExercise: (exerciseId: string) => Promise<void>;
  onLogExerciseSet: (input: {
    exerciseName: string;
    weightKg: number;
    reps: number;
  }) => Promise<{ stat: ExerciseStat; previousStat?: ExerciseStat | null; isNewPr: boolean }>;
  onRestoreExerciseStat?: (exerciseKey: string, previousStat: ExerciseStat | null) => Promise<void>;
  onSaveExerciseNote: (exerciseName: string, note: string) => Promise<void>;
  onActivateDeload: () => Promise<void>;
  onDeactivateDeload: () => Promise<void>;
  trainingCalendar: TrainingCalendarState;
  activeSubTab?: WorkoutSubTab;
  onChangeSubTab?: (tab: WorkoutSubTab) => void;
  onSaveAutoSchedule: (config: AutoScheduleConfig) => Promise<void>;
  onSetCalendarOverride: (dateKey: string, override: CalendarDayOverride | null) => Promise<void>;
  onMarkFreestyleCompleted: (sessionName: string) => Promise<void>;
}

const ROTATION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export const WorkoutView: React.FC<WorkoutViewProps> = ({
  todayKey,
  workoutPlan,
  workoutPlans,
  workoutPlansLoaded,
  activePlanId,
  nextWorkoutIndex,
  todayDayType,
  restDayCalorieAdjustment,
  trainingMacros,
  restMacros,
  nutritionSummary,
  sleepLogs,
  latestSleep,
  todaySteps,
  dailyStepsGoal,
  todayAdaptation,
  adaptations,
  dailyDayTypesByDate,
  deloadMode,
  autopilotEnabled = false,
  autopilotReadiness,
  onApplyAutopilotWorkoutAdjustment,
  customExercises,
  exerciseStats,
  exerciseNotes,
  onSetDayType,
  onCompleteWorkout,
  onSelectActiveDay,
  onSavePlan,
  onSelectPlan,
  onCreatePlan,
  onUpdatePlan,
  onDuplicatePlan,
  onDeletePlan,
  onSaveAdaptation,
  onUpdateAdaptationStatus,
  onAddCustomExercise,
  onDeleteCustomExercise,
  onLogExerciseSet,
  onRestoreExerciseStat,
  onSaveExerciseNote,
  onActivateDeload,
  onDeactivateDeload,
  trainingCalendar,
  activeSubTab,
  onChangeSubTab,
  onSaveAutoSchedule,
  onSetCalendarOverride,
  onMarkFreestyleCompleted,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<WorkoutSubTab>('plans');
  const currentSubTab = activeSubTab ?? internalSubTab;
  const setSubTab = (tab: WorkoutSubTab) => {
    setInternalSubTab(tab);
    onChangeSubTab?.(tab);
  };
  const [freestyleOpen, setFreestyleOpen] = useState(false);
  const [freestyleInitialDay, setFreestyleInitialDay] = useState<WorkoutDay | null>(null);
  const [planName, setPlanName] = useState(workoutPlan?.name || '');
  const [planNotes, setPlanNotes] = useState(workoutPlan?.notes || '');
  const [days, setDays] = useState<WorkoutDay[]>(workoutPlan?.days || []);
  const [selectedDayIdx, setSelectedDayIdx] = useState(() =>
    normalizeWorkoutIndex(nextWorkoutIndex, workoutPlan?.days.length || 1)
  );
  const [showManualPicker, setShowManualPicker] = useState(false);

  // Plan Management Modals & Actions
  const [planLibraryOpen, setPlanLibraryOpen] = useState(false);
  const [planEditorState, setPlanEditorState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    planId?: string;
    heading?: string;
    subheading?: string;
    draft: WorkoutPlanEditorDraft | null;
  }>({ open: false, mode: 'create', draft: null });
  const [planToDelete, setPlanToDelete] = useState<WorkoutPlan | null>(null);
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null);
  const [duplicatingPlanId, setDuplicatingPlanId] = useState<string | null>(null);
  const [planActionNotice, setPlanActionNotice] = useState<string | null>(null);
  const lastSyncedPlanIdRef = useRef<string>(workoutPlan?.id || '');
  const [completingWorkout, setCompletingWorkout] = useState(false);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);
  const [editingExerciseId, setEditingExerciseId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [adapting, setAdapting] = useState(false);
  const [adaptError, setAdaptError] = useState<string | null>(null);
  const [applyingAutopilotAdj, setApplyingAutopilotAdj] = useState(false);
  const [dismissedAutopilotBanner, setDismissedAutopilotBanner] = useState(false);

  // Gym HUD Mode + PR tracking + AI Weight Suggestions
  const [hudMode, setHudMode] = useState(false);
  const [hudStartIndex, setHudStartIndex] = useState(0);
  const [sessionSetsDone, setSessionSetsDone] = useState<Record<string, number>>({});
  const [lastLoggedSetByExId, setLastLoggedSetByExId] = useState<
    Record<string, { weightKg: number; reps: number }>
  >({});
  const [recentPrKeys, setRecentPrKeys] = useState<Record<string, boolean>>({});
  const { pushUndo } = useUndo();
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, { weight: string; reps: string }>>({});
  const [loggingExId, setLoggingExId] = useState<string | null>(null);
  const [plateCalcTarget, setPlateCalcTarget] = useState<{
    exerciseId: string;
    exerciseName: string;
    weightKg: number;
  } | null>(null);

  const [aiSuggestions, setAiSuggestions] = useState<Record<string, string>>({});
  const [loadingSuggestionKey, setLoadingSuggestionKey] = useState<string | null>(null);
  const [suggestionErrorKey, setSuggestionErrorKey] = useState<string | null>(null);
  const [suggestionErrorMsg, setSuggestionErrorMsg] = useState<string | null>(null);

  // Today-only session AI exercise swaps (never overwrites saved Firestore workoutPlan)
  const [sessionSwaps, setSessionSwaps] = useState<Record<string, SessionExerciseSwap>>({});
  const [aiSwapOpenExId, setAiSwapOpenExId] = useState<string | null>(null);
  const [aiSwapOptions, setAiSwapOptions] = useState<Record<string, ExerciseAlternativeOption[]>>({});
  const [aiSwapLoadingExId, setAiSwapLoadingExId] = useState<string | null>(null);
  const [aiSwapErrorExId, setAiSwapErrorExId] = useState<string | null>(null);
  const [aiSwapErrorMsg, setAiSwapErrorMsg] = useState<string | null>(null);

  // Exercise Library Modal state
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryMode, setLibraryMode] = useState<'browse' | 'add' | 'replace' | 'backup'>('browse');
  const [libraryFilterGroup, setLibraryFilterGroup] = useState<MuscleGroup | 'all'>('all');
  const [replaceTargetEx, setReplaceTargetEx] = useState<WorkoutExercise | null>(null);
  const [manualBackupDrafts, setManualBackupDrafts] = useState<Record<string, string>>({});

  // AI Workout Plan Importer modal (Text / Screenshot + Editable Preview)
  const [showImporterModal, setShowImporterModal] = useState(false);
  const { pendingIntent: bgScanIntent, clearIntent: clearBgScanIntent } = useBackgroundScan();

  useEffect(() => {
    if (!bgScanIntent || bgScanIntent.kind !== 'plan_photo') return;
    if (onChangeSubTab) {
      onChangeSubTab('plans');
    } else {
      setInternalSubTab('plans');
    }
    setShowImporterModal(true);
    clearBgScanIntent();
  }, [bgScanIntent, clearBgScanIntent, onChangeSubTab]);

  // AI Plateau Mini-Audit state
  const [plateauAuditOpenExId, setPlateauAuditOpenExId] = useState<string | null>(null);
  const [plateauAuditResults, setPlateauAuditResults] = useState<Record<string, PlateauAuditResponse>>({});
  const [plateauAuditLoadingKey, setPlateauAuditLoadingKey] = useState<string | null>(null);
  const [plateauAuditErrorKey, setPlateauAuditErrorKey] = useState<string | null>(null);
  const [plateauAuditErrorMsg, setPlateauAuditErrorMsg] = useState<string | null>(null);

  // Voice Quick-Log state for inline set inputs
  const [voiceTargetExId, setVoiceTargetExId] = useState<string | null>(null);
  const voiceTargetExRef = useRef<WorkoutExercise | null>(null);
  const [voiceSetFeedback, setVoiceSetFeedback] = useState<{
    exId: string;
    transcript: string;
    weightKg: number | null;
    reps: number | null;
    unmatched: boolean;
  } | null>(null);

  useEffect(() => {
    const incomingId = workoutPlan?.id || '';
    const switchedPlan = incomingId !== lastSyncedPlanIdRef.current;

    if (!workoutPlan) {
      lastSyncedPlanIdRef.current = '';
      setPlanName('');
      setPlanNotes('');
      setDays([]);
      setDirty(false);
      setEditingExerciseId(null);
      setSessionSwaps({});
      setInlineDrafts({});
      setHudMode(false);
      return;
    }

    if (switchedPlan || !dirty) {
      lastSyncedPlanIdRef.current = incomingId;
      setPlanName(workoutPlan.name);
      setPlanNotes(workoutPlan.notes);
      setDays(workoutPlan.days.length > 0 ? workoutPlan.days : [createEmptyDay(0)]);
      if (switchedPlan) {
        setDirty(false);
        setSavedNotice(false);
        setEditingExerciseId(null);
        setSessionSwaps({});
        setInlineDrafts({});
        setAiSwapOpenExId(null);
        setSelectedDayIdx(0);
      }
    }
  }, [workoutPlan, dirty]);

  useEffect(() => {
    setSelectedDayIdx(normalizeWorkoutIndex(nextWorkoutIndex, Math.max(1, days.length)));
  }, [nextWorkoutIndex, days.length]);

  const isDeloadActive = isDeloadModeActive(deloadMode, todayKey);
  const deloadDaysRemaining = getDeloadDaysRemaining(deloadMode, todayKey);

  useEffect(() => {
    setInlineDrafts({});
  }, [isDeloadActive]);

  const fatigueReport = useMemo(
    () =>
      detectSystemicDeloadNeed({
        todayKey,
        sleepLogs,
        dailyDayTypesByDate: dailyDayTypesByDate || {},
        adaptations: adaptations || {},
        exerciseStats,
      }),
    [todayKey, sleepLogs, dailyDayTypesByDate, adaptations, exerciseStats]
  );

  const plateauMap = useMemo(
    () => detectAllExercisePlateaus(exerciseStats),
    [exerciseStats]
  );

  const currentDay = days[selectedDayIdx] || days[0];
  const baseSessionExercises = currentDay
    ? resolveSessionExercises(currentDay.exercises, sessionSwaps)
    : [];
  const baseSessionExerciseById = useMemo(() => {
    const map: Record<string, WorkoutExercise> = {};
    for (const ex of baseSessionExercises) {
      map[ex.id] = ex;
    }
    return map;
  }, [baseSessionExercises]);

  const effectiveExercises = applyDeloadScalingToExercises(
    baseSessionExercises,
    deloadMode,
    todayKey
  );
  const effectiveCurrentDay: WorkoutDay | undefined = currentDay
    ? { ...currentDay, exercises: effectiveExercises }
    : undefined;
  const nextQueuedIdx = getNextWorkoutIndex(selectedDayIdx, days.length);
  const upcomingDay = days.length > 1 ? days[nextQueuedIdx] : currentDay;
  const isRestDay = todayDayType.dayType === 'rest';
  const dayVolume = effectiveCurrentDay
    ? calculateDayVolume(effectiveCurrentDay)
    : { totalSets: 0, estimatedTonnageKg: 0 };
  const stepsBurnedKcal = estimateStepsBurnedKcal(todaySteps);

  const persistPlanImmediately = async (nextName: string, nextNotes: string, nextDays: WorkoutDay[]) => {
    setSavingPlan(true);
    try {
      await onSavePlan({ name: nextName, notes: nextNotes, days: nextDays });
      setDirty(false);
      setSavedNotice(true);
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSelectDay = (idx: number) => {
    setSelectedDayIdx(idx);
    setEditingExerciseId(null);
    setCompletionBanner(null);
    void onSelectActiveDay(idx);
  };

  const handleFinishWorkout = async () => {
    if (completingWorkout || isRestDay || !currentDay) return;
    setCompletingWorkout(true);
    setCompletionBanner(null);
    try {
      const finishedName = currentDay.name;
      const result = await onCompleteWorkout(days.length, finishedName);
      if (result.advanced) {
        const nextVariant = days[result.nextIndex];
        setSelectedDayIdx(result.nextIndex);
        setSessionSwaps({});
        setAiSwapOpenExId(null);
        setCompletionBanner(
          nextVariant
            ? `Trening „${finishedName}” zakończony! Następny w kolejce: ${nextVariant.name}.`
            : `Trening „${finishedName}” zakończony!`
        );
        if (todayAdaptation && todayAdaptation.status !== 'completed') {
          void onUpdateAdaptationStatus('completed');
        }
      }
    } finally {
      setCompletingWorkout(false);
    }
  };

  const updateCurrentDay = (updater: (day: WorkoutDay) => WorkoutDay) => {
    setDays((prev) => prev.map((d, i) => (i === selectedDayIdx ? updater(d) : d)));
    setDirty(true);
    setSavedNotice(false);
  };

  const handleAddVariantDay = async () => {
    if (days.length >= 14) return;
    const nextIdx = days.length;
    const letter = ROTATION_LETTERS[nextIdx] || String(nextIdx + 1);
    const newDay: WorkoutDay = {
      id: makeSafeId('day'),
      name: `Dzień ${letter}`,
      focus: 'Trening siłowy',
      exercises: [createEmptyExercise('Nowe ćwiczenie')],
    };
    const nextDays = [...days, newDay];
    setDays(nextDays);
    setSelectedDayIdx(nextIdx);
    setEditingExerciseId(null);
    void onSelectActiveDay(nextIdx);
    await persistPlanImmediately(planName, planNotes, nextDays);
  };

  const handleDeleteCurrentDay = async () => {
    if (days.length <= 1) return;
    const nextDays = days.filter((_, i) => i !== selectedDayIdx);
    const nextIdx = Math.max(0, selectedDayIdx - 1);
    setDays(nextDays);
    setSelectedDayIdx(nextIdx);
    setEditingExerciseId(null);
    void onSelectActiveDay(nextIdx);
    await persistPlanImmediately(planName, planNotes, nextDays);
  };

  const handleOpenCreateBlankPlan = () => {
    setPlanEditorState({
      open: true,
      mode: 'create',
      heading: 'Stwórz własny plan treningowy',
      subheading: 'Dodaj dni, ćwiczenia, serie, powtórzenia, partie mięśniowe i kliknij „Zapisz plan”.',
      draft: createBlankWorkoutPlanDraft(),
    });
  };

  const handleOpenEditPlan = (plan: WorkoutPlan) => {
    setPlanEditorState({
      open: true,
      mode: 'edit',
      planId: plan.id,
      heading: `Edytuj plan: ${plan.name}`,
      subheading: 'Zmień nazwę, dni, ćwiczenia, serie, ciężary, partie mięśniowe lub zamienniki.',
      draft: {
        name: plan.name,
        notes: plan.notes,
        days: plan.days,
      },
    });
  };

  const handleOpenDraftFromLibrary = (
    draft: WorkoutPlanEditorDraft,
    meta: { heading: string; subheading: string }
  ) => {
    setPlanEditorState({
      open: true,
      mode: 'create',
      heading: meta.heading,
      subheading: meta.subheading,
      draft,
    });
  };

  const handleSaveFromPlanEditor = async (
    nextPlan: Pick<WorkoutPlan, 'name' | 'notes' | 'days'>
  ) => {
    if (planEditorState.mode === 'edit' && planEditorState.planId) {
      await onUpdatePlan(planEditorState.planId, nextPlan);
      setPlanActionNotice(`Zapisano zmiany w planie „${nextPlan.name}”.`);
    } else {
      await onCreatePlan(nextPlan);
      setPlanActionNotice(`Dodano plan „${nextPlan.name}” do Moich planów.`);
    }
  };

  const handleDuplicatePlanClick = async (plan: WorkoutPlan) => {
    if (duplicatingPlanId) return;
    setDuplicatingPlanId(plan.id);
    setPlanActionNotice(null);
    try {
      const created = await onDuplicatePlan(plan.id);
      if (created) {
        setPlanActionNotice(`Zduplikowano plan jako „${created.name}”.`);
      }
    } finally {
      setDuplicatingPlanId(null);
    }
  };

  const handleConfirmDeletePlan = async () => {
    if (!planToDelete || deletingPlanId) return;
    const target = planToDelete;
    setDeletingPlanId(target.id);
    setPlanActionNotice(null);
    try {
      await onDeletePlan(target.id);
      setPlanToDelete(null);
      setPlanActionNotice(`Usunięto plan „${target.name}”.`);
    } finally {
      setDeletingPlanId(null);
    }
  };

  const resolveDisplayClassification = (ex: Pick<WorkoutExercise, 'name' | 'muscleGroup'>) => {
    const safeExplicit =
      ex.muscleGroup === 'klatka' && isRearDeltExerciseName(normalizePolishExerciseText(ex.name))
        ? 'barki'
        : ex.muscleGroup;
    return classifyExercise(ex.name, safeExplicit);
  };

  const handleQuickOverrideMuscleGroup = async (exId: string, nextGroup: MuscleGroup) => {
    triggerHaptic(8);
    const nextDays = days.map((d, i) =>
      i === selectedDayIdx
        ? {
            ...d,
            exercises: d.exercises.map((ex) =>
              ex.id === exId ? { ...ex, muscleGroup: nextGroup } : ex
            ),
          }
        : d
    );
    setDays(nextDays);
    setSessionSwaps((prev) => {
      const swap = prev[exId];
      if (!swap) return prev;
      return {
        ...prev,
        [exId]: {
          ...swap,
          original: { ...swap.original, muscleGroup: nextGroup },
          swapped: { ...swap.swapped, muscleGroup: nextGroup },
        },
      };
    });
    await persistPlanImmediately(planName, planNotes, nextDays);
  };

  const handleUpdateExercise = (
    exId: string,
    field: keyof WorkoutExercise,
    rawValue: string
  ) => {
    updateCurrentDay((day) => ({
      ...day,
      exercises: day.exercises.map((ex) => {
        if (ex.id !== exId) return ex;
        if (field === 'name') {
          const nextName = rawValue.slice(0, 100);
          const inferred = classifyExercise(nextName);
          return {
            ...ex,
            name: nextName,
            muscleGroup: inferred.matchedRule ? inferred.primary : ex.muscleGroup,
          };
        }
        if (field === 'muscleGroup') return { ...ex, muscleGroup: rawValue as MuscleGroup };
        if (field === 'cue') return { ...ex, cue: rawValue.slice(0, 300) };
        if (field === 'reps') return { ...ex, reps: rawValue.slice(0, 30) };
        const num = parseFloat(rawValue);
        if (field === 'sets') {
          return { ...ex, sets: Number.isFinite(num) ? Math.max(1, Math.min(20, Math.round(num))) : 1 };
        }
        if (field === 'weightKg') {
          return { ...ex, weightKg: Number.isFinite(num) ? Math.max(0, Math.min(500, num)) : 0 };
        }
        if (field === 'restSec') {
          return { ...ex, restSec: Number.isFinite(num) ? Math.max(15, Math.min(600, Math.round(num))) : 60 };
        }
        return ex;
      }),
    }));
  };

  const handleAddEmptyExercise = () => {
    const created = createEmptyExercise();
    updateCurrentDay((day) => ({
      ...day,
      exercises: [...day.exercises, created],
    }));
    setEditingExerciseId(created.id);
  };

  const handleRemoveExercise = async (exId: string) => {
    const nextDays = days.map((d, i) =>
      i === selectedDayIdx ? { ...d, exercises: d.exercises.filter((ex) => ex.id !== exId) } : d
    );
    setDays(nextDays);
    if (editingExerciseId === exId) setEditingExerciseId(null);
    await persistPlanImmediately(planName, planNotes, nextDays);
  };

  const handleOpenLibraryBrowse = () => {
    setLibraryMode('browse');
    setLibraryFilterGroup('all');
    setReplaceTargetEx(null);
    setLibraryOpen(true);
  };

  const handleOpenLibraryAdd = () => {
    setLibraryMode('add');
    setLibraryFilterGroup('all');
    setReplaceTargetEx(null);
    setLibraryOpen(true);
  };

  const handleOpenLibraryReplace = (ex: WorkoutExercise) => {
    const group = resolveDisplayClassification(ex).primary;
    setLibraryMode('replace');
    setLibraryFilterGroup(group);
    setReplaceTargetEx(ex);
    setLibraryOpen(true);
  };

  const handleOpenLibraryBackup = (ex: WorkoutExercise) => {
    const group = resolveDisplayClassification(ex).primary;
    setLibraryMode('backup');
    setLibraryFilterGroup(group);
    setReplaceTargetEx(ex);
    setLibraryOpen(true);
  };

  const handleSelectFromLibrary = async (item: ExerciseLibraryItem) => {
    if (libraryMode === 'replace' && replaceTargetEx) {
      const nextDays = days.map((d, i) =>
        i === selectedDayIdx ? replaceExerciseInDay(d, replaceTargetEx.id, item) : d
      );
      setDays(nextDays);
      setLibraryOpen(false);
      setReplaceTargetEx(null);
      await persistPlanImmediately(planName, planNotes, nextDays);
      return;
    }

    if (libraryMode === 'backup' && replaceTargetEx) {
      let updatedTarget: WorkoutExercise | null = null;
      const nextDays = days.map((d, i) =>
        i === selectedDayIdx
          ? {
              ...d,
              exercises: d.exercises.map((ex) => {
                if (ex.id !== replaceTargetEx.id) return ex;
                updatedTarget = addBackupExerciseToExercise(ex, {
                  name: item.name,
                  muscleGroup: item.muscleGroup,
                  cue: item.cue,
                });
                return updatedTarget;
              }),
            }
          : d
      );
      setDays(nextDays);
      if (updatedTarget) {
        setReplaceTargetEx(updatedTarget);
        if (((updatedTarget as WorkoutExercise).backupExercises?.length || 0) >= MAX_BACKUP_EXERCISES) {
          setLibraryOpen(false);
          setReplaceTargetEx(null);
        }
      } else {
        setLibraryOpen(false);
        setReplaceTargetEx(null);
      }
      await persistPlanImmediately(planName, planNotes, nextDays);
      return;
    }

    const newExercise = createWorkoutExerciseFromLibrary(item, 0);
    const nextDays = days.map((d, i) =>
      i === selectedDayIdx ? { ...d, exercises: [...d.exercises, newExercise] } : d
    );
    setDays(nextDays);
    setLibraryOpen(false);
    await persistPlanImmediately(planName, planNotes, nextDays);
  };

  const handleAddManualBackup = async (plannedEx: WorkoutExercise) => {
    const rawName = (manualBackupDrafts[plannedEx.id] || '').trim();
    if (!rawName) return;
    const nextDays = days.map((d, i) =>
      i === selectedDayIdx
        ? {
            ...d,
            exercises: d.exercises.map((ex) =>
              ex.id === plannedEx.id
                ? addBackupExerciseToExercise(ex, {
                    name: rawName,
                    muscleGroup: plannedEx.muscleGroup || inferMuscleGroupFromName(rawName),
                  })
                : ex
            ),
          }
        : d
    );
    setDays(nextDays);
    setManualBackupDrafts((prev) => ({ ...prev, [plannedEx.id]: '' }));
    await persistPlanImmediately(planName, planNotes, nextDays);
  };

  const handleRemoveBackup = async (exerciseId: string, backupId: string) => {
    const nextDays = days.map((d, i) =>
      i === selectedDayIdx
        ? {
            ...d,
            exercises: d.exercises.map((ex) =>
              ex.id === exerciseId ? removeBackupExerciseFromExercise(ex, backupId) : ex
            ),
          }
        : d
    );
    setDays(nextDays);
    if (sessionSwaps[exerciseId]?.source === 'backup') {
      handleRevertSessionSwap(exerciseId);
    }
    await persistPlanImmediately(planName, planNotes, nextDays);
  };

  const handleSavePlanChanges = async () => {
    await persistPlanImmediately(planName, planNotes, days);
    setEditingExerciseId(null);
  };

  const handleAdaptToday = async () => {
    if (!currentDay || currentDay.exercises.length === 0) {
      setAdaptError('Dodaj przynajmniej jedno ćwiczenie do wybranego dnia przed uruchomieniem Trenera AI.');
      return;
    }
    setAdaptError(null);
    setAdapting(true);
    try {
      const result = await adaptWorkoutApi({
        dayName: currentDay.name,
        dayFocus: currentDay.focus,
        exercises: currentDay.exercises,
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
        latestSleep: latestSleep
          ? {
              durationHours: latestSleep.durationHours,
              recoveryScore: latestSleep.recoveryScore,
              feeling: latestSleep.feeling,
              trainingRecommendation: latestSleep.trainingRecommendation,
            }
          : null,
        stepsToday: {
          steps: todaySteps,
          goalSteps: dailyStepsGoal,
          burnedKcal: stepsBurnedKcal,
        },
      });

      await onSaveAdaptation({
        baseDayName: currentDay.name,
        intensityLevel: result.intensityLevel,
        rationale: result.rationale,
        nutritionContext: result.nutritionContext,
        sleepContext: result.sleepContext,
        adaptedExercises: result.adaptedExercises,
      });
    } catch (err) {
      setAdaptError(err instanceof Error ? err.message : 'Nie udało się wygenerować adaptacji treningu.');
    } finally {
      setAdapting(false);
    }
  };

  const handleSaveImportedPlan = async (payload: {
    planName: string;
    days: WorkoutDay[];
    mode: ImportSaveMode;
  }) => {
    if (payload.days.length === 0) return;

    if (payload.mode === 'new' || !workoutPlan) {
      const created = await onCreatePlan({
        name: payload.planName,
        notes: 'Zaimportowano przez AI',
        days: payload.days,
      });
      setPlanActionNotice(`Zaimportowano nowy plan „${created.name}”.`);
      return;
    }

    const merged = mergeImportedWorkoutDays(days, payload.days, payload.mode);
    if (merged.days.length === 0) return;

    const nextPlanName =
      payload.mode === 'replace' ? payload.planName : planName || payload.planName;
    const nextIdx =
      payload.mode === 'replace' ? 0 : Math.min(days.length, Math.max(0, merged.days.length - 1));

    setPlanName(nextPlanName);
    setDays(merged.days);
    setSelectedDayIdx(nextIdx);
    setEditingExerciseId(null);
    setSessionSwaps({});
    setAiSwapOpenExId(null);
    void onSelectActiveDay(nextIdx);
    await persistPlanImmediately(nextPlanName, planNotes, merged.days);
  };

  const getInlineDraft = (ex: WorkoutExercise): { weight: string; reps: string } => {
    const existing = inlineDrafts[ex.id];
    if (existing) return existing;
    const key = normalizeExerciseKey(ex.name);
    const stat = exerciseStats[key];
    const swap = sessionSwaps[ex.id];
    const defaultWeight = isDeloadActive
      ? ex.weightKg
      : stat
        ? stat.lastWeightKg
        : ex.weightKg;
    return {
      weight: formatWeightKg(defaultWeight),
      reps: String(
        swap?.source === 'backup'
          ? parseDefaultRepsNumber(ex.reps)
          : stat
            ? stat.lastReps
            : parseDefaultRepsNumber(ex.reps)
      ),
    };
  };

  const handleLogSetForExercise = async (
    ex: WorkoutExercise,
    weightKg: number,
    reps: number
  ): Promise<{ isNewPr: boolean }> => {
    const key = normalizeExerciseKey(ex.name);
    const prevSessionSet = lastLoggedSetByExId[ex.id] || null;
    const result = await onLogExerciseSet({
      exerciseName: ex.name,
      weightKg,
      reps,
    });
    setSessionSetsDone((prev) => ({
      ...prev,
      [ex.id]: (prev[ex.id] || 0) + 1,
    }));
    setLastLoggedSetByExId((prev) => ({
      ...prev,
      [ex.id]: { weightKg, reps },
    }));
    if (result.isNewPr) {
      triggerPrHaptic();
      setRecentPrKeys((prev) => ({ ...prev, [key]: true }));
    }
    if (onRestoreExerciseStat) {
      const previousStatSnapshot = result.previousStat ?? null;
      pushUndo(`Zapisano serię: ${formatWeightKg(weightKg)} kg × ${reps}`, async () => {
        await onRestoreExerciseStat(key, previousStatSnapshot);
        setSessionSetsDone((prev) => ({
          ...prev,
          [ex.id]: Math.max(0, (prev[ex.id] || 1) - 1),
        }));
        setLastLoggedSetByExId((prev) => {
          const next = { ...prev };
          if (prevSessionSet) {
            next[ex.id] = prevSessionSet;
          } else {
            delete next[ex.id];
          }
          return next;
        });
        if (result.isNewPr) {
          setRecentPrKeys((prev) => {
            const next = { ...prev };
            delete next[key];
            return next;
          });
        }
      });
    }
    return { isNewPr: result.isNewPr };
  };

  const handleInlineQuickLog = async (ex: WorkoutExercise) => {
    if (loggingExId === ex.id) return;
    triggerHaptic(15);
    const draft = getInlineDraft(ex);
    const weightKg = sanitizeWeightKg(parseFloat(draft.weight.replace(',', '.')) || 0);
    const reps = sanitizeReps(parseInt(draft.reps, 10) || parseDefaultRepsNumber(ex.reps));
    setInlineDrafts((prev) => ({
      ...prev,
      [ex.id]: { weight: formatWeightKg(weightKg), reps: String(reps) },
    }));
    setVoiceSetFeedback((prev) => (prev?.exId === ex.id ? null : prev));
    setLoggingExId(ex.id);
    try {
      await handleLogSetForExercise(ex, weightKg, reps);
    } finally {
      setLoggingExId(null);
    }
  };

  const workoutVoice = useVoiceRecognition({
    lang: 'pl-PL',
    onFinalTranscript: (transcript) => {
      const targetEx = voiceTargetExRef.current;
      if (!targetEx) return;
      const parsed = parsePolishWorkoutSetTranscript(transcript);
      if (parsed.matchedAny) {
        const currentDraft = getInlineDraft(targetEx);
        const nextWeight =
          parsed.weightKg !== null ? formatWeightKg(parsed.weightKg) : currentDraft.weight;
        const nextReps = parsed.reps !== null ? String(parsed.reps) : currentDraft.reps;

        setInlineDrafts((prev) => ({
          ...prev,
          [targetEx.id]: {
            weight: nextWeight,
            reps: nextReps,
          },
        }));
        setVoiceSetFeedback({
          exId: targetEx.id,
          transcript: parsed.rawTranscript,
          weightKg:
            parsed.weightKg !== null
              ? parsed.weightKg
              : sanitizeWeightKg(parseFloat(nextWeight.replace(',', '.')) || 0),
          reps:
            parsed.reps !== null
              ? parsed.reps
              : sanitizeReps(parseInt(nextReps, 10) || parseDefaultRepsNumber(targetEx.reps)),
          unmatched: false,
        });
      } else {
        setVoiceSetFeedback({
          exId: targetEx.id,
          transcript: parsed.rawTranscript,
          weightKg: null,
          reps: null,
          unmatched: true,
        });
      }
    },
  });

  const handleToggleExerciseVoice = (ex: WorkoutExercise) => {
    if (workoutVoice.listening && voiceTargetExId === ex.id) {
      workoutVoice.stopListening();
      return;
    }
    voiceTargetExRef.current = ex;
    setVoiceTargetExId(ex.id);
    setVoiceSetFeedback(null);
    workoutVoice.clearError();
    workoutVoice.startListening();
  };

  const handleRequestAiWeightSuggestion = async (ex: WorkoutExercise) => {
    const key = normalizeExerciseKey(ex.name);
    if (loadingSuggestionKey === key) return;
    const stat = exerciseStats[key];
    setLoadingSuggestionKey(key);
    setSuggestionErrorKey(null);
    setSuggestionErrorMsg(null);
    try {
      const response = await suggestExerciseWeightApi({
        exerciseName: ex.name,
        targetSets: ex.sets,
        targetReps: ex.reps,
        plannedWeightKg: ex.weightKg,
        lastResult: stat
          ? { weightKg: stat.lastWeightKg, reps: stat.lastReps, dateKey: stat.lastDateKey }
          : null,
        prResult: stat
          ? { weightKg: stat.prWeightKg, reps: stat.prReps, dateKey: stat.prDateKey }
          : null,
        nutritionToday: {
          eatenKcal: nutritionSummary.eatenKcal,
          goalKcal: nutritionSummary.goalKcal,
          eatenProtein: nutritionSummary.eatenProtein,
          goalProtein: nutritionSummary.goalProtein,
          eatenCarbs: nutritionSummary.eatenCarbs,
          goalCarbs: nutritionSummary.goalCarbs,
        },
        latestSleep: latestSleep
          ? {
              durationHours: latestSleep.durationHours,
              recoveryScore: latestSleep.recoveryScore,
              feeling: latestSleep.feeling,
            }
          : null,
      });
      setAiSuggestions((prev) => ({ ...prev, [key]: response.suggestion }));
    } catch (err) {
      setSuggestionErrorKey(key);
      setSuggestionErrorMsg(
        err instanceof Error ? err.message : 'Nie udało się pobrać sugestii ciężaru od AI.'
      );
    } finally {
      setLoadingSuggestionKey(null);
    }
  };

  const handleRequestAiAlternatives = async (ex: WorkoutExercise, forceRefresh = false) => {
    if (!forceRefresh && aiSwapOpenExId === ex.id && aiSwapLoadingExId !== ex.id) {
      setAiSwapOpenExId(null);
      return;
    }

    const cacheKey = `${ex.id}::${normalizeExerciseKey(ex.name)}`;
    setAiSwapOpenExId(ex.id);
    setAiSwapErrorExId(null);
    setAiSwapErrorMsg(null);

    if (!forceRefresh && aiSwapOptions[cacheKey] && aiSwapOptions[cacheKey].length > 0) {
      return;
    }

    const classification = resolveDisplayClassification(ex);
    const fullGroupLabel = classification.subTag
      ? `${MUSCLE_GROUP_LABELS[classification.primary]} (${classification.subTag})`
      : MUSCLE_GROUP_LABELS[classification.primary];
    setAiSwapLoadingExId(ex.id);
    try {
      const response = await suggestExerciseAlternativesApi({
        exerciseName: ex.name,
        muscleGroupLabel: fullGroupLabel,
        currentCue: ex.cue,
        excludeNames: effectiveExercises.map((item) => item.name),
      });
      setAiSwapOptions((prev) => ({
        ...prev,
        [cacheKey]: response.alternatives,
      }));
    } catch (err) {
      setAiSwapErrorExId(ex.id);
      setAiSwapErrorMsg(
        err instanceof Error
          ? err.message
          : 'Nie udało się pobrać zamienników ćwiczenia od AI.'
      );
    } finally {
      setAiSwapLoadingExId((curr) => (curr === ex.id ? null : curr));
    }
  };

  const handleApplySessionSwap = (ex: WorkoutExercise, option: ExerciseAlternativeOption) => {
    const original = sessionSwaps[ex.id]?.original ?? ex;
    const swapped = buildSessionSwappedExercise(original, option);
    setSessionSwaps((prev) => ({
      ...prev,
      [ex.id]: {
        original,
        swapped,
        equipment: option.equipment,
        reason: option.reason,
        source: 'ai',
      },
    }));
    setInlineDrafts((prev) => {
      const next = { ...prev };
      delete next[ex.id];
      return next;
    });
    setAiSwapOpenExId(null);
  };

  const handleCycleBackupSwap = (ex: WorkoutExercise) => {
    const plannedOriginal =
      currentDay?.exercises.find((item) => item.id === ex.id) ||
      sessionSwaps[ex.id]?.original ||
      ex;
    const nextSwap = cycleBackupSwap(plannedOriginal, sessionSwaps[ex.id], exerciseStats);
    setSessionSwaps((prev) => {
      const next = { ...prev };
      if (nextSwap) {
        next[ex.id] = nextSwap;
      } else {
        delete next[ex.id];
      }
      return next;
    });
    setInlineDrafts((prev) => {
      const next = { ...prev };
      delete next[ex.id];
      return next;
    });
    if (aiSwapOpenExId === ex.id) {
      setAiSwapOpenExId(null);
    }
  };

  const handleRevertSessionSwap = (exerciseId: string) => {
    setSessionSwaps((prev) => {
      if (!prev[exerciseId]) return prev;
      const next = { ...prev };
      delete next[exerciseId];
      return next;
    });
    setInlineDrafts((prev) => {
      const next = { ...prev };
      delete next[exerciseId];
      return next;
    });
    if (aiSwapOpenExId === exerciseId) {
      setAiSwapOpenExId(null);
    }
  };

  const handleToggleHud = (startIndex = 0) => {
    if (!currentDay || currentDay.exercises.length === 0) return;
    if (hudMode) {
      setHudMode(false);
    } else {
      setHudStartIndex(startIndex);
      setHudMode(true);
    }
  };

  const handleRequestPlateauAudit = async (
    ex: WorkoutExercise,
    plannedEx: WorkoutExercise,
    plateau: ExercisePlateauInfo,
    forceRefresh = false
  ) => {
    const cacheKey = plateau.exerciseKey;
    if (!forceRefresh && plateauAuditOpenExId === ex.id && plateauAuditLoadingKey !== cacheKey) {
      setPlateauAuditOpenExId(null);
      return;
    }

    setPlateauAuditOpenExId(ex.id);
    setPlateauAuditErrorKey(null);
    setPlateauAuditErrorMsg(null);

    if (!forceRefresh && plateauAuditResults[cacheKey]) {
      return;
    }

    const classification = resolveDisplayClassification(ex);
    const fullGroupLabel = classification.subTag
      ? `${MUSCLE_GROUP_LABELS[classification.primary]} (${classification.subTag})`
      : MUSCLE_GROUP_LABELS[classification.primary];
    setPlateauAuditLoadingKey(cacheKey);
    try {
      const response = await analyzeExercisePlateauApi({
        exerciseName: ex.name,
        muscleGroupLabel: fullGroupLabel,
        plannedSets: plannedEx.sets,
        plannedReps: plannedEx.reps,
        plannedWeightKg: plannedEx.weightKg,
        stagnantSessionsCount: plateau.stagnantSessionsCount,
        recentSessions: plateau.recentSessions.map((s) => ({
          dateKey: s.dateKey,
          weightKg: s.weightKg,
          reps: s.reps,
        })),
        backupExercises: (plannedEx.backupExercises || []).map((b) => b.name),
        avgSleepReadinessPct: fatigueReport.avgSleepReadinessPct,
      });
      setPlateauAuditResults((prev) => ({
        ...prev,
        [cacheKey]: response,
      }));
    } catch (err) {
      setPlateauAuditErrorKey(cacheKey);
      setPlateauAuditErrorMsg(
        err instanceof Error
          ? err.message
          : 'Nie udało się wygenerować mini-audytu zastoju AI.'
      );
    } finally {
      setPlateauAuditLoadingKey((curr) => (curr === cacheKey ? null : curr));
    }
  };

  const handleStartScheduledFromCalendar = async (planId: string, dayIndex: number) => {
    if (planId && planId !== activePlanId) {
      await onSelectPlan(planId);
    }
    const targetPlan = workoutPlans.find((p) => p.id === planId) || workoutPlan;
    const safeDayIdx =
      targetPlan && targetPlan.days.length > 0
        ? normalizeWorkoutIndex(dayIndex, targetPlan.days.length)
        : 0;
    setSelectedDayIdx(safeDayIdx);
    await onSelectActiveDay(safeDayIdx);
    setSubTab('plans');
    setPlanActionNotice('Załadowano dzisiejszy zaplanowany trening z kalendarza.');
  };

  const handleRepeatPastWorkoutToday = (repeatDay: WorkoutDay) => {
    setFreestyleInitialDay(repeatDay);
    setFreestyleOpen(true);
  };

  const handleOpenFreestyleBlank = () => {
    setFreestyleInitialDay(null);
    setFreestyleOpen(true);
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Top Apple-Style Segmented Toggle: "Plany" | "Kalendarz" */}
      <div
        role="tablist"
        aria-label="Widok zakładki Trening"
        className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#121216] border border-white/10"
      >
        <button
          type="button"
          role="tab"
          aria-selected={currentSubTab === 'plans'}
          onClick={() => setSubTab('plans')}
          className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all ${
            currentSubTab === 'plans'
              ? 'bg-white/[0.12] text-white border border-white/15 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
          }`}
        >
          <Dumbbell className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Plany</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={currentSubTab === 'calendar'}
          onClick={() => setSubTab('calendar')}
          className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all ${
            currentSubTab === 'calendar'
              ? 'bg-white/[0.12] text-white border border-white/15 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
          }`}
        >
          <CalendarDays className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Kalendarz</span>
        </button>
      </div>

      {/* Header & Single Crisp Quick Action */}
      <div className="flex items-center justify-between gap-3 min-w-0">
        <div className="space-y-0.5 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {currentSubTab === 'calendar' ? 'Kalendarz' : 'Trening'}
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400">
            {currentSubTab === 'calendar'
              ? 'Grafik treningowy, historia sesji i automatyczna rotacja.'
              : 'Dzisiejszy trening i Twoje plany w jednym miejscu.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenFreestyleBlank}
          className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#121216] hover:bg-white/[0.08] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0"
        >
          <Zap className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span>Szybki trening</span>
        </button>
      </div>

      {/* Plan Action Feedback Banner */}
      {planActionNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/30 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" aria-hidden="true" />
            <span className="truncate">{planActionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setPlanActionNotice(null)}
            aria-label="Zamknij powiadomienie"
            className="text-zinc-400 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {currentSubTab === 'calendar' ? (
        <TrainingCalendarView
          todayKey={todayKey}
          plans={workoutPlans}
          calendarState={trainingCalendar}
          exerciseStats={exerciseStats}
          dailyDayTypesByDate={dailyDayTypesByDate || {}}
          adaptations={adaptations || {}}
          onSaveAutoSchedule={onSaveAutoSchedule}
          onSetCalendarOverride={onSetCalendarOverride}
          onStartScheduledWorkout={handleStartScheduledFromCalendar}
          onRepeatPastWorkoutToday={handleRepeatPastWorkoutToday}
        />
      ) : (
      <>

      {/* 1. Core Essential: Today's Active Workout & Start Card */}
      {workoutPlan && currentDay && (
        <section
          aria-label="Dzisiejszy trening"
          className="glass-card rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${
                    isRestDay ? 'text-[#22D3EE]' : 'text-[#FF5E3A]'
                  }`}
                >
                  {isRestDay
                    ? 'Dzień wolny · kolejka wstrzymana'
                    : `${workoutPlan.name} · Dzień ${selectedDayIdx + 1}/${days.length}`}
                </span>
                {todayDayType.workoutCompleted && todayDayType.completedVariantName && (
                  <span className="text-[11px] font-medium text-[#10B981]">
                    · Ukończono dziś
                  </span>
                )}
              </div>

              <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug">
                {currentDay.name}
              </h2>

              <p className="text-xs text-zinc-400">
                {currentDay.focus} ·{' '}
                <span className="font-mono tabular-nums text-zinc-300">
                  {currentDay.exercises.length} ćw. · {dayVolume.totalSets} serii
                </span>
              </p>

              {isRestDay ? (
                <p className="text-xs text-[#67E8F9] pt-0.5 flex items-center gap-1.5">
                  <PauseCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Ten trening czeka bez zmian na kolejny dzień treningowy.</span>
                </p>
              ) : (
                days.length > 1 &&
                upcomingDay && (
                  <p className="text-xs text-zinc-400 pt-0.5">
                    Następny:{' '}
                    <span className="text-zinc-200 font-medium">{upcomingDay.name}</span>
                  </p>
                )
              )}
            </div>

            <div className="flex flex-wrap sm:flex-col sm:items-end gap-2 shrink-0">
              <button
                type="button"
                disabled={currentDay.exercises.length === 0}
                onClick={() => handleToggleHud(0)}
                className="pf-primary-btn flex-1 sm:flex-initial min-h-[46px] px-5 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-45 whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                <span>Rozpocznij trening</span>
              </button>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  disabled={isRestDay || completingWorkout}
                  onClick={() => void handleFinishWorkout()}
                  className="flex-1 sm:flex-initial min-h-[42px] px-3.5 py-1.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/10 text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 whitespace-nowrap"
                >
                  {completingWorkout ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10B981]" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                  )}
                  <span>{completingWorkout ? 'Zapisywanie...' : 'Zakończ'}</span>
                </button>

                {days.length > 1 && (
                  <button
                    type="button"
                    aria-expanded={showManualPicker}
                    onClick={() => setShowManualPicker((prev) => !prev)}
                    className="flex-1 sm:flex-initial min-h-[42px] px-3.5 py-1.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/10 text-xs font-medium text-zinc-300 hover:text-white inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <span>Wariant</span>
                    {showManualPicker ? (
                      <ChevronUp className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          {completionBanner && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl bg-[#10B981]/12 border border-[#10B981]/35 px-4 py-3 text-xs text-[#6EE7B7] flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" aria-hidden="true" />
                <span>{completionBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setCompletionBanner(null)}
                aria-label="Zamknij powiadomienie"
                className="text-zinc-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Collapsible Manual Variant Override Grid */}
          {showManualPicker && (
            <div className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  Wybierz wariant dnia
                </p>
                <span className="text-xs text-zinc-500 font-mono tabular-nums">
                  {days.length} {days.length === 1 ? 'wariant' : days.length <= 4 ? 'warianty' : 'wariantów'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {days.map((day, idx) => {
                  const active = idx === selectedDayIdx;
                  const vol = calculateDayVolume(day);
                  return (
                    <button
                      key={day.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectDay(idx)}
                      className={`text-left rounded-2xl p-4 border transition-colors flex flex-col justify-between gap-2.5 min-h-[84px] ${
                        active
                          ? 'bg-[#18181D] border-[var(--pf-accent)]/60'
                          : 'bg-white/[0.025] hover:bg-white/[0.05] border-white/[0.08]'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-sm font-bold leading-snug ${active ? 'text-white' : 'text-zinc-200'}`}>
                            {day.name}
                          </span>
                          {active && <span className="w-2 h-2 rounded-full bg-[var(--pf-accent)] shrink-0" />}
                        </div>
                        <p className="text-xs text-zinc-400 line-clamp-2">{day.focus}</p>
                      </div>
                      <p className="font-mono tabular-nums text-[11px] text-zinc-400">
                        <span className={active ? 'text-[#FF5E3A] font-semibold' : 'text-zinc-300'}>
                          {day.exercises.length} ćw.
                        </span>{' '}
                        · {vol.totalSets} serii
                      </p>
                    </button>
                  );
                })}

                {days.length < 14 && (
                  <button
                    type="button"
                    onClick={() => void handleAddVariantDay()}
                    className="rounded-2xl p-4 border border-dashed border-white/[0.18] hover:border-[#22D3EE]/55 bg-black/30 hover:bg-[#22D3EE]/[0.06] text-left flex flex-col items-center justify-center gap-2 min-h-[84px] transition-all group"
                  >
                    <Plus className="w-4 h-4 text-[#22D3EE]" aria-hidden="true" />
                    <span className="text-xs font-semibold text-zinc-300 group-hover:text-white">
                      Nowy wariant
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 2. Core Essential: Clean Start (0 saved plans) OR "Moje plany treningowe" List */}
      {!workoutPlansLoaded ? (
        <PlanListSkeleton />
      ) : workoutPlans.length === 0 ? (
        <section
          aria-label="Brak zapisanych planów treningowych"
          className="glass-card rounded-3xl p-6 sm:p-10 text-center space-y-6"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto">
            <Dumbbell className="w-6 h-6 text-zinc-300" aria-hidden="true" />
          </div>

          <div className="space-y-2 max-w-md mx-auto">
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Nie masz jeszcze żadnego planu treningowego
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Zacznij dokładnie tak, jak lubisz — zbuduj własny plan od zera, zaimportuj notatki lub zrzut ekranu albo wybierz gotowy plan AI i dostosuj go do siebie.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto pt-1">
            <button
              type="button"
              onClick={handleOpenCreateBlankPlan}
              className="pf-primary-btn min-h-[50px] px-4 py-3 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
            >
              <span>+ Stwórz własny plan</span>
            </button>

            <button
              type="button"
              onClick={() => setShowImporterModal(true)}
              className="min-h-[50px] px-4 py-3 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
            >
              <Upload className="w-4 h-4 text-zinc-300 shrink-0" aria-hidden="true" />
              <span>Importuj ze zdjęcia lub tekstu (AI)</span>
            </button>

            <button
              type="button"
              onClick={() => setPlanLibraryOpen(true)}
              className="min-h-[50px] px-4 py-3 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
            >
              <Sparkles className="w-4 h-4 text-zinc-300 shrink-0" aria-hidden="true" />
              <span>Wybierz gotowy plan AI</span>
            </button>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={handleOpenFreestyleBlank}
              className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-amber-500/14 hover:bg-amber-500/22 border border-amber-500/35 text-xs sm:text-sm font-semibold text-amber-200 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Zap className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <span>Szybki trening bez planu</span>
            </button>
          </div>
        </section>
      ) : (
        <section
          aria-label="Moje plany treningowe"
          className="glass-card rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                <span>Moje plany treningowe</span>
                <span className="font-mono tabular-nums text-xs font-semibold text-zinc-400">
                  ({workoutPlans.length})
                </span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Kliknij plan, aby ustawić go jako aktywny, albo edytuj, duplikuj i usuwaj dowolnie.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleOpenCreateBlankPlan}
                className="pf-primary-btn min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Nowy plan</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-white/[0.07] rounded-2xl bg-[#0E0E12] border border-white/[0.08] overflow-hidden">
            {workoutPlans.map((plan) => {
              const isActive = plan.id === activePlanId;
              const summary = summarizeWorkoutPlan(plan);
              const isDuplicating = duplicatingPlanId === plan.id;
              return (
                <div
                  key={plan.id}
                  className={`p-3.5 sm:px-4 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    isActive ? 'bg-white/[0.04]' : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void onSelectPlan(plan.id)}
                    className="flex-1 min-w-0 text-left space-y-1 focus:outline-none group"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isActive ? 'bg-[var(--pf-accent)]' : 'bg-zinc-600 group-hover:bg-zinc-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-sm sm:text-base font-bold text-white truncate">
                        {plan.name}
                      </span>
                      {isActive && (
                        <span className="text-[11px] font-semibold text-[var(--pf-accent)] shrink-0">
                          · Aktywny
                        </span>
                      )}
                    </div>

                    <div className="pl-4 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
                      <span className="font-mono tabular-nums text-zinc-300">
                        {summary.daysCount} {summary.daysCount === 1 ? 'dzień' : 'dni'}
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span className="font-mono tabular-nums text-zinc-300">
                        {summary.totalExercises}{' '}
                        {summary.totalExercises === 1 ? 'ćwiczenie' : 'ćwiczeń'}
                      </span>
                      {summary.muscleEmojis.length > 0 && (
                        <>
                          <span aria-hidden="true" className="text-zinc-600">·</span>
                          <span
                            aria-label="Docelowe partie mięśniowe"
                            className="tracking-wide"
                          >
                            {summary.muscleEmojis.join(' ')}
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  {/* Plan Management Controls: Edytuj, Duplikuj, Usuń */}
                  <div className="flex items-center gap-1.5 pl-4 sm:pl-0 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEditPlan(plan)}
                      aria-label={`Edytuj plan ${plan.name}`}
                      className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.08] text-xs font-medium text-zinc-200 hover:text-white inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edytuj</span>
                    </button>

                    <button
                      type="button"
                      disabled={isDuplicating}
                      onClick={() => void handleDuplicatePlanClick(plan)}
                      aria-label={`Duplikuj plan ${plan.name}`}
                      className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.08] text-xs font-medium text-zinc-200 hover:text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      {isDuplicating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Duplikuj</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPlanToDelete(plan)}
                      aria-label={`Usuń plan ${plan.name}`}
                      className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-white/[0.03] hover:bg-red-500/15 border border-white/[0.08] hover:border-red-500/35 text-xs font-medium text-zinc-400 hover:text-red-300 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Usuń</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Progressive Disclosure 1: Exercises & Inline Day Editor (for active plan) */}
      {workoutPlan && currentDay && (
        <CollapsibleSection
          title="Ćwiczenia i logowanie serii"
          subtitle={`${currentDay.name} · ${currentDay.exercises.length} ćw. · ${dayVolume.totalSets} serii`}
          icon={<Dumbbell className="w-4 h-4" />}
          contentClassName="space-y-5 pt-3"
        >
          {/* Editable Active Day & Plan Details */}
          <div className="space-y-5">
        {/* Top Active Workout HUD Switch Bar */}
        {currentDay && (
          <div className="rounded-2xl bg-[#111115] border border-white/[0.08] px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                <Dumbbell className="w-5 h-5 text-[var(--pf-accent)]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white leading-snug">
                  Tryb Siłownia
                </p>
                <p className="text-xs text-zinc-400">
                  1 ćwiczenie na ekranie · stoper przerw
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={hudMode}
              aria-label="Tryb Siłownia"
              disabled={currentDay.exercises.length === 0}
              onClick={() => handleToggleHud(0)}
              className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors disabled:opacity-40 ${
                hudMode
                  ? 'bg-[var(--pf-accent)] border-[var(--pf-accent)]'
                  : 'bg-white/[0.08] border-white/[0.14] hover:border-white/[0.25]'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-md transition-transform ${
                  hudMode ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex-1 space-y-1">
            <label htmlFor="workout-plan-name" className="block text-xs text-zinc-400">
              Nazwa Twojego planu
            </label>
            <input
              id="workout-plan-name"
              type="text"
              maxLength={100}
              value={planName}
              onChange={(e) => {
                setPlanName(e.target.value);
                setDirty(true);
                setSavedNotice(false);
              }}
              className="w-full min-h-[44px] rounded-2xl bg-black/40 border border-white/[0.10] px-3.5 text-base font-semibold text-white focus:outline-none focus:border-[#A855F7]/70"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {workoutPlan && (
              <button
                type="button"
                onClick={() => handleOpenEditPlan(workoutPlan)}
                className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.09] text-xs font-medium text-zinc-200 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                <span>Pełny edytor planu</span>
              </button>
            )}

            {savedNotice && !dirty && (
              <span className="text-xs text-[#10B981] font-medium whitespace-nowrap">
                Zapisano
              </span>
            )}
            <button
              type="button"
              disabled={savingPlan || !dirty}
              onClick={handleSavePlanChanges}
              className="pf-primary-btn min-h-[44px] px-4 py-2 rounded-2xl text-sm font-semibold flex items-center gap-2 transition-all disabled:opacity-40 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>{savingPlan ? 'Zapisywanie...' : 'Zapisz plan'}</span>
            </button>
          </div>
        </div>

        {/* Active Day Details & Exercises */}
        {currentDay && (
          <div className="space-y-4 pt-3 border-t border-white/[0.07]">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5 space-y-1">
                <label htmlFor="day-name-input" className="block text-xs text-zinc-400">
                  Nazwa wybranego wariantu dnia
                </label>
                <input
                  id="day-name-input"
                  type="text"
                  maxLength={80}
                  value={currentDay.name}
                  onChange={(e) =>
                    updateCurrentDay((d) => ({ ...d, name: e.target.value }))
                  }
                  className="w-full min-h-[42px] rounded-xl bg-black/40 border border-white/[0.10] px-3 text-sm font-medium text-white focus:outline-none focus:border-[#06B6D4]/70"
                />
              </div>
              <div className="sm:col-span-5 space-y-1">
                <label htmlFor="day-focus-input" className="block text-xs text-zinc-400">
                  Priorytet / blok dodatkowy
                </label>
                <input
                  id="day-focus-input"
                  type="text"
                  maxLength={80}
                  value={currentDay.focus}
                  onChange={(e) =>
                    updateCurrentDay((d) => ({ ...d, focus: e.target.value }))
                  }
                  className="w-full min-h-[42px] rounded-xl bg-black/40 border border-white/[0.10] px-3 text-sm text-white focus:outline-none focus:border-[#06B6D4]/70"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                {days.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteCurrentDay()}
                    aria-label={`Usuń wariant ${currentDay.name}`}
                    className="min-h-[42px] px-3 rounded-xl text-xs font-medium text-[#FF5E3A] hover:bg-[#FF5E3A]/10 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Usuń dzień</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-400 font-mono tabular-nums">
              {isDeloadActive && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#10B981]/16 border border-[#10B981]/45 text-[11px] font-sans font-extrabold uppercase tracking-wider text-[#6EE7B7]">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>TRYB DELOAD (-{deloadMode?.reductionPct ?? 28}%)</span>
                </span>
              )}
              <span>{currentDay.exercises.length} ćwiczeń</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#06B6D4]">{dayVolume.totalSets} serii łącznie</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#A855F7]">
                Szac. objętość {formatPolishNumber(dayVolume.estimatedTonnageKg)} kg
              </span>
            </div>

            {/* Exercise Cards with Ostatnio, PR, Sugestia AI, Quick Log & Edit Actions */}
            <div className="space-y-3">
              {effectiveExercises.map((ex, idx) => {
                const plannedEx = currentDay.exercises[idx] || ex;
                const baseSessionEx = baseSessionExerciseById[ex.id] || plannedEx;
                const backups = plannedEx.backupExercises || [];
                const classification = resolveDisplayClassification(ex);
                const group = classification.primary;
                const groupColor = MUSCLE_GROUP_COLORS[group];
                const fullGroupLabel = classification.subTag
                  ? `${MUSCLE_GROUP_LABELS[group]} (${classification.subTag})`
                  : MUSCLE_GROUP_LABELS[group];
                const isEditing = editingExerciseId === ex.id;
                const exKey = normalizeExerciseKey(ex.name);
                const stat = exerciseStats[exKey];
                const plateau = plateauMap[exKey];
                const isPlateauAuditOpen = Boolean(plateau && plateauAuditOpenExId === ex.id);
                const isPlateauAuditLoading = Boolean(plateau && plateauAuditLoadingKey === plateau.exerciseKey);
                const plateauAuditErr =
                  plateau && plateauAuditErrorKey === plateau.exerciseKey
                    ? plateauAuditErrorMsg
                    : null;
                const savedTechNote = exerciseNotes[exKey] || '';
                const isNewPr = Boolean(recentPrKeys[exKey]);
                const suggestion = aiSuggestions[exKey];
                const isLoadingSuggestion = loadingSuggestionKey === exKey;
                const hasSuggestionErr = suggestionErrorKey === exKey && Boolean(suggestionErrorMsg);
                const draft = getInlineDraft(ex);
                const setsDoneCount = sessionSetsDone[ex.id] || 0;
                const lastSessionHint = resolveLastSessionSetHint(stat, todayKey);
                const copyPrevTarget = resolveCopyPreviousSetTarget(
                  lastLoggedSetByExId[ex.id],
                  stat
                );
                const activeSwap = sessionSwaps[ex.id];
                const swapCacheKey = `${ex.id}::${exKey}`;
                const isAiSwapOpen = aiSwapOpenExId === ex.id;
                const isAiSwapLoading = aiSwapLoadingExId === ex.id;
                const aiSwapErr = aiSwapErrorExId === ex.id ? aiSwapErrorMsg : null;
                const manualBackupVal = manualBackupDrafts[plannedEx.id] || '';

                return (
                  <div
                    key={ex.id}
                    className={`rounded-2xl bg-[#111115] border p-3.5 sm:p-4 space-y-3 transition-colors overflow-hidden ${
                      isNewPr
                        ? 'border-[#F59E0B]/50'
                        : activeSwap?.source === 'backup'
                          ? 'border-[#10B981]/40'
                          : activeSwap
                            ? 'border-white/25'
                            : isEditing
                              ? 'border-white/25'
                              : 'border-white/[0.08]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <span className="font-mono tabular-nums text-xs text-zinc-500 pt-0.5 w-5 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0 space-y-1.5 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <h3 className="text-sm sm:text-base font-semibold text-white">
                              {ex.name}
                            </h3>
                            {backups.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleCycleBackupSwap(ex)}
                                title={
                                  activeSwap?.source === 'backup'
                                    ? `Przełącz zastępstwo (${(activeSwap.backupIndex ?? 0) + 1}/${activeSwap.backupTotal ?? backups.length})`
                                    : `Zamień na zastępstwo: ${backups[0].name}`
                                }
                                aria-label={
                                  activeSwap?.source === 'backup'
                                    ? `Przełącz kolejne zastępstwo dla ${plannedEx.name}`
                                    : `Zamień 1 kliknięciem na zastępstwo dla ${plannedEx.name}`
                                }
                                className={`min-h-[30px] px-2.5 rounded-xl border inline-flex items-center gap-1.5 text-[11px] font-semibold transition-all active:scale-95 shrink-0 ${
                                  activeSwap?.source === 'backup'
                                    ? 'bg-emerald-500/20 border-emerald-500/55 text-emerald-200'
                                    : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/35 text-emerald-300'
                                }`}
                              >
                                <Repeat2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  {activeSwap?.source === 'backup'
                                    ? `Zastępstwo ${(activeSwap.backupIndex ?? 0) + 1}/${activeSwap.backupTotal ?? backups.length}`
                                    : 'Zamień'}
                                </span>
                              </button>
                            )}
                            <label className="inline-flex items-center gap-1 text-[11px] font-medium">
                              <span className="sr-only">Zmień partię mięśniową dla {ex.name}</span>
                              <select
                                aria-label={`Zmień partię mięśniową dla ${ex.name}`}
                                value={group}
                                onChange={(e) =>
                                  void handleQuickOverrideMuscleGroup(
                                    plannedEx.id,
                                    e.target.value as MuscleGroup
                                  )
                                }
                                title="Kliknij, aby zmienić i zapisać partię mięśniową"
                                className="min-h-[26px] rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] px-1.5 py-0.5 text-[11px] font-medium focus:outline-none focus:border-white/25 cursor-pointer transition-colors"
                                style={{ color: groupColor }}
                              >
                                {MUSCLE_GROUP_ORDER.map((g) => (
                                  <option key={g} value={g} className="bg-[#141418] text-zinc-100">
                                    {MUSCLE_GROUP_EMOJIS[g]} {MUSCLE_GROUP_SHORT_LABELS[g]}
                                  </option>
                                ))}
                              </select>
                              {classification.subTag && (
                                <span className="text-[11px] text-zinc-300 whitespace-nowrap">
                                  • {classification.subTag}
                                </span>
                              )}
                            </label>
                            {activeSwap && (
                              <span
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[10px] font-semibold ${
                                  activeSwap.source === 'backup'
                                    ? 'bg-[#84CC16]/12 border-[#84CC16]/35 text-[#BEF264]'
                                    : 'bg-[#22D3EE]/12 border-[#22D3EE]/35 text-[#67E8F9]'
                                }`}
                              >
                                <span>
                                  {activeSwap.source === 'backup'
                                    ? `Zapasowe ${(activeSwap.backupIndex ?? 0) + 1}/${activeSwap.backupTotal ?? backups.length} · dziś`
                                    : 'Zamienione na dziś'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRevertSessionSwap(ex.id)}
                                  className="underline decoration-current/60 hover:text-white transition-colors"
                                  aria-label={`Przywróć oryginalne ćwiczenie ${activeSwap.original.name}`}
                                >
                                  Przywróć
                                </button>
                              </span>
                            )}
                            {plateau && (
                              <button
                                type="button"
                                onClick={() => void handleRequestPlateauAudit(ex, plannedEx, plateau)}
                                aria-expanded={isPlateauAuditOpen}
                                aria-label={`Zastój w ćwiczeniu ${ex.name} — otwórz mini-audyt AI`}
                                title={`${plateau.summaryPolish} Kliknij po 2 sposoby przełamania od AI.`}
                                className={`min-h-[26px] px-2 py-0.5 rounded-lg border inline-flex items-center gap-1 text-[11px] font-bold transition-colors ${
                                  isPlateauAuditOpen
                                    ? 'bg-[#F59E0B]/25 border-[#F59E0B]/70 text-[#FDE68A]'
                                    : 'bg-[#F59E0B]/12 hover:bg-[#F59E0B]/22 border-[#F59E0B]/40 text-[#FBBF24]'
                                }`}
                              >
                                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>Zastój</span>
                              </button>
                            )}
                            <AnimatePresence>
                              {isNewPr && (
                                <motion.span
                                  initial={{ opacity: 0, scale: 0.8 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ type: 'spring', stiffness: 450, damping: 22 }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#F59E0B]/20 border border-[#F59E0B]/60 text-[10px] font-extrabold tracking-wide text-[#FBBF24] uppercase"
                                >
                                  <Trophy className="w-3 h-3 text-[#F59E0B]" aria-hidden="true" />
                                  <span>NOWY REKORD!</span>
                                </motion.span>
                              )}
                            </AnimatePresence>
                          </div>

                          {/* Ostatnio + PR (Gold #F59E0B) + Sugestia AI + Zamień (AI) */}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                            <span className="font-mono tabular-nums text-[11px] text-zinc-300 bg-white/[0.05] border border-white/[0.08] rounded-lg px-2 py-0.5">
                              Ostatnio:{' '}
                              {stat ? (
                                <strong className="text-white">
                                  {formatWeightKg(stat.lastWeightKg)} kg × {stat.lastReps}
                                </strong>
                              ) : (
                                <span className="text-zinc-500">brak</span>
                              )}
                            </span>

                            <span className="font-mono tabular-nums text-[11px] text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-lg px-2 py-0.5 inline-flex items-center gap-1 font-semibold">
                              <Trophy className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>
                                PR:{' '}
                                {stat
                                  ? `${formatWeightKg(stat.prWeightKg)} kg × ${stat.prReps}`
                                  : 'brak'}
                              </span>
                            </span>

                            <button
                              type="button"
                              disabled={isLoadingSuggestion}
                              onClick={() => void handleRequestAiWeightSuggestion(ex)}
                              aria-label={`Sugestia AI dla ${ex.name}`}
                              className="min-h-[28px] px-2.5 py-0.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11px] font-medium text-zinc-200 hover:text-white inline-flex items-center gap-1 transition-colors disabled:opacity-60 whitespace-nowrap"
                            >
                              {isLoadingSuggestion ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                  <span>AI...</span>
                                </>
                              ) : (
                                <>
                                  <Sparkles className="w-3 h-3 text-zinc-300" aria-hidden="true" />
                                  <span>Sugestia AI</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isAiSwapLoading}
                              onClick={() => void handleRequestAiAlternatives(ex)}
                              aria-expanded={isAiSwapOpen}
                              aria-label={`Zamień (AI): ${ex.name}`}
                              className={`min-h-[28px] px-2.5 py-0.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors disabled:opacity-60 whitespace-nowrap ${
                                isAiSwapOpen
                                  ? 'bg-white/[0.12] border-white/[0.20] text-white'
                                  : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-zinc-200 hover:text-white'
                              }`}
                            >
                              {isAiSwapLoading ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                  <span>Szukam...</span>
                                </>
                              ) : (
                                <>
                                  <ArrowLeftRight className="w-3 h-3 text-zinc-300" aria-hidden="true" />
                                  <span>Zamień (AI)</span>
                                </>
                              )}
                            </button>
                          </div>

                          {suggestion && (
                            <p className="rounded-xl bg-[#A855F7]/10 border border-[#A855F7]/28 px-3 py-2 text-xs text-zinc-100 leading-relaxed flex items-start gap-2">
                              <Sparkles className="w-3.5 h-3.5 text-[#22D3EE] shrink-0 mt-0.5" aria-hidden="true" />
                              <span>{suggestion}</span>
                            </p>
                          )}

                          {hasSuggestionErr && (
                            <p role="alert" className="text-xs text-[#FF8C73]">
                              {suggestionErrorMsg}
                            </p>
                          )}

                          {isAiSwapOpen && (
                            <AiSwapAlternativesPanel
                              exerciseName={ex.name}
                              muscleGroupLabel={fullGroupLabel}
                              alternatives={aiSwapOptions[swapCacheKey]}
                              loading={isAiSwapLoading}
                              error={aiSwapErr}
                              onSelect={(option) => handleApplySessionSwap(ex, option)}
                              onRetry={() => void handleRequestAiAlternatives(ex, true)}
                              onClose={() => setAiSwapOpenExId(null)}
                            />
                          )}

                          {isPlateauAuditOpen && plateau && (
                            <PlateauAuditPanel
                              plateau={plateau}
                              audit={plateauAuditResults[plateau.exerciseKey]}
                              loading={isPlateauAuditLoading}
                              error={plateauAuditErr}
                              onRetry={() => void handleRequestPlateauAudit(ex, plannedEx, plateau, true)}
                              onClose={() => setPlateauAuditOpenExId(null)}
                            />
                          )}

                          {ex.cue && (
                            <p className="text-xs text-zinc-400 leading-relaxed">{ex.cue}</p>
                          )}

                          {/* Persistent Technical Note (saved per exercise in Firestore) */}
                          <div className="pt-0.5">
                            <ExerciseTechNoteField
                              exerciseName={ex.name}
                              savedNote={savedTechNote}
                              onSave={(noteText) => onSaveExerciseNote(ex.name, noteText)}
                              variant="card"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-xs pt-0.5">
                            <span className="text-zinc-200 font-semibold">
                              {ex.sets} × {ex.reps}
                            </span>
                            <span aria-hidden="true" className="text-zinc-600">·</span>
                            <span className={isDeloadActive ? 'text-[#6EE7B7] font-semibold' : 'text-[#A855F7] font-medium'}>
                              {formatWeightKg(ex.weightKg)} kg
                            </span>
                            {isDeloadActive &&
                              (baseSessionEx.sets !== ex.sets || baseSessionEx.weightKg !== ex.weightKg) && (
                                <span className="text-[11px] text-zinc-500">
                                  (plan: {baseSessionEx.sets}s · {formatWeightKg(baseSessionEx.weightKg)} kg)
                                </span>
                              )}
                            <span aria-hidden="true" className="text-zinc-600">·</span>
                            <span className="text-[#F59E0B]">przerwa {ex.restSec}s</span>
                            {setsDoneCount > 0 && (
                              <>
                                <span aria-hidden="true" className="text-zinc-600">·</span>
                                <span className="text-[#10B981] font-semibold">
                                  Zaliczone: {setsDoneCount}/{ex.sets}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons: Edytuj · Zamień z bazy · Usuń */}
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingExerciseId(isEditing ? null : ex.id)}
                          aria-expanded={isEditing}
                          aria-label={`Edytuj ${ex.name}`}
                          className={`min-h-[38px] px-2.5 sm:px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                            isEditing
                              ? 'bg-[#22D3EE]/15 border-[#22D3EE]/50 text-[#67E8F9]'
                              : 'bg-white/[0.05] hover:bg-white/[0.10] border-white/[0.09] text-zinc-200'
                          }`}
                        >
                          <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{isEditing ? 'Zwiń' : 'Edytuj'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenLibraryReplace(ex)}
                          aria-label={`Zamień z bazy: ${ex.name}`}
                          className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-200 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                          <span>Zamień z bazy</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleRemoveExercise(ex.id)}
                          aria-label={`Usuń ćwiczenie ${ex.name}`}
                          className="min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.04] hover:bg-[#FF5E3A]/15 border border-white/[0.07] text-zinc-400 hover:text-[#FF5E3A] flex items-center justify-center transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Compact Quick Set Logger Row */}
                    <div className="pt-2.5 border-t border-white/[0.06] sm:pl-8 space-y-2.5">
                      {(lastSessionHint || copyPrevTarget) && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          {lastSessionHint ? (
                            <span className="font-mono tabular-nums text-zinc-500">
                              {lastSessionHint.isFromToday ? 'Poprz. seria:' : 'Poprz. sesja:'}{' '}
                              <span className="text-zinc-400">
                                {formatWeightKg(lastSessionHint.weightKg)} kg × {lastSessionHint.reps}
                              </span>
                            </span>
                          ) : (
                            <span />
                          )}

                          {copyPrevTarget && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(8);
                                setInlineDrafts((prev) => ({
                                  ...prev,
                                  [ex.id]: {
                                    weight: formatWeightKg(copyPrevTarget.weightKg),
                                    reps: String(copyPrevTarget.reps),
                                  },
                                }));
                              }}
                              className="min-h-[28px] px-2.5 py-0.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap"
                            >
                              <Copy className="w-3 h-3 text-zinc-400 shrink-0" aria-hidden="true" />
                              <span>Kopiuj z poprzedniej serii</span>
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 w-full sm:w-auto sm:flex-1">
                          <div className="flex items-center gap-1 bg-white/[0.04] border border-white/[0.09] rounded-xl px-2 sm:px-2.5 min-h-[38px]">
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.5"
                              min={0}
                              max={500}
                              aria-label={`Zapisz ciężar kg dla ${ex.name}`}
                              placeholder={
                                lastSessionHint
                                  ? formatWeightKg(lastSessionHint.weightKg)
                                  : undefined
                              }
                              value={draft.weight}
                              onChange={(e) =>
                                setInlineDrafts((prev) => ({
                                  ...prev,
                                  [ex.id]: { ...draft, weight: e.target.value },
                                }))
                              }
                              className="w-11 sm:w-14 bg-transparent font-mono tabular-nums text-xs font-semibold text-white placeholder:text-zinc-600 text-center focus:outline-none"
                            />
                            <span className="text-[11px] text-zinc-400">kg</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(10);
                              const parsedWeight = parseFloat(draft.weight.replace(',', '.'));
                              setPlateCalcTarget({
                                exerciseId: ex.id,
                                exerciseName: ex.name,
                                weightKg: Number.isFinite(parsedWeight) ? parsedWeight : ex.weightKg,
                              });
                            }}
                            title="Kalkulator talerzy"
                            aria-label={`Kalkulator talerzy dla ${ex.name}`}
                            className="min-h-[36px] min-w-[36px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] active:scale-95 border border-white/[0.08] text-zinc-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
                          >
                            <Calculator className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <span className="text-zinc-500 text-xs font-mono">×</span>
                          <div className="flex items-center gap-1 bg-white/[0.04] border border-white/[0.09] rounded-xl px-2 sm:px-2.5 min-h-[38px]">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={200}
                              aria-label={`Zapisz powtórzenia dla ${ex.name}`}
                              placeholder={
                                lastSessionHint ? String(lastSessionHint.reps) : undefined
                              }
                              value={draft.reps}
                              onChange={(e) =>
                                setInlineDrafts((prev) => ({
                                  ...prev,
                                  [ex.id]: { ...draft, reps: e.target.value },
                                }))
                              }
                              className="w-9 sm:w-11 bg-transparent font-mono tabular-nums text-xs font-semibold text-white placeholder:text-zinc-600 text-center focus:outline-none"
                            />
                            <span className="text-[11px] text-zinc-400">powt.</span>
                          </div>
                          <VoiceMicButton
                            listening={workoutVoice.listening && voiceTargetExId === ex.id}
                            supported={workoutVoice.supported}
                            size="compact"
                            ariaLabel={`Szybki wpis głosowy serii dla ${ex.name}`}
                            title='Podyktuj np. „80 kilo, 8 powtórzeń”'
                            onClick={() => handleToggleExerciseVoice(ex)}
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={loggingExId === ex.id}
                            onClick={() => void handleInlineQuickLog(ex)}
                            className="min-h-[38px] px-3.5 rounded-xl bg-[#10B981]/16 hover:bg-[#10B981]/26 border border-[#10B981]/40 text-xs font-semibold text-[#34D399] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-60"
                          >
                            {loggingExId === ex.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>Zalicz serię</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleHud(idx)}
                            aria-label={`Otwórz Tryb Siłownia od ${ex.name}`}
                            className="min-h-[38px] px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/10 text-xs font-medium text-zinc-200 hover:text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <Dumbbell className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                            <span>Siłownia</span>
                          </button>
                        </div>
                      </div>

                      {workoutVoice.listening && voiceTargetExId === ex.id && (
                        <VoiceListeningIndicator
                          listening={true}
                          interimTranscript={workoutVoice.interimTranscript}
                          hintPolish='Powiedz np. „80 kilo, 8 powtórzeń”'
                          onStop={workoutVoice.stopListening}
                          onCancel={workoutVoice.cancelListening}
                        />
                      )}

                      {workoutVoice.error && voiceTargetExId === ex.id && (
                        <VoiceErrorNotice
                          message={workoutVoice.error}
                          onDismiss={workoutVoice.clearError}
                        />
                      )}

                      {voiceSetFeedback && voiceSetFeedback.exId === ex.id && (
                        voiceSetFeedback.unmatched ? (
                          <div
                            role="status"
                            className="rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 px-3 py-2 flex items-center justify-between gap-2 text-xs text-[#FDE68A]"
                          >
                            <span>
                              Nie rozpoznałem ciężaru ani powtórzeń w „{voiceSetFeedback.transcript}”. Powiedz np. „80 kilo, 8 powtórzeń”.
                            </span>
                            <button
                              type="button"
                              onClick={() => setVoiceSetFeedback(null)}
                              aria-label="Zamknij komunikat głosowy"
                              className="text-zinc-400 hover:text-white shrink-0"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <div
                            role="status"
                            className="rounded-xl bg-[#10B981]/10 border border-[#10B981]/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-zinc-200">
                              Wpis głosowy:{' '}
                              <strong className="font-mono tabular-nums text-[#6EE7B7]">
                                {formatWeightKg(voiceSetFeedback.weightKg ?? 0)} kg × {voiceSetFeedback.reps ?? 1} powt.
                              </strong>
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={loggingExId === ex.id}
                                onClick={() => void handleInlineQuickLog(ex)}
                                className="min-h-[30px] px-2.5 rounded-lg bg-[#10B981]/22 hover:bg-[#10B981]/32 border border-[#10B981]/50 text-[11px] font-bold text-[#6EE7B7] inline-flex items-center gap-1 transition-colors"
                              >
                                <Check className="w-3 h-3" aria-hidden="true" />
                                <span>Potwierdź i zalicz</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setVoiceSetFeedback(null)}
                                aria-label="Zamknij podgląd wpisu głosowego"
                                className="min-h-[30px] min-w-[30px] rounded-lg text-zinc-400 hover:text-white flex items-center justify-center"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        )
                      )}
                    </div>

                    {/* Collapsible Inline Editor */}
                    {isEditing && (
                      <div className="pt-3 border-t border-white/[0.08] space-y-3 sm:pl-8">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-8 space-y-1">
                            <label className="block text-[11px] text-zinc-400">Nazwa ćwiczenia (plan)</label>
                            <input
                              type="text"
                              aria-label={`Nazwa ćwiczenia ${idx + 1}`}
                              value={plannedEx.name}
                              onChange={(e) => handleUpdateExercise(plannedEx.id, 'name', e.target.value)}
                              className="w-full min-h-[40px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-3 text-sm font-medium text-white focus:outline-none focus:border-[#22D3EE]/70"
                            />
                          </div>
                          <div className="sm:col-span-4 space-y-1">
                            <label className="block text-[11px] text-zinc-400">Partia</label>
                            <select
                              aria-label={`Partia dla ${plannedEx.name}`}
                              value={resolveDisplayClassification(plannedEx).primary}
                              onChange={(e) => handleUpdateExercise(plannedEx.id, 'muscleGroup', e.target.value)}
                              className="w-full min-h-[40px] rounded-xl bg-[#0B0B0E] border border-white/[0.10] px-2.5 text-xs text-white focus:outline-none focus:border-white/30"
                            >
                              {MUSCLE_GROUP_ORDER.map((g) => (
                                <option key={g} value={g}>
                                  {MUSCLE_GROUP_EMOJIS[g]} {MUSCLE_GROUP_LABELS[g]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <div>
                            <label className="block text-[11px] text-zinc-400 mb-1">Serie</label>
                            <input
                              type="number"
                              min={1}
                              max={20}
                              aria-label={`Serie dla ${plannedEx.name}`}
                              value={plannedEx.sets}
                              onChange={(e) => handleUpdateExercise(plannedEx.id, 'sets', e.target.value)}
                              className="w-full min-h-[40px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#06B6D4]/60"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-zinc-400 mb-1">Powtórzenia</label>
                            <input
                              type="text"
                              aria-label={`Powtórzenia dla ${plannedEx.name}`}
                              value={plannedEx.reps}
                              onChange={(e) => handleUpdateExercise(plannedEx.id, 'reps', e.target.value)}
                              className="w-full min-h-[40px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#06B6D4]/60"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#A855F7] mb-1">Ciężar (kg)</label>
                            <input
                              type="number"
                              min={0}
                              max={500}
                              step={2.5}
                              aria-label={`Ciężar w kg dla ${plannedEx.name}`}
                              value={plannedEx.weightKg}
                              onChange={(e) => handleUpdateExercise(plannedEx.id, 'weightKg', e.target.value)}
                              className="w-full min-h-[40px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#A855F7]/60"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#F59E0B] mb-1">Przerwa (s)</label>
                            <input
                              type="number"
                              min={15}
                              max={600}
                              step={15}
                              aria-label={`Przerwa w sekundach dla ${plannedEx.name}`}
                              value={plannedEx.restSec}
                              onChange={(e) => handleUpdateExercise(plannedEx.id, 'restSec', e.target.value)}
                              className="w-full min-h-[40px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#F59E0B]/60"
                            />
                          </div>
                        </div>

                        {/* Backup Exercises ("Zastępstwa", 1-3) */}
                        <div className="rounded-2xl bg-[#09090B] border border-emerald-500/25 p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <Repeat2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                              <span className="text-xs font-semibold text-white">
                                Zastępstwa ({backups.length}/{MAX_BACKUP_EXERCISES})
                              </span>
                            </div>
                            <span className="text-[11px] text-zinc-400">
                              Zamiana 1 kliknięciem w treningu i HUD
                            </span>
                          </div>

                          {backups.length > 0 && (
                            <div className="space-y-1.5">
                              {backups.map((bkp, bIdx) => (
                                <div
                                  key={bkp.id}
                                  className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/[0.08] px-3 py-2"
                                >
                                  <div className="min-w-0 flex items-center gap-2">
                                    <span className="font-mono text-[10px] font-bold text-[#84CC16] shrink-0">
                                      #{bIdx + 1}
                                    </span>
                                    <span className="text-xs font-medium text-zinc-100 truncate">
                                      {bkp.name}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveBackup(plannedEx.id, bkp.id)}
                                    aria-label={`Usuń ćwiczenie zapasowe ${bkp.name}`}
                                    className="min-h-[30px] min-w-[30px] rounded-lg text-zinc-400 hover:text-[#FF5E3A] hover:bg-[#FF5E3A]/12 flex items-center justify-center transition-colors shrink-0"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          {backups.length < MAX_BACKUP_EXERCISES && (
                            <div className="flex flex-col sm:flex-row gap-2">
                              <button
                                type="button"
                                onClick={() => handleOpenLibraryBackup(plannedEx)}
                                className="min-h-[38px] px-3 rounded-xl bg-[#84CC16]/14 hover:bg-[#84CC16]/24 border border-[#84CC16]/40 text-xs font-semibold text-[#BEF264] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                              >
                                <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Wybierz z bazy</span>
                              </button>

                              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                <input
                                  type="text"
                                  maxLength={100}
                                  value={manualBackupVal}
                                  onChange={(e) =>
                                    setManualBackupDrafts((prev) => ({
                                      ...prev,
                                      [plannedEx.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleAddManualBackup(plannedEx);
                                    }
                                  }}
                                  placeholder="Lub wpisz własne ćwiczenie zapasowe..."
                                  aria-label={`Wpisz ćwiczenie zapasowe dla ${plannedEx.name}`}
                                  className="flex-1 min-w-0 min-h-[38px] rounded-xl bg-black/50 border border-white/[0.10] px-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#84CC16]/70"
                                />
                                <button
                                  type="button"
                                  disabled={!manualBackupVal.trim()}
                                  onClick={() => void handleAddManualBackup(plannedEx)}
                                  className="min-h-[38px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-xs font-semibold text-white transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
                                >
                                  Dodaj
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => void handleSavePlanChanges()}
                            className="min-h-[38px] px-4 rounded-xl bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/35 text-xs font-semibold text-[#34D399] flex items-center gap-1.5 transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Zapisz zmiany ćwiczenia</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bottom Add Actions */}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleOpenLibraryAdd}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#22D3EE]/12 hover:bg-[#22D3EE]/20 border border-[#22D3EE]/35 text-sm font-semibold text-[#67E8F9] flex items-center justify-center gap-2 transition-colors"
              >
                <BookOpen className="w-4 h-4 text-[#84CC16]" aria-hidden="true" />
                <span>Dodaj ćwiczenie z bazy</span>
              </button>

              <button
                type="button"
                onClick={handleAddEmptyExercise}
                className="min-h-[44px] px-4 py-2 rounded-2xl border border-dashed border-white/[0.15] hover:border-white/30 text-sm font-medium text-zinc-300 hover:text-white flex items-center justify-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Dodaj własne ręcznie</span>
              </button>
            </div>
          </div>
        )}
          </div>
        </CollapsibleSection>
      )}

      {/* Progressive Disclosure 2: Secondary & Advanced Workout Tools */}
      <CollapsibleSection
        title="Więcej opcji"
        subtitle="Trener AI, Mapa Regeneracji, Deload, Baza ćwiczeń i Import AI"
        badge={
          isDeloadModeActive(deloadMode, todayKey)
            ? 'Deload'
            : fatigueReport.shouldSuggestDeload || autopilotReadiness?.needsAdjustment
              ? 'Sugestia AI'
              : undefined
        }
        icon={<SlidersHorizontal className="w-4 h-4" />}
        contentClassName="space-y-5 pt-3"
      >
        {/* Quick Tool Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleOpenLibraryBrowse}
            className="min-h-[46px] px-3.5 py-2 rounded-2xl bg-[#0E0E12] hover:bg-white/[0.07] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors"
          >
            <BookOpen className="w-4 h-4 text-zinc-300 shrink-0" />
            <span>Baza ćwiczeń</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImporterModal(true)}
            className="min-h-[46px] px-3.5 py-2 rounded-2xl bg-[#0E0E12] hover:bg-white/[0.07] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors"
          >
            <Upload className="w-4 h-4 text-zinc-300 shrink-0" />
            <span>Importuj plan (AI)</span>
          </button>
          <button
            type="button"
            onClick={() => setPlanLibraryOpen(true)}
            className="min-h-[46px] px-3.5 py-2 rounded-2xl bg-[#0E0E12] hover:bg-white/[0.07] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors"
          >
            <LayoutGrid className="w-4 h-4 text-zinc-300 shrink-0" />
            <span>Gotowe plany AI</span>
          </button>
        </div>

        {/* Day Type Toggle (Training / Rest Day) */}
        <DayTypeToggle
          dayType={todayDayType.dayType}
          restDayCalorieAdjustment={restDayCalorieAdjustment}
          trainingMacros={trainingMacros}
          restMacros={restMacros}
          queuedVariantName={currentDay?.name}
          onChange={onSetDayType}
        />

        {/* Deload & Systemic Fatigue Banner */}
        {workoutPlan && (
          <DeloadBanner
            todayKey={todayKey}
            deloadMode={deloadMode}
            fatigueReport={fatigueReport}
            onActivateDeload={onActivateDeload}
            onDeactivateDeload={onDeactivateDeload}
          />
        )}

        {/* Autopilot AI Readiness Suggestion */}
        {workoutPlan &&
          autopilotEnabled &&
          autopilotReadiness?.needsAdjustment &&
          !dismissedAutopilotBanner &&
          todayAdaptation?.status !== 'accepted' &&
          todayAdaptation?.status !== 'completed' &&
          onApplyAutopilotWorkoutAdjustment && (
            <section
              aria-label="Autopilot AI — sugestia lżejszego treningu"
              className="rounded-3xl bg-[#111116] p-4 sm:p-5 border border-[#F59E0B]/30 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FBBF24] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Autopilot AI · Gotowość treningowa</span>
                  </p>
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    {autopilotReadiness.headlinePl}
                  </h3>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {autopilotReadiness.reasonPl}
                  </p>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={applyingAutopilotAdj}
                    onClick={async () => {
                      if (applyingAutopilotAdj) return;
                      setApplyingAutopilotAdj(true);
                      try {
                        await onApplyAutopilotWorkoutAdjustment();
                      } finally {
                        setApplyingAutopilotAdj(false);
                      }
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 border border-[#F59E0B]/50 text-xs font-semibold text-[#FEF3C7] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {applyingAutopilotAdj ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>Zastosuj korektę</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedAutopilotBanner(true)}
                    className="min-h-[42px] px-3 py-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-zinc-300 transition-colors whitespace-nowrap"
                  >
                    Zostaw standardowy
                  </button>
                </div>
              </div>
            </section>
          )}

        {/* AI Coach Daily Workout Adaptation */}
        {workoutPlan && currentDay && (
          <section
            aria-label="Trener AI — dopasowanie dzisiejszego treningu"
            className="rounded-3xl bg-black/35 border border-white/[0.08] p-5 space-y-4"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="text-base font-bold text-white">Trener AI na dziś</h3>
                  <span className="text-xs font-medium text-[#FF5E3A]">· {currentDay.name}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400">
                  <span className="font-mono tabular-nums">
                    Dieta:{' '}
                    <span className="text-[#FF5E3A] font-medium">
                      {nutritionSummary.eatenKcal}/{nutritionSummary.goalKcal} kcal
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="font-mono tabular-nums inline-flex items-center gap-1">
                    <Footprints className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
                    <span className="text-[#84CC16] font-medium">
                      {formatPolishNumber(todaySteps)}
                    </span>{' '}
                    kroków
                  </span>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="font-mono tabular-nums">
                    Sen:{' '}
                    {latestSleep ? (
                      <span className="text-[#10B981] font-medium">
                        {latestSleep.durationHours}h ({latestSleep.recoveryScore}/10)
                      </span>
                    ) : (
                      'brak wpisu'
                    )}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={adapting || todayAdaptation?.status === 'completed'}
                onClick={handleAdaptToday}
                className="pf-primary-btn min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {adapting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Dopasowuję...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Dopasuj trening przez AI</span>
                  </>
                )}
              </button>
            </div>

            {adaptError && (
              <div role="alert" className="rounded-2xl bg-[#FF5E3A]/10 border border-[#FF5E3A]/30 px-4 py-3 text-xs text-[#FF8C73]">
                {adaptError}
              </div>
            )}

            {todayAdaptation && (
              <div className="pt-4 border-t border-white/[0.08] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="text-sm font-bold text-[#FF5E3A]">
                      {INTENSITY_LABELS[todayAdaptation.intensityLevel]}
                    </span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span className="text-sm font-medium text-white">
                      {todayAdaptation.baseDayName}
                    </span>
                  </div>
                  <span className="text-xs font-medium text-zinc-400">
                    {todayAdaptation.status === 'completed'
                      ? 'Ukończony'
                      : todayAdaptation.status === 'accepted'
                        ? 'Zaakceptowany'
                        : 'Propozycja AI'}
                  </span>
                </div>

                <p className="text-sm text-zinc-200 leading-relaxed">{todayAdaptation.rationale}</p>

                <div className="divide-y divide-white/[0.06] rounded-2xl bg-black/35 border border-white/[0.07] px-4">
                  {todayAdaptation.adaptedExercises.map((ex, idx) => (
                    <div key={`${ex.name}_${idx}`} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">{ex.name}</p>
                        <p className="text-xs text-[#06B6D4] mt-0.5">{ex.adjustmentNote}</p>
                      </div>
                      <div className="font-mono tabular-nums text-xs text-zinc-200 flex items-center gap-3 shrink-0">
                        <span>{ex.sets} × {ex.reps}</span>
                        <span className="text-zinc-600">·</span>
                        <span className="text-[#A855F7]">{ex.weightKg} kg</span>
                        <span className="text-zinc-600">·</span>
                        <span className="text-zinc-400">{ex.restSec}s</span>
                      </div>
                    </div>
                  ))}
                </div>

                {todayAdaptation.status !== 'completed' && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    {todayAdaptation.status === 'proposed' && (
                      <button
                        type="button"
                        onClick={() => onUpdateAdaptationStatus('accepted')}
                        className="min-h-[42px] px-4 py-2 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.08] text-xs font-medium text-white flex items-center gap-2 transition-colors"
                      >
                        <Check className="w-4 h-4 text-[#06B6D4]" />
                        <span>Zaakceptuj na dziś</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onUpdateAdaptationStatus('completed')}
                      className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/35 text-xs font-medium text-[#34D399] flex items-center gap-2 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Oznacz jako ukończony</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Muscle Recovery Map */}
        <MuscleRecoveryMapCard
          exerciseStats={exerciseStats}
          workoutPlan={workoutPlan}
          customExercises={customExercises}
          latestSleep={latestSleep}
          dailyDayTypesByDate={dailyDayTypesByDate}
          adaptations={adaptations}
        />
      </CollapsibleSection>
      </>
      )}

      {/* Quick Freestyle Workout Modal (or Repeat Past Workout) */}
      <FreestyleWorkoutModal
        open={freestyleOpen}
        initialDay={freestyleInitialDay}
        exerciseStats={exerciseStats}
        customExercises={customExercises}
        onClose={() => {
          setFreestyleOpen(false);
          setFreestyleInitialDay(null);
        }}
        onLogExerciseSet={onLogExerciseSet}
        onMarkFreestyleCompleted={onMarkFreestyleCompleted}
        onSaveAsNewPlan={onCreatePlan}
        onAddCustomExercise={onAddCustomExercise}
        onDeleteCustomExercise={onDeleteCustomExercise}
      />

      {/* Gym HUD Mode Overlay (One-Handed iPhone View) */}
      {effectiveCurrentDay && (
        <GymHudMode
          open={hudMode}
          todayKey={todayKey}
          day={effectiveCurrentDay}
          initialExerciseIndex={hudStartIndex}
          exerciseStats={exerciseStats}
          exerciseNotes={exerciseNotes}
          sessionSetsDone={sessionSetsDone}
          lastLoggedSetByExId={lastLoggedSetByExId}
          sessionSwaps={sessionSwaps}
          aiSuggestions={aiSuggestions}
          loadingSuggestionKey={loadingSuggestionKey}
          suggestionErrorKey={suggestionErrorKey}
          suggestionErrorMsg={suggestionErrorMsg}
          aiSwapOpenExId={aiSwapOpenExId}
          aiSwapOptions={aiSwapOptions}
          aiSwapLoadingExId={aiSwapLoadingExId}
          aiSwapErrorExId={aiSwapErrorExId}
          aiSwapErrorMsg={aiSwapErrorMsg}
          deloadModeActive={isDeloadActive}
          deloadDaysRemaining={deloadDaysRemaining}
          deloadReductionPct={deloadMode?.reductionPct}
          onClose={() => setHudMode(false)}
          onFinishWorkout={async () => {
            if (!isRestDay) {
              await handleFinishWorkout();
            }
            setHudMode(false);
          }}
          onLogSet={handleLogSetForExercise}
          onRequestAiSuggestion={handleRequestAiWeightSuggestion}
          onSaveExerciseNote={onSaveExerciseNote}
          onRequestAiAlternatives={handleRequestAiAlternatives}
          onCloseAiAlternatives={() => setAiSwapOpenExId(null)}
          onApplySessionSwap={handleApplySessionSwap}
          onCycleBackupSwap={handleCycleBackupSwap}
          onRevertSessionSwap={handleRevertSessionSwap}
        />
      )}

      {/* Full Plan Builder / Editor Modal */}
      <WorkoutPlanEditorModal
        open={planEditorState.open}
        mode={planEditorState.mode}
        heading={planEditorState.heading}
        subheading={planEditorState.subheading}
        initialDraft={planEditorState.draft}
        customExercises={customExercises}
        onAddCustomExercise={onAddCustomExercise}
        onDeleteCustomExercise={onDeleteCustomExercise}
        onClose={() => setPlanEditorState((prev) => ({ ...prev, open: false }))}
        onSave={handleSaveFromPlanEditor}
      />

      {/* Editable AI Plan Library Modal */}
      <PlanLibraryModal
        open={planLibraryOpen}
        onClose={() => setPlanLibraryOpen(false)}
        onOpenDraftInEditor={handleOpenDraftFromLibrary}
      />

      {/* Delete Plan Confirmation Modal */}
      {planToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-plan-dialog-title"
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
        >
          <div className="glass-card w-full max-w-md rounded-3xl border-white/[0.12] p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-400" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3
                  id="delete-plan-dialog-title"
                  className="text-base font-bold text-white"
                >
                  Usunąć plan treningowy?
                </h3>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  Czy na pewno chcesz usunąć plan{' '}
                  <span className="font-semibold text-white">„{planToDelete.name}”</span>? Możesz cofnąć tę operację jednym kliknięciem tuż po zatwierdzeniu.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={Boolean(deletingPlanId)}
                onClick={() => setPlanToDelete(null)}
                className="min-h-[42px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-xs sm:text-sm font-medium text-zinc-200 transition-colors disabled:opacity-50"
              >
                Anuluj
              </button>
              <button
                type="button"
                disabled={Boolean(deletingPlanId)}
                onClick={() => void handleConfirmDeletePlan()}
                className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-2 transition-colors disabled:opacity-50"
              >
                {deletingPlanId === planToDelete.id ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Usuwanie...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>Usuń plan</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exercise Library Modal */}
      <ExerciseLibraryModal
        open={libraryOpen}
        mode={libraryMode}
        initialMuscleGroup={libraryFilterGroup}
        replaceTargetName={replaceTargetEx?.name}
        activeDayName={currentDay?.name}
        excludeNames={
          libraryMode === 'backup' && replaceTargetEx
            ? [
                replaceTargetEx.name,
                ...(replaceTargetEx.backupExercises || []).map((b) => b.name),
              ]
            : []
        }
        backupCount={
          libraryMode === 'backup' && replaceTargetEx
            ? replaceTargetEx.backupExercises?.length || 0
            : 0
        }
        maxBackups={MAX_BACKUP_EXERCISES}
        customExercises={customExercises}
        onClose={() => {
          setLibraryOpen(false);
          setReplaceTargetEx(null);
        }}
        onSelectExercise={(item) => void handleSelectFromLibrary(item)}
        onAddCustomExercise={onAddCustomExercise}
        onDeleteCustomExercise={onDeleteCustomExercise}
      />

      {/* AI Workout Plan Importer Modal (Text / Screenshot + Editable Preview) */}
      <WorkoutPlanImporterModal
        open={showImporterModal}
        existingPlanName={planName}
        existingDaysCount={workoutPlan ? days.length : 0}
        onClose={() => setShowImporterModal(false)}
        onSaveImportedPlan={handleSaveImportedPlan}
      />

      {/* Plate Calculator & Warmup Bottom Sheet */}
      <PlateCalculatorSheet
        open={Boolean(plateCalcTarget)}
        exerciseName={plateCalcTarget?.exerciseName || ''}
        initialWeightKg={plateCalcTarget?.weightKg ?? 0}
        onClose={() => setPlateCalcTarget(null)}
        onApplyWeight={(nextWeightKg) => {
          if (!plateCalcTarget) return;
          const targetEx = effectiveExercises.find((item) => item.id === plateCalcTarget.exerciseId);
          const currentDraft = targetEx
            ? getInlineDraft(targetEx)
            : { weight: formatWeightKg(nextWeightKg), reps: '8' };
          setInlineDrafts((prev) => ({
            ...prev,
            [plateCalcTarget.exerciseId]: {
              ...currentDraft,
              weight: formatWeightKg(nextWeightKg),
            },
          }));
        }}
      />
    </div>
  );
};
