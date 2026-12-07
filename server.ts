import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  adaptWorkoutWithGemini,
  analyzeExercisePlateauWithGemini,
  analyzeMealWithGemini,
  analyzeSleepWithGemini,
  calculateMacrosWithGemini,
  chatWithCoachGemini,
  composeFridgeMealWithGemini,
  generateQuickRecipeWithGemini,
  generateWeeklyReportWithGemini,
  generateWorkoutPlanWithGemini,
  parseWorkoutPlanWithGemini,
  runAutopilotFullSyncWithGemini,
  scanNutritionLabelWithGemini,
  suggestExerciseAlternativesWithGemini,
  suggestExerciseWeightWithGemini,
} from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rawPort = Number(process.env.PORT);
const PORT = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 3000;
const DIST_INDEX_PATH = path.resolve(__dirname, 'dist', 'index.html');
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  (process.env.NODE_ENV !== 'development' && fs.existsSync(DIST_INDEX_PATH));

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));

  // Gracefully return Polish JSON errors for malformed or oversized JSON request bodies
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && typeof err === 'object') {
      const httpErr = err as { type?: string; status?: number };
      if (httpErr.type === 'entity.too.large' || httpErr.status === 413) {
        return res.status(413).json({
          error: 'Przesłane dane lub zdjęcie są zbyt duże (maksymalnie 12 MB). Zmniejsz plik i spróbuj ponownie.',
        });
      }
      if (httpErr.type === 'entity.parse.failed' || httpErr.status === 400) {
        return res.status(400).json({
          error: 'Nieprawidłowy format danych przesłanych do serwera.',
        });
      }
    }
    return next(err);
  });

  // Basic security headers for API responses
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Helper to format Gemini upstream errors gracefully without leaking internal secrets or raw English SDK messages
  function handleAiError(res: express.Response, error: unknown) {
    const message = error instanceof Error ? error.message : 'Nieoczekiwany błąd usługi AI.';
    console.error('[AI Route Error]', message);

    if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID') || message.includes('403')) {
      return res.status(502).json({
        error: 'Błąd autoryzacji klucza Gemini API. Sprawdź konfigurację klucza w panelu Ustawienia > Sekrety.',
      });
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      return res.status(429).json({
        error: 'Przekroczono chwilowy limit zapytań Gemini API. Spróbuj ponownie za chwilę.',
      });
    }
    if (message.includes('Brak skonfigurowanego klucza')) {
      return res.status(503).json({
        error: 'Usługa Gemini AI nie ma skonfigurowanego klucza API na serwerze.',
      });
    }
    if (
      /fetch failed|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|DEADLINE_EXCEEDED|AbortError|network|socket/i.test(
        message
      )
    ) {
      return res.status(504).json({
        error: 'Przerwano połączenie z usługą AI. Sprawdź sieć i spróbuj ponownie za chwilę.',
      });
    }
    if (/503|500|UNAVAILABLE|INTERNAL|overloaded|Service Unavailable/i.test(message)) {
      return res.status(503).json({
        error: 'Usługa Gemini AI jest chwilowo przeciążona. Spróbuj ponownie za moment.',
      });
    }
    if (/SyntaxError|Unexpected token|Unexpected end of JSON|JSON\.parse|INVALID_ARGUMENT|safety|blocked/i.test(message)) {
      return res.status(502).json({
        error: 'Odpowiedź modelu AI była niepełna lub niepoprawna. Spróbuj ponownie.',
      });
    }
    const looksLikePolishDomainMessage =
      message.length > 0 &&
      message.length <= 240 &&
      !message.startsWith('{') &&
      !/\b(TypeError|ReferenceError|RangeError|SyntaxError|Error:|stack|ECONN|HTTP \d|Cannot read|undefined|null|fetch failed|Invalid argument|RESOURCE_EXHAUSTED|PERMISSION_DENIED)\b/i.test(
        message
      ) &&
      /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(message);

    return res.status(looksLikePolishDomainMessage ? 400 : 500).json({
      error: looksLikePolishDomainMessage
        ? message
        : 'Nie udało się przetworzyć żądania AI. Spróbuj ponownie za chwilę.',
    });
  }

  app.post('/api/ai/analyze-meal', async (req, res) => {
    try {
      const { description, imageBase64, imageMimeType, mealType } = req.body ?? {};
      if (description !== undefined && typeof description !== 'string') {
        return res.status(400).json({ error: 'Nieprawidłowy opis posiłku.' });
      }
      if (imageBase64 !== undefined && typeof imageBase64 !== 'string') {
        return res.status(400).json({ error: 'Nieprawidłowe dane obrazu.' });
      }
      const result = await analyzeMealWithGemini({
        description,
        imageBase64,
        imageMimeType: typeof imageMimeType === 'string' ? imageMimeType : undefined,
        mealType: typeof mealType === 'string' ? mealType : undefined,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/scan-nutrition-label', async (req, res) => {
    try {
      const { imageBase64, imageMimeType } = req.body ?? {};
      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        return res.status(400).json({ error: 'Wybierz lub zrób zdjęcie etykiety z tabelą makro.' });
      }
      const result = await scanNutritionLabelWithGemini({
        imageBase64,
        imageMimeType: typeof imageMimeType === 'string' ? imageMimeType : undefined,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/fridge-recipe', async (req, res) => {
    try {
      const { availableIngredients, remainingMacros, mealType } = req.body ?? {};
      if (!Array.isArray(availableIngredients)) {
        return res.status(400).json({ error: 'Podaj od 2 do 5 składników, które masz w lodówce.' });
      }
      const cleanIngredients = availableIngredients
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().slice(0, 60))
        .filter((item) => item.length > 0)
        .slice(0, 5);

      if (cleanIngredients.length < 2) {
        return res.status(400).json({ error: 'Wpisz co najmniej 2 składniki (maksymalnie 5).' });
      }

      const rem = (remainingMacros && typeof remainingMacros === 'object'
        ? remainingMacros
        : {}) as Record<string, unknown>;

      const result = await composeFridgeMealWithGemini({
        availableIngredients: cleanIngredients,
        remainingMacros: {
          kcal: Number(rem.kcal) || 500,
          protein: Number(rem.protein) || 30,
          carbs: Number(rem.carbs) || 50,
          fat: Number(rem.fat) || 15,
        },
        mealType: typeof mealType === 'string' ? mealType.slice(0, 30) : undefined,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/adapt-workout', async (req, res) => {
    try {
      const { dayName, dayFocus, exercises, nutritionToday, latestSleep, stepsToday } = req.body ?? {};
      if (typeof dayName !== 'string' || !dayName.trim()) {
        return res.status(400).json({ error: 'Wybierz dzień treningowy do dopasowania.' });
      }
      if (!Array.isArray(exercises) || exercises.length === 0) {
        return res.status(400).json({ error: 'Wybrany dzień treningowy nie zawiera ćwiczeń.' });
      }
      const sanitizedExercises = exercises.slice(0, 30).map((ex: Record<string, unknown>) => ({
        name: String(ex?.name || 'Ćwiczenie').slice(0, 100),
        sets: Math.max(1, Math.min(20, Number(ex?.sets) || 3)),
        reps: String(ex?.reps || '8-10').slice(0, 30),
        weightKg: Math.max(0, Math.min(500, Number(ex?.weightKg) || 0)),
        restSec: Math.max(15, Math.min(600, Number(ex?.restSec) || 90)),
      }));

      const n = (nutritionToday && typeof nutritionToday === 'object' ? nutritionToday : {}) as Record<string, unknown>;
      const s = stepsToday && typeof stepsToday === 'object' ? (stepsToday as Record<string, unknown>) : null;
      const result = await adaptWorkoutWithGemini({
        dayName: dayName.trim().slice(0, 100),
        dayFocus: typeof dayFocus === 'string' ? dayFocus.trim().slice(0, 100) : undefined,
        exercises: sanitizedExercises,
        nutritionToday: {
          eatenKcal: Math.max(0, Number(n.eatenKcal) || 0),
          goalKcal: Math.max(800, Number(n.goalKcal) || 2400),
          eatenProtein: Math.max(0, Number(n.eatenProtein) || 0),
          goalProtein: Math.max(20, Number(n.goalProtein) || 160),
          eatenCarbs: Math.max(0, Number(n.eatenCarbs) || 0),
          goalCarbs: Math.max(0, Number(n.goalCarbs) || 260),
          eatenFat: Math.max(0, Number(n.eatenFat) || 0),
          goalFat: Math.max(10, Number(n.goalFat) || 75),
        },
        latestSleep:
          latestSleep && typeof latestSleep === 'object'
            ? {
                durationHours: Math.max(0, Math.min(24, Number(latestSleep.durationHours) || 7)),
                recoveryScore: Math.max(1, Math.min(10, Number(latestSleep.recoveryScore) || 7)),
                feeling: String(latestSleep.feeling || '').slice(0, 400),
                trainingRecommendation: String(latestSleep.trainingRecommendation || '').slice(0, 800),
              }
            : null,
        stepsToday: s
          ? {
              steps: Math.max(0, Math.min(150000, Math.round(Number(s.steps) || 0))),
              goalSteps: Math.max(1000, Math.min(50000, Math.round(Number(s.goalSteps) || 10000))),
              burnedKcal: Math.max(0, Math.min(10000, Math.round(Number(s.burnedKcal) || 0))),
            }
          : null,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/suggest-weight', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const exerciseName = String(body.exerciseName || '').trim().slice(0, 100);
      if (!exerciseName) {
        return res.status(400).json({ error: 'Podaj nazwę ćwiczenia.' });
      }
      const n = (body.nutritionToday && typeof body.nutritionToday === 'object'
        ? body.nutritionToday
        : {}) as Record<string, unknown>;
      const last = body.lastResult && typeof body.lastResult === 'object'
        ? (body.lastResult as Record<string, unknown>)
        : null;
      const pr = body.prResult && typeof body.prResult === 'object'
        ? (body.prResult as Record<string, unknown>)
        : null;
      const sl = body.latestSleep && typeof body.latestSleep === 'object'
        ? (body.latestSleep as Record<string, unknown>)
        : null;

      const result = await suggestExerciseWeightWithGemini({
        exerciseName,
        targetSets: Math.max(1, Math.min(20, Number(body.targetSets) || 3)),
        targetReps: String(body.targetReps || '8-12').slice(0, 30),
        plannedWeightKg: Math.max(0, Math.min(600, Number(body.plannedWeightKg) || 0)),
        lastResult: last
          ? {
              weightKg: Math.max(0, Math.min(600, Number(last.weightKg) || 0)),
              reps: Math.max(1, Math.min(500, Math.round(Number(last.reps) || 1))),
              dateKey: String(last.dateKey || '').slice(0, 10),
            }
          : null,
        prResult: pr
          ? {
              weightKg: Math.max(0, Math.min(600, Number(pr.weightKg) || 0)),
              reps: Math.max(1, Math.min(500, Math.round(Number(pr.reps) || 1))),
              dateKey: String(pr.dateKey || '').slice(0, 10),
            }
          : null,
        nutritionToday: {
          eatenKcal: Math.max(0, Number(n.eatenKcal) || 0),
          goalKcal: Math.max(800, Number(n.goalKcal) || 2400),
          eatenProtein: Math.max(0, Number(n.eatenProtein) || 0),
          goalProtein: Math.max(20, Number(n.goalProtein) || 160),
          eatenCarbs: Math.max(0, Number(n.eatenCarbs) || 0),
          goalCarbs: Math.max(0, Number(n.goalCarbs) || 260),
        },
        latestSleep: sl
          ? {
              durationHours: Math.max(0, Math.min(24, Number(sl.durationHours) || 7)),
              recoveryScore: Math.max(1, Math.min(10, Number(sl.recoveryScore) || 7)),
              feeling: String(sl.feeling || '').slice(0, 400),
            }
          : null,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/analyze-sleep', async (req, res) => {
    try {
      const { bedTime, wakeTime, durationHours, feeling, imageBase64, imageMimeType } = req.body ?? {};
      const result = await analyzeSleepWithGemini({
        bedTime: typeof bedTime === 'string' ? bedTime.slice(0, 10) : undefined,
        wakeTime: typeof wakeTime === 'string' ? wakeTime.slice(0, 10) : undefined,
        durationHours: typeof durationHours === 'number' ? durationHours : undefined,
        feeling: typeof feeling === 'string' ? feeling : undefined,
        imageBase64: typeof imageBase64 === 'string' ? imageBase64 : undefined,
        imageMimeType: typeof imageMimeType === 'string' ? imageMimeType : undefined,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/parse-workout-plan', async (req, res) => {
    try {
      const { rawText, imageBase64, imageMimeType } = req.body ?? {};
      const cleanText = typeof rawText === 'string' ? rawText.trim() : '';
      const cleanImg = typeof imageBase64 === 'string' ? imageBase64.trim() : '';
      if (!cleanText && !cleanImg) {
        return res
          .status(400)
          .json({ error: 'Wklej treść planu treningowego lub dodaj zrzut ekranu z planem.' });
      }
      const result = await parseWorkoutPlanWithGemini({
        rawText: cleanText || undefined,
        imageBase64: cleanImg || undefined,
        imageMimeType: typeof imageMimeType === 'string' ? imageMimeType : undefined,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/calculate-macros', async (req, res) => {
    try {
      const { gender, age, heightCm, weightKg, activityLevel, primaryGoal, dailyStepsGoal } = req.body ?? {};

      const safeGender = gender === 'kobieta' ? 'kobieta' : 'mezczyzna';
      const safeAge = Math.max(14, Math.min(100, Math.round(Number(age) || 0)));
      const safeHeight = Math.max(120, Math.min(240, Math.round(Number(heightCm) || 0)));
      const safeWeight = Math.max(35, Math.min(250, Math.round((Number(weightKg) || 0) * 10) / 10));

      if (!Number.isFinite(Number(age)) || Number(age) < 14 || Number(age) > 100) {
        return res.status(400).json({ error: 'Podaj prawidłowy wiek (14–100 lat).' });
      }
      if (!Number.isFinite(Number(heightCm)) || Number(heightCm) < 120 || Number(heightCm) > 240) {
        return res.status(400).json({ error: 'Podaj prawidłowy wzrost (120–240 cm).' });
      }
      if (!Number.isFinite(Number(weightKg)) || Number(weightKg) < 35 || Number(weightKg) > 250) {
        return res.status(400).json({ error: 'Podaj prawidłową wagę (35–250 kg).' });
      }

      const validActivities = new Set(['niska', 'srednia', 'wysoka', 'bardzo_wysoka']);
      const safeActivity = validActivities.has(String(activityLevel))
        ? (String(activityLevel) as 'niska' | 'srednia' | 'wysoka' | 'bardzo_wysoka')
        : 'srednia';

      const validGoals = new Set(['redukcja', 'utrzymanie', 'masa']);
      const safeGoal = validGoals.has(String(primaryGoal))
        ? (String(primaryGoal) as 'redukcja' | 'utrzymanie' | 'masa')
        : 'utrzymanie';

      const safeStepsGoal = Math.max(1000, Math.min(50000, Math.round(Number(dailyStepsGoal) || 10000)));

      const result = await calculateMacrosWithGemini({
        gender: safeGender,
        age: safeAge,
        heightCm: safeHeight,
        weightKg: safeWeight,
        activityLevel: safeActivity,
        primaryGoal: safeGoal,
        dailyStepsGoal: safeStepsGoal,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/chat', async (req, res) => {
    try {
      const { message, history, contextSummary } = req.body ?? {};
      if (typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ error: 'Wpisz wiadomość, aby porozmawiać z Trenerem AI.' });
      }
      const sanitizedHistory = Array.isArray(history)
        ? history
            .filter(
              (item): item is { role: 'user' | 'assistant'; content: string } =>
                Boolean(item) &&
                typeof item === 'object' &&
                (item.role === 'user' || item.role === 'assistant') &&
                typeof item.content === 'string' &&
                item.content.trim().length > 0
            )
            .slice(-14)
            .map((item) => ({
              role: item.role,
              content: item.content.trim().slice(0, 3000),
            }))
        : [];

      const safeContextSummary = typeof contextSummary === 'string' ? contextSummary.slice(0, 12000) : '';

      const result = await chatWithCoachGemini({
        message: message.trim().slice(0, 2500),
        history: sanitizedHistory,
        contextSummary: safeContextSummary,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/exercise-alternatives', async (req, res) => {
    try {
      const { exerciseName, muscleGroupLabel, currentCue, excludeNames } = req.body ?? {};
      if (typeof exerciseName !== 'string' || !exerciseName.trim()) {
        return res.status(400).json({ error: 'Podaj nazwę ćwiczenia, aby dobrać zamienniki.' });
      }
      const safeGroupLabel =
        typeof muscleGroupLabel === 'string' && muscleGroupLabel.trim()
          ? muscleGroupLabel.trim().slice(0, 60)
          : 'Ta sama partia mięśniowa';
      const safeCue = typeof currentCue === 'string' ? currentCue.trim().slice(0, 220) : '';
      const safeExcluded = Array.isArray(excludeNames)
        ? excludeNames
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim().slice(0, 100))
            .slice(0, 14)
        : [];

      const result = await suggestExerciseAlternativesWithGemini({
        exerciseName: exerciseName.trim().slice(0, 100),
        muscleGroupLabel: safeGroupLabel,
        currentCue: safeCue,
        excludeNames: safeExcluded,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/weekly-report', async (req, res) => {
    try {
      const body = req.body ?? {};
      const validGoals = new Set(['redukcja', 'utrzymanie', 'masa']);
      const primaryGoal = validGoals.has(String(body.primaryGoal))
        ? (String(body.primaryGoal) as 'redukcja' | 'utrzymanie' | 'masa')
        : 'utrzymanie';

      const toNullableNum = (v: unknown, min: number, max: number): number | null => {
        if (v === null || v === undefined || v === '') return null;
        const n = Number(v);
        if (!Number.isFinite(n)) return null;
        return Math.max(min, Math.min(max, Math.round(n * 10) / 10));
      };

      const result = await generateWeeklyReportWithGemini({
        windowStartDate: String(body.windowStartDate || '').slice(0, 10),
        windowEndDate: String(body.windowEndDate || '').slice(0, 10),
        loggedFoodDays: Math.max(0, Math.min(7, Math.round(Number(body.loggedFoodDays) || 0))),
        avgCalories: Math.max(0, Math.min(10000, Math.round(Number(body.avgCalories) || 0))),
        avgProtein: Math.max(0, Math.min(600, Math.round((Number(body.avgProtein) || 0) * 10) / 10)),
        calorieGoal: Math.max(800, Math.min(10000, Math.round(Number(body.calorieGoal) || 2500))),
        proteinGoal: Math.max(30, Math.min(500, Math.round(Number(body.proteinGoal) || 175))),
        primaryGoal,
        completedWorkouts: Math.max(0, Math.min(14, Math.round(Number(body.completedWorkouts) || 0))),
        avgSteps: Math.max(0, Math.min(100000, Math.round(Number(body.avgSteps) || 0))),
        stepsGoal: Math.max(1000, Math.min(50000, Math.round(Number(body.stepsGoal) || 10000))),
        stepGoalHitDays: Math.max(0, Math.min(7, Math.round(Number(body.stepGoalHitDays) || 0))),
        sleepLoggedDays: Math.max(0, Math.min(7, Math.round(Number(body.sleepLoggedDays) || 0))),
        avgSleepHours: toNullableNum(body.avgSleepHours, 0, 24),
        avgRecoveryScore: toNullableNum(body.avgRecoveryScore, 1, 10),
        current7DayWeightAvg: toNullableNum(body.current7DayWeightAvg, 30, 300),
        previous7DayWeightAvg: toNullableNum(body.previous7DayWeightAvg, 30, 300),
        weightDeltaKg: toNullableNum(body.weightDeltaKg, -30, 30),
        latestWeightKg: toNullableNum(body.latestWeightKg, 30, 300),
        currentStreak: Math.max(0, Math.min(365, Math.round(Number(body.currentStreak) || 0))),
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/plateau-audit', async (req, res) => {
    try {
      const body = req.body ?? {};
      const exerciseName = typeof body.exerciseName === 'string' ? body.exerciseName.trim().slice(0, 100) : '';
      if (!exerciseName) {
        return res.status(400).json({ error: 'Podaj nazwę ćwiczenia do analizy zastoju.' });
      }
      const muscleGroupLabel =
        typeof body.muscleGroupLabel === 'string' && body.muscleGroupLabel.trim()
          ? body.muscleGroupLabel.trim().slice(0, 60)
          : 'Górna część ciała';
      const plannedSets = Math.max(1, Math.min(20, Math.round(Number(body.plannedSets) || 3)));
      const plannedReps =
        typeof body.plannedReps === 'string' && body.plannedReps.trim()
          ? body.plannedReps.trim().slice(0, 24)
          : '8-10';
      const plannedWeightKg = Math.max(0, Math.min(600, Math.round((Number(body.plannedWeightKg) || 0) * 10) / 10));
      const stagnantSessionsCount = Math.max(3, Math.min(30, Math.round(Number(body.stagnantSessionsCount) || 3)));

      const recentSessions = Array.isArray(body.recentSessions)
        ? body.recentSessions
            .filter(
              (s: unknown): s is { dateKey: string; weightKg: number; reps: number } =>
                Boolean(s) && typeof s === 'object'
            )
            .slice(-6)
            .map((s: { dateKey?: unknown; weightKg?: unknown; reps?: unknown }) => ({
              dateKey: String(s.dateKey || '').slice(0, 10),
              weightKg: Math.max(0, Math.min(600, Math.round((Number(s.weightKg) || 0) * 10) / 10)),
              reps: Math.max(1, Math.min(200, Math.round(Number(s.reps) || 1))),
            }))
        : [];

      const backupExercises = Array.isArray(body.backupExercises)
        ? body.backupExercises
            .filter((b: unknown): b is string => typeof b === 'string' && b.trim().length > 0)
            .map((b: string) => b.trim().slice(0, 100))
            .slice(0, 4)
        : [];

      const rawSleep = body.avgSleepReadinessPct;
      const avgSleepReadinessPct =
        rawSleep !== null && rawSleep !== undefined && Number.isFinite(Number(rawSleep))
          ? Math.max(0, Math.min(100, Math.round(Number(rawSleep))))
          : null;

      const result = await analyzeExercisePlateauWithGemini({
        exerciseName,
        muscleGroupLabel,
        plannedSets,
        plannedReps,
        plannedWeightKg,
        stagnantSessionsCount,
        recentSessions,
        backupExercises,
        avgSleepReadinessPct,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/quick-recipe', async (req, res) => {
    try {
      const body = req.body ?? {};
      const validMethods = new Set(['air_fryer', 'patelnia', 'na_zimno', 'piekarnik']);
      const method = (
        validMethods.has(String(body.method)) ? String(body.method) : 'air_fryer'
      ) as 'air_fryer' | 'patelnia' | 'na_zimno' | 'piekarnik';

      const rawMax = Number(body.maxMinutes);
      const maxMinutes: 10 | 15 | 30 = rawMax === 10 || rawMax === 15 || rawMax === 30 ? rawMax : 15;

      const rem = body.remainingMacros && typeof body.remainingMacros === 'object' ? body.remainingMacros : {};
      const remainingMacros = {
        kcal: Math.max(0, Math.min(6000, Math.round(Number(rem.kcal) || 550))),
        protein: Math.max(0, Math.min(400, Math.round(Number(rem.protein) || 40))),
        carbs: Math.max(0, Math.min(800, Math.round(Number(rem.carbs) || 55))),
        fat: Math.max(0, Math.min(300, Math.round(Number(rem.fat) || 18))),
      };

      const mealType =
        typeof body.mealType === 'string' && body.mealType.trim()
          ? body.mealType.trim().slice(0, 40)
          : undefined;

      const result = await generateQuickRecipeWithGemini({
        method,
        maxMinutes,
        remainingMacros,
        mealType,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/autopilot-sync', async (req, res) => {
    try {
      const body = req.body ?? {};
      const prof = body.profile && typeof body.profile === 'object' ? body.profile : {};
      const base = body.scienceBaseline && typeof body.scienceBaseline === 'object' ? body.scienceBaseline : {};
      const nutr = body.nutritionToday && typeof body.nutritionToday === 'object' ? body.nutritionToday : {};
      const recent =
        body.recentWorkoutsSummary && typeof body.recentWorkoutsSummary === 'object'
          ? body.recentWorkoutsSummary
          : {};

      const validActivities = new Set(['niska', 'srednia', 'wysoka', 'bardzo_wysoka']);
      const validGoals = new Set(['redukcja', 'utrzymanie', 'masa']);

      const sanitizeMacroObj = (
        raw: unknown,
        fallback: { calories: number; protein: number; carbs: number; fat: number }
      ) => {
        const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        return {
          calories: Math.max(800, Math.min(10000, Math.round(Number(obj.calories) || fallback.calories))),
          protein: Math.max(20, Math.min(600, Math.round(Number(obj.protein) || fallback.protein))),
          carbs: Math.max(0, Math.min(1200, Math.round(Number(obj.carbs) || fallback.carbs))),
          fat: Math.max(10, Math.min(400, Math.round(Number(obj.fat) || fallback.fat))),
        };
      };

      const safeProfile = {
        gender: prof.gender === 'kobieta' ? ('kobieta' as const) : ('mezczyzna' as const),
        age: Math.max(14, Math.min(100, Math.round(Number(prof.age) || 28))),
        heightCm: Math.max(120, Math.min(240, Math.round(Number(prof.heightCm) || 180))),
        weightKg: Math.max(35, Math.min(250, Math.round((Number(prof.weightKg) || 80) * 10) / 10)),
        activityLevel: (validActivities.has(String(prof.activityLevel))
          ? String(prof.activityLevel)
          : 'srednia') as 'niska' | 'srednia' | 'wysoka' | 'bardzo_wysoka',
        primaryGoal: (validGoals.has(String(prof.primaryGoal))
          ? String(prof.primaryGoal)
          : 'utrzymanie') as 'redukcja' | 'utrzymanie' | 'masa',
      };

      const fallbackTraining = { calories: 2600, protein: 170, carbs: 310, fat: 72 };
      const fallbackRest = { calories: 2250, protein: 170, carbs: 215, fat: 76 };

      const safeBaseline = {
        bmrKcal: Math.max(800, Math.min(4500, Math.round(Number(base.bmrKcal) || 1800))),
        tdeeKcal: Math.max(1000, Math.min(7000, Math.round(Number(base.tdeeKcal) || 2600))),
        avgSteps7d: Math.max(0, Math.min(100000, Math.round(Number(base.avgSteps7d) || 8000))),
        weightTrendKg: Math.max(-30, Math.min(30, Math.round((Number(base.weightTrendKg) || 0) * 100) / 100)),
        goalDeltaKcal: Math.max(-1000, Math.min(1000, Math.round(Number(base.goalDeltaKcal) || 0))),
        trainingMacros: sanitizeMacroObj(base.trainingMacros, fallbackTraining),
        restMacros: sanitizeMacroObj(base.restMacros, fallbackRest),
      };

      const dayType: 'training' | 'rest' = body.dayType === 'rest' ? 'rest' : 'training';

      const safeNutritionToday = {
        eatenKcal: Math.max(0, Math.min(15000, Math.round(Number(nutr.eatenKcal) || 0))),
        goalKcal: Math.max(800, Math.min(10000, Math.round(Number(nutr.goalKcal) || safeBaseline.trainingMacros.calories))),
        eatenProtein: Math.max(0, Math.min(800, Math.round(Number(nutr.eatenProtein) || 0))),
        goalProtein: Math.max(20, Math.min(600, Math.round(Number(nutr.goalProtein) || safeBaseline.trainingMacros.protein))),
        eatenCarbs: Math.max(0, Math.min(1500, Math.round(Number(nutr.eatenCarbs) || 0))),
        goalCarbs: Math.max(0, Math.min(1200, Math.round(Number(nutr.goalCarbs) || safeBaseline.trainingMacros.carbs))),
        eatenFat: Math.max(0, Math.min(600, Math.round(Number(nutr.eatenFat) || 0))),
        goalFat: Math.max(10, Math.min(400, Math.round(Number(nutr.goalFat) || safeBaseline.trainingMacros.fat))),
      };

      const rawSleep = body.latestSleep && typeof body.latestSleep === 'object' ? body.latestSleep : null;
      const safeLatestSleep = rawSleep
        ? {
            durationHours: Math.max(0, Math.min(24, Math.round((Number(rawSleep.durationHours) || 7) * 10) / 10)),
            recoveryScore: Math.max(1, Math.min(10, Math.round(Number(rawSleep.recoveryScore) || 7))),
            feeling: String(rawSleep.feeling || '').trim().slice(0, 180),
            trainingRecommendation: String(rawSleep.trainingRecommendation || '').trim().slice(0, 220),
          }
        : null;

      const rawWorkout =
        body.activeWorkoutDay && typeof body.activeWorkoutDay === 'object' ? body.activeWorkoutDay : null;
      const safeWorkoutDay =
        rawWorkout && Array.isArray(rawWorkout.exercises) && rawWorkout.exercises.length > 0
          ? {
              name: String(rawWorkout.name || 'Trening').trim().slice(0, 80),
              focus: typeof rawWorkout.focus === 'string' ? rawWorkout.focus.trim().slice(0, 120) : undefined,
              exercises: rawWorkout.exercises.slice(0, 20).map((ex: Record<string, unknown>, idx: number) => ({
                name: String(ex?.name || `Ćwiczenie ${idx + 1}`).trim().slice(0, 120),
                sets: Math.max(1, Math.min(12, Math.round(Number(ex?.sets) || 3))),
                reps: String(ex?.reps || '8-10').trim().slice(0, 30),
                weightKg: Math.max(0, Math.min(500, Math.round((Number(ex?.weightKg) || 0) * 10) / 10)),
                restSec: Math.max(30, Math.min(360, Math.round(Number(ex?.restSec) || 120))),
              })),
            }
          : null;

      const result = await runAutopilotFullSyncWithGemini({
        profile: safeProfile,
        scienceBaseline: safeBaseline,
        dayType,
        nutritionToday: safeNutritionToday,
        latestSleep: safeLatestSleep,
        recentWorkoutsSummary: {
          sessionsLast7d: Math.max(0, Math.min(21, Math.round(Number(recent.sessionsLast7d) || 0))),
          latestSessionDateKey:
            typeof recent.latestSessionDateKey === 'string' && recent.latestSessionDateKey.trim()
              ? recent.latestSessionDateKey.trim().slice(0, 10)
              : null,
        },
        activeWorkoutDay: safeWorkoutDay,
      });

      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  app.post('/api/ai/generate-workout-plan', async (req, res) => {
    try {
      const body = req.body ?? {};
      const validGoals = new Set(['redukcja', 'masa', 'sila', 'utrzymanie', 'kondycja']);
      const validEquipment = new Set(['silownia', 'hantle_dom', 'kalistenika', 'silownia_domowa']);

      const goal = (validGoals.has(String(body.goal)) ? String(body.goal) : 'masa') as
        | 'redukcja'
        | 'masa'
        | 'sila'
        | 'utrzymanie'
        | 'kondycja';
      const daysPerWeek = Math.max(2, Math.min(6, Math.round(Number(body.daysPerWeek) || 3)));
      const equipment = (
        validEquipment.has(String(body.equipment)) ? String(body.equipment) : 'silownia'
      ) as 'silownia' | 'hantle_dom' | 'kalistenika' | 'silownia_domowa';
      const focusNotes =
        typeof body.focusNotes === 'string' && body.focusNotes.trim()
          ? body.focusNotes.trim().slice(0, 260)
          : undefined;

      const result = await generateWorkoutPlanWithGemini({
        goal,
        daysPerWeek,
        equipment,
        focusNotes,
      });
      return res.json(result);
    } catch (error) {
      return handleAiError(res, error);
    }
  });

  // Return JSON 404 for unknown API endpoints instead of SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Nie znaleziono żądanego punktu końcowego API.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(DIST_INDEX_PATH)) {
        res.status(503).send('Aplikacja nie została jeszcze zbudowana. Uruchom npm run build.');
        return;
      }
      res.sendFile(DIST_INDEX_PATH);
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PULSEFORGE server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
