import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  resolveImportedExerciseMuscleGroup,
  STRICT_ANATOMICAL_GEMINI_RULES,
  UNIFIED_MUSCLE_GROUP_ORDER,
  type UnifiedMuscleGroup,
} from '../src/utils/exerciseClassifier.ts';

const MODEL_NAME = 'gemini-3.1-flash-lite';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Brak skonfigurowanego klucza GEMINI_API_KEY po stronie serwera.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isTransientGeminiError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /\b(429|500|502|503|504)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|INTERNAL|DEADLINE_EXCEEDED|overloaded|Service Unavailable|fetch failed|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|network|socket|AbortError/i.test(
    msg
  );
}

/**
 * Retries transient Gemini API / network failures (429/500/503/network)
 * silently up to `maxRetries` times (default: 2 retries = 3 total attempts)
 * with a 1.5s delay between attempts.
 */
async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2, delayMs = 1500): Promise<T> {
  let lastError: unknown;
  const totalAttempts = Math.max(1, maxRetries + 1);
  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientGeminiError(error) || attempt === totalAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

/**
 * Sanitizes any AI-returned numeric field so NaN, Infinity, null, or undefined
 * are NEVER propagated to the UI or Firestore.
 */
export function sanitizeAiNumber(
  value: unknown,
  fallback = 0,
  min = 0,
  max = 100000,
  decimals = 0
): number {
  const normalized =
    typeof value === 'string' ? Number(value.replace(',', '.').trim()) : Number(value);
  const finite = Number.isFinite(normalized) ? normalized : fallback;
  const clamped = Math.max(min, Math.min(max, finite));
  if (decimals <= 0) return Math.round(clamped);
  const factor = 10 ** decimals;
  return Math.round(clamped * factor) / factor;
}

/**
 * Extracts and parses a JSON payload from Gemini output, tolerating
 * optional markdown code fences, BOM characters, or surrounding prose.
 */
export function extractSafeGeminiJson<T>(rawText: string): T | null {
  const trimmed = String(rawText ?? '')
    .replace(/^\uFEFF/, '')
    .trim();
  if (!trimmed) return null;

  // Strip any markdown fenced block (even if wrapped in leading/trailing prose)
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fencedMatch ? fencedMatch[1] : trimmed)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(candidate) as T;
  } catch {
    // Attempt to extract the outermost JSON object or array if model added prose
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // Fall through to array extraction
      }
    }
    const firstBracket = candidate.indexOf('[');
    const lastBracket = candidate.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        return JSON.parse(candidate.slice(firstBracket, lastBracket + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function safeParseGeminiJson<T>(rawText: string, polishErrorMsg: string): T {
  const parsed = extractSafeGeminiJson<T>(rawText);
  if (parsed === null || typeof parsed !== 'object') {
    throw new Error(polishErrorMsg);
  }
  return parsed;
}

export function validateImageInput(base64?: string, mimeType?: string): { data: string; mimeType: string } | null {
  if (!base64) return null;
  const cleaned = base64.replace(/^data:[^;]+;base64,/, '').trim();
  if (cleaned.length < 16 || cleaned.length > 12_000_000) {
    throw new Error('Obraz jest uszkodzony lub przekracza dopuszczalny rozmiar (maks. 8 MB).');
  }
  const normalizedMime = (mimeType || 'image/jpeg').toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
    throw new Error('Nieobsługiwany format obrazu. Użyj JPG, PNG lub WebP.');
  }
  return { data: cleaned, mimeType: normalizedMime };
}

export interface AnalyzedIngredient {
  name: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MealAnalysisResult {
  title: string;
  ingredients: AnalyzedIngredient[];
  aiNotes: string;
}

export async function analyzeMealWithGemini(params: {
  description?: string;
  imageBase64?: string;
  imageMimeType?: string;
  mealType?: string;
}): Promise<MealAnalysisResult> {
  const ai = getClient();
  const description = (params.description || '').trim().slice(0, 1000);
  const image = validateImageInput(params.imageBase64, params.imageMimeType);

  if (!description && !image) {
    throw new Error('Podaj opis posiłku lub dodaj zdjęcie.');
  }

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (image) {
    parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
  }
  parts.push({
    text: [
      'Przeanalizuj dokładnie ten posiłek i zwróć wyłącznie dane w języku polskim.',
      params.mealType ? `Typ posiłku: ${params.mealType}.` : '',
      description ? `Opis od użytkownika: "${description}".` : 'Rozpoznaj wszystkie widoczne składniki na zdjęciu i oszacuj realistyczne porcje w gramach.',
      'Dla każdego składnika podaj nazwę po polsku, szacowaną gramaturę (grams), kalorie (calories), białko (protein), węglowodany (carbs) i tłuszcze (fat).',
      'Zadbaj, aby wartości były spójne matematycznie (1g białka = 4 kcal, 1g węglowodanów = 4 kcal, 1g tłuszczu = 9 kcal).',
    ]
      .filter(Boolean)
      .join('\n'),
  });

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: {
        systemInstruction:
          'Jesteś precyzyjnym dietetykiem sportowym AI. Analizujesz zdjęcia oraz opisy posiłków i zwracasz dokładny rozkład składników i makroskładników w języku polskim.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Krótka, apetyczna nazwa posiłku po polsku (maks. 60 znaków).' },
            ingredients: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  grams: { type: Type.NUMBER },
                  calories: { type: Type.NUMBER },
                  protein: { type: Type.NUMBER },
                  carbs: { type: Type.NUMBER },
                  fat: { type: Type.NUMBER },
                },
                required: ['name', 'grams', 'calories', 'protein', 'carbs', 'fat'],
              },
            },
            aiNotes: {
              type: Type.STRING,
              description: 'Krótka wskazówka żywieniowa (1-2 zdania po polsku, maks. 240 znaków).',
            },
          },
          required: ['title', 'ingredients', 'aiNotes'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<Partial<MealAnalysisResult>>(
    response.text ?? '',
    'Nie udało się odczytać makroskładników z odpowiedzi AI. Spróbuj ponownie lub doprecyzuj opis posiłku.'
  );
  const ingredients = (Array.isArray(parsed.ingredients) ? parsed.ingredients : []).slice(0, 30).map((item) => ({
    name: String(item?.name || 'Składnik').trim().slice(0, 80) || 'Składnik',
    grams: sanitizeAiNumber(item?.grams, 100, 1, 5000, 0),
    calories: sanitizeAiNumber(item?.calories, 0, 0, 5000, 0),
    protein: sanitizeAiNumber(item?.protein, 0, 0, 400, 1),
    carbs: sanitizeAiNumber(item?.carbs, 0, 0, 800, 1),
    fat: sanitizeAiNumber(item?.fat, 0, 0, 400, 1),
  }));

  if (ingredients.length === 0) {
    throw new Error('AI nie rozpoznało składników w podanym posiłku. Spróbuj doprecyzować opis lub zrobić wyraźniejsze zdjęcie.');
  }

  return {
    title: String(parsed.title || 'Rozpoznany posiłek').trim().slice(0, 120),
    ingredients,
    aiNotes: String(parsed.aiNotes || '').trim().slice(0, 600),
  };
}

export interface WorkoutAdaptationResult {
  intensityLevel: 'niska' | 'umiarkowana' | 'wysoka' | 'regeneracja';
  rationale: string;
  nutritionContext: string;
  sleepContext: string;
  adaptedExercises: Array<{
    name: string;
    sets: number;
    reps: string;
    weightKg: number;
    restSec: number;
    adjustmentNote: string;
  }>;
}

export async function adaptWorkoutWithGemini(params: {
  dayName: string;
  dayFocus?: string;
  exercises: Array<{
    name: string;
    sets: number;
    reps: string;
    weightKg: number;
    restSec: number;
  }>;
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
  latestSleep?: {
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
}): Promise<WorkoutAdaptationResult> {
  const ai = getClient();

  const prompt = [
    `Dzisiejszy wybrany wariant / dzień treningowy: ${params.dayName}${params.dayFocus ? ` (${params.dayFocus})` : ''}.`,
    'Ćwiczenia bazowe:',
    ...params.exercises.map(
      (ex, i) =>
        `${i + 1}. ${ex.name} — ${ex.sets} serie × ${ex.reps} powt., ciężar: ${ex.weightKg} kg, przerwa: ${ex.restSec}s`
    ),
    '',
    'Aktualny stan odżywienia dzisiaj:',
    `- Kalorie: ${params.nutritionToday.eatenKcal} / ${params.nutritionToday.goalKcal} kcal`,
    `- Białko: ${params.nutritionToday.eatenProtein} / ${params.nutritionToday.goalProtein} g`,
    `- Węglowodany: ${params.nutritionToday.eatenCarbs} / ${params.nutritionToday.goalCarbs} g`,
    `- Tłuszcze: ${params.nutritionToday.eatenFat} / ${params.nutritionToday.goalFat} g`,
    '',
    params.stepsToday
      ? [
          'Dzisiejsza aktywność NEAT (kroki):',
          `- Liczba kroków: ${params.stepsToday.steps} / ${params.stepsToday.goalSteps} kroków (~${params.stepsToday.burnedKcal} kcal spalonych)`,
        ].join('\n')
      : 'Brak danych o dzisiejszych krokach.',
    '',
    params.latestSleep
      ? [
          'Ostatni wpis o śnie i regeneracji:',
          `- Czas snu: ${params.latestSleep.durationHours} h`,
          `- Ocena regeneracji: ${params.latestSleep.recoveryScore}/10`,
          `- Samopoczucie: ${params.latestSleep.feeling || 'brak opisu'}`,
          `- Rekomendacja z modułu snu: ${params.latestSleep.trainingRecommendation || 'brak'}`,
        ].join('\n')
      : 'Brak ostatniego wpisu o śnie — załóż umiarkowaną regenerację i zaznacz to w uzasadnieniu.',
    '',
    'Zadanie: Dostosuj dzisiejszy trening (korekta serii, powtórzeń, ciężaru, przerw lub intensywności) biorąc pod uwagę wybrany wariant FBW/priorytet, dzisiejsze makro, kroki (obciążenie dzienne) oraz sen, i wyjaśnij krótko dlaczego po polsku.',
    'Jeśli regeneracja jest niska (<5/10), kroki są bardzo wysokie (>14 000) lub zjedzono mało węglowodanów/kalorii, zmniejsz objętość lub ciężar i wydłuż przerwy.',
    'Jeśli regeneracja jest wysoka (8-10/10) i paliwo żywieniowe jest wysokie, zaproponuj lekką progresję lub utrzymanie wysokiej intensywności.',
  ].join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'Jesteś doświadczonym trenerem przygotowania motorycznego i siłowego AI. Zawsze odpowiadasz po polsku, konkretnie i bezpiecznie, dopasowując trening do danych o śnie i makroskładnikach.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intensityLevel: {
              type: Type.STRING,
              enum: ['niska', 'umiarkowana', 'wysoka', 'regeneracja'],
            },
            rationale: {
              type: Type.STRING,
              description: 'Konkretne uzasadnienie zmian (2-4 zdania po polsku).',
            },
            nutritionContext: {
              type: Type.STRING,
              description: '1 krótkie zdanie o wpływie dzisiejszych kalorii/makro na trening.',
            },
            sleepContext: {
              type: Type.STRING,
              description: '1 krótkie zdanie o wpływie snu i regeneracji na trening.',
            },
            adaptedExercises: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  sets: { type: Type.INTEGER },
                  reps: { type: Type.STRING },
                  weightKg: { type: Type.NUMBER },
                  restSec: { type: Type.INTEGER },
                  adjustmentNote: {
                    type: Type.STRING,
                    description: 'Krótka notatka co zmieniono względem planu bazowego (np. "-1 seria, +30s przerwy" lub "bez zmian").',
                  },
                },
                required: ['name', 'sets', 'reps', 'weightKg', 'restSec', 'adjustmentNote'],
              },
            },
          },
          required: ['intensityLevel', 'rationale', 'nutritionContext', 'sleepContext', 'adaptedExercises'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<Partial<WorkoutAdaptationResult>>(
    response.text ?? '',
    'Nie udało się odczytać dopasowania treningu z odpowiedzi AI. Spróbuj ponownie.'
  );
  const validLevels = new Set(['niska', 'umiarkowana', 'wysoka', 'regeneracja']);
  const intensityLevel = (
    parsed.intensityLevel && validLevels.has(parsed.intensityLevel)
      ? parsed.intensityLevel
      : 'umiarkowana'
  ) as WorkoutAdaptationResult['intensityLevel'];

  return {
    intensityLevel,
    rationale: String(parsed.rationale || 'Dostosowano plan do aktualnej regeneracji i podaży energii.').trim().slice(0, 1200),
    nutritionContext: String(parsed.nutritionContext || '').trim().slice(0, 400),
    sleepContext: String(parsed.sleepContext || '').trim().slice(0, 400),
    adaptedExercises: (Array.isArray(parsed.adaptedExercises) ? parsed.adaptedExercises : []).slice(0, 30).map((ex) => ({
      name: String(ex?.name || 'Ćwiczenie').trim().slice(0, 100),
      sets: sanitizeAiNumber(ex?.sets, 3, 1, 20, 0),
      reps: String(ex?.reps || '8-10').trim().slice(0, 30),
      weightKg: Math.round(sanitizeAiNumber(ex?.weightKg, 0, 0, 500, 1) * 2) / 2,
      restSec: sanitizeAiNumber(ex?.restSec, 90, 15, 600, 0),
      adjustmentNote: String(ex?.adjustmentNote || 'Bez zmian').trim().slice(0, 140),
    })),
  };
}

