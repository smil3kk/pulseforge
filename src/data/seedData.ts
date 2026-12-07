import type {
  DailyDayType,
  DailyHydration,
  ExerciseStat,
  MealEntry,
  SleepLog,
  UserProfile,
  WeightLog,
  WorkoutAdaptation,
  WorkoutPlan,
} from '../types/app';
import {
  createDefaultDailyDayType,
  DEFAULT_REST_MACROS,
  DEFAULT_TRAINING_MACROS,
} from '../utils/dayType';
import { normalizeExerciseKey } from '../utils/exerciseStats';
import { createDefaultDailyHydration } from '../utils/hydration';
import { getTodayDateKey } from '../utils/nutrition';

export function createDefaultProfile(userId: string, displayName: string, email: string): UserProfile {
  const cleanName = String(displayName || '').trim().slice(0, 80) || 'Sportowiec';
  const rawEmail = String(email || '').trim().slice(0, 160);
  const cleanEmail = rawEmail.length >= 3 ? rawEmail : 'uzytkownik@formaai.pl';
  return {
    userId,
    displayName: cleanName,
    email: cleanEmail,
    dailyCaloriesGoal: DEFAULT_TRAINING_MACROS.calories,
    proteinGoal: DEFAULT_TRAINING_MACROS.protein,
    carbsGoal: DEFAULT_TRAINING_MACROS.carbs,
    fatGoal: DEFAULT_TRAINING_MACROS.fat,
    trainingMacros: { ...DEFAULT_TRAINING_MACROS },
    restMacros: { ...DEFAULT_REST_MACROS },
    sleepHoursGoal: 8,
    activePlanId: '',
    activeDayIndex: 0,
    nextWorkoutIndex: 0,
    restDayCalorieAdjustment: DEFAULT_REST_MACROS.calories - DEFAULT_TRAINING_MACROS.calories,
    gender: 'mezczyzna',
    age: 28,
    heightCm: 180,
    weightKg: 80,
    activityLevel: 'wysoka',
    primaryGoal: 'utrzymanie',
    dailyStepsGoal: 10000,
    includeStepsInCalorieBudget: false,
    neonTheme: 'pulseforge',
    autopilotEnabled: false,
  };
}

export function createFbwBaseExercises(prefix: string): WorkoutPlan['days'][number]['exercises'] {
  return [
    {
      id: `${prefix}_klatka_1`,
      name: 'Wyciskanie sztangi na ławce płaskiej',
      muscleGroup: 'klatka',
      cue: 'Ściągnij łopatki w dół i do siebie, prowadź łokcie pod kątem ok. 45°.',
      sets: 4,
      reps: '6-8',
      weightKg: 80,
      restSec: 150,
    },
    {
      id: `${prefix}_klatka_2`,
      name: 'Wyciskanie hantli na skosie dodatnim',
      muscleGroup: 'klatka',
      cue: 'Ustaw ławkę na 30°, opuszczaj hantle z pełnym rozciągnięciem góry klatki.',
      sets: 3,
      reps: '8-10',
      weightKg: 28,
      restSec: 120,
    },
    {
      id: `${prefix}_plecy_1`,
      name: 'Podciąganie na drążku nachwytem',
      muscleGroup: 'plecy',
      cue: 'Zainicjuj ruch ściągnięciem łopatek w dół, ciągnij klatkę do drążka.',
      sets: 4,
      reps: '6-8',
      weightKg: 0,
      restSec: 150,
    },
    {
      id: `${prefix}_plecy_2`,
      name: 'Wiosłowanie sztangą w opadzie tułowia',
      muscleGroup: 'plecy',
      cue: 'Neutralny kręgosłup ~45°, prowadź sztangę do dolnej części brzucha.',
      sets: 3,
      reps: '8-10',
      weightKg: 72.5,
      restSec: 120,
    },
    {
      id: `${prefix}_barki_1`,
      name: 'Wyciskanie hantli siedząc',
      muscleGroup: 'barki',
      cue: 'Łokcie lekko przed linią barków, bez przeprostu w odcinku lędźwiowym.',
      sets: 3,
      reps: '8-10',
      weightKg: 22,
      restSec: 120,
    },
    {
      id: `${prefix}_barki_2`,
      name: 'Wznosy hantli bokiem',
      muscleGroup: 'barki',
      cue: 'Prowadź ruch łokciem w płaszczyźnie łopatki bez bujania tułowiem.',
      sets: 3,
      reps: '12-15',
      weightKg: 10,
      restSec: 60,
    },
    {
      id: `${prefix}_biceps_1`,
      name: 'Uginanie ramion ze sztangą łamaną',
      muscleGroup: 'biceps',
      cue: 'Łokcie stabilnie przy tułowiu, 2 sekundy kontrolowanego opuszczania.',
      sets: 3,
      reps: '10-12',
      weightKg: 32.5,
      restSec: 75,
    },
    {
      id: `${prefix}_triceps_1`,
      name: 'Prostowanie ramion z liną na wyciągu górnym',
      muscleGroup: 'triceps',
      cue: 'Przyklej łokcie do boków, w dole rozciągnij końce liny na zewnątrz.',
      sets: 3,
      reps: '10-12',
      weightKg: 27.5,
      restSec: 75,
    },
  ];
}

