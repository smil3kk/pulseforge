export type AppTab = 'dashboard' | 'food' | 'workout' | 'sleep' | 'profile';

export type FoodSubTab = 'journal' | 'quick';
export type WorkoutSubTab = 'plans' | 'calendar';

export type AutoScheduleMode = 'off' | 'fixed_weekdays' | 'smart_rotation';
export type RotationFrequency = 'every_2_days' | '3x_week' | '4x_week' | '5x_week';

export interface CalendarPlanTarget {
  planId: string;
  dayIndex: number;
  label?: string;
}

export interface AutoScheduleConfig {
  mode: AutoScheduleMode;
  fixedWeekdays: Record<string, CalendarPlanTarget>;
  rotationSequence: CalendarPlanTarget[];
  rotationFrequency: RotationFrequency;
  startDateKey: string;
}

export interface CalendarDayOverride {
  dateKey: string;
  kind: 'plan' | 'rest';
  planId?: string;
  dayIndex?: number;
  note?: string;
}

export interface TrainingCalendarState {
  autoSchedule: AutoScheduleConfig;
  overrides: Record<string, CalendarDayOverride>;
}

export type QuickMacroCategory = 'protein' | 'carbs' | 'fat';
export type QuickMacroFilter = 'all' | QuickMacroCategory;
export type PortionMultiplier = 0.5 | 1 | 2;

export interface QuickMacroProduct {
  id: string;
  userId?: string;
  name: string;
  category: QuickMacroCategory;
  portionLabel: string;
  baseGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  isCustom?: boolean;
}

export type MealType = 'sniadanie' | 'obiad' | 'kolacja' | 'przekaska';

export type UserGender = 'mezczyzna' | 'kobieta';
export type ActivityLevel = 'niska' | 'srednia' | 'wysoka' | 'bardzo_wysoka';
export type PrimaryGoal = 'redukcja' | 'utrzymanie' | 'masa';

export type DayType = 'training' | 'rest';

export interface DailyDayType {
  userId: string;
  dateKey: string;
  dayType: DayType;
  workoutCompleted: boolean;
  completedVariantName: string;
}

export type SurplusSpreadDays = 2 | 3 | 5;

export interface DailyCalorieAdjustment {
  userId: string;
  dateKey: string;
  deltaKcal: number;
  sourceDateKey: string;
  sourceSurplusKcal: number;
  spreadDays: SurplusSpreadDays;
}

export type NeonThemeId = 'pulseforge' | 'cyber-lime' | 'crimson-iron' | 'ice-cyan';