export interface SleepAnalysisResult {
  bedTime: string;
  wakeTime: string;
  durationHours: number;
  recoveryScore: number;
  aiSummary: string;
  trainingRecommendation: string;
}

export async function analyzeSleepWithGemini(params: {
  bedTime?: string;
  wakeTime?: string;
  durationHours?: number;
  feeling?: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<SleepAnalysisResult> {
  const ai = getClient();
  const feeling = (params.feeling || '').trim().slice(0, 400);
  const image = validateImageInput(params.imageBase64, params.imageMimeType);

  if (!image && !params.durationHours && !feeling) {
    throw new Error('Wpisz dane o śnie lub dodaj zrzut ekranu z aplikacji monitorującej sen.');
  }

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (image) {
    parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
  }
  parts.push({
    text: [
      'Przeanalizuj jakość snu i regeneracji użytkownika w skali 1-10 (1 = skrajne wyczerpanie, 10 = pełna regeneracja).',
      image
        ? 'Odczytaj ze zrzutu ekranu czas snu, godziny położenia i pobudki, fazy snu (głęboki, REM, przebudzenia) lub tętno/HRV jeśli są widoczne.'
        : '',
      params.bedTime ? `Godzina zaśnięcia podana przez użytkownika: ${params.bedTime}` : '',
      params.wakeTime ? `Godzina pobudki podana przez użytkownika: ${params.wakeTime}` : '',
      typeof params.durationHours === 'number' && params.durationHours > 0
        ? `Szacowany czas snu: ${params.durationHours} godzin.`
        : '',
      feeling ? `Samopoczucie po przebudzeniu: "${feeling}".` : '',
      'Zwróć wynik wyłącznie po polsku, w tym konkretną rekomendację przekazywaną do modułu treningowego.',
    ]
      .filter(Boolean)
      .join('\n'),
  });

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: {
        systemInstruction:
          'Jesteś specjalistą ds. regeneracji sportowej i analizy snu AI. Oceniasz sen i generujesz praktyczne wskazówki treningowe w języku polsku.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bedTime: { type: Type.STRING, description: 'Godzina zaśnięcia w formacie HH:MM (np. 23:15).' },
            wakeTime: { type: Type.STRING, description: 'Godzina pobudki w formacie HH:MM (np. 07:00).' },
            durationHours: { type: Type.NUMBER, description: 'Łączny czas snu w godzinach (np. 7.5).' },
            recoveryScore: { type: Type.INTEGER, description: 'Ocena jakości regeneracji od 1 do 10.' },
            aiSummary: {
              type: Type.STRING,
              description: 'Krótka analiza snu i regeneracji po polsku (2-3 zdania).',
            },
            trainingRecommendation: {
              type: Type.STRING,
              description: 'Konkretna rekomendacja dla modułu treningowego po polsku (1-2 zdania).',
            },
          },
          required: ['bedTime', 'wakeTime', 'durationHours', 'recoveryScore', 'aiSummary', 'trainingRecommendation'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<Partial<SleepAnalysisResult>>(
    response.text ?? '',
    'Nie udało się odczytać analizy snu z odpowiedzi AI. Spróbuj ponownie.'
  );
  const fallbackHours = typeof params.durationHours === 'number' && params.durationHours > 0 ? params.durationHours : 7;

  return {
    bedTime: String(parsed.bedTime || params.bedTime || '23:00').trim().slice(0, 10),
    wakeTime: String(parsed.wakeTime || params.wakeTime || '07:00').trim().slice(0, 10),
    durationHours: Math.max(0.5, Math.min(24, Math.round((Number(parsed.durationHours) || fallbackHours) * 10) / 10)),
    recoveryScore: Math.max(1, Math.min(10, Math.round(Number(parsed.recoveryScore) || 6))),
    aiSummary: String(parsed.aiSummary || 'Przeanalizowano jakość snu i poziom regeneracji.').trim().slice(0, 1000),
    trainingRecommendation: String(
      parsed.trainingRecommendation || 'Dopasuj intensywność treningu do dzisiejszego poziomu energii.'
    )
      .trim()
      .slice(0, 800),
  };
}

export interface ParsedPlanResult {
  name: string;
  days: Array<{
    name: string;
    focus: string;
    exercises: Array<{
      name: string;
      sets: number;
      reps: string;
      weightKg: number;
      restSec: number;
      muscleGroup: UnifiedMuscleGroup;
    }>;
  }>;
}

export async function parseWorkoutPlanWithGemini(params: {
  rawText?: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<ParsedPlanResult> {
  const ai = getClient();
  const text = (params.rawText || '').trim().slice(0, 6000);
  const image = validateImageInput(params.imageBase64, params.imageMimeType);

  if (!text && !image) {
    throw new Error('Wklej treść planu treningowego lub dodaj zrzut ekranu z planem.');
  }

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (image) {
    parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
  }
  parts.push({
    text: [
      image
        ? 'Odczytaj ze zrzutu ekranu / zdjęcia cały plan treningowy (dni lub warianty, nazwy ćwiczeń, liczbę serii, zakres powtórzeń, docelowy ciężar w kg oraz przerwę w sekundach).'
        : 'Zamień poniższy tekst planu treningowego na ustrukturyzowaną listę dni/wariantów i ćwiczeń.',
      text ? `Dodatkowa treść planu od użytkownika:\n\n${text}` : '',
      'Zasady:',
      '- Wszystkie nazwy dni, fokus/priorytet oraz komunikaty zwróć po polsku (nazwy ćwiczeń zachowaj naturalnie po polsku; jeśli na zrzucie są po angielsku, przetłumacz je czytelnie na polski).',
      '- Jeśli w planie nie podano ciężaru lub ćwiczenie jest z masą ciała, wpisz weightKg: 0.',
      '- Jeśli w planie nie podano czasu przerwy, wpisz realistyczną przerwę w sekundach (np. 120 dla ćwiczeń wielostawowych, 75-90 dla izolowanych).',
      '- Jeśli na obrazku lub w tekście widać pojedynczy trening bez nagłówka dnia, utwórz 1 dzień (np. "Dzień 1: Trening siłowy").',
      '- Jeśli nie da się rozpoznać żadnego planu ani ćwiczeń, zwróć pustą tablicę days: [].',
      '- Dla każdego ćwiczenia przypisz DOKŁADNE główne pole muscleGroup zgodnie z poniższą instrukcją anatomiczną:',
      STRICT_ANATOMICAL_GEMINI_RULES,
    ]
      .filter(Boolean)
      .join('\n'),
  });

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: {
        systemInstruction: [
          'Jesteś precyzyjnym asystentem strukturującym plany treningowe z tekstu oraz ze zrzutów ekranu (OCR + analiza treningowa). Wyodrębniasz dni/warianty treningowe, nazwy ćwiczeń, główną partię mięśniową (muscleGroup), liczbę serii, zakres powtórzeń, ciężar docelowy (kg, 0 jeśli brak) oraz przerwę w sekundach (domyślnie 90). Zwracasz wyłącznie czysty JSON po polsku.',
          STRICT_ANATOMICAL_GEMINI_RULES,
        ].join('\n\n'),
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING, description: 'Nazwa całego planu treningowego po polsku (np. Push / Pull / Legs lub FBW A/B/C).' },
            days: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING, description: 'Nazwa dnia lub wariantu treningowego po polsku.' },
                  focus: { type: Type.STRING, description: 'Krótki priorytet lub partie dnia po polsku.' },
                  exercises: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        muscleGroup: {
                          type: Type.STRING,
                          enum: UNIFIED_MUSCLE_GROUP_ORDER,
                          description:
                            'Główna partia mięśniowa (np. odwrotne rozpiętki / tył barku / face pull ZAWSZE "barki", NIGDY "klatka").',
                        },
                        sets: { type: Type.INTEGER },
                        reps: { type: Type.STRING },
                        weightKg: { type: Type.NUMBER },
                        restSec: { type: Type.INTEGER },
                      },
                      required: ['name', 'muscleGroup', 'sets', 'reps', 'weightKg', 'restSec'],
                    },
                  },
                },
                required: ['name', 'focus', 'exercises'],
              },
            },
          },
          required: ['name', 'days'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<Partial<ParsedPlanResult>>(
    response.text ?? '',
    image
      ? 'Nie udało się odczytać planu ze zrzutu ekranu. Wybierz wyraźniejszy obraz lub wklej tekst planu.'
      : 'Nie udało się przetworzyć odpowiedzi AI. Spróbuj ponownie lub popraw format tekstu.'
  );

  const days = (Array.isArray(parsed.days) ? parsed.days : [])
    .slice(0, 14)
    .map((d, idx) => ({
      name: String(d?.name || `Dzień ${idx + 1}`).trim().slice(0, 80) || `Dzień ${idx + 1}`,
      focus: String(d?.focus || 'Trening siłowy').trim().slice(0, 80),
      exercises: (Array.isArray(d?.exercises) ? d.exercises : [])
        .slice(0, 25)
        .map((ex) => {
          const cleanName = String(ex?.name || '').trim().slice(0, 100);
          return {
            name: cleanName,
            muscleGroup: resolveImportedExerciseMuscleGroup(cleanName, ex?.muscleGroup),
            sets: sanitizeAiNumber(ex?.sets, 3, 1, 20, 0),
            reps: String(ex?.reps || '8-12').trim().slice(0, 30) || '8-12',
            weightKg: Math.round(sanitizeAiNumber(ex?.weightKg, 0, 0, 500, 1) * 2) / 2,
            restSec: sanitizeAiNumber(ex?.restSec, 90, 15, 600, 0),
          };
        })
        .filter((ex) => ex.name.length > 0),
    }))
    .filter((d) => d.exercises.length > 0);

  if (days.length === 0) {
    throw new Error(
      image
        ? 'AI nie rozpoznało ćwiczeń na przesłanym zrzucie ekranu. Upewnij się, że lista ćwiczeń jest wyraźna i czytelna.'
        : 'AI nie rozpoznało dni ani ćwiczeń w podanym tekście. Sprawdź treść planu i spróbuj ponownie.'
    );
  }

  return {
    name: String(parsed.name || 'Mój plan treningowy').trim().slice(0, 100) || 'Mój plan treningowy',
    days,
  };
}

