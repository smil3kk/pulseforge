import type { AdaptedExercise, MacroTargets, MealIngredient, WorkoutExercise } from '../types/app';
import { makeSafeId } from '../utils/workout';

export interface CompressedImage {
  base64: string;
  mimeType: string;
  previewUrl: string;
}

/**
 * Compresses large smartphone camera photos (e.g. iPhone 12MP) to max 1280px JPEG
 * so uploads over mobile networks stay fast and within API limits.
 */
export async function compressImageFile(file: File, maxDimension = 1280): Promise<CompressedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Nie udało się odczytać pliku obrazu.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => {
        // Fallback: send raw base64 if browser cannot decode into Image (e.g. rare HEIC)
        const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
        resolve({
          base64,
          mimeType: file.type || 'image/jpeg',
          previewUrl: dataUrl,
        });
      };
      img.onload = () => {
        const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * ratio));
        const height = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
          resolve({ base64, mimeType: file.type || 'image/jpeg', previewUrl: dataUrl });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64 = compressedUrl.replace(/^data:image\/jpeg;base64,/, '');
        resolve({
          base64,
          mimeType: 'image/jpeg',
          previewUrl: compressedUrl,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

const AI_REQUEST_TIMEOUT_MS = 45_000;

async function postJson<T>(url: string, body: unknown): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Brak połączenia z internetem. Połącz się z siecią i spróbuj ponownie.');
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller
    ? globalThis.setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS)
    : null;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Przekroczono czas oczekiwania na odpowiedź AI. Spróbuj ponownie.');
    }
    throw new Error('Brak połączenia z serwerem AI. Sprawdź internet i spróbuj ponownie.');
  } finally {
    if (timeoutId !== null) {
      globalThis.clearTimeout(timeoutId);
    }
  }

  const rawText = await response.text().catch(() => '');
  let data: (T & { error?: string }) | null = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText) as T & { error?: string };
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const serverMsg = data && typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
    throw new Error(serverMsg || `Wystąpił błąd serwera AI (kod ${response.status}). Spróbuj ponownie.`);
  }

  if (!data || typeof data !== 'object') {
    throw new Error('Otrzymano niepełną odpowiedź z serwera AI. Spróbuj ponownie.');
  }

  return data;
}

export interface MealAnalysisResponse {
  title: string;
  ingredients: MealIngredient[];
  aiNotes: string;
}

export async function analyzeMealApi(payload: {
  description?: string;
  imageBase64?: string;
  imageMimeType?: string;
  mealType?: string;
}): Promise<MealAnalysisResponse> {
  const raw = await postJson<{
    title?: string;
    ingredients?: Array<Omit<MealIngredient, 'id'>>;
    aiNotes?: string;
  }>('/api/ai/analyze-meal', payload);

  const safeIngredients = Array.isArray(raw.ingredients) ? raw.ingredients : [];

  return {
    title: String(raw.title || 'Rozpoznany posiłek'),
    aiNotes: String(raw.aiNotes || ''),
    ingredients: safeIngredients.map((item) => ({
      ...item,
      id: makeSafeId('ing'),
    })),
  };
}

export interface WorkoutAdaptationResponse {
  intensityLevel: 'niska' | 'umiarkowana' | 'wysoka' | 'regeneracja';
  rationale: string;
  nutritionContext: string;
  sleepContext: string;
  adaptedExercises: AdaptedExercise[];
}

export async function adaptWorkoutApi(payload: {
  dayName: string;
  dayFocus?: string;
  exercises: WorkoutExercise[];
  nutritionToday: {
    eatenKcal: number;
    goalKcal: number;
    eatenProtein: number;
    goalProtein: number;
    eatenCarbs: number;
    goalCarbs: number;
    eatenFat: number;
    goalFat: number;
  };
  latestSleep: {
    durationHours: number;
    recoveryScore: number;
    feeling: string;
    trainingRecommendation: string;
  } | null;
  stepsToday?: {
    steps: number;
    goalSteps: number;
    burnedKcal: number;
  } | null;
}): Promise<WorkoutAdaptationResponse> {
  return postJson<WorkoutAdaptationResponse>('/api/ai/adapt-workout', payload);
}

export interface SleepAnalysisResponse {
  bedTime: string;
  wakeTime: string;
  durationHours: number;
  recoveryScore: number;
  aiSummary: string;
  trainingRecommendation: string;
}

