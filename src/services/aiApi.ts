import type { AdaptedExercise, MacroTargets, MealIngredient, WorkoutExercise } from '../types/app';
import { makeSafeId } from '../utils/workout';

export interface CompressedImage {
  base64: string;
  mimeType: string;
  previewUrl: string;
  sizeBytes?: number;
}

const DEFAULT_MAX_IMAGE_DIMENSION = 1024;
const DEFAULT_JPEG_QUALITY = 0.72;
const TARGET_MAX_IMAGE_BYTES = 250 * 1024; // ~250 KB cap for fast, reliable mobile uploads

export const SCAN_FAILED_FALLBACK_PL =
  'Skanowanie trwało za długo lub zdjęcie było nieczytelne.';

export class ScanCancelledError extends Error {
  constructor() {
    super('Skanowanie zostało anulowane.');
    this.name = 'ScanCancelledError';
  }
}

export function isScanCancelledError(error: unknown): boolean {
  return error instanceof ScanCancelledError || (error instanceof Error && error.name === 'ScanCancelledError');
}

function estimateBase64Bytes(base64: string): number {
  return Math.ceil((base64.length * 3) / 4);
}

function drawSourceToCanvas(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxDimension: number,
  quality: number
): { dataUrl: string; base64: string; sizeBytes: number } | null {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);
  const ratio = Math.min(1, maxDimension / Math.max(safeSrcW, safeSrcH));
  const width = Math.max(1, Math.round(safeSrcW * ratio));
  const height = Math.max(1, Math.round(safeSrcH * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Fill white behind transparent PNG/WebP before JPEG export
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
  return { dataUrl, base64, sizeBytes: estimateBase64Bytes(base64) };
}

function encodeUnderBudget(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxDimension: number,
  initialQuality: number,
  maxBytes: number
): CompressedImage | null {
  const qualitySteps = [initialQuality, 0.65, 0.55, 0.45];
  let best: { dataUrl: string; base64: string; sizeBytes: number } | null = null;

  for (const q of qualitySteps) {
    const attempt = drawSourceToCanvas(source, srcWidth, srcHeight, maxDimension, q);
    if (!attempt) return null;
    best = attempt;
    if (attempt.sizeBytes <= maxBytes) {
      return {
        base64: attempt.base64,
        mimeType: 'image/jpeg',
        previewUrl: attempt.dataUrl,
        sizeBytes: attempt.sizeBytes,
      };
    }
  }

  // Final downscale pass for very dense high-contrast images so payload stays under ~300 KB
  const smallerAttempt = drawSourceToCanvas(
    source,
    srcWidth,
    srcHeight,
    Math.min(maxDimension, 800),
    0.55
  );
  if (smallerAttempt && (!best || smallerAttempt.sizeBytes < best.sizeBytes)) {
    best = smallerAttempt;
  }

  if (!best) return null;
  return {
    base64: best.base64,
    mimeType: 'image/jpeg',
    previewUrl: best.dataUrl,
    sizeBytes: best.sizeBytes,
  };
}

async function decodeImageViaObjectUrl(file: File): Promise<{
  image: HTMLImageElement;
  cleanup: () => void;
}> {
  const objectUrl = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      resolve({
        image: img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Nie udało się odczytać zdjęcia. Zrób nowe zdjęcie w formacie JPG lub PNG.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Resizes and compresses every smartphone photo in the browser via an offscreen <canvas>
 * (max 1024px, JPEG quality 0.75, adaptively kept under ~300 KB) BEFORE upload.
 * Prevents iPhone/Android large-file timeouts, HEIC/payload crashes, and API errors.
 */
export async function compressImageFile(
  file: File,
  maxDimension = DEFAULT_MAX_IMAGE_DIMENSION,
  quality = DEFAULT_JPEG_QUALITY,
  maxBytes = TARGET_MAX_IMAGE_BYTES
): Promise<CompressedImage> {
  const safeMaxDim = Math.max(320, Math.min(1024, Math.round(maxDimension)));
  const safeQuality = Math.max(0.4, Math.min(0.85, quality));

  // Preferred path: createImageBitmap handles EXIF orientation automatically on modern Safari/Chrome
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const result = encodeUnderBudget(
          bitmap,
          bitmap.width,
          bitmap.height,
          safeMaxDim,
          safeQuality,
          maxBytes
        );
        if (result) return result;
      } finally {
        if (typeof bitmap.close === 'function') {
          bitmap.close();
        }
      }
    } catch {
      // Fall back to HTMLImageElement via Object URL (wider compatibility on older iOS Safari)
    }
  }

  // Fallback path: HTMLImageElement + Object URL (avoids loading raw multi-MB base64 into memory)
  const { image, cleanup } = await decodeImageViaObjectUrl(file);
  try {
    const result = encodeUnderBudget(
      image,
      image.naturalWidth || image.width,
      image.naturalHeight || image.height,
      safeMaxDim,
      safeQuality,
      maxBytes
    );
    if (!result) {
      throw new Error('Nie udało się zmniejszyć zdjęcia. Spróbuj ponownie.');
    }
    return result;
  } finally {
    cleanup();
  }
}

const AI_REQUEST_TIMEOUT_MS = 20_000; // Strict 20s per attempt so UI never hangs
const AI_RETRY_MAX_ATTEMPTS = 3; // initial attempt + up to 2 automatic retries
const AI_RETRY_DELAY_MS = 1200;

export function sanitizeAiErrorMessage(raw: string, fallback: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned || cleaned.length > 260) return fallback;
  if (
    cleaned.startsWith('{') ||
    cleaned.startsWith('<') ||
    /\b(TypeError|ReferenceError|SyntaxError|RangeError|Error:|Bad Gateway|Internal Server Error|Service Unavailable|Gateway Timeout|RESOURCE_EXHAUSTED|PERMISSION_DENIED|INVALID_ARGUMENT|Unexpected token|fetch failed|ECONN|ETIMEDOUT|Cannot read|undefined)\b/i.test(
      cleaned
    )
  ) {
    return fallback;
  }
  return cleaned;
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

export function sanitizeClientNumber(
  value: unknown,
  fallback = 0,
  min = 0,
  max = 100000,
  decimals = 0
): number {
  const num = typeof value === 'string' ? Number(value.replace(',', '.').trim()) : Number(value);
  const safe = Number.isFinite(num) ? num : fallback;
  const clamped = Math.max(min, Math.min(max, safe));
  if (decimals <= 0) return Math.round(clamped);
  const factor = 10 ** decimals;
  return Math.round(clamped * factor) / factor;
}

async function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new ScanCancelledError();
  }
  await new Promise<void>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      reject(new ScanCancelledError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface AiRequestOptions {
  retries?: number;
  retryDelayMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function postJson<T>(
  url: string,
  body: unknown,
  options?: AiRequestOptions
): Promise<T> {
  if (options?.signal?.aborted) {
    throw new ScanCancelledError();
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Brak połączenia z internetem. Połącz się z siecią i spróbuj ponownie.');
  }

  const maxAttempts = Math.max(1, (options?.retries ?? AI_RETRY_MAX_ATTEMPTS - 1) + 1);
  const baseRetryDelayMs = options?.retryDelayMs ?? AI_RETRY_DELAY_MS;
  const timeoutMs = Math.max(2000, options?.timeoutMs ?? AI_REQUEST_TIMEOUT_MS);
  const externalSignal = options?.signal;
  let lastError: Error = new Error(SCAN_FAILED_FALLBACK_PL);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (externalSignal?.aborted) {
      throw new ScanCancelledError();
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;

    const onExternalAbort = () => {
      controller?.abort();
    };
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    const timeoutId = controller
      ? globalThis.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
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
      if (timeoutId !== null) globalThis.clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);

      if (externalSignal?.aborted && !timedOut) {
        throw new ScanCancelledError();
      }

      const isAbort = timedOut || (error instanceof Error && error.name === 'AbortError');
      lastError = new Error(
        isAbort
          ? 'Przekroczono czas oczekiwania na odpowiedź AI. Spróbuj ponownie.'
          : 'Brak połączenia z serwerem AI. Sprawdź internet i spróbuj ponownie.'
      );
      if (attempt < maxAttempts) {
        await sleepMs(baseRetryDelayMs * attempt, externalSignal);
        continue;
      }
      throw lastError;
    } finally {
      if (timeoutId !== null) {
        globalThis.clearTimeout(timeoutId);
      }
      externalSignal?.removeEventListener('abort', onExternalAbort);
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
      const serverMsg =
        data && typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
      const fallbackMsg = `Wystąpił chwilowy błąd usługi AI (kod ${response.status}). Spróbuj ponownie.`;
      lastError = new Error(sanitizeAiErrorMessage(serverMsg, fallbackMsg));
      if (isRetryableHttpStatus(response.status) && attempt < maxAttempts) {
        await sleepMs(baseRetryDelayMs * attempt, externalSignal);
        continue;
      }
      throw lastError;
    }

    if (!data || typeof data !== 'object') {
      lastError = new Error('Otrzymano niepełną odpowiedź z serwera AI. Spróbuj ponownie.');
      if (attempt < maxAttempts) {
        await sleepMs(baseRetryDelayMs * attempt, externalSignal);
        continue;
      }
      throw lastError;
    }

    return data;
  }

  throw lastError;
}