export interface DualMacroTarget {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MacroCalculationResult {
  trainingDay: DualMacroTarget;
  restDay: DualMacroTarget;
  dailyCaloriesGoal: number;
  proteinGoal: number;
  carbsGoal: number;
  fatGoal: number;
  rationale: string;
}

const ACTIVITY_PROMPT_LABELS: Record<string, string> = {
  niska: 'Niska (praca siedząca, 1-2 lekkie aktywności tygodniowo)',
  srednia: 'Średnia (3 treningi tygodniowo, umiarkowany ruch na co dzień)',
  wysoka: 'Wysoka (4-5 intensywnych treningów tygodniowo)',
  bardzo_wysoka: 'Bardzo wysoka (6-7 treningów tygodniowo lub ciężka praca fizyczna)',
};

const GOAL_PROMPT_LABELS: Record<string, string> = {
  redukcja: 'Redukcja tkanki tłuszczowej (bezpieczny deficyt ok. 15-20% od TDEE, wysokie białko dla ochrony mięśni)',
  utrzymanie: 'Utrzymanie masy ciała i rekompozycja (bilans zerowy TDEE)',
  masa: 'Budowa masy mięśniowej (kontrolowana nadwyżka ok. 10-15% ponad TDEE)',
};

function sanitizeCalculatedMacroTarget(
  raw: Partial<DualMacroTarget> | undefined | null,
  fallback: DualMacroTarget
): DualMacroTarget {
  const protein = Math.max(20, Math.min(600, Math.round(Number(raw?.protein) || fallback.protein)));
  const carbs = Math.max(0, Math.min(1200, Math.round(Number(raw?.carbs) || fallback.carbs)));
  const fat = Math.max(10, Math.min(400, Math.round(Number(raw?.fat) || fallback.fat)));
  const computedKcal = protein * 4 + carbs * 4 + fat * 9;
  const rawKcal = Math.round(Number(raw?.calories) || computedKcal);
  const calories = Math.max(800, Math.min(10000, Math.round(rawKcal / 10) * 10));
  return { calories, protein, carbs, fat };
}

export async function calculateMacrosWithGemini(params: {
  gender: 'mezczyzna' | 'kobieta';
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: 'niska' | 'srednia' | 'wysoka' | 'bardzo_wysoka';
  primaryGoal: 'redukcja' | 'utrzymanie' | 'masa';
  dailyStepsGoal: number;
}): Promise<MacroCalculationResult> {
  const ai = getClient();

  const genderLabel = params.gender === 'kobieta' ? 'Kobieta' : 'Mężczyzna';
  const activityLabel = ACTIVITY_PROMPT_LABELS[params.activityLevel] || ACTIVITY_PROMPT_LABELS.srednia;
  const goalLabel = GOAL_PROMPT_LABELS[params.primaryGoal] || GOAL_PROMPT_LABELS.utrzymanie;

  const prompt = [
    'Oblicz DWA oddzielne profile dzienne (Dzień Treningowy oraz Dzień Nietreningowy) na podstawie wzoru Mifflin-St Jeor oraz zasad nowoczesnej dietetyki sportowej:',
    `- Płeć: ${genderLabel}`,
    `- Wiek: ${params.age} lat`,
    `- Wzrost: ${params.heightCm} cm`,
    `- Aktualna waga: ${params.weightKg} kg`,
    `- Poziom aktywności: ${activityLabel}`,
    `- Dzienny cel kroków: ${params.dailyStepsGoal} kroków`,
    `- Cel główny: ${goalLabel}`,
    '',
    'Zasady podziału Dzień Treningowy vs Dzień Nietreningowy:',
    '- Dzień Treningowy (trainingDay): wyższe kalorie o ok. +300 do +400 kcal względem Dnia Nietreningowego oraz wyraźnie więcej węglowodanów (paliwo na trening i odbudowę glikogenu).',
    '- Dzień Nietreningowy (restDay): niższe kalorie o ok. 300–400 kcal i mniej węglowodanów, stałe (wysokie) białko dla ochrony mięśni oraz lekko dostosowane zdrowe tłuszcze (+5 do +10 g lub zbliżone).',
    '- Dopasuj oba profile do celu głównego (redukcja / utrzymanie / masa), tak aby średnia tygodniowa realizowała cel użytkownika.',
    '',
    'Wymagania matematyczne:',
    '- Zaokrąglij kalorie w obu profilach do pełnych 10 kcal, a białko, węglowodany i tłuszcze do pełnych gramów.',
    '- W OBU profilach zachowaj spójność kaloryczną: 4*protein + 4*carbs + 9*fat powinno być bardzo bliskie calories.',
    '- Białko dla osób aktywnych zazwyczaj 1.6-2.2 g/kg masy ciała (zbliżone w oba dni).',
    '- Uzasadnienie (rationale) MUSI być 1–2 zwięzłymi, konkretnymi zdaniami po polsku (maks. 240 znaków), wyjaśniającymi różnicę między Dniem Treningowym a Nietreningowym.',
  ].join('\n');

  const macroProfileSchema = {
    type: Type.OBJECT,
    properties: {
      calories: { type: Type.INTEGER, description: 'Dzienny cel kalorii (kcal).' },
      protein: { type: Type.INTEGER, description: 'Dzienny cel białka (g).' },
      carbs: { type: Type.INTEGER, description: 'Dzienny cel węglowodanów (g).' },
      fat: { type: Type.INTEGER, description: 'Dzienny cel tłuszczów (g).' },
    },
    required: ['calories', 'protein', 'carbs', 'fat'],
  };

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'Jesteś precyzyjnym dietetykiem sportowym AI. Wyliczasz jednocześnie dwa spersonalizowane profile makro: Dzień Treningowy (wyższe kcal i węglowodany) oraz Dzień Nietreningowy (niższe kcal i węglowodany, stałe białko) w czystym JSON po polsku.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            trainingDay: {
              ...macroProfileSchema,
              description: 'Profil makroskładników na Dzień Treningowy (+300–400 kcal i wyższe węglowodany).',
            },
            restDay: {
              ...macroProfileSchema,
              description: 'Profil makroskładników na Dzień Nietreningowy (niższe kcal i węglowodany, stałe białko).',
            },
            rationale: {
              type: Type.STRING,
              description: 'Krótkie, konkretne uzasadnienie po polsku (1-2 zdania, maks. 240 znaków).',
            },
          },
          required: ['trainingDay', 'restDay', 'rationale'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<
    Partial<{
      trainingDay: Partial<DualMacroTarget>;
      restDay: Partial<DualMacroTarget>;
      dailyCaloriesGoal: number;
      proteinGoal: number;
      carbsGoal: number;
      fatGoal: number;
      rationale: string;
    }>
  >(
    response.text ?? '',
    'Nie udało się odczytać wyliczenia makroskładników z odpowiedzi AI. Spróbuj ponownie.'
  );

  const defaultTraining: DualMacroTarget = {
    calories: 2600,
    protein: Math.max(80, Math.round(params.weightKg * 2)),
    carbs: 300,
    fat: 75,
  };

  const trainingDay = sanitizeCalculatedMacroTarget(
    parsed.trainingDay ?? {
      calories: parsed.dailyCaloriesGoal,
      protein: parsed.proteinGoal,
      carbs: parsed.carbsGoal,
      fat: parsed.fatGoal,
    },
    defaultTraining
  );

  const defaultRestCalories = Math.max(1200, trainingDay.calories - 350);
  const defaultRestFat = Math.min(400, trainingDay.fat + 5);
  const defaultRestCarbs = Math.max(
    40,
    Math.round((defaultRestCalories - trainingDay.protein * 4 - defaultRestFat * 9) / 4)
  );
  const defaultRest: DualMacroTarget = {
    calories: defaultRestCalories,
    protein: trainingDay.protein,
    carbs: defaultRestCarbs,
    fat: defaultRestFat,
  };

  let restDay = sanitizeCalculatedMacroTarget(parsed.restDay, defaultRest);
  // Guarantee Training Day is never lower in calories than Rest Day
  if (restDay.calories > trainingDay.calories) {
    restDay = {
      ...restDay,
      calories: Math.max(800, trainingDay.calories - 300),
      carbs: Math.max(0, Math.round((Math.max(800, trainingDay.calories - 300) - restDay.protein * 4 - restDay.fat * 9) / 4)),
    };
  }

  return {
    trainingDay,
    restDay,
    dailyCaloriesGoal: trainingDay.calories,
    proteinGoal: trainingDay.protein,
    carbsGoal: trainingDay.carbs,
    fatGoal: trainingDay.fat,
    rationale: String(
      parsed.rationale ||
        'Wyliczono dwa spersonalizowane profile: wyższe kalorie i węglowodany na Dzień Treningowy oraz niższe kcal przy stałym białku na Dzień Nietreningowy.'
    )
      .trim()
      .slice(0, 280),
  };
}

export interface CoachChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export async function chatWithCoachGemini(params: {
  message: string;
  history: CoachChatTurn[];
  contextSummary: string;
}): Promise<{ reply: string }> {
  const ai = getClient();
  const userMessage = params.message.trim().slice(0, 2500);
  if (!userMessage) {
    throw new Error('Wpisz pytanie do PULSEFORGE AI Coach.');
  }

  const safeContext = params.contextSummary.trim().slice(0, 12000);
  const safeHistory = params.history
    .filter((h) => (h.role === 'user' || h.role === 'assistant') && h.content.trim().length > 0)
    .slice(-14);

  const contents = [
    ...safeHistory.map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.content.trim().slice(0, 3000) }],
    })),
    {
      role: 'user',
      parts: [{ text: userMessage }],
    },
  ];

  const systemInstruction = [
    'Jesteś PULSEFORGE AI Coach — elitarnym trenerem personalnym, dietetykiem sportowym i specjalistą od regeneracji oraz suplementacji.',
    'Zawsze odpowiadasz wyłącznie po polsku: konkretnie, empatycznie, zwięźle i praktycznie — bez lania wody i bez ogólników.',
    'Korzystaj z poniższych, NAJŚWIEŻSZYCH danych użytkownika pobranych bezpośrednio z jego konta (dieta, pozostałe makro, posiłki, kroki, sen, plan FBW):',
    '--- AKTUALNY KONTEKST UŻYTKOWNIKA ---',
    safeContext || 'Brak szczegółowych danych użytkownika.',
    '--- KONIEC KONTEKSTU ---',
    '',
    'Zasady Twoich odpowiedzi:',
    '1. Odnoś się wprost do prawdziwych liczb użytkownika (np. dokładnych brakujących gramów białka/węgli/tłuszczu, konkretnych gramatur proponowanych produktów, aktualnego dnia FBW, liczby kroków i oceny snu).',
    '2. Jeśli proponujesz posiłek na domknięcie makro, podaj konkretne gramatury produktów i zsumowane makro (kcal, B, W, T).',
    '3. Jeśli proponujesz zamiennik ćwiczenia lub korektę FBW, wskaż konkretną nazwę po polsku, serie, powtórzenia i 1 wskazówkę techniczną.',
    '4. Formatuj przejrzyście pod ekran telefonu (krótkie akapity, wypunktowania z "- ", bez długich ścian tekstu i bez tabel Markdown).',
    '5. Jeśli pytanie dotyczy objawów medycznych lub kontuzji, zachowaj ostrożność i zasugeruj konsultację z lekarzem lub fizjoterapeutą.',
  ].join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const reply = (response.text ?? '').trim();
  if (!reply) {
    throw new Error('AI Coach nie zwrócił odpowiedzi. Spróbuj zadać pytanie ponownie.');
  }

  return {
    reply: reply.slice(0, 3900),
  };
}

export interface NutritionLabelScanResult {
  productName: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  aiNotes: string;
}