export interface MacroTargets {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface DeloadModeState {
  active: boolean;
  startedAtDateKey: string;
  endsAtDateKey: string;
  reductionPct: number;
}

export type AutopilotTrigger = 'toggle' | 'weight' | 'goal' | 'weekly' | 'ai_sync';

export interface AutopilotState {
  lastRecalcDateKey: string;
  lastTrigger: AutopilotTrigger;
  lastNote: string;
  bmrKcal: number;
  tdeeKcal: number;
  avgSteps7d: number;
  weightTrendKg: number;
  goalDeltaKcal: number;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  dailyCaloriesGoal: number;
  proteinGoal: number;
  carbsGoal: number;
  fatGoal: number;
  trainingMacros: MacroTargets;
  restMacros: MacroTargets;
  sleepHoursGoal: number;
  activePlanId?: string;
  activeDayIndex: number;
  nextWorkoutIndex: number;
  restDayCalorieAdjustment: number;
  gender: UserGender;
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  primaryGoal: PrimaryGoal;
  dailyStepsGoal: number;
  includeStepsInCalorieBudget: boolean;
  neonTheme?: NeonThemeId;
  deloadMode?: DeloadModeState;
  autopilotEnabled?: boolean;
  autopilotState?: AutopilotState;
}

export interface DailyStepsEntry {
  id: string;
  userId: string;
  dateKey: string;
  steps: number;
}

export interface WeightLog {
  id: string;
  userId: string;
  dateKey: string;
  weightKg: number;
}

export type SupplementKey = 'creatine' | 'citrulline' | 'wpc';

export interface CaffeineLogEntry {
  id: string;
  mg: number;
  loggedAtIso: string;
  timeLabel: string;
  hour: number;
  minute: number;
}

export interface DailyHydration {
  userId: string;
  dateKey: string;
  waterMl: number;
  waterGoalMl: number;
  caffeineLogs: CaffeineLogEntry[];
  creatineTaken: boolean;
  citrullineTaken: boolean;
  wpcTaken: boolean;
  wpcMealId: string;
}

export interface MealIngredient {
  id: string;
  name: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MealEntry {
  id: string;
  userId: string;
  dateKey: string;
  mealType: MealType;
  title: string;
  rawInput: string;
  source: 'text' | 'photo' | 'manual';
  ingredients: MealIngredient[];
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  aiNotes: string;
  createdAtMs?: number;
}

export interface FavoriteMeal {
  id: string;
  userId: string;
  sourceMealKey: string;
  mealType: MealType;
  title: string;
  rawInput: string;
  source: 'text' | 'photo' | 'manual';
  ingredients: MealIngredient[];
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  aiNotes: string;
  createdAtMs?: number;
}

export interface FridgeMealRecipe {
  title: string;
  ingredients: MealIngredient[];
  steps: string[];
  aiNotes: string;
}

export type MuscleGroup =
  | 'klatka'
  | 'plecy'
  | 'barki'
  | 'biceps'
  | 'triceps'
  | 'kaptury'
  | 'przedramie'
  | 'brzuch'
  | 'nogi'
  | 'kardio';

export type ExerciseEquipment = 'Sztanga' | 'Hantle' | 'Maszyna' | 'Wyciąg' | 'Masa ciała';

export const EXERCISE_EQUIPMENT_OPTIONS: ExerciseEquipment[] = [
  'Sztanga',
  'Hantle',
  'Maszyna',
  'Wyciąg',
  'Masa ciała',
];

export interface ExerciseLibraryItem {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment?: ExerciseEquipment;
  cue: string;
  defaultReps: string;
  defaultSets: number;
  defaultRestSec: number;
  isCustom?: boolean;
  userId?: string;
}

export interface BackupExercise {
  id: string;
  name: string;
  muscleGroup?: MuscleGroup;
  cue?: string;
}

export interface WorkoutExercise {
  id: string;
  name: string;
  muscleGroup?: MuscleGroup;
  cue?: string;
  sets: number;
  reps: string;
  weightKg: number;
  restSec: number;
  backupExercises?: BackupExercise[];
}

export interface WorkoutDay {
  id: string;
  name: string;
  focus: string;
  exercises: WorkoutExercise[];
}

export interface WorkoutPlan {
  id: string;
  userId: string;
  name: string;
  notes: string;
  days: WorkoutDay[];
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface AdaptedExercise {
  name: string;
  sets: number;
  reps: string;
  weightKg: number;
  restSec: number;
  adjustmentNote: string;
}

export interface WorkoutAdaptation {
  id: string;
  userId: string;
  dateKey: string;
  baseDayName: string;
  intensityLevel: 'niska' | 'umiarkowana' | 'wysoka' | 'regeneracja';
  rationale: string;
  nutritionContext: string;
  sleepContext: string;
  adaptedExercises: AdaptedExercise[];
  status: 'proposed' | 'accepted' | 'completed';
}

export interface SleepLog {
  id: string;
  userId: string;
  dateKey: string;
  bedTime: string;
  wakeTime: string;
  durationHours: number;
  feeling: string;
  source: 'text' | 'screenshot';
  recoveryScore: number;
  aiSummary: string;
  trainingRecommendation: string;
  createdAtMs?: number;
}

export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
  id: string;
  userId: string;
  role: ChatRole;
  content: string;
  createdAtMs: number;
}

export interface LoggedExerciseSet {
  dateKey: string;
  weightKg: number;
  reps: number;
  loggedAtMs: number;
}

export interface ExerciseStat {
  userId: string;
  exerciseKey: string;
  exerciseName: string;
  lastWeightKg: number;
  lastReps: number;
  lastDateKey: string;
  prWeightKg: number;
  prReps: number;
  prDateKey: string;
  recentSets: LoggedExerciseSet[];
}

export interface WeightSuggestionResponse {
  suggestion: string;
}

export interface ExerciseNote {
  userId: string;
  exerciseKey: string;
  exerciseName: string;
  note: string;
}

export interface ExerciseAlternativeOption {
  name: string;
  equipment: string;
  cue: string;
  defaultReps: string;
  reason: string;
}

export interface SessionExerciseSwap {
  original: WorkoutExercise;
  swapped: WorkoutExercise;
  equipment: string;
  reason: string;
  source?: 'ai' | 'backup';
  backupIndex?: number;
  backupTotal?: number;
}

export interface WeeklyReportResponse {
  summary: string;
  wins: string[];
  improvements: string[];
  calorieAdjustment: {
    recommended: boolean;
    deltaKcal: number;
    proposedDailyCalories: number;
    reason: string;
  };
}

export interface PlateauAuditOption {
  title: string;
  strategyType: 'deload_rep_range' | 'swap_variant' | 'technique_tempo' | 'other';
  actionSummary: string;
  details: string;
}

export interface PlateauAuditResponse {
  diagnosis: string;
  suggestions: PlateauAuditOption[];
}

export interface CoachChatContextPayload {
  dateKey: string;
  dayType: DayType;
  profile: {
    displayName: string;
    gender: UserGender;
    age: number;
    heightCm: number;
    weightKg: number;
    activityLevel: ActivityLevel;
    primaryGoal: PrimaryGoal;
    dailyStepsGoal: number;
    sleepHoursGoal: number;
    includeStepsInCalorieBudget: boolean;
    trainingMacros: MacroTargets;
    restMacros: MacroTargets;
  };
  nutritionToday: {
    dayType: DayType;
    eatenKcal: number;
    goalKcal: number;
    remainingKcal: number;
    eatenProtein: number;
    goalProtein: number;
    remainingProtein: number;
    eatenCarbs: number;
    goalCarbs: number;
    remainingCarbs: number;
    eatenFat: number;
    goalFat: number;
    remainingFat: number;
    meals: Array<{
      title: string;
      mealType: MealType;
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
    }>;
  };
  stepsToday: {
    steps: number;
    goalSteps: number;
    burnedKcal: number;
  };
  latestSleep: {
    dateKey: string;
    bedTime: string;
    wakeTime: string;
    durationHours: number;
    recoveryScore: number;
    feeling: string;
    trainingRecommendation: string;
  } | null;
  workoutPlan: {
    name: string;
    activeDayIndex: number;
    activeDayName: string;
    days: Array<{
      name: string;
      focus: string;
      exercises: Array<{
        name: string;
        muscleGroup?: MuscleGroup;
        sets: number;
        reps: string;
        weightKg: number;
        restSec: number;
      }>;
    }>;
  } | null;
  todayAdaptation: {
    baseDayName: string;
    intensityLevel: WorkoutAdaptation['intensityLevel'];
    status: WorkoutAdaptation['status'];
    rationale: string;
  } | null;
}

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  sniadanie: 'Śniadanie',
  obiad: 'Obiad',
  kolacja: 'Kolacja',
  przekaska: 'Przekąska',
};

export const INTENSITY_LABELS: Record<WorkoutAdaptation['intensityLevel'], string> = {
  regeneracja: 'Regeneracja',
  niska: 'Niska intensywność',
  umiarkowana: 'Umiarkowana intensywność',
  wysoka: 'Wysoka intensywność',
};

export const GENDER_LABELS: Record<UserGender, string> = {
  mezczyzna: 'Mężczyzna',
  kobieta: 'Kobieta',
};

export const ACTIVITY_LEVEL_LABELS: Record<ActivityLevel, string> = {
  niska: 'Niska',
  srednia: 'Średnia',
  wysoka: 'Wysoka',
  bardzo_wysoka: 'Bardzo wysoka',
};

export const PRIMARY_GOAL_LABELS: Record<PrimaryGoal, string> = {
  redukcja: 'Redukcja',
  utrzymanie: 'Utrzymanie',
  masa: 'Masa',
};

export const MUSCLE_GROUP_ORDER: MuscleGroup[] = [
  'klatka',
  'plecy',
  'barki',
  'biceps',
  'triceps',
  'kaptury',
  'przedramie',
  'brzuch',
  'nogi',
  'kardio',
];

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  klatka: 'Klatka piersiowa',
  plecy: 'Plecy',
  barki: 'Barki',
  biceps: 'Biceps',
  triceps: 'Triceps',
  kaptury: 'Kaptury',
  przedramie: 'Przedramię',
  brzuch: 'Brzuch',
  nogi: 'Nogi',
  kardio: 'Kardio',
};

export const MUSCLE_GROUP_SHORT_LABELS: Record<MuscleGroup, string> = {
  klatka: 'Klatka',
  plecy: 'Plecy',
  barki: 'Barki',
  biceps: 'Biceps',
  triceps: 'Triceps',
  kaptury: 'Kaptury',
  przedramie: 'Przedramię',
  brzuch: 'Brzuch',
  nogi: 'Nogi',
  kardio: 'Kardio',
};

export const MUSCLE_GROUP_EMOJIS: Record<MuscleGroup, string> = {
  klatka: '🏋️',
  plecy: '🦍',
  barki: '🥥',
  biceps: '💪',
  triceps: '🔱',
  kaptury: '🏔️',
  przedramie: '🦾',
  brzuch: '🧱',
  nogi: '🦵',
  kardio: '🏃',
};

export const MUSCLE_GROUP_COLORS: Record<MuscleGroup, string> = {
  klatka: '#F97316',
  plecy: '#38BDF8',
  barki: '#A78BFA',
  biceps: '#F472B6',
  triceps: '#F59E0B',
  kaptury: '#2DD4BF',
  przedramie: '#84CC16',
  brzuch: '#10B981',
  nogi: '#94A3B8',
  kardio: '#22C55E',
};