export function createStarterWorkoutPlan(userId: string): WorkoutPlan {
  return {
    id: 'default',
    userId,
    name: 'FBW Góra · Rotacja A / B / C',
    notes: 'Szkielet FBW góra ciała (bez nóg) + rotacja dziennych bloków priorytetowych: Kaptury, Przedramię i Priorytet C.',
    days: [
      {
        id: 'day_fbw_a',
        name: 'Dzień A: FBW + Kaptury',
        focus: 'Szkielet FBW Góra + blok na kaptury',
        exercises: [
          ...createFbwBaseExercises('a'),
          {
            id: 'a_kaptury_1',
            name: 'Szrugsy ze sztangą z przodu',
            muscleGroup: 'kaptury',
            cue: 'Unieś barki pionowo w górę bez krążenia nimi, 1–2s pauza na szczycie.',
            sets: 4,
            reps: '10-12',
            weightKg: 90,
            restSec: 75,
          },
          {
            id: 'a_kaptury_2',
            name: 'Szrugsy z hantlami z pauzą u góry',
            muscleGroup: 'kaptury',
            cue: 'Pochyl tułów minimalnie w przód, ciągnij barki w stronę uszu i kontroluj dół.',
            sets: 3,
            reps: '12-15',
            weightKg: 30,
            restSec: 60,
          },
        ],
      },
      {
        id: 'day_fbw_b',
        name: 'Dzień B: FBW + Przedramię',
        focus: 'Szkielet FBW Góra + blok na przedramię i chwyt',
        exercises: [
          ...createFbwBaseExercises('b'),
          {
            id: 'b_przedramie_1',
            name: 'Uginanie nadgarstków ze sztangą podchwytem',
            muscleGroup: 'przedramie',
            cue: 'Oprzyj przedramiona na ławce, dynamicznie zwiń nadgarstki w pełnym zakresie.',
            sets: 3,
            reps: '15-20',
            weightKg: 25,
            restSec: 60,
          },
          {
            id: 'b_przedramie_2',
            name: 'Uginanie młotkowe z hantlami (młotki)',
            muscleGroup: 'biceps',
            cue: 'Chwyt neutralny (kciuki w górę), mocne dopięcie bicepsa i mięśnia ramienno-promieniowego.',
            sets: 3,
            reps: '10-12',
            weightKg: 16,
            restSec: 60,
          },
          {
            id: 'b_przedramie_3',
            name: 'Zwis aktywny na drążku na czas',
            muscleGroup: 'przedramie',
            cue: 'Mocny chwyt pełnym kciukiem, aktywne łopatki, utrzymaj stałe napięcie.',
            sets: 3,
            reps: '45-60s',
            weightKg: 0,
            restSec: 60,
          },
        ],
      },
      {
        id: 'day_fbw_c',
        name: 'Dzień C: FBW + Priorytet C',
        focus: 'Szkielet FBW Góra + dodatkowa objętość ramiona, plecy i brzuch',
        exercises: [
          ...createFbwBaseExercises('c'),
          {
            id: 'c_barki_1',
            name: 'Face pull na wyciągu górnym',
            muscleGroup: 'barki',
            cue: 'Ciągnij linę w stronę czoła z rotacją zewnętrzną — tył barku i górne plecy.',
            sets: 3,
            reps: '15-20',
            weightKg: 22.5,
            restSec: 60,
          },
          {
            id: 'c_triceps_2',
            name: 'Wyciskanie francuskie sztangą łamaną',
            muscleGroup: 'triceps',
            cue: 'Prowadź sztangę za linię czoła dla pełnego napięcia długiej głowy tricepsa.',
            sets: 3,
            reps: '10-12',
            weightKg: 27.5,
            restSec: 75,
          },
          {
            id: 'c_brzuch_1',
            name: 'Allachy (spięcia brzucha z liną wyciągu)',
            muscleGroup: 'brzuch',
            cue: 'Zablokuj biodra, zaokrąglaj klatkę w dół z mocnym wydechem w szczycie.',
            sets: 3,
            reps: '12-15',
            weightKg: 30,
            restSec: 60,
          },
        ],
      },
    ],
  };
}