export async function scanNutritionLabelWithGemini(params: {
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<NutritionLabelScanResult> {
  const ai = getClient();
  const image = validateImageInput(params.imageBase64, params.imageMimeType);

  if (!image) {
    throw new Error('Dodaj zdjęcie etykiety z tabelą wartości odżywczych.');
  }

  const parts = [
    { inlineData: { mimeType: image.mimeType, data: image.data } },
    {
      text: [
        'Odczytaj ze zdjęcia etykiety produktu tabelę wartości odżywczych (wartości na 100 g lub 100 ml produktu).',
        'Zwróć wynik wyłącznie jako czysty JSON i wyłącznie po polsku:',
        '- labelDetected: true jeśli na zdjęciu widać tabelę wartości odżywczych lub makroskładniki, w przeciwnym razie false.',
        '- productName: nazwa produktu po polsku jeśli jest widoczna na opakowaniu (maks. 80 znaków); jeśli nazwa nie jest widoczna, zwróć pusty napis "".',
        '- caloriesPer100g: wartość energetyczna w kcal na 100 g / 100 ml (liczba, użyj kcal, nie kJ).',
        '- proteinPer100g: białko w gramach na 100 g / 100 ml.',
        '- carbsPer100g: węglowodany ogółem w gramach na 100 g / 100 ml (nie same cukry).',
        '- fatPer100g: tłuszcz ogółem w gramach na 100 g / 100 ml (nie same kwasy nasycone).',
        '- aiNotes: jedno bardzo krótkie zdanie po polsku (np. czy odczytano wartości na 100 g czy 100 ml, albo co warto sprawdzić).',
      ].join('\n'),
    },
  ];

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: {
        systemInstruction:
          'Jesteś precyzyjnym systemem OCR i dietetykiem sportowym AI. Odczytujesz z etykiet spożywczych dokładne wartości odżywcze w przeliczeniu na 100 g (kcal, białko, węglowodany, tłuszcze) i zwracasz czysty JSON po polsku.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            labelDetected: {
              type: Type.BOOLEAN,
              description: 'Czy na zdjęciu udało się odczytać tabelę wartości odżywczych.',
            },
            productName: {
              type: Type.STRING,
              description: 'Nazwa produktu widoczna na opakowaniu (lub pusty napis jeśli brak).',
            },
            caloriesPer100g: { type: Type.NUMBER, description: 'Kalorie (kcal) na 100 g.' },
            proteinPer100g: { type: Type.NUMBER, description: 'Białko (g) na 100 g.' },
            carbsPer100g: { type: Type.NUMBER, description: 'Węglowodany (g) na 100 g.' },
            fatPer100g: { type: Type.NUMBER, description: 'Tłuszcze (g) na 100 g.' },
            aiNotes: {
              type: Type.STRING,
              description: 'Krótka notatka po polsku (maks. 180 znaków).',
            },
          },
          required: [
            'labelDetected',
            'productName',
            'caloriesPer100g',
            'proteinPer100g',
            'carbsPer100g',
            'fatPer100g',
            'aiNotes',
          ],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<{
    labelDetected?: boolean;
    productName?: string;
    caloriesPer100g?: number;
    proteinPer100g?: number;
    carbsPer100g?: number;
    fatPer100g?: number;
    aiNotes?: string;
  }>(
    response.text ?? '',
    'Nie udało się odczytać danych z etykiety. Zrób wyraźniejsze zdjęcie tabeli makro.'
  );

  const caloriesPer100g = sanitizeAiNumber(parsed.caloriesPer100g, 0, 0, 1000, 0);
  const proteinPer100g = sanitizeAiNumber(parsed.proteinPer100g, 0, 0, 100, 1);
  const carbsPer100g = sanitizeAiNumber(parsed.carbsPer100g, 0, 0, 100, 1);
  const fatPer100g = sanitizeAiNumber(parsed.fatPer100g, 0, 0, 100, 1);

  const hasAnyNutrition =
    caloriesPer100g > 0 || proteinPer100g > 0 || carbsPer100g > 0 || fatPer100g > 0;

  if (parsed.labelDetected === false && !hasAnyNutrition) {
    throw new Error(
      'Nie udało się wyraźnie odczytać etykiety. Zrób bliższe zdjęcie lub wpisz szybko ręcznie.'
    );
  }

  const productName = String(parsed.productName || '').trim().slice(0, 80);

  return {
    productName: productName || 'Zeskanowany produkt',
    caloriesPer100g,
    proteinPer100g,
    carbsPer100g,
    fatPer100g,
    aiNotes: String(parsed.aiNotes || 'Odczytano wartości odżywcze w 100 g produktu.').trim().slice(0, 240),
  };
}

export async function suggestExerciseWeightWithGemini(params: {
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
  const ai = getClient();
  const prompt = [
    `Ćwiczenie: ${params.exerciseName}`,
    `Plan: ${params.targetSets} serie × ${params.targetReps} powtórzeń, ciężar w planie: ${params.plannedWeightKg} kg`,
    params.lastResult
      ? `Ostatnio: ${params.lastResult.weightKg} kg × ${params.lastResult.reps} (${params.lastResult.dateKey})`
      : 'Ostatnio: brak historii',
    params.prResult
      ? `PR (rekord życiowy): ${params.prResult.weightKg} kg × ${params.prResult.reps} (${params.prResult.dateKey})`
      : 'PR: brak rekordu',
    `Dzisiejsze jedzenie: ${params.nutritionToday.eatenKcal}/${params.nutritionToday.goalKcal} kcal, B ${params.nutritionToday.eatenProtein}/${params.nutritionToday.goalProtein}g, W ${params.nutritionToday.eatenCarbs}/${params.nutritionToday.goalCarbs}g`,
    params.latestSleep
      ? `Ostatni sen i regeneracja: ${params.latestSleep.durationHours} h, gotowość ${params.latestSleep.recoveryScore}/10 (${params.latestSleep.feeling || 'brak opisu'})`
      : 'Ostatni sen: brak wpisu',
    'Odpowiedz W DOKŁADNIE JEDNYM krótkim zdaniu po polsku (maks. 180 znaków): czy dołożyć +2.5 kg, dodać 1–2 powtórzenia, czy utrzymać obecny ciężar i dlaczego.',
  ].join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'Jesteś precyzyjnym trenerem siłowym PULSEFORGE. Zwracasz czysty JSON z polem suggestion zawierającym dokładnie jedno konkretne, krótkie zdanie po polsku z rekomendacją progresji ciężaru lub powtórzeń.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestion: {
              type: Type.STRING,
              description: 'Jedno krótkie zdanie po polsku (maks. 180 znaków) z rekomendacją ciężaru lub powtórzeń.',
            },
          },
          required: ['suggestion'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<{ suggestion?: string }>(
    response.text ?? '',
    'Nie udało się wygenerować sugestii ciężaru. Spróbuj ponownie.'
  );
  const suggestion = String(parsed.suggestion || '').trim().replace(/\s+/g, ' ').slice(0, 260);
  if (!suggestion) {
    throw new Error('Nie udało się wygenerować sugestii ciężaru.');
  }
  return { suggestion };
}

export interface FridgeMealRecipeResult {
  title: string;
  ingredients: AnalyzedIngredient[];
  steps: string[];
  aiNotes: string;
}

export async function composeFridgeMealWithGemini(params: {
  availableIngredients: string[];
  remainingMacros: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  mealType?: string;
}): Promise<FridgeMealRecipeResult> {
  const ai = getClient();
  const cleanList = params.availableIngredients
    .map((s) => String(s || '').trim().slice(0, 60))
    .filter((s) => s.length > 0)
    .slice(0, 5);

  if (cleanList.length < 2) {
    throw new Error('Podaj od 2 do 5 składników, które masz w lodówce.');
  }

  const targetKcal = Math.max(100, Math.min(3500, Math.round(Number(params.remainingMacros.kcal) || 500)));
  const targetProtein = Math.max(0, Math.min(250, Math.round((Number(params.remainingMacros.protein) || 30) * 10) / 10));
  const targetCarbs = Math.max(0, Math.min(400, Math.round((Number(params.remainingMacros.carbs) || 50) * 10) / 10));
  const targetFat = Math.max(0, Math.min(150, Math.round((Number(params.remainingMacros.fat) || 15) * 10) / 10));

  const prompt = [
    'Użytkownik chce złożyć prosty, szybki i smaczny posiłek ze składników, które ma w domu, dopasowany do jego pozostałych makroskładników na dziś.',
    `Dostępne składniki użytkownika: ${cleanList.join(', ')}.`,
    params.mealType ? `Preferowany typ posiłku: ${params.mealType}.` : '',
    `Pozostałe makroskładniki do domknięcia dzisiaj: ${targetKcal} kcal, Białko: ${targetProtein} g, Węglowodany: ${targetCarbs} g, Tłuszcze: ${targetFat} g.`,
    'Zasady:',
    '1. Wykorzystaj podane przez użytkownika składniki i dobierz ich DOKŁADNE gramatury (grams), tak aby suma posiłku jak najlepiej trafiała w pozostałe makro (nie przekraczając rażąco kalorii). Możesz dodać podstawowe przyprawy (sól, pieprz, zioła — bez zawyżania makro).',
    '2. Dla każdego składnika podaj: name (po polsku), grams (liczba całkowita w gramach), calories, protein, carbs, fat — spójne matematycznie (1g B = 4 kcal, 1g W = 4 kcal, 1g T = 9 kcal).',
    '3. Podaj prosty, szybki przepis w 2–4 krótkich krokach po polsku (steps).',
    '4. Wszystko musi być w języku polskim w czystym JSON.',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'Jesteś kucharzem i dietetykiem sportowym AI w aplikacji PULSEFORGE. Z podanych przez użytkownika 2–5 składników układasz prosty, konkretny przepis po polsku z dokładnymi gramaturami pod pozostałe dzienne makroskładniki. Zwracasz wyłącznie poprawny JSON.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: 'Apetyczna, krótka nazwa posiłku po polsku (maks. 80 znaków).',
            },
            ingredients: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING, description: 'Nazwa składnika po polsku.' },
                  grams: { type: Type.NUMBER, description: 'Dokładna waga w gramach.' },
                  calories: { type: Type.NUMBER, description: 'Kalorie dla tej porcji.' },
                  protein: { type: Type.NUMBER, description: 'Białko w gramach.' },
                  carbs: { type: Type.NUMBER, description: 'Węglowodany w gramach.' },
                  fat: { type: Type.NUMBER, description: 'Tłuszcze w gramach.' },
                },
                required: ['name', 'grams', 'calories', 'protein', 'carbs', 'fat'],
              },
            },
            steps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2 do 4 prostych, krótkich kroków przygotowania po polsku.',
            },
            aiNotes: {
              type: Type.STRING,
              description: 'Krótkie 1-zdaniowe podsumowanie po polsku, jak posiłek domyka dzisiejsze makro.',
            },
          },
          required: ['title', 'ingredients', 'steps', 'aiNotes'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<Partial<FridgeMealRecipeResult>>(
    response.text ?? '',
    'Nie udało się odczytać przepisu z odpowiedzi AI. Spróbuj ponownie.'
  );

  const ingredients = (Array.isArray(parsed.ingredients) ? parsed.ingredients : [])
    .slice(0, 12)
    .map((item) => ({
      name: String(item?.name || 'Składnik').trim().slice(0, 80) || 'Składnik',
      grams: sanitizeAiNumber(item?.grams, 50, 1, 2000, 0),
      calories: sanitizeAiNumber(item?.calories, 0, 0, 4000, 0),
      protein: sanitizeAiNumber(item?.protein, 0, 0, 300, 1),
      carbs: sanitizeAiNumber(item?.carbs, 0, 0, 500, 1),
      fat: sanitizeAiNumber(item?.fat, 0, 0, 250, 1),
    }));

  if (ingredients.length === 0) {
    throw new Error('AI nie zwróciło składników przepisu. Spróbuj podać inne lub bardziej konkretne produkty.');
  }

  const steps = (Array.isArray(parsed.steps) ? parsed.steps : [])
    .map((s) => String(s || '').trim().slice(0, 220))
    .filter((s) => s.length > 0)
    .slice(0, 6);

  return {
    title: String(parsed.title || 'Posiłek z lodówki (AI)').trim().slice(0, 100),
    ingredients,
    steps: steps.length > 0 ? steps : ['Połącz odważone składniki i przygotuj według preferencji.'],
    aiNotes: String(
      parsed.aiNotes || 'Dobrano dokładne gramatury pod Twoje pozostałe makroskładniki na dziś.'
    )
      .trim()
      .slice(0, 260),
  };
}