export async function analyzeSleepApi(payload: {
  bedTime?: string;
  wakeTime?: string;
  durationHours?: number;
  feeling?: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<SleepAnalysisResponse> {
  return postJson<SleepAnalysisResponse>('/api/ai/analyze-sleep', payload);
}

export interface ParsedPlanApiResponse {
  name: string;
  days: Array<{
    name: string;
    focus: string;
    exercises: Array<{
      name: string;
      muscleGroup?: import('../types/app').MuscleGroup;
      sets: number;
      reps: string;
      weightKg: number;
      restSec: number;
    }>;
  }>;
}

export async function parseWorkoutPlanApi(payload: {
  rawText?: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<ParsedPlanApiResponse> {
  return postJson<ParsedPlanApiResponse>('/api/ai/parse-workout-plan', payload);
}

export interface MacroCalculationResponse {
  trainingDay: MacroTargets;
  restDay: MacroTargets;
  dailyCaloriesGoal: number;
  proteinGoal: number;
  carbsGoal: number;
  fatGoal: number;
  rationale: string;
}

export async function calculateMacrosApi(payload: {
  gender: 'mezczyzna' | 'kobieta';
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: 'niska' | 'srednia' | 'wysoka' | 'bardzo_wysoka';
  primaryGoal: 'redukcja' | 'utrzymanie' | 'masa';
  dailyStepsGoal: number;
}): Promise<MacroCalculationResponse> {
  return postJson<MacroCalculationResponse>('/api/ai/calculate-macros', payload);
}

export interface CoachChatResponse {
  reply: string;
}

export async function sendCoachChatApi(payload: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  contextSummary: string;
}): Promise<CoachChatResponse> {
  return postJson<CoachChatResponse>('/api/ai/chat', payload);
}

export interface NutritionLabelScanResponse {
  productName: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  aiNotes: string;
}

export async function scanNutritionLabelApi(payload: {
  imageBase64: string;
  imageMimeType: string;
}): Promise<NutritionLabelScanResponse> {
  return postJson<NutritionLabelScanResponse>('/api/ai/scan-nutrition-label', payload);
}

export async function suggestExerciseWeightApi(payload: {
  exerciseName: string;
  targetSets: number;
  targetReps: string;
  plannedWeightKg: number;
  lastResult: { weightKg: number; reps: number; dateKey: string } | null;
  prResult: { weightKg: number; reps: number; dateKey: string } | null;
  nutritionToday: {
    eatenKcal: number;
    goalKcal: number;
    eatenProtein: number;
    goalProtein: number;
    eatenCarbs: number;
    goalCarbs: number;
  };
  latestSleep: {
    durationHours: number;
    recoveryScore: number;
    feeling: string;
  } | null;
}): Promise<{ suggestion: string }> {
  return postJson<{ suggestion: string }>('/api/ai/suggest-weight', payload);
}

export interface FridgeMealApiResponse {
  title: string;
  ingredients: MealIngredient[];
  steps: string[];
  aiNotes: string;
}

export async function composeFridgeMealApi(payload: {
  availableIngredients: string[];
  remainingMacros: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  mealType?: string;
}): Promise<FridgeMealApiResponse> {
  const raw = await postJson<{
    title: string;
    ingredients: Array<Omit<MealIngredient, 'id'>>;
    steps: string[];
    aiNotes: string;
  }>('/api/ai/fridge-recipe', payload);

  return {
    title: String(raw.title || 'Posiłek z lodówki (AI)'),
    aiNotes: String(raw.aiNotes || ''),
    steps: Array.isArray(raw.steps) ? raw.steps.map((s) => String(s)) : [],
    ingredients: (Array.isArray(raw.ingredients) ? raw.ingredients : []).map((item) => ({
      ...item,
      id: makeSafeId('frg'),
    })),
  };
}

export interface ExerciseAlternativesApiResponse {
  alternatives: Array<{
    name: string;
    equipment: string;
    cue: string;
    defaultReps: string;
    reason: string;
  }>;
}

export async function suggestExerciseAlternativesApi(payload: {
  exerciseName: string;
  muscleGroupLabel: string;
  currentCue?: string;
  excludeNames?: string[];
}): Promise<ExerciseAlternativesApiResponse> {
  return postJson<ExerciseAlternativesApiResponse>('/api/ai/exercise-alternatives', payload);
}

export async function generateWeeklyReportApi(
  payload: import('../utils/consistency').WeeklyAuditMetrics
): Promise<import('../types/app').WeeklyReportResponse> {
  return postJson<import('../types/app').WeeklyReportResponse>('/api/ai/weekly-report', payload);
}

export async function analyzeExercisePlateauApi(payload: {
  exerciseName: string;
  muscleGroupLabel: string;
  plannedSets: number;
  plannedReps: string;
  plannedWeightKg: number;
  stagnantSessionsCount: number;
  recentSessions: Array<{ dateKey: string; weightKg: number; reps: number }>;
  backupExercises: string[];
  avgSleepReadinessPct: number | null;
}): Promise<import('../types/app').PlateauAuditResponse> {
  return postJson<import('../types/app').PlateauAuditResponse>('/api/ai/plateau-audit', payload);
}

export async function generateQuickRecipeApi(payload: {
  method: import('../utils/quickRecipe').QuickRecipeMethod;
  maxMinutes: import('../utils/quickRecipe').QuickRecipeMaxMinutes;
  remainingMacros: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  mealType?: string;
}): Promise<import('../utils/quickRecipe').QuickRecipeData> {
  const raw = await postJson<
    Omit<import('../utils/quickRecipe').QuickRecipeData, 'ingredients'> & {
      ingredients: Array<Omit<MealIngredient, 'id'>>;
    }
  >('/api/ai/quick-recipe', payload);

  return {
    title: String(raw.title || 'Szybki Przepis (AI)'),
    method: raw.method || payload.method,
    prepMinutes: Math.max(1, Math.round(Number(raw.prepMinutes) || payload.maxMinutes)),
    temperatureC: typeof raw.temperatureC === 'number' && raw.temperatureC > 0 ? Math.round(raw.temperatureC) : null,
    cookMinutes: typeof raw.cookMinutes === 'number' && raw.cookMinutes > 0 ? Math.round(raw.cookMinutes) : null,
    budgetNote: String(raw.budgetNote || ''),
    aiNotes: String(raw.aiNotes || ''),
    steps: Array.isArray(raw.steps) ? raw.steps.map((s) => String(s)) : [],
    ingredients: (Array.isArray(raw.ingredients) ? raw.ingredients : []).map((item) => ({
      ...item,
      id: makeSafeId('qrp'),
    })),
  };
}

export interface AutopilotSyncApiResponse {
  trainingMacros: MacroTargets;
  restMacros: MacroTargets;
  notePl: string;
  workoutDecision: {
    shouldAdjust: boolean;
    intensityLevel: 'niska' | 'umiarkowana' | 'wysoka' | 'regeneracja';
    rationale: string;
    adaptedExercises: AdaptedExercise[];
  };
}

export async function runAutopilotSyncApi(payload: {
  profile: {
    gender: 'mezczyzna' | 'kobieta';
    age: number;
    heightCm: number;
    weightKg: number;
    activityLevel: 'niska' | 'srednia' | 'wysoka' | 'bardzo_wysoka';
    primaryGoal: 'redukcja' | 'utrzymanie' | 'masa';
  };
  scienceBaseline: {
    bmrKcal: number;
    tdeeKcal: number;
    avgSteps7d: number;
    weightTrendKg: number;
    goalDeltaKcal: number;
    trainingMacros: MacroTargets;
    restMacros: MacroTargets;
  };
  dayType: 'training' | 'rest';
  nutritionToday: {
    eatenKcal: number;
    goalKcal: number;
    eatenProtein: number;
    goalProtein: number;
    eatenCarbs: number;
    goalCarbs: number;
    eatenFat: number;
    goalFat: number;
  };
  latestSleep: {
    durationHours: number;
    recoveryScore: number;
    feeling: string;
    trainingRecommendation: string;
  } | null;
  recentWorkoutsSummary: {
    sessionsLast7d: number;
    latestSessionDateKey: string | null;
  };
  activeWorkoutDay: {
    name: string;
    focus?: string;
    exercises: WorkoutExercise[];
  } | null;
}): Promise<AutopilotSyncApiResponse> {
  return postJson<AutopilotSyncApiResponse>('/api/ai/autopilot-sync', payload);
}

export type WorkoutPlanGoalOption = 'redukcja' | 'masa' | 'sila' | 'utrzymanie' | 'kondycja';
export type WorkoutPlanEquipmentOption =
  | 'silownia'
  | 'hantle_dom'
  | 'kalistenika'
  | 'silownia_domowa';

export interface GeneratedWorkoutPlanApiResponse {
  name: string;
  notes: string;
  days: Array<{
    name: string;
    focus: string;
    exercises: Array<{
      name: string;
      muscleGroup?: import('../types/app').MuscleGroup;
      cue: string;
      sets: number;
      reps: string;
      weightKg: number;
      restSec: number;
    }>;
  }>;
}

export async function generateWorkoutPlanApi(payload: {
  goal: WorkoutPlanGoalOption;
  daysPerWeek: number;
  equipment: WorkoutPlanEquipmentOption;
  focusNotes?: string;
}): Promise<GeneratedWorkoutPlanApiResponse> {
  return postJson<GeneratedWorkoutPlanApiResponse>('/api/ai/generate-workout-plan', payload);
}