export function createDemoSeedData() {
  const userId = 'demo-user-formaai';
  const today = getTodayDateKey();
  const yesterday = shiftDateKey(today, -1);

  const profile = createDefaultProfile(userId, 'Szymon', 'demo@formaai.pl');
  const plan = createStarterWorkoutPlan(userId);

  const meals: MealEntry[] = [
    {
      id: 'demo_meal_1',
      userId,
      dateKey: today,
      mealType: 'sniadanie',
      title: 'Jajecznica na maśle z pieczywem żytnim',
      rawInput: '3 jajka, 2 kromki chleba żytniego, masło 10g, szczypiorek',
      source: 'text',
      ingredients: [
        { id: 'i1', name: 'Jajka kurze (3 szt.)', grams: 180, calories: 257, protein: 22.7, carbs: 1.3, fat: 17.8 },
        { id: 'i2', name: 'Chleb żytni na zakwasie (2 kromki)', grams: 76, calories: 175, protein: 5.2, carbs: 35.8, fat: 1.1 },
        { id: 'i3', name: 'Masło ekstra 82%', grams: 10, calories: 74, protein: 0.1, carbs: 0.1, fat: 8.2 },
      ],
      totalCalories: 506,
      totalProtein: 28,
      totalCarbs: 37.2,
      totalFat: 27.1,
      aiNotes: 'Solidne źródło pełnowartościowego białka i zdrowych tłuszczów na start dnia.',
      createdAtMs: Date.now() - 1000 * 60 * 240,
    },
    {
      id: 'demo_meal_2',
      userId,
      dateKey: today,
      mealType: 'obiad',
      title: 'Kurczak z ryżem basmati i brokułami',
      rawInput: 'Pierś z kurczaka 200g, ryż basmati 90g suchy, brokuły 180g, oliwa 10g',
      source: 'photo',
      ingredients: [
        { id: 'i4', name: 'Pierś z kurczaka grillowana', grams: 200, calories: 330, protein: 62, carbs: 0, fat: 7.2 },
        { id: 'i5', name: 'Ryż basmati (przed ugotowaniem)', grams: 90, calories: 318, protein: 7.4, carbs: 70.2, fat: 0.6 },
        { id: 'i6', name: 'Brokuły gotowane na parze', grams: 180, calories: 61, protein: 5.1, carbs: 11.9, fat: 0.7 },
        { id: 'i7', name: 'Oliwa z oliwek extra virgin', grams: 10, calories: 88, protein: 0, carbs: 0, fat: 10 },
      ],
      totalCalories: 797,
      totalProtein: 74.5,
      totalCarbs: 82.1,
      totalFat: 18.5,
      aiNotes: 'Bardzo dobry posiłek przedtreningowy: wysoka porcja białka i łatwo przyswajalne węglowodany.',
      createdAtMs: Date.now() - 1000 * 60 * 90,
    },
    {
      id: 'demo_meal_yest_1',
      userId,
      dateKey: yesterday,
      mealType: 'sniadanie',
      title: 'Owsianka białkowa z bananem i skyrem',
      rawInput: 'Płatki owsiane 60g, skyr naturalny 150g, banan 120g',
      source: 'text',
      ingredients: [
        { id: 'y1', name: 'Płatki owsiane', grams: 60, calories: 227, protein: 7.9, carbs: 37.4, fat: 4.2 },
        { id: 'y2', name: 'Skyr naturalny', grams: 150, calories: 96, protein: 18, carbs: 6, fat: 0 },
        { id: 'y3', name: 'Banan', grams: 120, calories: 107, protein: 1.3, carbs: 27.4, fat: 0.4 },
      ],
      totalCalories: 430,
      totalProtein: 27.2,
      totalCarbs: 70.8,
      totalFat: 4.6,
      aiNotes: 'Wczorajsze śniadanie — stabilna energia na start dnia.',
      createdAtMs: Date.now() - 1000 * 60 * 60 * 28,
    },
    {
      id: 'demo_meal_yest_2',
      userId,
      dateKey: yesterday,
      mealType: 'kolacja',
      title: 'Twaróg półtłusty z rzodkiewką i pieczywem',
      rawInput: 'Twaróg chudy 200g, chleb żytni 70g, oliwa 5g',
      source: 'manual',
      ingredients: [
        { id: 'y4', name: 'Twaróg chudy', grams: 200, calories: 198, protein: 39.6, carbs: 7, fat: 1 },
        { id: 'y5', name: 'Chleb żytni (2 kromki)', grams: 70, calories: 161, protein: 4.8, carbs: 33, fat: 1 },
        { id: 'y6', name: 'Oliwa z oliwek', grams: 5, calories: 44, protein: 0, carbs: 0, fat: 5 },
      ],
      totalCalories: 403,
      totalProtein: 44.4,
      totalCarbs: 40,
      totalFat: 7,
      aiNotes: 'Wczorajsza kolacja — wolnowchłanialna kazeina na noc.',
      createdAtMs: Date.now() - 1000 * 60 * 60 * 16,
    },
    ...createHistoricalDemoMeals(userId, today),
  ];

  const sleepLogs: SleepLog[] = [
    {
      id: 'demo_sleep_1',
      userId,
      dateKey: today,
      bedTime: '23:25',
      wakeTime: '06:40',
      durationHours: 7.3,
      feeling: 'Dobre samopoczucie po pobudce, lekkie zmęczenie barków po poprzedniej sesji.',
      source: 'text',
      recoveryScore: 8,
      aiSummary: 'Stabilny sen 7.3 h zapewnia wysoką gotowość układu nerwowego. Czas snu jest bliski Twojemu celowi 8 h.',
      trainingRecommendation: 'Gotowość 8/10: możesz wykonać pełny trening FBW z planowanym ciężarem; zachowaj pełne 150s przerwy w seriach głównych.',
      createdAtMs: Date.now() - 1000 * 60 * 300,
    },
    ...createHistoricalDemoSleepLogs(userId, today),
  ];

  const adaptations: Record<string, WorkoutAdaptation> = {};
  const dailySteps: Record<string, number> = {
    [today]: 6450,
    ...createHistoricalDemoSteps(today),
  };
  const dailyHydration: Record<string, DailyHydration> = {
    [today]: {
      ...createDefaultDailyHydration(userId, today),
      waterMl: 1000,
    },
  };
  const dailyDayTypes: Record<string, DailyDayType> = {
    [today]: createDefaultDailyDayType(userId, today),
    ...createHistoricalDemoDayTypes(userId, today),
  };
  const customExercises: import('../types/app').ExerciseLibraryItem[] = [];
  const customQuickProducts: import('../types/app').QuickMacroProduct[] = [];
  const favoriteMeals: import('../types/app').FavoriteMeal[] = [];
  const chatMessages: import('../types/app').ChatMessage[] = [];
  const exerciseStats = createInitialDemoExerciseStats(userId, today);
  const weightLogs = createInitialDemoWeightLogs(userId, today);
  const exerciseNotes: Record<string, string> = {
    [normalizeExerciseKey('Wyciskanie sztangi na ławce płaskiej')]:
      'Chwyt na szerokość znaczników, stopy mocno wbite w podłogę, łopatki ściągnięte.',
    [normalizeExerciseKey('Wyciskanie hantli na skosie dodatnim')]:
      'Ławka na 3. ząbek (30°), kontroluj 2s w dół bez odbijania.',
    [normalizeExerciseKey('Wyciskanie hantli siedząc')]:
      'Oparcie prawie pionowo (ząbek 5), łokcie lekko z przodu.',
  };

  const dailyCalorieAdjustments: Record<string, import('../types/app').DailyCalorieAdjustment> = {};

  return {
    profile,
    plan,
    meals,
    sleepLogs,
    adaptations,
    dailySteps,
    dailyHydration,
    dailyDayTypes,
    dailyCalorieAdjustments,
    customExercises,
    customQuickProducts,
    favoriteMeals,
    chatMessages,
    exerciseStats,
    weightLogs,
    exerciseNotes,
  };
}