export interface ExerciseAlternativeGeminiOption {
  name: string;
  equipment: string;
  cue: string;
  defaultReps: string;
  reason: string;
}

export async function suggestExerciseAlternativesWithGemini(params: {
  exerciseName: string;
  muscleGroupLabel: string;
  currentCue?: string;
  excludeNames?: string[];
}): Promise<{ alternatives: ExerciseAlternativeGeminiOption[] }> {
  const ai = getClient();
  const excluded = (params.excludeNames || [])
    .map((n) => n.trim())
    .filter((n) => n.length > 0)
    .slice(0, 12);

  const prompt = [
    `Ćwiczenie bazowe do zastąpienia (np. zajęte stanowisko/maszyna): ${params.exerciseName}`,
    `Docelowa partia mięśniowa (MUSI zostać dokładnie ta sama): ${params.muscleGroupLabel}`,
    params.currentCue ? `Obecna wskazówka techniczna: ${params.currentCue}` : '',
    excluded.length > 0 ? `Nie proponuj ćwiczeń już obecnych na dzisiejszej liście: ${excluded.join(', ')}` : '',
    'Zaproponuj DOKŁADNIE 2 szybkie zamienniki sprzętowe po polsku (na innym sprzęcie, np. hantle, maszyna, wyciąg linkowy, sztanga lub masa ciała), które angażują dokładnie tę samą partię mięśniową i akton (np. zamiennik na tył barku MUSI trenować tył barku, NIGDY klatkę!).',
    'Zwróć wyłącznie czysty JSON zgodny ze schematem.',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction: [
          'Jesteś doświadczonym trenerem siłowym PULSEFORGE. Dobierasz dokładnie 2 praktyczne, realistyczne na polskiej siłowni zamienniki sprzętowe dla dokładnie tej samej partii mięśniowej i funkcji anatomicznej. Wszystkie teksty wyłącznie po polsku.',
          STRICT_ANATOMICAL_GEMINI_RULES,
        ].join('\n\n'),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            alternatives: {
              type: Type.ARRAY,
              description: 'Dokładnie 2 zamienniki sprzętowe dla tej samej partii mięśniowej.',
              items: {
                type: Type.OBJECT,
                properties: {
                  name: {
                    type: Type.STRING,
                    description: 'Konkretna nazwa ćwiczenia zamiennego po polsku (max 90 znaków).',
                  },
                  equipment: {
                    type: Type.STRING,
                    description: 'Krótka etykieta sprzętu, np. "Hantle", "Maszyna", "Wyciąg", "Sztanga", "Masa ciała".',
                  },
                  cue: {
                    type: Type.STRING,
                    description: '1 krótka wskazówka techniczna po polsku (max 160 znaków).',
                  },
                  defaultReps: {
                    type: Type.STRING,
                    description: 'Zalecany zakres powtórzeń, np. "8-10" lub "10-12".',
                  },
                  reason: {
                    type: Type.STRING,
                    description: '1 krótkie zdanie po polsku, dlaczego świetnie zastępuje oryginał (max 150 znaków).',
                  },
                },
                required: ['name', 'equipment', 'cue', 'defaultReps', 'reason'],
              },
            },
          },
          required: ['alternatives'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<{
    alternatives?: Array<Partial<ExerciseAlternativeGeminiOption>>;
  }>(
    response.text ?? '',
    'Nie udało się odczytać propozycji zamienników z odpowiedzi AI. Spróbuj ponownie.'
  );

  const baseLower = params.exerciseName.trim().toLowerCase();
  const seen = new Set<string>([baseLower]);
  const alternatives: ExerciseAlternativeGeminiOption[] = [];

  for (const item of Array.isArray(parsed.alternatives) ? parsed.alternatives : []) {
    const name = String(item?.name || '').trim().slice(0, 95);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    alternatives.push({
      name,
      equipment: String(item?.equipment || 'Inny sprzęt').trim().slice(0, 36),
      cue: String(item?.cue || 'Kontroluj ruch w pełnym zakresie i utrzymuj napięcie mięśniowe.')
        .trim()
        .slice(0, 180),
      defaultReps: String(item?.defaultReps || '8-12').trim().slice(0, 20),
      reason: String(item?.reason || `Skutecznie zastępuje ćwiczenie dla partii: ${params.muscleGroupLabel}.`)
        .trim()
        .slice(0, 160),
    });

    if (alternatives.length === 2) break;
  }

  if (alternatives.length === 0) {
    throw new Error('AI nie zwróciło zamienników dla tego ćwiczenia. Spróbuj ponownie.');
  }

  return { alternatives };
}

export interface WeeklyReportGeminiResult {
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

export async function generateWeeklyReportWithGemini(params: {
  windowStartDate: string;
  windowEndDate: string;
  loggedFoodDays: number;
  avgCalories: number;
  avgProtein: number;
  calorieGoal: number;
  proteinGoal: number;
  primaryGoal: 'redukcja' | 'utrzymanie' | 'masa';
  completedWorkouts: number;
  avgSteps: number;
  stepsGoal: number;
  stepGoalHitDays: number;
  sleepLoggedDays: number;
  avgSleepHours: number | null;
  avgRecoveryScore: number | null;
  current7DayWeightAvg: number | null;
  previous7DayWeightAvg: number | null;
  weightDeltaKg: number | null;
  latestWeightKg: number | null;
  currentStreak: number;
}): Promise<WeeklyReportGeminiResult> {
  const ai = getClient();

  const goalLabelMap = {
    redukcja: 'Redukcja tkanki tłuszczowej',
    utrzymanie: 'Utrzymanie masy i rekompozycja',
    masa: 'Budowa masy mięśniowej',
  };

  const prompt = [
    `Okres audytu: ${params.windowStartDate} – ${params.windowEndDate} (ostatnie 7 dni)`,
    `Główny cel użytkownika: ${goalLabelMap[params.primaryGoal]}`,
    `Kalorie: średnio ${params.avgCalories} kcal / cel ${params.calorieGoal} kcal (zalogowano posiłki w ${params.loggedFoodDays}/7 dni)`,
    `Białko: średnio ${params.avgProtein} g / cel ${params.proteinGoal} g`,
    `Treningi siłowe ukończone w ostatnich 7 dniach: ${params.completedWorkouts}`,
    `Kroki: średnio ${params.avgSteps} / cel ${params.stepsGoal} (cel kroków domknięty w ${params.stepGoalHitDays}/7 dni)`,
    params.avgSleepHours !== null
      ? `Sen: średnio ${params.avgSleepHours} h (gotowość ${params.avgRecoveryScore ?? '-'}/10, wpisy: ${params.sleepLoggedDays}/7)`
      : 'Sen: brak wpisów w ostatnich 7 dniach',
    params.current7DayWeightAvg !== null
      ? `Trend wagi: średnia z 7 dni ${params.current7DayWeightAvg} kg${
          params.previous7DayWeightAvg !== null
            ? ` vs poprzednie 7 dni ${params.previous7DayWeightAvg} kg (zmiana: ${
                params.weightDeltaKg !== null && params.weightDeltaKg > 0 ? '+' : ''
              }${params.weightDeltaKg ?? 0} kg)`
            : ''
        }${params.latestWeightKg !== null ? `, ostatni pomiar ${params.latestWeightKg} kg` : ''}`
      : 'Trend wagi: brak wystarczających pomiarów w ostatnich 7 dniach',
    `Aktualna seria konsekwencji (streak): ${params.currentStreak} dni z rzędu`,
    '',
    'Przygotuj zwięzły, konkretny audyt tygodnia po polsku w czystym JSON:',
    '- summary: 1–2 krótkie zdania podsumowujące tydzień na bazie podanych liczb.',
    '- wins: DOKŁADNIE 2 krótkie, konkretne sukcesy (odwołaj się do realnych liczb z ostatnich 7 dni).',
    '- improvements: DOKŁADNIE 2 konkretne, wykonalne obszary do poprawy na kolejny tydzień.',
    '- calorieAdjustment: opcjonalna propozycja korekty dziennego celu kalorycznego (deltaKcal w zakresie -300..+300 jako wielokrotność 50, np. -150, +100 lub 0 jeśli obecny cel jest dobry; proposedDailyCalories = calorieGoal + deltaKcal).',
  ].join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'Jesteś elitarnym trenerem i dietetykiem sportowym PULSEFORGE. Tworzysz zwięzłe, konkretne audyty tygodniowe po polsku bez ogólników. Zawsze zwracasz poprawny JSON zgodny ze schematem.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: 'Krótkie 1-2 zdaniowe podsumowanie ostatnich 7 dni po polsku.',
            },
            wins: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Dokładnie 2 konkretne sukcesy z ostatniego tygodnia po polsku.',
            },
            improvements: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Dokładnie 2 konkretne obszary do poprawy na przyszły tydzień po polsku.',
            },
            calorieAdjustment: {
              type: Type.OBJECT,
              properties: {
                recommended: {
                  type: Type.BOOLEAN,
                  description: 'Czy zalecasz teraz zmianę celu kalorycznego.',
                },
                deltaKcal: {
                  type: Type.INTEGER,
                  description: 'Korekta w kcal od -300 do +300 (wielokrotność 50), lub 0 bez zmian.',
                },
                proposedDailyCalories: {
                  type: Type.INTEGER,
                  description: 'Proponowany nowy dzienny cel kaloryczny (kcal).',
                },
                reason: {
                  type: Type.STRING,
                  description: '1 krótkie zdanie po polsku uzasadniające korektę lub utrzymanie celu.',
                },
              },
              required: ['recommended', 'deltaKcal', 'proposedDailyCalories', 'reason'],
            },
          },
          required: ['summary', 'wins', 'improvements', 'calorieAdjustment'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<Partial<WeeklyReportGeminiResult>>(
    response.text ?? '',
    'Nie udało się odczytać Raportu Tygodnia z odpowiedzi AI. Spróbuj ponownie.'
  );

  const wins = (Array.isArray(parsed.wins) ? parsed.wins : [])
    .map((s) => String(s || '').trim().slice(0, 220))
    .filter((s) => s.length > 0)
    .slice(0, 2);

  const improvements = (Array.isArray(parsed.improvements) ? parsed.improvements : [])
    .map((s) => String(s || '').trim().slice(0, 220))
    .filter((s) => s.length > 0)
    .slice(0, 2);

  const summary = String(parsed.summary || '').trim().slice(0, 320);
  if (!summary || wins.length === 0 || improvements.length === 0) {
    throw new Error('AI zwróciło niepełny raport tygodniowy. Spróbuj ponownie.');
  }

  const rawDelta = Math.round((Number(parsed.calorieAdjustment?.deltaKcal) || 0) / 50) * 50;
  const clampedDelta = Math.max(-400, Math.min(400, rawDelta));
  const proposedDailyCalories = Math.max(
    1200,
    Math.min(6000, Math.round(params.calorieGoal + clampedDelta))
  );
  const actualDelta = proposedDailyCalories - params.calorieGoal;
  const recommended = Boolean(parsed.calorieAdjustment?.recommended) && actualDelta !== 0;

  return {
    summary,
    wins,
    improvements,
    calorieAdjustment: {
      recommended,
      deltaKcal: actualDelta,
      proposedDailyCalories,
      reason: String(
        parsed.calorieAdjustment?.reason ||
          (actualDelta === 0
            ? 'Obecny cel kaloryczny dobrze wspiera Twój cel i tempo zmian.'
            : 'Korekta dopasowana do średniej podaży energii i trendu masy ciała z ostatnich 7 dni.')
      )
        .trim()
        .slice(0, 240),
    },
  };
}