export interface MealAnalysisResponse {
  title: string;
  ingredients: MealIngredient[];
  aiNotes: string;
}

export async function analyzeMealApi(
  payload: {
    description?: string;
    imageBase64?: string;
    imageMimeType?: string;
    mealType?: string;
  },
  options?: AiRequestOptions
): Promise<MealAnalysisResponse> {
  const raw = await postJson<{
    title?: string;
    ingredients?: Array<Omit<MealIngredient, 'id'>>;
    aiNotes?: string;
  }>('/api/ai/analyze-meal', payload, options);

  const safeIngredients = Array.isArray(raw.ingredients) ? raw.ingredients : [];

  return {
    title: String(raw.title || 'Rozpoznany posiłek').trim().slice(0, 120) || 'Rozpoznany posiłek',
    aiNotes: String(raw.aiNotes || '').trim().slice(0, 600),
    ingredients: safeIngredients.map((item) => ({
      id: makeSafeId('ing'),
      name: String(item?.name || 'Składnik').trim().slice(0, 80) || 'Składnik',
      grams: sanitizeClientNumber(item?.grams, 100, 1, 5000, 0),
      calories: sanitizeClientNumber(item?.calories, 0, 0, 5000, 0),
      protein: sanitizeClientNumber(item?.protein, 0, 0, 400, 1),
      carbs: sanitizeClientNumber(item?.carbs, 0, 0, 800, 1),
      fat: sanitizeClientNumber(item?.fat, 0, 0, 400, 1),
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
  const raw = await postJson<Partial<SleepAnalysisResponse>>('/api/ai/analyze-sleep', payload);
  return {
    bedTime: String(raw.bedTime || payload.bedTime || '23:00').trim().slice(0, 10) || '23:00',
    wakeTime: String(raw.wakeTime || payload.wakeTime || '07:00').trim().slice(0, 10) || '07:00',
    durationHours: sanitizeClientNumber(raw.durationHours, payload.durationHours ?? 7, 0.5, 24, 1),
    recoveryScore: sanitizeClientNumber(raw.recoveryScore, 7, 1, 10, 0),
    aiSummary: String(raw.aiSummary || 'Zapisano wpis o śnie.').trim().slice(0, 600),
    trainingRecommendation: String(
      raw.trainingRecommendation || 'Dostosuj objętość dzisiejszego treningu do samopoczucia.'
    )
      .trim()
      .slice(0, 400),
  };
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

export async function parseWorkoutPlanApi(
  payload: {
    rawText?: string;
    imageBase64?: string;
    imageMimeType?: string;
  },
  options?: AiRequestOptions
): Promise<ParsedPlanApiResponse> {
  const raw = await postJson<Partial<ParsedPlanApiResponse>>(
    '/api/ai/parse-workout-plan',
    payload,
    options
  );
  const safeDays = (Array.isArray(raw.days) ? raw.days : [])
    .slice(0, 14)
    .map((day, dIdx) => ({
      name: String(day?.name || `Dzień ${dIdx + 1}`).trim().slice(0, 80) || `Dzień ${dIdx + 1}`,
      focus: String(day?.focus || 'Trening siłowy').trim().slice(0, 80),
      exercises: (Array.isArray(day?.exercises) ? day.exercises : [])
        .slice(0, 25)
        .map((ex) => ({
          name: String(ex?.name || '').trim().slice(0, 100),
          ...(ex?.muscleGroup ? { muscleGroup: ex.muscleGroup } : {}),
          sets: sanitizeClientNumber(ex?.sets, 3, 1, 20, 0),
          reps: String(ex?.reps || '8-12').trim().slice(0, 30) || '8-12',
          weightKg: Math.round(sanitizeClientNumber(ex?.weightKg, 0, 0, 500, 1) * 2) / 2,
          restSec: sanitizeClientNumber(ex?.restSec, 90, 15, 600, 0),
        }))
        .filter((ex) => ex.name.length > 0),
    }))
    .filter((d) => d.exercises.length > 0);

  return {
    name: String(raw.name || 'Mój plan treningowy').trim().slice(0, 100) || 'Mój plan treningowy',
    days: safeDays,
  };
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

export async function scanNutritionLabelApi(
  payload: {
    imageBase64: string;
    imageMimeType: string;
  },
  options?: AiRequestOptions
): Promise<NutritionLabelScanResponse> {
  const raw = await postJson<Partial<NutritionLabelScanResponse>>(
    '/api/ai/scan-nutrition-label',
    payload,
    options
  );
  return {
    productName: String(raw.productName || 'Zeskanowany produkt').trim().slice(0, 80) || 'Zeskanowany produkt',
    caloriesPer100g: sanitizeClientNumber(raw.caloriesPer100g, 0, 0, 1000, 0),
    proteinPer100g: sanitizeClientNumber(raw.proteinPer100g, 0, 0, 100, 1),
    carbsPer100g: sanitizeClientNumber(raw.carbsPer100g, 0, 0, 100, 1),
    fatPer100g: sanitizeClientNumber(raw.fatPer100g, 0, 0, 100, 1),
    aiNotes: String(raw.aiNotes || '').trim().slice(0, 240),
  };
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
    title: String(raw.title || 'Posiłek z lodówki (AI)').trim().slice(0, 100) || 'Posiłek z lodówki (AI)',
    aiNotes: String(raw.aiNotes || '').trim().slice(0, 300),
    steps: Array.isArray(raw.steps) ? raw.steps.map((s) => String(s)) : [],
    ingredients: (Array.isArray(raw.ingredients) ? raw.ingredients : []).map((item) => ({
      id: makeSafeId('frg'),
      name: String(item?.name || 'Składnik').trim().slice(0, 80) || 'Składnik',
      grams: sanitizeClientNumber(item?.grams, 50, 1, 2000, 0),
      calories: sanitizeClientNumber(item?.calories, 0, 0, 4000, 0),
      protein: sanitizeClientNumber(item?.protein, 0, 0, 300, 1),
      carbs: sanitizeClientNumber(item?.carbs, 0, 0, 500, 1),
      fat: sanitizeClientNumber(item?.fat, 0, 0, 250, 1),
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
    title: String(raw.title || 'Szybki Przepis (AI)').trim().slice(0, 100) || 'Szybki Przepis (AI)',
    method: raw.method || payload.method,
    prepMinutes: sanitizeClientNumber(raw.prepMinutes, payload.maxMinutes, 1, 180, 0),
    temperatureC: typeof raw.temperatureC === 'number' && Number.isFinite(raw.temperatureC) && raw.temperatureC > 0 ? Math.round(raw.temperatureC) : null,
    cookMinutes: typeof raw.cookMinutes === 'number' && Number.isFinite(raw.cookMinutes) && raw.cookMinutes > 0 ? Math.round(raw.cookMinutes) : null,
    budgetNote: String(raw.budgetNote || ''),
    aiNotes: String(raw.aiNotes || ''),
    steps: Array.isArray(raw.steps) ? raw.steps.map((s) => String(s)) : [],
    ingredients: (Array.isArray(raw.ingredients) ? raw.ingredients : []).map((item) => ({
      id: makeSafeId('qrp'),
      name: String(item?.name || 'Składnik').trim().slice(0, 80) || 'Składnik',
      grams: sanitizeClientNumber(item?.grams, 50, 1, 2000, 0),
      calories: sanitizeClientNumber(item?.calories, 0, 0, 4000, 0),
      protein: sanitizeClientNumber(item?.protein, 0, 0, 300, 1),
      carbs: sanitizeClientNumber(item?.carbs, 0, 0, 500, 1),
      fat: sanitizeClientNumber(item?.fat, 0, 0, 250, 1),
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