export function createInitialDemoWeightLogs(userId: string, todayKey: string): WeightLog[] {
  const samples: Array<{ offsetDays: number; weightKg: number }> = [
    { offsetDays: -27, weightKg: 81.1 },
    { offsetDays: -24, weightKg: 80.9 },
    { offsetDays: -21, weightKg: 80.8 },
    { offsetDays: -18, weightKg: 80.6 },
    { offsetDays: -15, weightKg: 80.5 },
    { offsetDays: -13, weightKg: 80.4 },
    { offsetDays: -11, weightKg: 80.3 },
    { offsetDays: -9, weightKg: 80.2 },
    { offsetDays: -7, weightKg: 80.3 },
    { offsetDays: -6, weightKg: 80.0 },
    { offsetDays: -4, weightKg: 79.9 },
    { offsetDays: -2, weightKg: 79.8 },
    { offsetDays: -1, weightKg: 79.9 },
  ];

  return samples
    .map((item) => {
      const dateKey = shiftDateKey(todayKey, item.offsetDays);
      return {
        id: dateKey,
        userId,
        dateKey,
        weightKg: item.weightKg,
      };
    })
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
}

export function createInitialDemoExerciseStats(
  userId: string,
  todayKey: string
): Record<string, ExerciseStat> {
  const prevDate = shiftDateKey(todayKey, -3);
  const olderPrDate = shiftDateKey(todayKey, -10);
  const baseMs = Date.now() - 1000 * 60 * 60 * 72;

  const entries: Array<{
    name: string;
    lastWeightKg: number;
    lastReps: number;
    prWeightKg: number;
    prReps: number;
  }> = [
    {
      name: 'Wyciskanie sztangi na ławce płaskiej',
      lastWeightKg: 80,
      lastReps: 8,
      prWeightKg: 82.5,
      prReps: 6,
    },
    {
      name: 'Wyciskanie hantli na skosie dodatnim',
      lastWeightKg: 28,
      lastReps: 9,
      prWeightKg: 30,
      prReps: 8,
    },
    {
      name: 'Podciąganie na drążku nachwytem',
      lastWeightKg: 0,
      lastReps: 8,
      prWeightKg: 5,
      prReps: 7,
    },
    {
      name: 'Wiosłowanie sztangą w opadzie tułowia',
      lastWeightKg: 72.5,
      lastReps: 9,
      prWeightKg: 75,
      prReps: 8,
    },
    {
      name: 'Wyciskanie hantli siedząc',
      lastWeightKg: 22,
      lastReps: 9,
      prWeightKg: 24,
      prReps: 8,
    },
    {
      name: 'Wznosy hantli bokiem',
      lastWeightKg: 10,
      lastReps: 14,
      prWeightKg: 12,
      prReps: 12,
    },
    {
      name: 'Uginanie ramion ze sztangą łamaną',
      lastWeightKg: 32.5,
      lastReps: 11,
      prWeightKg: 35,
      prReps: 10,
    },
    {
      name: 'Prostowanie ramion z liną na wyciągu górnym',
      lastWeightKg: 27.5,
      lastReps: 12,
      prWeightKg: 30,
      prReps: 10,
    },
    {
      name: 'Szrugsy ze sztangą z przodu',
      lastWeightKg: 90,
      lastReps: 12,
      prWeightKg: 95,
      prReps: 10,
    },
    {
      name: 'Uginanie nadgarstków ze sztangą podchwytem',
      lastWeightKg: 25,
      lastReps: 18,
      prWeightKg: 27.5,
      prReps: 15,
    },
  ];

  const map: Record<string, ExerciseStat> = {};
  const d24 = shiftDateKey(todayKey, -24);
  const d17 = shiftDateKey(todayKey, -17);
  entries.forEach((item, idx) => {
    const exerciseKey = normalizeExerciseKey(item.name);
    const step = item.prWeightKg >= 50 ? 2.5 : item.prWeightKg >= 20 ? 2 : 1;
    const w24 = Math.max(0, Math.round((item.prWeightKg - step * 2) * 10) / 10);
    const w17 = Math.max(0, Math.round((item.prWeightKg - step) * 10) / 10);
    map[exerciseKey] = {
      userId,
      exerciseKey,
      exerciseName: item.name,
      lastWeightKg: item.lastWeightKg,
      lastReps: item.lastReps,
      lastDateKey: prevDate,
      prWeightKg: item.prWeightKg,
      prReps: item.prReps,
      prDateKey: olderPrDate,
      recentSets: [
        {
          dateKey: prevDate,
          weightKg: item.lastWeightKg,
          reps: item.lastReps,
          loggedAtMs: baseMs + idx * 60000,
        },
        {
          dateKey: olderPrDate,
          weightKg: item.prWeightKg,
          reps: item.prReps,
          loggedAtMs: baseMs - 1000 * 60 * 60 * 168 + idx * 60000,
        },
        {
          dateKey: d17,
          weightKg: w17,
          reps: item.prReps,
          loggedAtMs: baseMs - 1000 * 60 * 60 * 336 + idx * 60000,
        },
        {
          dateKey: d24,
          weightKg: w24,
          reps: item.prReps,
          loggedAtMs: baseMs - 1000 * 60 * 60 * 504 + idx * 60000,
        },
      ],
    };
  });
  return map;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const parts = dateKey.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateKey;
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function createHistoricalDemoMeals(userId: string, todayKey: string): MealEntry[] {
  const samples: Array<{ offset: number; kcal: number; protein: number; carbs: number; fat: number }> = [
    { offset: -2, kcal: 2440, protein: 178, carbs: 265, fat: 72 },
    { offset: -3, kcal: 2510, protein: 182, carbs: 274, fat: 75 },
    { offset: -4, kcal: 2290, protein: 170, carbs: 240, fat: 70 },
    { offset: -5, kcal: 2480, protein: 176, carbs: 268, fat: 74 },
    { offset: -6, kcal: 2360, protein: 162, carbs: 255, fat: 71 },
    { offset: -8, kcal: 2470, protein: 175, carbs: 270, fat: 74 },
    { offset: -10, kcal: 2520, protein: 180, carbs: 272, fat: 76 },
    { offset: -12, kcal: 2410, protein: 169, carbs: 258, fat: 72 },
    { offset: -14, kcal: 2320, protein: 166, carbs: 246, fat: 71 },
    { offset: -17, kcal: 2490, protein: 178, carbs: 268, fat: 75 },
    { offset: -20, kcal: 2440, protein: 172, carbs: 262, fat: 73 },
    { offset: -24, kcal: 2530, protein: 181, carbs: 274, fat: 76 },
  ];

  const now = Date.now();
  return samples.map((s, idx) => {
    const dateKey = shiftDateKey(todayKey, s.offset);
    return {
      id: `demo_hist_meal_${Math.abs(s.offset)}`,
      userId,
      dateKey,
      mealType: 'obiad',
      title: 'Podsumowanie dnia (historia)',
      rawInput: 'Zbilansowane posiłki dzienne',
      source: 'manual',
      ingredients: [
        {
          id: `hm_${idx}`,
          name: 'Dzienny jadłospis',
          grams: 1200,
          calories: s.kcal,
          protein: s.protein,
          carbs: s.carbs,
          fat: s.fat,
        },
      ],
      totalCalories: s.kcal,
      totalProtein: s.protein,
      totalCarbs: s.carbs,
      totalFat: s.fat,
      aiNotes: 'Zbilansowany bilans dnia.',
      createdAtMs: now + s.offset * 86400000,
    };
  });
}

function createHistoricalDemoSleepLogs(userId: string, todayKey: string): SleepLog[] {
  const nights: Array<{ offset: number; hours: number; score: number }> = [
    { offset: -1, hours: 7.6, score: 8 },
    { offset: -2, hours: 6.8, score: 7 },
    { offset: -3, hours: 7.9, score: 9 },
    { offset: -4, hours: 6.4, score: 6 },
    { offset: -5, hours: 7.4, score: 8 },
    { offset: -6, hours: 7.1, score: 7 },
  ];
  const now = Date.now();
  return nights.map((n) => {
    const dateKey = shiftDateKey(todayKey, n.offset);
    return {
      id: `demo_hist_sleep_${Math.abs(n.offset)}`,
      userId,
      dateKey,
      bedTime: '23:30',
      wakeTime: '06:50',
      durationHours: n.hours,
      feeling: 'Stabilny sen i regeneracja.',
      source: 'text',
      recoveryScore: n.score,
      aiSummary: `Sen ${n.hours} h, gotowość ${n.score}/10.`,
      trainingRecommendation: 'Utrzymaj planowany trening FBW.',
      createdAtMs: now + n.offset * 86400000,
    };
  });
}

function createHistoricalDemoSteps(todayKey: string): Record<string, number> {
  const stepSamples: Array<{ offset: number; steps: number }> = [
    { offset: -1, steps: 10850 },
    { offset: -2, steps: 11400 },
    { offset: -3, steps: 10200 },
    { offset: -4, steps: 10900 },
    { offset: -5, steps: 9600 },
    { offset: -6, steps: 10450 },
    { offset: -7, steps: 6800 },
    { offset: -8, steps: 11200 },
    { offset: -9, steps: 10150 },
    { offset: -10, steps: 10600 },
    { offset: -11, steps: 8900 },
    { offset: -12, steps: 11500 },
    { offset: -14, steps: 10300 },
    { offset: -15, steps: 7400 },
    { offset: -17, steps: 10950 },
    { offset: -18, steps: 10100 },
    { offset: -20, steps: 11800 },
    { offset: -21, steps: 6100 },
    { offset: -23, steps: 10400 },
    { offset: -24, steps: 10750 },
    { offset: -26, steps: 8200 },
  ];
  const map: Record<string, number> = {};
  for (const s of stepSamples) {
    map[shiftDateKey(todayKey, s.offset)] = s.steps;
  }
  return map;
}

function createHistoricalDemoDayTypes(
  userId: string,
  todayKey: string
): Record<string, DailyDayType> {
  const entries: Array<{ offset: number; dayType: 'training' | 'rest'; completed: boolean; variant: string }> = [
    { offset: -1, dayType: 'training', completed: true, variant: 'Dzień C: FBW + Priorytet C' },
    { offset: -2, dayType: 'rest', completed: false, variant: '' },
    { offset: -3, dayType: 'training', completed: true, variant: 'Dzień B: FBW + Przedramię' },
    { offset: -4, dayType: 'rest', completed: false, variant: '' },
    { offset: -5, dayType: 'training', completed: true, variant: 'Dzień A: FBW + Kaptury' },
    { offset: -6, dayType: 'rest', completed: false, variant: '' },
    { offset: -8, dayType: 'training', completed: true, variant: 'Dzień C: FBW + Priorytet C' },
    { offset: -10, dayType: 'training', completed: true, variant: 'Dzień B: FBW + Przedramię' },
    { offset: -12, dayType: 'training', completed: true, variant: 'Dzień A: FBW + Kaptury' },
    { offset: -14, dayType: 'rest', completed: false, variant: '' },
    { offset: -17, dayType: 'training', completed: true, variant: 'Dzień C: FBW + Priorytet C' },
    { offset: -20, dayType: 'training', completed: true, variant: 'Dzień B: FBW + Przedramię' },
    { offset: -24, dayType: 'training', completed: true, variant: 'Dzień A: FBW + Kaptury' },
  ];
  const map: Record<string, DailyDayType> = {};
  for (const item of entries) {
    const dateKey = shiftDateKey(todayKey, item.offset);
    map[dateKey] = {
      userId,
      dateKey,
      dayType: item.dayType,
      workoutCompleted: item.completed,
      completedVariantName: item.variant,
    };
  }
  return map;
}