export interface PlateauAuditGeminiResult {
  diagnosis: string;
  suggestions: Array<{
    title: string;
    strategyType: 'deload_rep_range' | 'swap_variant' | 'technique_tempo' | 'other';
    actionSummary: string;
    details: string;
  }>;
}

export async function analyzeExercisePlateauWithGemini(params: {
  exerciseName: string;
  muscleGroupLabel: string;
  plannedSets: number;
  plannedReps: string;
  plannedWeightKg: number;
  stagnantSessionsCount: number;
  recentSessions: Array<{ dateKey: string; weightKg: number; reps: number }>;
  backupExercises: string[];
  avgSleepReadinessPct: number | null;
}): Promise<PlateauAuditGeminiResult> {
  const ai = getClient();

  const sessionsText = params.recentSessions
    .map((s) => `${s.dateKey}: ${s.weightKg > 0 ? `${s.weightKg} kg` : 'masa ciała'} × ${s.reps} powt.`)
    .join('\n');

  const backupsText =
    params.backupExercises.length > 0
      ? params.backupExercises.join(', ')
      : 'brak zapisanych ćwiczeń zapasowych';

  const sleepText =
    params.avgSleepReadinessPct !== null
      ? `${params.avgSleepReadinessPct}% (średnia gotowość snu z 7 dni)`
      : 'brak danych z ostatnich 7 dni';

  const prompt = `
Przeanalizuj zastój (plateau) w ćwiczeniu siłowym i zaproponuj DOKŁADNIE 2 konkretne, praktyczne strategie przełamania zastoju.

DANE ĆWICZENIA:
- Nazwa: ${params.exerciseName}
- Partia mięśniowa: ${params.muscleGroupLabel}
- Planowany schemat: ${params.plannedSets} serie × ${params.plannedReps} powt., ciężar planowy: ${params.plannedWeightKg} kg
- Liczba kolejnych sesji bez progresu: ${params.stagnantSessionsCount}
- Ostatnie sesje (chronologicznie):
${sessionsText}
- Zapisane ćwiczenia zapasowe użytkownika: ${backupsText}
- Kontekst regeneracji snu: ${sleepText}

ZASADY ODPOWIEDZI:
1. Cała odpowiedź MUSI być wyłącznie po polsku, konkretna, zwięzła i gotowa do wdrożenia na siłowni.
2. "diagnosis": 1 krótkie zdanie podsumowujące przyczynę lub wzorzec zastoju.
3. "suggestions": DOKŁADNIE 2 różne, konkretne strategie:
   - Opcja 1: np. zejście z ciężaru o ~10% (podaj konkretny ciężar w kg zaokrąglony do 2.5 kg!) i zmiana zakresu powtórzeń lub tempa/pauzy.
   - Opcja 2: np. podmiana ćwiczenia na 2 tygodnie na zapisane ćwiczenie zapasowe (jeśli użytkownik je ma, użyj jego dokładnej nazwy!) lub bliski wariant o innej krzywej oporu.
4. "actionSummary": krótka, czytelna etykieta akcji (np. "Zejdź do 72.5 kg · 3×10-12" albo "Zamień na 2 tyg. na wyciskanie hantli").
5. "details": 1-2 konkretne zdania jak to wykonać przez najbliższe 2 tygodnie.
  `.trim();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'Jesteś doświadczonym polskim trenerem przygotowania siłowego i hipertrofii. Odpowiadasz wyłącznie poprawnym JSON w języku polskim, bez zbędnego lania wody.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            diagnosis: { type: Type.STRING },
            suggestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  strategyType: {
                    type: Type.STRING,
                    enum: ['deload_rep_range', 'swap_variant', 'technique_tempo', 'other'],
                  },
                  actionSummary: { type: Type.STRING },
                  details: { type: Type.STRING },
                },
                required: ['title', 'strategyType', 'actionSummary', 'details'],
              },
            },
          },
          required: ['diagnosis', 'suggestions'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<Partial<PlateauAuditGeminiResult>>(
    response.text ?? '',
    'Nie udało się odczytać audytu zastoju z odpowiedzi AI. Spróbuj ponownie.'
  );

  const validStrategies = new Set(['deload_rep_range', 'swap_variant', 'technique_tempo', 'other']);
  const suggestions = (Array.isArray(parsed.suggestions) ? parsed.suggestions : [])
    .filter((item) => item && typeof item.title === 'string' && item.title.trim().length > 0)
    .slice(0, 2)
    .map((item) => ({
      title: String(item.title || '').trim().slice(0, 100),
      strategyType: (validStrategies.has(String(item.strategyType))
        ? String(item.strategyType)
        : 'other') as 'deload_rep_range' | 'swap_variant' | 'technique_tempo' | 'other',
      actionSummary: String(item.actionSummary || '').trim().slice(0, 120),
      details: String(item.details || '').trim().slice(0, 260),
    }));

  const diagnosis = String(parsed.diagnosis || '').trim().slice(0, 240);
  if (!diagnosis || suggestions.length === 0) {
    throw new Error('AI zwróciło niepełny audyt zastoju. Spróbuj ponownie.');
  }

  return {
    diagnosis,
    suggestions,
  };
}

export type QuickRecipeMethodServer = 'air_fryer' | 'patelnia' | 'na_zimno' | 'piekarnik';

export interface QuickRecipeGeminiResult {
  title: string;
  method: QuickRecipeMethodServer;
  prepMinutes: number;
  temperatureC: number | null;
  cookMinutes: number | null;
  budgetNote: string;
  aiNotes: string;
  ingredients: Array<{
    name: string;
    grams: number;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  }>;
  steps: string[];
}

const QUICK_RECIPE_METHOD_PROMPTS: Record<QuickRecipeMethodServer, string> = {
  air_fryer: 'Air Fryer (frytkownica beztłuszczowa — PODAJ DOKŁADNĄ temperaturę w °C oraz dokładny czas w minutach!)',
  patelnia: 'Patelnia (szybkie smażenie/duszenie na 1 patelni, minimum mycia)',
  na_zimno: 'Na zimno (bez żadnej obróbki termicznej, gotowe prosto z lodówki/miski)',
  piekarnik: 'Piekarnik (PODAJ DOKŁADNĄ temperaturę w °C oraz dokładny czas pieczenia w minutach!)',
};

export async function generateQuickRecipeWithGemini(params: {
  method: QuickRecipeMethodServer;
  maxMinutes: 10 | 15 | 30;
  remainingMacros: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  mealType?: string;
}): Promise<QuickRecipeGeminiResult> {
  const ai = getClient();
  const methodDesc = QUICK_RECIPE_METHOD_PROMPTS[params.method] || QUICK_RECIPE_METHOD_PROMPTS.air_fryer;
  const needsTemp = params.method === 'air_fryer' || params.method === 'piekarnik';

  const targetKcal = Math.max(200, Math.min(1400, Math.round(params.remainingMacros.kcal)));
  const targetProtein = Math.max(20, Math.min(120, Math.round(params.remainingMacros.protein)));
  const targetCarbs = Math.max(0, Math.min(180, Math.round(params.remainingMacros.carbs)));
  const targetFat = Math.max(3, Math.min(70, Math.round(params.remainingMacros.fat)));

  const prompt = `
Stwórz DOKŁADNIE 1 prosty, wysokobiałkowy, budżetowy polski przepis dopasowany do pozostałego budżetu makro użytkownika.

WYMAGANIA UŻYTKOWNIKA:
- Metoda przygotowania: ${methodDesc}
- Maksymalny łączny czas przygotowania: ${params.maxMinutes} minut
- Pora posiłku: ${params.mealType || 'Posiłek'}
- Pozostałe makro na dziś (dopasuj porcję tak, aby sensownie domykała lub zbliżała się do celu, nie przekraczając kalorii):
  * Kalorie: ok. ${targetKcal} kcal (jeśli pozostało > 950 kcal, ułóż sycącą porcję 550–850 kcal z wysokim białkiem)
  * Białko: celuj wysoko (ok. ${Math.min(targetProtein, 65)} g białka w posiłku, minimum 28 g)
  * Węglowodany: do ${targetCarbs} g
  * Tłuszcze: do ${targetFat} g

ZASADY PRZEPISU:
1. Wszystko MUSI być w języku polskim, proste i tanie (składniki z typowego polskiego sklepu: Biedronka/Lidl, np. pierś z kurczaka/indyka, skyr, twaróg chudy, jajka, ryż, ziemniaki, tortilla, makaron, płatki owsiane, brokuły, warzywa na patelnię, oliwa).
2. Dla KAŻDEGO składnika podaj dokładną gramaturę (grams) oraz realistyczne makro (calories, protein, carbs, fat) dokładnie dla tej gramatury.
3. ${
    needsTemp
      ? 'Ponieważ wybrano Air Fryer lub Piekarnik: MUSISZ podać konkretną liczbę w temperatureC (np. 190 lub 200) i cookMinutes (np. 12), a także wpisać tę dokładną temperaturę (°C) i minuty w instrukcji krok po kroku!'
      : 'Dla tej metody ustaw temperatureC na 0 (lub brak) oraz opisz dokładnie czas przygotowania w minutach w krokach.'
  }
4. "steps": 3–6 krótkich, konkretnych kroków przygotowania po polsku.
5. "budgetNote": 1 krótkie zdanie po polsku o koszcie / dostępności składników (np. "Budżetowe składniki z dyskontu, wysoka gęstość białka.").
6. "aiNotes": 1 krótkie zdanie po polsku jak posiłek domyka dzisiejsze makro.
  `.trim();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'Jesteś polskim dietetykiem sportowym i kucharzem specjalizującym się w szybkich, wysokobiałkowych i budżetowych posiłkach fitness. Zwracasz wyłącznie poprawny JSON po polsku z precyzyjnymi gramaturami i realistycznymi makroskładnikami.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Apetyczna, krótka polska nazwa dania.' },
            prepMinutes: { type: Type.INTEGER, description: 'Łączny czas przygotowania w minutach (<= maxMinutes).' },
            temperatureC: {
              type: Type.INTEGER,
              description: 'Dokładna temperatura w °C dla Air Fryer / Piekarnik (np. 190), albo 0 dla Patelnia / Na zimno.',
            },
            cookMinutes: {
              type: Type.INTEGER,
              description: 'Czas obróbki termicznej w minutach (np. 12), albo 0 dla Na zimno.',
            },
            budgetNote: { type: Type.STRING },
            aiNotes: { type: Type.STRING },
            ingredients: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  grams: { type: Type.NUMBER },
                  calories: { type: Type.NUMBER },
                  protein: { type: Type.NUMBER },
                  carbs: { type: Type.NUMBER },
                  fat: { type: Type.NUMBER },
                },
                required: ['name', 'grams', 'calories', 'protein', 'carbs', 'fat'],
              },
            },
            steps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['title', 'prepMinutes', 'temperatureC', 'cookMinutes', 'budgetNote', 'aiNotes', 'ingredients', 'steps'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<Partial<QuickRecipeGeminiResult>>(
    response.text ?? '',
    'Nie udało się odczytać szybkiego przepisu z odpowiedzi AI. Spróbuj ponownie.'
  );

  const ingredients = (Array.isArray(parsed.ingredients) ? parsed.ingredients : [])
    .slice(0, 15)
    .map((item) => ({
      name: String(item?.name || '').trim().slice(0, 80),
      grams: sanitizeAiNumber(item?.grams, 50, 1, 2000, 0),
      calories: sanitizeAiNumber(item?.calories, 0, 0, 4000, 0),
      protein: sanitizeAiNumber(item?.protein, 0, 0, 300, 1),
      carbs: sanitizeAiNumber(item?.carbs, 0, 0, 500, 1),
      fat: sanitizeAiNumber(item?.fat, 0, 0, 250, 1),
    }))
    .filter((item) => item.name.length > 0);

  const steps = (Array.isArray(parsed.steps) ? parsed.steps : [])
    .map((s) => String(s || '').trim().slice(0, 260))
    .filter((s) => s.length > 0)
    .slice(0, 8);

  if (ingredients.length === 0 || steps.length === 0) {
    throw new Error('AI zwróciło niepełny przepis. Spróbuj wygenerować ponownie.');
  }

  const rawTemp = Number(parsed.temperatureC);
  const temperatureC =
    needsTemp && Number.isFinite(rawTemp) && rawTemp >= 100 && rawTemp <= 260
      ? Math.round(rawTemp)
      : needsTemp
        ? params.method === 'air_fryer'
          ? 190
          : 200
        : null;

  const rawCook = Number(parsed.cookMinutes);
  const cookMinutes =
    params.method !== 'na_zimno' && Number.isFinite(rawCook) && rawCook >= 1 && rawCook <= params.maxMinutes
      ? Math.round(rawCook)
      : needsTemp
        ? Math.min(params.maxMinutes, 12)
        : null;

  const prepMinutes = Math.max(
    3,
    Math.min(params.maxMinutes, Math.round(Number(parsed.prepMinutes) || params.maxMinutes))
  );

  return {
    title: String(parsed.title || 'Wysokobiałkowy szybki posiłek').trim().slice(0, 120),
    method: params.method,
    prepMinutes,
    temperatureC,
    cookMinutes,
    budgetNote: String(parsed.budgetNote || 'Proste, budżetowe składniki z dyskontu.').trim().slice(0, 200),
    aiNotes: String(parsed.aiNotes || 'Posiłek dopasowany do Twoich pozostałych makro na dziś.').trim().slice(0, 240),
    ingredients,
    steps,
  };
}

export interface AutopilotFullSyncGeminiResult {
  trainingMacros: DualMacroTarget;
  restMacros: DualMacroTarget;
  notePl: string;
  workoutDecision: {
    shouldAdjust: boolean;
    intensityLevel: 'niska' | 'umiarkowana' | 'wysoka' | 'regeneracja';
    rationale: string;
    adaptedExercises: Array<{
      name: string;
      sets: number;
      reps: string;
      weightKg: number;
      restSec: number;
      adjustmentNote: string;
    }>;
  };
}

export async function runAutopilotFullSyncWithGemini(params: {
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
    trainingMacros: DualMacroTarget;
    restMacros: DualMacroTarget;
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
    exercises: Array<{
      name: string;
      sets: number;
      reps: string;
      weightKg: number;
      restSec: number;
    }>;
  } | null;
}): Promise<AutopilotFullSyncGeminiResult> {
  const ai = getClient();
  const { profile, scienceBaseline, dayType, nutritionToday, latestSleep, recentWorkoutsSummary, activeWorkoutDay } =
    params;

  const sleepReadinessPct = latestSleep ? Math.round(latestSleep.recoveryScore * 10) : null;
  const exercisesText =
    activeWorkoutDay && activeWorkoutDay.exercises.length > 0
      ? activeWorkoutDay.exercises
          .map(
            (ex, idx) =>
              `${idx + 1}. ${ex.name} — ${ex.sets} serie × ${ex.reps}, ciężar: ${ex.weightKg} kg, przerwa: ${ex.restSec}s`
          )
          .join('\n')
      : 'Brak aktywnego planu treningowego na dziś.';

  const prompt = [
    'Jesteś silnikiem PULSEFORGE Autopilot AI. Przeanalizuj najnowsze dane użytkownika i zweryfikuj/zoptymalizuj:',
    '1) Dwa profile makro (Dzień Treningowy i Dzień Nietreningowy) oparte o wzór Mifflin-St Jeor, realną średnią kroków z 7 dni, trend wagi oraz normy ISSN (białko 1.8–2.2 g/kg, tłuszcze ~0.8–1.0 g/kg, reszta z węglowodanów — wyższe węgle w Dzień Treningowy).',
    '2) Decyzję o dzisiejszej intensywności i objętości treningu na bazie snu, kalorii i obciążenia z ostatnich 7 dni.',
    '',
    'DANE UŻYTKOWNIKA I BAZA NAUKOWA (Mifflin-St Jeor + ISSN):',
    `- Płeć: ${profile.gender === 'kobieta' ? 'Kobieta' : 'Mężczyzna'}, Wiek: ${profile.age} lat, Wzrost: ${profile.heightCm} cm, Waga: ${profile.weightKg} kg`,
    `- Poziom aktywności: ${ACTIVITY_PROMPT_LABELS[profile.activityLevel] || ACTIVITY_PROMPT_LABELS.srednia}`,
    `- Cel główny: ${GOAL_PROMPT_LABELS[profile.primaryGoal] || GOAL_PROMPT_LABELS.utrzymanie}`,
    `- Wyliczone BMR (Mifflin-St Jeor): ${scienceBaseline.bmrKcal} kcal | TDEE skorygowane o kroki: ${scienceBaseline.tdeeKcal} kcal`,
    `- Średnia kroków (7 dni): ${scienceBaseline.avgSteps7d} | Trend wagi: ${scienceBaseline.weightTrendKg > 0 ? '+' : ''}${scienceBaseline.weightTrendKg} kg | Korekta celu: ${scienceBaseline.goalDeltaKcal > 0 ? '+' : ''}${scienceBaseline.goalDeltaKcal} kcal`,
    `- Baza naukowa Dzień Treningowy: ${scienceBaseline.trainingMacros.calories} kcal (B ${scienceBaseline.trainingMacros.protein}g, W ${scienceBaseline.trainingMacros.carbs}g, T ${scienceBaseline.trainingMacros.fat}g)`,
    `- Baza naukowa Dzień Nietreningowy: ${scienceBaseline.restMacros.calories} kcal (B ${scienceBaseline.restMacros.protein}g, W ${scienceBaseline.restMacros.carbs}g, T ${scienceBaseline.restMacros.fat}g)`,
    '',
    'STAN NA DZIŚ:',
    `- Tryb dnia: ${dayType === 'training' ? 'Dzień Treningowy' : 'Dzień Nietreningowy'}`,
    `- Dzisiejsze jedzenie: ${nutritionToday.eatenKcal}/${nutritionToday.goalKcal} kcal (B ${nutritionToday.eatenProtein}/${nutritionToday.goalProtein}g, W ${nutritionToday.eatenCarbs}/${nutritionToday.goalCarbs}g, T ${nutritionToday.eatenFat}/${nutritionToday.goalFat}g)`,
    latestSleep
      ? `- Ostatni sen: ${latestSleep.durationHours} h, gotowość ${sleepReadinessPct}% (${latestSleep.recoveryScore}/10), samopoczucie: ${latestSleep.feeling || 'brak opisu'}`
      : '- Ostatni sen: brak wpisu (przyjmij standardową gotowość)',
    `- Treningi w ostatnich 7 dniach: ${recentWorkoutsSummary.sessionsLast7d}${recentWorkoutsSummary.latestSessionDateKey ? ` (ostatni: ${recentWorkoutsSummary.latestSessionDateKey})` : ''}`,
    activeWorkoutDay ? `- Dzisiejszy plan treningowy (${activeWorkoutDay.name}):\n${exercisesText}` : '- Dzisiejszy plan: dzień nietreningowy / brak sesji.',
    '',
    'ZASADY ODPOWIEDZI (WYŁĄCZNIE PO POLSKU, CZYSTY JSON):',
    '- Trzymaj trainingMacros i restMacros blisko bazy naukowej (±150 kcal maks.), zachowując spójność 4*B + 4*W + 9*T ≈ calories, wyższe kalorie i węglowodany w Dzień Treningowy oraz białko 1.8–2.2 g/kg.',
    '- notePl: 1–2 konkretne zdania po polsku (maks. 230 znaków) zaczynające się od "Autopilot:" wyjaśniające przeliczenie na podstawie wagi, kroków, snu i celu.',
    '- workoutDecision.shouldAdjust: ustaw true jeśli to Dzień Treningowy z planem ćwiczeń ORAZ gotowość snu < 65% lub dzisiejsza podaż kalorii jest niska / użytkownik ma wysokie zmęczenie (>=5 treningów w 7 dni). Jeśli gotowość jest dobra, ustaw false i zwróć pustą tablicę adaptedExercises.',
    '- Jeśli shouldAdjust = true, dostosuj każde ćwiczenie z listy (np. -1 seria i -5 do -10% ciężaru zaokrąglone do 2.5 kg lub dłuższa przerwa) z krótką polską notatką adjustmentNote.',
  ].join('\n');

  const macroSchema = {
    type: Type.OBJECT,
    properties: {
      calories: { type: Type.INTEGER },
      protein: { type: Type.INTEGER },
      carbs: { type: Type.INTEGER },
      fat: { type: Type.INTEGER },
    },
    required: ['calories', 'protein', 'carbs', 'fat'],
  };

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'Jesteś elitarnym systemem PULSEFORGE Autopilot AI łączącym dietetykę sportową (Mifflin-St Jeor, ISSN) z periodyzacją treningu siłowego. Zawsze zwracasz wyłącznie poprawny JSON i wyłącznie po polsku.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            trainingMacros: macroSchema,
            restMacros: macroSchema,
            notePl: {
              type: Type.STRING,
              description: 'Krótkie polskie wyjaśnienie zmian Autopilota (1-2 zdania, maks. 230 znaków).',
            },
            workoutDecision: {
              type: Type.OBJECT,
              properties: {
                shouldAdjust: { type: Type.BOOLEAN },
                intensityLevel: {
                  type: Type.STRING,
                  enum: ['niska', 'umiarkowana', 'wysoka', 'regeneracja'],
                },
                rationale: { type: Type.STRING },
                adaptedExercises: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      sets: { type: Type.INTEGER },
                      reps: { type: Type.STRING },
                      weightKg: { type: Type.NUMBER },
                      restSec: { type: Type.INTEGER },
                      adjustmentNote: { type: Type.STRING },
                    },
                    required: ['name', 'sets', 'reps', 'weightKg', 'restSec', 'adjustmentNote'],
                  },
                },
              },
              required: ['shouldAdjust', 'intensityLevel', 'rationale', 'adaptedExercises'],
            },
          },
          required: ['trainingMacros', 'restMacros', 'notePl', 'workoutDecision'],
        },
      },
    })
  );

  const parsed =
    extractSafeGeminiJson<Partial<AutopilotFullSyncGeminiResult>>(response.text ?? '') ?? {};

  // Clamp macros within ±200 kcal of verified science baseline so AI never hallucinates unsafe targets
  const clampAroundBaseline = (candidate: Partial<DualMacroTarget> | undefined, base: DualMacroTarget): DualMacroTarget => {
    const sanitized = sanitizeCalculatedMacroTarget(candidate, base);
    const minCal = Math.max(1200, base.calories - 200);
    const maxCal = Math.min(6000, base.calories + 200);
    const calories = Math.max(minCal, Math.min(maxCal, sanitized.calories));
    const minProt = Math.max(60, Math.round(profile.weightKg * 1.6));
    const maxProt = Math.min(350, Math.round(profile.weightKg * 2.5));
    const protein = Math.max(minProt, Math.min(maxProt, sanitized.protein));
    const minFat = Math.max(35, Math.round(profile.weightKg * 0.65));
    const maxFat = Math.min(200, Math.round(profile.weightKg * 1.25));
    const fat = Math.max(minFat, Math.min(maxFat, sanitized.fat));
    const carbs = Math.max(40, Math.min(900, Math.round((calories - protein * 4 - fat * 9) / 4)));
    return { calories, protein, carbs, fat };
  };

  const trainingMacros = clampAroundBaseline(parsed.trainingMacros, scienceBaseline.trainingMacros);
  let restMacros = clampAroundBaseline(parsed.restMacros, scienceBaseline.restMacros);

  if (restMacros.calories > trainingMacros.calories) {
    const adjustedCal = Math.max(1200, trainingMacros.calories - 250);
    restMacros = {
      calories: adjustedCal,
      protein: trainingMacros.protein,
      fat: restMacros.fat,
      carbs: Math.max(40, Math.round((adjustedCal - trainingMacros.protein * 4 - restMacros.fat * 9) / 4)),
    };
  }

  const validLevels = new Set(['niska', 'umiarkowana', 'wysoka', 'regeneracja']);
  const rawDecision = parsed.workoutDecision;
  const rawLevel = String(rawDecision?.intensityLevel || '');
  const intensityLevel: 'niska' | 'umiarkowana' | 'wysoka' | 'regeneracja' = validLevels.has(rawLevel)
    ? (rawLevel as 'niska' | 'umiarkowana' | 'wysoka' | 'regeneracja')
    : sleepReadinessPct !== null && sleepReadinessPct < 55
      ? 'niska'
      : sleepReadinessPct !== null && sleepReadinessPct < 65
        ? 'umiarkowana'
        : 'wysoka';

  const canAdjustWorkout = dayType === 'training' && Boolean(activeWorkoutDay && activeWorkoutDay.exercises.length > 0);
  const shouldAdjust = canAdjustWorkout && Boolean(rawDecision?.shouldAdjust);

  const adaptedExercises = shouldAdjust
    ? (Array.isArray(rawDecision?.adaptedExercises) ? rawDecision.adaptedExercises : [])
        .slice(0, 20)
        .map((item, idx) => {
          const orig = activeWorkoutDay?.exercises[idx];
          return {
            name: String(item?.name || orig?.name || `Ćwiczenie ${idx + 1}`)
              .trim()
              .slice(0, 120),
            sets: Math.max(1, Math.min(12, Math.round(Number(item?.sets) || orig?.sets || 3))),
            reps: String(item?.reps || orig?.reps || '8-10')
              .trim()
              .slice(0, 30),
            weightKg: Math.max(
              0,
              Math.min(500, Math.round((Number(item?.weightKg ?? orig?.weightKg ?? 0) || 0) * 10) / 10)
            ),
            restSec: Math.max(30, Math.min(360, Math.round(Number(item?.restSec) || orig?.restSec || 120))),
            adjustmentNote: String(
              item?.adjustmentNote || 'Korekta Autopilota AI pod dzisiejszą gotowość.'
            )
              .trim()
              .slice(0, 180),
          };
        })
    : [];

  const notePl = String(
    parsed.notePl ||
      `Autopilot: zsynchronizowano makro (Mifflin-St Jeor + ${scienceBaseline.avgSteps7d.toLocaleString('pl-PL')} kroków/d + ISSN) oraz dzisiejszą gotowość treningową.`
  )
    .trim()
    .slice(0, 240);

  const rationale = String(
    rawDecision?.rationale ||
      (shouldAdjust
        ? 'Obniżona gotowość regeneracyjna lub energia — Autopilot AI przygotował lżejszą objętość na dziś.'
        : 'Parametry snu i odżywiania są stabilne — możesz wykonać pełny zaplanowany trening.')
  )
    .trim()
    .slice(0, 240);

  return {
    trainingMacros,
    restMacros,
    notePl,
    workoutDecision: {
      shouldAdjust: shouldAdjust && adaptedExercises.length > 0,
      intensityLevel,
      rationale,
      adaptedExercises,
    },
  };
}

export type WorkoutPlanGoalInput = 'redukcja' | 'masa' | 'sila' | 'utrzymanie' | 'kondycja';
export type WorkoutPlanEquipmentInput = 'silownia' | 'hantle_dom' | 'kalistenika' | 'silownia_domowa';

export interface GeneratedWorkoutPlanResult {
  name: string;
  notes: string;
  days: Array<{
    name: string;
    focus: string;
    exercises: Array<{
      name: string;
      muscleGroup: UnifiedMuscleGroup;
      cue: string;
      sets: number;
      reps: string;
      weightKg: number;
      restSec: number;
    }>;
  }>;
}

const GOAL_LABELS_PL: Record<WorkoutPlanGoalInput, string> = {
  redukcja: 'Redukcja tkanki tłuszczowej (utrzymanie mięśni i spalanie)',
  masa: 'Budowa masy mięśniowej (hipertrofia)',
  sila: 'Budowa siły maksymalnej i progresja ciężarów',
  utrzymanie: 'Utrzymanie sylwetki, zdrowia i ogólnej sprawności',
  kondycja: 'Kondycja, wydolność, kardio i mocny brzuch',
};

const EQUIPMENT_LABELS_PL: Record<WorkoutPlanEquipmentInput, string> = {
  silownia: 'Pełna siłownia komercyjna (sztangi, hantle, wyciągi, maszyny, drążek)',
  hantle_dom: 'Hantle regulowane i ławka/mata w domu (BEZ maszyn i wyciągów)',
  kalistenika: 'Wyłącznie masa własnego ciała / kalistenika (opcjonalnie drążek, BEZ ciężarów i maszyn)',
  silownia_domowa: 'Siłownia domowa (sztanga, hantle, ławka, drążek, stojaki)',
};

export async function generateWorkoutPlanWithGemini(params: {
  goal: WorkoutPlanGoalInput;
  daysPerWeek: number;
  equipment: WorkoutPlanEquipmentInput;
  focusNotes?: string;
}): Promise<GeneratedWorkoutPlanResult> {
  const ai = getClient();
  const safeDays = Math.max(2, Math.min(6, Math.round(Number(params.daysPerWeek) || 3)));
  const goalLabel = GOAL_LABELS_PL[params.goal] || GOAL_LABELS_PL.masa;
  const equipmentLabel = EQUIPMENT_LABELS_PL[params.equipment] || EQUIPMENT_LABELS_PL.silownia;
  const focusNote = String(params.focusNotes || '').trim().slice(0, 260);

  const prompt = [
    'Ułóż kompletny, praktyczny i anatomicznie spójny plan treningowy w języku POLSKIM.',
    `Cel użytkownika: ${goalLabel}.`,
    `Liczba dni treningowych w tygodniu: ${safeDays} (wygeneruj dokładnie ${safeDays} dni treningowych).`,
    `Dostępny sprzęt: ${equipmentLabel}.`,
    focusNote ? `Dodatkowe preferencje / priorytety użytkownika: ${focusNote}.` : '',
    '',
    'Zasady obowiązkowe:',
    '1. Wygeneruj DOKŁADNIE ' + safeDays + ' dni, po 5–7 konkretnych ćwiczeń w każdym dniu (dopasowanych ściśle do dostępnego sprzętu — nie proponuj maszyn, jeśli użytkownik ma tylko hantle lub kalistenikę!).',
    '2. Wszystkie nazwy planu, dni, ćwiczeń, priorytetów (focus), notatek i krótkich wskazówek technicznych (cue) MUSZĄ być po polsku.',
    '3. Dla każdego ćwiczenia podaj realistyczne: sets (2–5), reps (np. "6-8", "8-12", "12-15", "45-60s", "20 min"), weightKg (0 dla masy ciała/kardio lub rozsądny ciężar startowy w kg), restSec (45–180), oraz jedno krótkie zdanie cue (wskazówka techniczna po polsku).',
    '4. Dla KAŻDEGO ćwiczenia przypisz bezbłędną partię główną muscleGroup z listy dozwolonych wartości.',
    STRICT_ANATOMICAL_GEMINI_RULES,
  ]
    .filter(Boolean)
    .join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'Jesteś doświadczonym polskim trenerem przygotowania motorycznego i kulturystyki w aplikacji PULSEFORGE. Układasz spersonalizowane, anatomicznie poprawne plany treningowe wyłącznie po polsku i zwracasz czysty JSON zgodny ze schematem.',
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: {
              type: Type.STRING,
              description: 'Krótka, czytelna polska nazwa planu (np. "Góra / Dół · Masa 4 dni", maks. 80 znaków).',
            },
            notes: {
              type: Type.STRING,
              description: 'Krótka wskazówka o rotacji, progresji i regeneracji po polsku (maks. 280 znaków).',
            },
            days: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: {
                    type: Type.STRING,
                    description: 'Nazwa dnia treningowego po polsku (np. "Dzień 1: Góra A").',
                  },
                  focus: {
                    type: Type.STRING,
                    description: 'Krótki opis priorytetu dnia po polsku.',
                  },
                  exercises: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING, description: 'Konkretna nazwa ćwiczenia po polsku.' },
                        muscleGroup: {
                          type: Type.STRING,
                          enum: UNIFIED_MUSCLE_GROUP_ORDER,
                          description: 'Główna partia mięśniowa (klatka, plecy, barki, biceps, triceps, kaptury, przedramie, brzuch, nogi, kardio).',
                        },
                        cue: { type: Type.STRING, description: 'Jedna krótka wskazówka techniczna po polsku.' },
                        sets: { type: Type.NUMBER, description: 'Liczba serii (1–12).' },
                        reps: { type: Type.STRING, description: 'Zakres powtórzeń lub czasu (np. "8-12", "45s").' },
                        weightKg: { type: Type.NUMBER, description: 'Sugerowany ciężar startowy w kg (0 dla masy ciała/kardio).' },
                        restSec: { type: Type.NUMBER, description: 'Przerwa między seriami w sekundach (30–240).' },
                      },
                      required: ['name', 'muscleGroup', 'cue', 'sets', 'reps', 'weightKg', 'restSec'],
                    },
                  },
                },
                required: ['name', 'focus', 'exercises'],
              },
            },
          },
          required: ['name', 'notes', 'days'],
        },
      },
    })
  );

  const parsed = safeParseGeminiJson<Partial<GeneratedWorkoutPlanResult>>(
    response.text ?? '',
    'Nie udało się wygenerować planu treningowego przez AI. Spróbuj ponownie.'
  );

  const rawDays = Array.isArray(parsed.days) ? parsed.days : [];
  const days = rawDays
    .slice(0, 14)
    .map((day, dIdx) => {
      const exercises = (Array.isArray(day?.exercises) ? day.exercises : [])
        .slice(0, 20)
        .map((ex, eIdx) => {
          const exName = String(ex?.name || `Ćwiczenie ${eIdx + 1}`).trim().slice(0, 100);
          return {
            name: exName,
            muscleGroup: resolveImportedExerciseMuscleGroup(exName, ex?.muscleGroup),
            cue: String(ex?.cue || 'Zachowaj pełną kontrolę ruchu i stabilną postawę.')
              .trim()
              .slice(0, 200),
            sets: Math.max(1, Math.min(12, Math.round(Number(ex?.sets) || 3))),
            reps: String(ex?.reps || '8-12').trim().slice(0, 30) || '8-12',
            weightKg: Math.max(0, Math.min(500, Math.round((Number(ex?.weightKg) || 0) * 2) / 2)),
            restSec: Math.max(30, Math.min(300, Math.round(Number(ex?.restSec) || 90))),
          };
        })
        .filter((ex) => ex.name.length > 0);

      return {
        name: String(day?.name || `Dzień ${dIdx + 1}`).trim().slice(0, 80) || `Dzień ${dIdx + 1}`,
        focus: String(day?.focus || 'Trening siłowy').trim().slice(0, 120) || 'Trening siłowy',
        exercises,
      };
    })
    .filter((d) => d.exercises.length > 0);

  if (days.length === 0) {
    throw new Error('AI nie zwróciło poprawnych dni treningowych. Spróbuj ponownie.');
  }

  return {
    name: String(parsed.name || `Plan AI (${safeDays} dni)`).trim().slice(0, 100),
    notes: String(
      parsed.notes ||
        'Zadbaj o 5–10 min rozgrzewki przed sesją i stopniowo zwiększaj powtórzenia lub ciężar.'
    )
      .trim()
      .slice(0, 600),
    days,
  };
}










