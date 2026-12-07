import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDailySummary, calculateMealTotals, scaleIngredientMacros } from './nutrition';
import { calculateDayVolume, parsePlainTextWorkoutPlan } from './workout';
import { calculateSleepDurationHours, getRecoveryMeta } from './sleep';
import {
  calculateDailyCalorieBalance,
  calculateStepProgress,
  estimateStepsBurnedKcal,
  formatPolishNumber,
} from './steps';

test('scaleIngredientMacros scales calories and macros proportionally when gramatura changes', () => {
  const base = {
    id: 'ing-1',
    name: 'Pierś z kurczaka',
    grams: 100,
    calories: 165,
    protein: 31,
    carbs: 0,
    fat: 3.6,
  };
  const scaled = scaleIngredientMacros(base, 200);
  assert.equal(scaled.grams, 200);
  assert.equal(scaled.calories, 330);
  assert.equal(scaled.protein, 62);
  assert.equal(scaled.fat, 7.2);
});

test('calculateMealTotals and calculateDailySummary compute accurate eaten vs goal stats', () => {
  const ingredients = [
    { id: '1', name: 'Jajka', grams: 180, calories: 270, protein: 22.5, carbs: 1.8, fat: 19 },
    { id: '2', name: 'Chleb żytni', grams: 70, calories: 160, protein: 4.5, carbs: 32, fat: 1.2 },
  ];
  const totals = calculateMealTotals(ingredients);
  assert.equal(totals.totalCalories, 430);
  assert.equal(totals.totalProtein, 27);
  assert.equal(totals.totalCarbs, 33.8);
  assert.equal(totals.totalFat, 20.2);

  const summary = calculateDailySummary(
    [
      {
        id: 'm1',
        userId: 'u1',
        dateKey: '2026-12-03',
        mealType: 'sniadanie',
        title: 'Jajecznica z chlebem',
        rawInput: '3 jajka, 2 kromki chleba',
        source: 'text',
        ingredients,
        ...totals,
        aiNotes: '',
      },
    ],
    { dailyCaloriesGoal: 2500, proteinGoal: 180, carbsGoal: 270, fatGoal: 80 }
  );
  assert.equal(summary.eatenKcal, 430);
  assert.equal(summary.baseGoalKcal, 2500);
  assert.equal(summary.bonusKcal, 0);
  assert.equal(summary.goalKcal, 2500);
  assert.equal(summary.remainingKcal, 2070);
  assert.equal(summary.kcalPct, 17);
  assert.equal(summary.proteinPct, 15);

  const summaryWithBonus = calculateDailySummary(
    [
      {
        id: 'm1',
        userId: 'u1',
        dateKey: '2026-12-03',
        mealType: 'sniadanie',
        title: 'Jajecznica z chlebem',
        rawInput: '3 jajka, 2 kromki chleba',
        source: 'text',
        ingredients,
        ...totals,
        aiNotes: '',
      },
    ],
    { dailyCaloriesGoal: 2500, proteinGoal: 180, carbsGoal: 270, fatGoal: 80 },
    258
  );
  assert.equal(summaryWithBonus.baseGoalKcal, 2500);
  assert.equal(summaryWithBonus.bonusKcal, 258);
  assert.equal(summaryWithBonus.goalKcal, 2758);
  assert.equal(summaryWithBonus.remainingKcal, 2328);
});

test('parsePlainTextWorkoutPlan extracts Polish workout days, sets, reps, weights, and rest', () => {
  const sample = `
Dzień 1: Push
- Wyciskanie sztangi leżąc 4x8 80kg 120s
- Wyciskanie hantli skos 3x10-12 26.5kg 90s

Dzień 2: Pull
- Podciąganie na drążku 4x8 0kg
- Wiosłowanie sztangą 4x10 70kg
  `;
  const days = parsePlainTextWorkoutPlan(sample);
  assert.equal(days.length, 2);
  assert.equal(days[0].name, 'Dzień 1');
  assert.equal(days[0].focus, 'Push');
  assert.equal(days[0].exercises.length, 2);
  assert.equal(days[0].exercises[0].sets, 4);
  assert.equal(days[0].exercises[0].reps, '8');
  assert.equal(days[0].exercises[0].weightKg, 80);
  assert.equal(days[0].exercises[0].restSec, 120);
  assert.equal(days[0].exercises[1].weightKg, 26.5);

  const vol = calculateDayVolume(days[0]);
  assert.equal(vol.totalSets, 7);
  assert.equal(vol.estimatedTonnageKg, 4 * 8 * 80 + 3 * 10 * 26.5);
});

test('calculateSleepDurationHours handles overnight wrap-around and getRecoveryMeta maps tiers', () => {
  assert.equal(calculateSleepDurationHours('23:30', '07:00'), 7.5);
  assert.equal(calculateSleepDurationHours('00:15', '06:45'), 6.5);
  assert.equal(getRecoveryMeta(9).label, 'Wysoka gotowość');
  assert.equal(getRecoveryMeta(6).label, 'Dobra regeneracja');
  assert.equal(getRecoveryMeta(4).label, 'Umiarkowane zmęczenie');
  assert.equal(getRecoveryMeta(2).label, 'Niska regeneracja');
});

test('steps utilities estimate burned kcal, calculate progress, and toggle daily calorie bonus', () => {
  assert.equal(estimateStepsBurnedKcal(6450), 258);
  assert.equal(estimateStepsBurnedKcal(10000), 400);
  assert.equal(estimateStepsBurnedKcal(-500), 0);

  const progress = calculateStepProgress(6450, 10000);
  assert.equal(progress.pct, 65);
  assert.equal(progress.burnedKcal, 258);
  assert.equal(progress.remainingSteps, 3550);

  const previewOnly = calculateDailyCalorieBalance(1303, 2500, 258, false);
  assert.equal(previewOnly.effectiveGoalKcal, 2500);
  assert.equal(previewOnly.remainingKcal, 1197);

  const included = calculateDailyCalorieBalance(1303, 2500, 258, true);
  assert.equal(included.effectiveGoalKcal, 2758);
  assert.equal(included.remainingKcal, 1455);

  assert.equal(formatPolishNumber(6450), '6 450');
  assert.equal(formatPolishNumber(10000), '10 000');
});

test('exercise library filtering, muscle inference, 1-click swap, and FBW A/B/C rotation work cleanly', async () => {
  const { BUILTIN_EXERCISE_LIBRARY } = await import('../data/exerciseLibrary');
  const { createStarterWorkoutPlan } = await import('../data/seedData');
  const { filterExercises, inferMuscleGroupFromName, replaceExerciseInDay } = await import('./exercises');

  // Verify all 9 categories are populated
  const groups = new Set(BUILTIN_EXERCISE_LIBRARY.map((e) => e.muscleGroup));
  for (const required of ['klatka', 'plecy', 'barki', 'biceps', 'triceps', 'kaptury', 'przedramie', 'brzuch', 'nogi']) {
    assert.ok(groups.has(required as never), `Missing muscle group: ${required}`);
  }

  // Search with Polish diacritics insensitivity
  const shrugs = filterExercises(BUILTIN_EXERCISE_LIBRARY, { query: 'szrugsy', muscleGroup: 'kaptury' });
  assert.ok(shrugs.length >= 2);
  assert.equal(inferMuscleGroupFromName('Uginanie nadgarstków ze sztangą'), 'przedramie');
  assert.equal(inferMuscleGroupFromName('Szrugsy z hantlami'), 'kaptury');

  // Starter FBW plan has A (Kaptury), B (Przedramię), C (Priorytet C) and no legs
  const plan = createStarterWorkoutPlan('u1');
  assert.equal(plan.days.length, 3);
  assert.match(plan.days[0].name, /Kaptury/i);
  assert.match(plan.days[1].name, /Przedrami/i);
  assert.match(plan.days[2].name, /Priorytet C/i);
  for (const d of plan.days) {
    assert.ok(d.exercises.every((ex) => ex.muscleGroup !== 'nogi'), 'Base FBW rotation should not include legs');
  }

  // 1-click swap preserves exercise ID and weight while replacing name & muscleGroup
  const targetEx = plan.days[0].exercises[0];
  const altChest = BUILTIN_EXERCISE_LIBRARY.find((e) => e.muscleGroup === 'klatka' && e.name !== targetEx.name)!;
  const swappedDay = replaceExerciseInDay(plan.days[0], targetEx.id, altChest);
  assert.equal(swappedDay.exercises[0].id, targetEx.id);
  assert.equal(swappedDay.exercises[0].name, altChest.name);
  assert.equal(swappedDay.exercises[0].weightKg, targetEx.weightKg);
});

test('AI Coach chat context builder includes full profile, macros, steps, sleep, and FBW variants', async () => {
  const { createDemoSeedData } = await import('../data/seedData');
  const {
    QUICK_CHAT_CHIPS,
    buildCoachChatContext,
    formatCoachContextForPrompt,
    trimChatHistoryForApi,
  } = await import('./chatContext');

  const seed = createDemoSeedData();
  const todayKey = Object.keys(seed.dailySteps)[0];
  const todayMeals = seed.meals.filter((m) => m.dateKey === todayKey);
  const summary = calculateDailySummary(todayMeals, seed.profile, 0);

  const ctx = buildCoachChatContext({
    dateKey: todayKey,
    profile: seed.profile,
    nutritionSummary: summary,
    todayMeals,
    todaySteps: seed.dailySteps[todayKey],
    latestSleep: seed.sleepLogs[0],
    workoutPlan: seed.plan,
    todayAdaptation: null,
  });

  assert.equal(ctx.profile.weightKg, 80);
  assert.equal(ctx.dayType, 'training');
  assert.equal(ctx.nutritionToday.eatenKcal, 1303);
  assert.equal(ctx.nutritionToday.remainingKcal, 1397);
  assert.equal(ctx.stepsToday.steps, 6450);
  assert.equal(ctx.latestSleep?.recoveryScore, 8);
  assert.match(ctx.workoutPlan?.activeDayName || '', /Dzień A: FBW \+ Kaptury/);

  const promptText = formatCoachContextForPrompt(ctx);
  assert.match(promptText, /AKTYWNY TRYB DNIA: Dzień Treningowy/);
  assert.match(promptText, /1303 \/ 2700 kcal/);
  assert.match(promptText, /6450 \/ 10000 kroków/);
  assert.match(promptText, /8\/10/);
  assert.match(promptText, /Dzień B: FBW \+ Przedramię/);
  assert.match(promptText, /Szrugsy ze sztangą/);

  assert.ok(QUICK_CHAT_CHIPS.length >= 4);
  const trimmed = trimChatHistoryForApi(
    Array.from({ length: 20 }, (_, i) => ({
      role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: `Wiadomość ${i}`,
    })),
    10
  );
  assert.equal(trimmed.length, 10);
  assert.equal(trimmed[0].content, 'Wiadomość 10');
});

test('calculatePortionMacrosFromPer100g live-calculates exact portion macros from per-100g label values', async () => {
  const { calculatePortionMacrosFromPer100g } = await import('./nutrition');
  const labelPer100g = {
    calories: 97,
    protein: 15,
    carbs: 2.5,
    fat: 3,
  };

  const at100 = calculatePortionMacrosFromPer100g(labelPer100g, 100);
  assert.equal(at100.grams, 100);
  assert.equal(at100.calories, 97);
  assert.equal(at100.protein, 15);
  assert.equal(at100.carbs, 2.5);
  assert.equal(at100.fat, 3);

  const at200 = calculatePortionMacrosFromPer100g(labelPer100g, 200);
  assert.equal(at200.grams, 200);
  assert.equal(at200.calories, 194);
  assert.equal(at200.protein, 30);
  assert.equal(at200.carbs, 5);
  assert.equal(at200.fat, 6);

  const at45 = calculatePortionMacrosFromPer100g(labelPer100g, 45);
  assert.equal(at45.grams, 45);
  assert.equal(at45.calories, 44);
  assert.equal(at45.protein, 6.8);
  assert.equal(at45.carbs, 1.1);
  assert.equal(at45.fat, 1.4);

  const atZero = calculatePortionMacrosFromPer100g(labelPer100g, -20);
  assert.equal(atZero.grams, 0);
  assert.equal(atZero.calories, 0);
  assert.equal(atZero.protein, 0);
});

test('hydration, caffeine after 16:00 detection, safe defaults, and WPC meal payload work accurately', async () => {
  const {
    calculateWaterProgress,
    createCaffeineLogEntry,
    createDefaultDailyHydration,
    createWpcMealInput,
    formatLitersPolish,
    getLateCaffeineSummary,
    getTotalCaffeineMg,
    normalizeDailyHydration,
  } = await import('./hydration');

  const defaults = createDefaultDailyHydration('u1', '2026-12-05');
  assert.equal(defaults.waterMl, 0);
  assert.equal(defaults.waterGoalMl, 3000);
  assert.deepEqual(defaults.caffeineLogs, []);
  assert.equal(defaults.creatineTaken, false);
  assert.equal(defaults.citrullineTaken, false);
  assert.equal(defaults.wpcTaken, false);
  assert.equal(defaults.wpcMealId, '');
  for (const val of Object.values(defaults)) {
    assert.notEqual(val, undefined);
  }

  const normalized = normalizeDailyHydration({ waterMl: 750 }, 'u1', '2026-12-05');
  assert.equal(normalized.waterMl, 750);
  assert.equal(normalized.waterGoalMl, 3000);
  assert.equal(normalized.wpcMealId, '');

  const prog = calculateWaterProgress(1500, 3000);
  assert.equal(prog.pct, 50);
  assert.equal(prog.remainingMl, 1500);
  assert.equal(formatLitersPolish(1500), '1,5');
  assert.equal(formatLitersPolish(3000), '3,0');

  const morningCaf = createCaffeineLogEntry(100, new Date(2026, 11, 5, 10, 15));
  const preCutoffCaf = createCaffeineLogEntry(100, new Date(2026, 11, 5, 15, 59));
  const lateCaf = createCaffeineLogEntry(200, new Date(2026, 11, 5, 17, 30));

  assert.equal(morningCaf.timeLabel, '10:15');
  assert.equal(lateCaf.timeLabel, '17:30');
  assert.equal(getTotalCaffeineMg([morningCaf, preCutoffCaf]), 200);
  assert.equal(getLateCaffeineSummary([morningCaf, preCutoffCaf]).hasLateCaffeine, false);

  const lateSummary = getLateCaffeineSummary([morningCaf, lateCaf]);
  assert.equal(lateSummary.hasLateCaffeine, true);
  assert.equal(lateSummary.totalLateMg, 200);
  assert.equal(lateSummary.latestTimeLabel, '17:30');

  const wpcMeal = createWpcMealInput('2026-12-05');
  assert.equal(wpcMeal.totalCalories, 120);
  assert.equal(wpcMeal.totalProtein, 24);
  assert.equal(wpcMeal.totalCarbs, 2);
  assert.equal(wpcMeal.totalFat, 2);
  assert.equal(wpcMeal.dateKey, '2026-12-05');
});

test('day-type utilities handle FBW queue cycling, rest-day calorie adjustments, and safe defaults', async () => {
  const {
    calculateEffectiveDailyCaloriesGoal,
    clampRestDayCalorieAdjustment,
    createDefaultDailyDayType,
    getNextWorkoutIndex,
    normalizeDailyDayType,
    normalizeWorkoutIndex,
  } = await import('./dayType');

  // Dynamic FBW queue cycling: A (0) -> B (1) -> C (2) -> wraps back to A (0)
  assert.equal(getNextWorkoutIndex(0, 3), 1);
  assert.equal(getNextWorkoutIndex(1, 3), 2);
  assert.equal(getNextWorkoutIndex(2, 3), 0);
  assert.equal(normalizeWorkoutIndex(5, 3), 2);
  assert.equal(normalizeWorkoutIndex(-1, 3), 0);

  // Rest-day calorie adjustment applies ONLY on rest days
  assert.equal(calculateEffectiveDailyCaloriesGoal(2500, 'training', -200), 2500);
  assert.equal(calculateEffectiveDailyCaloriesGoal(2500, 'rest', -200), 2300);
  assert.equal(calculateEffectiveDailyCaloriesGoal(2500, 'rest', 0), 2500);
  assert.equal(calculateEffectiveDailyCaloriesGoal(2500, 'rest', 250), 2750);
  // Floor clamp at 800 kcal
  assert.equal(calculateEffectiveDailyCaloriesGoal(1000, 'rest', -500), 800);
  assert.equal(clampRestDayCalorieAdjustment(-9999), -1500);
  assert.equal(clampRestDayCalorieAdjustment(9999), 1500);

  // Safe non-undefined Firestore defaults
  const def = createDefaultDailyDayType('u1', '2026-12-05');
  assert.equal(def.dayType, 'training');
  assert.equal(def.workoutCompleted, false);
  assert.equal(def.completedVariantName, '');
  for (const val of Object.values(def)) {
    assert.notEqual(val, undefined);
  }

  const normalized = normalizeDailyDayType({ dayType: 'rest' }, 'u1', '2026-12-05');
  assert.equal(normalized.dayType, 'rest');
  assert.equal(normalized.workoutCompleted, false);
  assert.equal(normalized.completedVariantName, '');
});

test('quick macro fill catalog, multipliers (0.5/1/2), remaining macros, filtering, and meal builder work accurately', async () => {
  const {
    BUILTIN_QUICK_MACRO_PRODUCTS,
    buildQuickFillMealInput,
    calculateRemainingMacros,
    filterQuickProducts,
    scaleQuickProductMacros,
  } = await import('../data/quickMacroProducts');

  // All 16 Polish store items exist across the 3 macro categories
  assert.equal(BUILTIN_QUICK_MACRO_PRODUCTS.length, 16);
  assert.equal(filterQuickProducts(BUILTIN_QUICK_MACRO_PRODUCTS, 'protein').length, 7);
  assert.equal(filterQuickProducts(BUILTIN_QUICK_MACRO_PRODUCTS, 'carbs').length, 6);
  assert.equal(filterQuickProducts(BUILTIN_QUICK_MACRO_PRODUCTS, 'fat').length, 3);
  assert.equal(filterQuickProducts(BUILTIN_QUICK_MACRO_PRODUCTS, 'all').length, 16);

  // Multiplier scaling on Skyr naturalny (150g: 96 kcal, 18 B, 6 W, 0 T)
  const skyr = BUILTIN_QUICK_MACRO_PRODUCTS.find((p) => p.name === 'Skyr naturalny')!;
  assert.ok(skyr);

  const half = scaleQuickProductMacros(skyr, 0.5);
  assert.equal(half.grams, 75);
  assert.equal(half.calories, 48);
  assert.equal(half.protein, 9);
  assert.equal(half.carbs, 3);
  assert.equal(half.fat, 0);

  const double = scaleQuickProductMacros(skyr, 2);
  assert.equal(double.grams, 300);
  assert.equal(double.calories, 192);
  assert.equal(double.protein, 36);
  assert.equal(double.carbs, 12);
  assert.equal(double.fat, 0);

  // Remaining macros calculation matches exact goal - eaten
  const remaining = calculateRemainingMacros({
    goalKcal: 2500,
    eatenKcal: 1303,
    goalProtein: 175,
    eatenProtein: 102.5,
    goalCarbs: 270,
    eatenCarbs: 119.3,
    goalFat: 78,
    eatenFat: 45.6,
  });
  assert.equal(remaining.kcal, 1197);
  assert.equal(remaining.protein, 72.5);
  assert.equal(remaining.carbs, 150.7);
  assert.equal(remaining.fat, 32.4);

  // Meal payload builder produces valid Firestore-safe meal entry
  const mealPayload = buildQuickFillMealInput(skyr, 2, '2026-12-05');
  assert.equal(mealPayload.dateKey, '2026-12-05');
  assert.equal(mealPayload.source, 'manual');
  assert.equal(mealPayload.mealType, 'przekaska');
  assert.equal(mealPayload.totalCalories, 192);
  assert.equal(mealPayload.totalProtein, 36);
  assert.equal(mealPayload.totalCarbs, 12);
  assert.equal(mealPayload.totalFat, 0);
  assert.equal(mealPayload.ingredients.length, 1);
  assert.equal(mealPayload.ingredients[0].grams, 300);
});

test('food helpers compute yesterday date, favorite meal keys, yesterday copies, and fridge recipe meal entries', async () => {
  const {
    buildCopiedMealForToday,
    buildFavoriteInputFromMeal,
    buildMealInputFromFavorite,
    buildMealInputFromFridgeRecipe,
    findFavoriteForMeal,
    getYesterdayDateKey,
    sanitizeFridgeIngredients,
  } = await import('./foodHelpers');

  assert.equal(getYesterdayDateKey('2026-12-05'), '2026-12-04');
  assert.equal(getYesterdayDateKey('2026-03-01'), '2026-02-28');
  assert.equal(getYesterdayDateKey('2026-01-01'), '2025-12-31');

  const sampleMeal = {
    id: 'm1',
    userId: 'u1',
    dateKey: '2026-12-04',
    mealType: 'obiad' as const,
    title: 'Kurczak z ryżem',
    rawInput: 'Kurczak 200g, ryż 100g',
    source: 'text' as const,
    ingredients: [
      { id: 'i1', name: 'Kurczak', grams: 200, calories: 330, protein: 62, carbs: 0, fat: 7.2 },
    ],
    totalCalories: 330,
    totalProtein: 62,
    totalCarbs: 0,
    totalFat: 7.2,
    aiNotes: 'Solidny posiłek.',
  };

  const favInput = buildFavoriteInputFromMeal(sampleMeal);
  const fav = { ...favInput, id: 'fav1', userId: 'u1' };
  assert.ok(findFavoriteForMeal([fav], sampleMeal));

  const relogged = buildMealInputFromFavorite(fav, '2026-12-05');
  assert.equal(relogged.dateKey, '2026-12-05');
  assert.equal(relogged.title, 'Kurczak z ryżem');
  assert.equal(relogged.totalCalories, 330);

  const copied = buildCopiedMealForToday(sampleMeal, '2026-12-05');
  assert.equal(copied.dateKey, '2026-12-05');
  assert.equal(copied.title, sampleMeal.title);
  assert.notEqual(copied.ingredients[0].id, sampleMeal.ingredients[0].id);

  assert.deepEqual(
    sanitizeFridgeIngredients([' kurczak ', '', 'ryż', 'brokuły', 'oliwa', 'jajka', 'ser']),
    ['kurczak', 'ryż', 'brokuły', 'oliwa', 'jajka']
  );

  const fridgeMeal = buildMealInputFromFridgeRecipe(
    {
      title: 'Kurczak z ryżem z patelni',
      ingredients: [
        { id: 'f1', name: 'Pierś z kurczaka', grams: 180, calories: 297, protein: 55.8, carbs: 0, fat: 6.5 },
        { id: 'f2', name: 'Ryż biały', grams: 80, calories: 275, protein: 5.4, carbs: 63.1, fat: 0.6 },
      ],
      steps: ['Pokrój kurczaka i usmaż.', 'Ugotuj ryż i połącz wszystko.'],
      aiNotes: 'Idealnie domyka pozostałe białko i węglowodany.',
    },
    'kolacja',
    '2026-12-05',
    ['kurczak', 'ryż']
  );
  assert.equal(fridgeMeal.dateKey, '2026-12-05');
  assert.equal(fridgeMeal.mealType, 'kolacja');
  assert.equal(fridgeMeal.totalCalories, 572);
  assert.equal(fridgeMeal.totalProtein, 61.2);
  assert.equal(fridgeMeal.ingredients.length, 2);
});

test('weight progress utilities compute 7-day rolling averages, deltas, 30-day series, and exercise PR progression', async () => {
  const {
    build30DayWeightSeries,
    buildExercisePrProgressionSeries,
    calculateRollingWeightStats,
    clampWeightKg,
    formatWeightDeltaPolish,
    getExerciseHistoryOptions,
  } = await import('./weightProgress');

  assert.equal(clampWeightKg(79.46), 79.5);
  assert.equal(clampWeightKg(10), 30);
  assert.equal(clampWeightKg(400), 300);

  const logs = [
    { id: '2026-11-01', userId: 'u1', dateKey: '2026-11-01', weightKg: 82.0 },
    { id: '2026-11-23', userId: 'u1', dateKey: '2026-11-23', weightKg: 80.5 },
    { id: '2026-11-26', userId: 'u1', dateKey: '2026-11-26', weightKg: 80.3 },
    { id: '2026-11-28', userId: 'u1', dateKey: '2026-11-28', weightKg: 80.1 },
    { id: '2026-12-01', userId: 'u1', dateKey: '2026-12-01', weightKg: 80.0 },
    { id: '2026-12-03', userId: 'u1', dateKey: '2026-12-03', weightKg: 79.9 },
    { id: '2026-12-05', userId: 'u1', dateKey: '2026-12-05', weightKg: 79.8 },
  ];

  const stats = calculateRollingWeightStats(logs, '2026-12-05');
  assert.equal(stats.current7DayAvg, 79.9);
  assert.equal(stats.current7DayCount, 3);
  assert.equal(stats.previous7DayAvg, 80.3);
  assert.equal(stats.previous7DayCount, 3);
  assert.equal(stats.deltaKg, -0.4);
  assert.equal(formatWeightDeltaPolish(stats.deltaKg), '-0.4 kg');
  assert.equal(formatWeightDeltaPolish(0.2), '+0.2 kg');
  assert.equal(formatWeightDeltaPolish(0), '0.0 kg');

  const series30 = build30DayWeightSeries(logs, '2026-12-05');
  assert.equal(series30.length, 6);
  assert.equal(series30[0].dateKey, '2026-11-23');
  assert.equal(series30[series30.length - 1].dateKey, '2026-12-05');

  const benchStat = {
    userId: 'u1',
    exerciseKey: 'wyciskanie_sztangi',
    exerciseName: 'Wyciskanie sztangi na ławce płaskiej',
    lastWeightKg: 80,
    lastReps: 8,
    lastDateKey: '2026-12-02',
    prWeightKg: 82.5,
    prReps: 6,
    prDateKey: '2026-11-25',
    recentSets: [
      { dateKey: '2026-11-11', weightKg: 77.5, reps: 6, loggedAtMs: 1 },
      { dateKey: '2026-11-18', weightKg: 80, reps: 6, loggedAtMs: 2 },
      { dateKey: '2026-11-25', weightKg: 82.5, reps: 6, loggedAtMs: 3 },
      { dateKey: '2026-12-02', weightKg: 80, reps: 8, loggedAtMs: 4 },
    ],
  };

  const prSeries = buildExercisePrProgressionSeries(benchStat);
  assert.equal(prSeries.length, 4);
  assert.equal(prSeries[0].prWeightKg, 77.5);
  assert.equal(prSeries[1].prWeightKg, 80);
  assert.equal(prSeries[2].prWeightKg, 82.5);
  assert.equal(prSeries[3].prWeightKg, 82.5);

  const options = getExerciseHistoryOptions({ [benchStat.exerciseKey]: benchStat });
  assert.equal(options.length, 1);
  assert.equal(options[0].prWeightKg, 82.5);
});

test('exercise technical notes sanitization and today-only AI session swaps preserve saved plan cleanly', async () => {
  const {
    MAX_TECHNICAL_NOTE_LENGTH,
    buildSessionSwappedExercise,
    resolveSessionExercises,
    sanitizeTechnicalNote,
  } = await import('./exerciseNotes');

  assert.equal(sanitizeTechnicalNote('  Siedzisko 4,\n  chwyt   szeroki  '), 'Siedzisko 4, chwyt szeroki');
  assert.equal(sanitizeTechnicalNote('   '), '');
  assert.equal(sanitizeTechnicalNote('a'.repeat(500)).length, MAX_TECHNICAL_NOTE_LENGTH);

  const original = {
    id: 'a_klatka_1',
    name: 'Wyciskanie sztangi na ławce płaskiej',
    muscleGroup: 'klatka' as const,
    cue: 'Ściągnij łopatki',
    sets: 4,
    reps: '6-8',
    weightKg: 80,
    restSec: 150,
  };

  const alternative = {
    name: 'Wyciskanie hantli na ławce płaskiej',
    equipment: 'Hantle',
    cue: 'Prowadź łokcie pod kątem 45 stopni.',
    defaultReps: '8-10',
    reason: 'Ta sama praca klatki piersiowej bez zajmowania stojaka ze sztangą.',
  };

  const swapped = buildSessionSwappedExercise(original, alternative);
  assert.equal(swapped.id, original.id);
  assert.equal(swapped.muscleGroup, 'klatka');
  assert.equal(swapped.sets, 4);
  assert.equal(swapped.restSec, 150);
  assert.equal(swapped.name, 'Wyciskanie hantli na ławce płaskiej');
  assert.equal(swapped.reps, '8-10');

  const resolved = resolveSessionExercises([original], {
    [original.id]: {
      original,
      swapped,
      equipment: alternative.equipment,
      reason: alternative.reason,
    },
  });
  assert.equal(resolved[0].name, 'Wyciskanie hantli na ławce płaskiej');
  // Original array must remain untouched
  assert.equal(original.name, 'Wyciskanie sztangi na ławce płaskiej');
});

test('30-day consistency heatmap, flame streak, and 7-day weekly audit metrics compute accurately', async () => {
  const {
    build30DayConsistencyHeatmap,
    build7DayAuditMetrics,
    formatStreakDaysPolish,
  } = await import('./consistency');

  const todayKey = '2026-12-05';
  const profile = {
    userId: 'u1',
    displayName: 'Szymon',
    email: 'test@pulseforge.pl',
    dailyCaloriesGoal: 2500,
    proteinGoal: 175,
    carbsGoal: 270,
    fatGoal: 78,
    trainingMacros: { calories: 2500, protein: 175, carbs: 270, fat: 78 },
    restMacros: { calories: 2300, protein: 175, carbs: 215, fat: 82 },
    sleepHoursGoal: 8,
    activeDayIndex: 0,
    nextWorkoutIndex: 0,
    restDayCalorieAdjustment: -200,
    gender: 'mezczyzna' as const,
    age: 28,
    heightCm: 180,
    weightKg: 80,
    activityLevel: 'wysoka' as const,
    primaryGoal: 'redukcja' as const,
    dailyStepsGoal: 10000,
    includeStepsInCalorieBudget: false,
  };

  const meals = [
    // Today: partial (not yet hitting full macros)
    {
      id: 'm0',
      userId: 'u1',
      dateKey: '2026-12-05',
      mealType: 'sniadanie' as const,
      title: 'Śniadanie',
      rawInput: '',
      source: 'manual' as const,
      ingredients: [],
      totalCalories: 1200,
      totalProtein: 90,
      totalCarbs: 110,
      totalFat: 35,
      aiNotes: '',
    },
    // Yesterday: full macros + steps + workout => level 4
    {
      id: 'm1',
      userId: 'u1',
      dateKey: '2026-12-04',
      mealType: 'obiad' as const,
      title: 'Cały dzień',
      rawInput: '',
      source: 'manual' as const,
      ingredients: [],
      totalCalories: 2480,
      totalProtein: 176,
      totalCarbs: 260,
      totalFat: 75,
      aiNotes: '',
    },
    // 2 days ago: rest day (target 2300) hitting macros + steps => level 4
    {
      id: 'm2',
      userId: 'u1',
      dateKey: '2026-12-03',
      mealType: 'obiad' as const,
      title: 'Cały dzień',
      rawInput: '',
      source: 'manual' as const,
      ingredients: [],
      totalCalories: 2280,
      totalProtein: 172,
      totalCarbs: 230,
      totalFat: 68,
      aiNotes: '',
    },
  ];

  const dailyStepsByDate: Record<string, number> = {
    '2026-12-05': 6000,
    '2026-12-04': 11200,
    '2026-12-03': 10400,
    '2026-12-02': 10100, // 3 days ago: hit steps only => level 2
  };

  const dailyDayTypesByDate = {
    '2026-12-04': {
      userId: 'u1',
      dateKey: '2026-12-04',
      dayType: 'training' as const,
      workoutCompleted: true,
      completedVariantName: 'FBW A',
    },
    '2026-12-03': {
      userId: 'u1',
      dateKey: '2026-12-03',
      dayType: 'rest' as const,
      workoutCompleted: false,
      completedVariantName: '',
    },
  };

  const heatmap = build30DayConsistencyHeatmap({
    todayKey,
    profile,
    meals,
    dailyStepsByDate,
    dailyDayTypesByDate,
    adaptations: {},
    exerciseStats: {},
  });

  assert.equal(heatmap.days.length, 30);
  // Active streak from yesterday (Dec 4, Dec 3, Dec 2 = 3 consecutive days)
  assert.equal(heatmap.currentStreak, 3);
  assert.equal(heatmap.bestStreak, 3);
  assert.equal(heatmap.perfectDaysCount, 2);
  assert.equal(formatStreakDaysPolish(1), '1 dzień');
  assert.equal(formatStreakDaysPolish(3), '3 dni');

  const dec4 = heatmap.days.find((d) => d.dateKey === '2026-12-04')!;
  const dec3 = heatmap.days.find((d) => d.dateKey === '2026-12-03')!;
  const dec5 = heatmap.days.find((d) => d.dateKey === '2026-12-05')!;
  assert.equal(dec4.level, 4);
  assert.equal(dec3.level, 4);
  assert.equal(dec5.level, 1);

  const metrics = build7DayAuditMetrics({
    todayKey,
    profile,
    heatmap,
    sleepLogs: [
      {
        id: 's1',
        userId: 'u1',
        dateKey: '2026-12-05',
        bedTime: '23:00',
        wakeTime: '06:30',
        durationHours: 7.5,
        feeling: 'OK',
        source: 'text',
        recoveryScore: 8,
        aiSummary: '',
        trainingRecommendation: '',
      },
    ],
    weightLogs: [
      { id: '2026-11-26', userId: 'u1', dateKey: '2026-11-26', weightKg: 80.4 },
      { id: '2026-12-04', userId: 'u1', dateKey: '2026-12-04', weightKg: 79.9 },
    ],
  });

  assert.equal(metrics.loggedFoodDays, 3);
  assert.equal(metrics.completedWorkouts, 1);
  assert.equal(metrics.stepGoalHitDays, 3);
  assert.equal(metrics.avgSleepHours, 7.5);
  assert.equal(metrics.weightDeltaKg, -0.5);
  assert.equal(metrics.currentStreak, 3);
});

test('Firestore sanitization strips undefined/NaN deeply while preserving sentinel objects and clamps values safely', async () => {
  const {
    stripUndefinedDeep,
    safeFiniteNumber,
    sanitizeWorkoutDays,
    sanitizeMealIngredients,
    formatMealCountPolish,
  } = await import('./firestoreSanitize');

  class FakeFieldValue {
    readonly _methodName = 'serverTimestamp';
  }
  const sentinel = new FakeFieldValue();

  const cleaned = stripUndefinedDeep({
    title: 'Kurczak z ryżem',
    optional: undefined,
    badNum: Number.NaN,
    nested: { ok: 12, dropMe: undefined, arr: [1, undefined, { a: 'x', b: undefined }] },
    createdAt: sentinel,
  });

  assert.equal('optional' in cleaned, false);
  assert.equal('badNum' in cleaned, false);
  assert.equal('dropMe' in cleaned.nested, false);
  assert.deepEqual(cleaned.nested.arr, [1, { a: 'x' }]);
  assert.strictEqual(cleaned.createdAt, sentinel);

  assert.equal(safeFiniteNumber(Number.NaN, 10000, 1000, 50000, 0), 10000);
  assert.equal(safeFiniteNumber(999999, 10000, 1000, 50000, 0), 50000);
  assert.equal(safeFiniteNumber(79.46, 80, 35, 250, 1), 79.5);

  const days = sanitizeWorkoutDays([
    {
      id: 'd1',
      name: 'FBW A',
      focus: 'Kaptury',
      exercises: [
        {
          id: 'e1',
          name: 'Wyciskanie',
          sets: Number.NaN,
          reps: '8-10',
          weightKg: Number.NaN,
          restSec: 120,
          muscleGroup: undefined,
          cue: undefined,
        },
      ],
    },
  ]);
  assert.equal(days[0].exercises[0].sets, 3);
  assert.equal(days[0].exercises[0].weightKg, 0);
  assert.equal('muscleGroup' in days[0].exercises[0], false);
  assert.equal('cue' in days[0].exercises[0], false);

  const ingredients = sanitizeMealIngredients([
    { id: 'i1', name: 'Skyr', grams: 150, calories: Number.NaN, protein: 18, carbs: 6, fat: 0 },
  ]);
  assert.equal(ingredients[0].calories, 0);
  assert.equal(ingredients[0].protein, 18);

  assert.equal(formatMealCountPolish(1, 'saved'), '1 posiłek zapisany');
  assert.equal(formatMealCountPolish(3, 'saved'), '3 posiłki zapisane');
  assert.equal(formatMealCountPolish(5, 'saved'), '5 posiłków zapisanych');
  assert.equal(formatMealCountPolish(12, 'saved'), '12 posiłków zapisanych');
  assert.equal(formatMealCountPolish(1, 'copied'), '1 posiłek');
  assert.equal(formatMealCountPolish(4, 'copied'), '4 posiłki');
  assert.equal(formatMealCountPolish(6, 'copied'), '6 posiłków');
});

test('Backup exercises support max 2 items, instant 1-tap cycling, and historical weight lookup', async () => {
  const {
    addBackupExerciseToExercise,
    removeBackupExerciseFromExercise,
    cycleBackupSwap,
    mergeImportedWorkoutDays,
  } = await import('./workoutBackups');
  const { sanitizeWorkoutDays } = await import('./firestoreSanitize');
  const { normalizeExerciseKey } = await import('./exerciseStats');

  let ex: import('../types/app').WorkoutExercise = {
    id: 'ex_bench',
    name: 'Wyciskanie sztangi leżąc',
    muscleGroup: 'klatka',
    cue: 'Ściągnij łopatki',
    sets: 4,
    reps: '6-8',
    weightKg: 85,
    restSec: 150,
  };

  // Ignore duplicate of primary
  ex = addBackupExerciseToExercise(ex, { name: 'Wyciskanie sztangi leżąc' });
  assert.equal(ex.backupExercises, undefined);

  // Add backup 1, 2 & 3, ignore 4th
  ex = addBackupExerciseToExercise(ex, { name: 'Wyciskanie hantli na ławce płaskiej', muscleGroup: 'klatka' });
  ex = addBackupExerciseToExercise(ex, { name: 'Wyciskanie na maszynie Hammer', muscleGroup: 'klatka' });
  ex = addBackupExerciseToExercise(ex, { name: 'Rozpiętki na bramie', muscleGroup: 'klatka' });
  ex = addBackupExerciseToExercise(ex, { name: 'Pompki na poręczach (Dipy) pod klatkę', muscleGroup: 'klatka' });
  assert.equal(ex.backupExercises?.length, 3);

  const stats: Record<string, import('../types/app').ExerciseStat> = {
    [normalizeExerciseKey('Wyciskanie hantli na ławce płaskiej')]: {
      userId: 'u1',
      exerciseKey: normalizeExerciseKey('Wyciskanie hantli na ławce płaskiej'),
      exerciseName: 'Wyciskanie hantli na ławce płaskiej',
      lastWeightKg: 32.5,
      lastReps: 10,
      lastDateKey: '2026-12-01',
      prWeightKg: 35,
      prReps: 8,
      prDateKey: '2026-11-20',
      recentSets: [],
    },
  };

  // Tap 1: Original -> Backup 1 (uses backup history 32.5 kg, keeps plan sets 4 & reps 6-8)
  const swap1 = cycleBackupSwap(ex, undefined, stats);
  assert.ok(swap1);
  assert.equal(swap1.source, 'backup');
  assert.equal(swap1.backupIndex, 0);
  assert.equal(swap1.swapped.name, 'Wyciskanie hantli na ławce płaskiej');
  assert.equal(swap1.swapped.sets, 4);
  assert.equal(swap1.swapped.reps, '6-8');
  assert.equal(swap1.swapped.weightKg, 32.5);

  // Tap 2: Backup 1 -> Backup 2 (no history => 0 kg, still keeps plan sets & reps)
  const swap2 = cycleBackupSwap(ex, swap1, stats);
  assert.ok(swap2);
  assert.equal(swap2.backupIndex, 1);
  assert.equal(swap2.swapped.name, 'Wyciskanie na maszynie Hammer');
  assert.equal(swap2.swapped.sets, 4);
  assert.equal(swap2.swapped.reps, '6-8');
  assert.equal(swap2.swapped.weightKg, 0);

  // Tap 3: Backup 2 -> Backup 3
  const swap3 = cycleBackupSwap(ex, swap2, stats);
  assert.ok(swap3);
  assert.equal(swap3.backupIndex, 2);
  assert.equal(swap3.swapped.name, 'Rozpiętki na bramie');

  // Tap 4: Backup 3 -> Original (null)
  const swap4 = cycleBackupSwap(ex, swap3, stats);
  assert.equal(swap4, null);

  // Sanitization preserves up to 3 valid backups and strips undefined
  const sanitized = sanitizeWorkoutDays([
    {
      id: 'd1',
      name: 'FBW A',
      focus: 'Klatka',
      exercises: [ex],
    },
  ]);
  assert.equal(sanitized[0].exercises[0].backupExercises?.length, 3);
  assert.equal('cue' in (sanitized[0].exercises[0].backupExercises?.[0] || {}), false);

  // Removing backups drops the array cleanly
  const bkpIds = ex.backupExercises!.map((b) => b.id);
  let trimmed = removeBackupExerciseFromExercise(ex, bkpIds[0]);
  assert.equal(trimmed.backupExercises?.length, 2);
  trimmed = removeBackupExerciseFromExercise(trimmed, bkpIds[1]);
  assert.equal(trimmed.backupExercises?.length, 1);
  trimmed = removeBackupExerciseFromExercise(trimmed, bkpIds[2]);
  assert.equal('backupExercises' in trimmed, false);

  // Merge imported days: replace vs append with 14-day cap
  const existingDays = Array.from({ length: 12 }, (_, i) => ({
    id: `day_${i}`,
    name: `Dzień ${i + 1}`,
    focus: 'FBW',
    exercises: [ex],
  }));
  const importedDays = Array.from({ length: 4 }, (_, i) => ({
    id: `imp_${i}`,
    name: `Import ${i + 1}`,
    focus: 'Nowy',
    exercises: [ex],
  }));

  const replaced = mergeImportedWorkoutDays(existingDays, importedDays, 'replace');
  assert.equal(replaced.days.length, 4);
  assert.equal(replaced.truncatedCount, 0);

  const appended = mergeImportedWorkoutDays(existingDays, importedDays, 'append');
  assert.equal(appended.days.length, 14);
  assert.equal(appended.addedCount, 2);
  assert.equal(appended.truncatedCount, 2);
});

test('neon theme presets, haptics safe fallback, and standalone PWA manifest.json are valid', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    DEFAULT_NEON_THEME,
    NEON_THEME_PRESETS,
    getNeonThemePreset,
    normalizeNeonTheme,
  } = await import('./neonTheme');
  const { triggerHaptic, triggerPrHaptic } = await import('./haptics');

  assert.equal(NEON_THEME_PRESETS.length, 4);
  assert.deepEqual(
    NEON_THEME_PRESETS.map((p) => p.id),
    ['pulseforge', 'cyber-lime', 'crimson-iron', 'ice-cyan']
  );
  assert.equal(normalizeNeonTheme('cyber-lime'), 'cyber-lime');
  assert.equal(normalizeNeonTheme('crimson-iron'), 'crimson-iron');
  assert.equal(normalizeNeonTheme('ice-cyan'), 'ice-cyan');
  assert.equal(normalizeNeonTheme('unknown-theme'), DEFAULT_NEON_THEME);
  assert.equal(normalizeNeonTheme(undefined), DEFAULT_NEON_THEME);
  assert.equal(getNeonThemePreset('pulseforge').label, 'Koral');

  // Safe no-op in non-browser Node runtime
  assert.equal(triggerHaptic(15), false);
  assert.equal(triggerPrHaptic(), false);

  // Validate public/manifest.json PWA requirements
  const manifestPath = path.resolve(process.cwd(), 'public', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#09090B');
  assert.equal(manifest.background_color, '#09090B');
  assert.equal(manifest.short_name, 'PULSEFORGE');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  assert.ok(manifest.icons.some((icon: { purpose: string }) => icon.purpose === 'any'));
  assert.ok(manifest.icons.some((icon: { purpose: string }) => icon.purpose === 'maskable'));
});

test('getActiveMacroTargets switches live between Training Day and Rest Day with safe legacy fallbacks', async () => {
  const {
    formatActiveTargetPillText,
    getActiveMacroTargets,
    resolveProfileDualMacros,
  } = await import('./dayType');
  const { buildCoachChatContext, formatCoachContextForPrompt } = await import('./chatContext');
  const { createDefaultProfile } = await import('../data/seedData');

  const dualProfile = {
    ...createDefaultProfile('u_dual', 'Marek', 'marek@pulseforge.pl'),
    trainingMacros: { calories: 2900, protein: 185, carbs: 360, fat: 80 },
    restMacros: { calories: 2500, protein: 185, carbs: 245, fat: 86 },
  };

  const training = getActiveMacroTargets(dualProfile, 'training');
  assert.equal(training.calories, 2900);
  assert.equal(training.protein, 185);
  assert.equal(training.carbs, 360);
  assert.equal(training.fat, 80);
  assert.equal(training.pillText, 'Cel: Dzień Treningowy (2900 kcal)');

  const rest = getActiveMacroTargets(dualProfile, 'rest');
  assert.equal(rest.calories, 2500);
  assert.equal(rest.protein, 185);
  assert.equal(rest.carbs, 245);
  assert.equal(rest.fat, 86);
  assert.equal(rest.pillText, 'Cel: Nietreningowy (2500 kcal)');
  assert.equal(formatActiveTargetPillText('rest', 2500), 'Cel: Nietreningowy (2500 kcal)');

  // Legacy single-target profile missing trainingMacros/restMacros
  const legacyProfile = {
    dailyCaloriesGoal: 2600,
    proteinGoal: 170,
    carbsGoal: 300,
    fatGoal: 80,
    restDayCalorieAdjustment: -300,
  };
  const resolvedLegacy = resolveProfileDualMacros(legacyProfile);
  assert.equal(resolvedLegacy.trainingMacros.calories, 2600);
  assert.equal(resolvedLegacy.restMacros.calories, 2300);
  assert.equal(resolvedLegacy.restMacros.protein, 170);
  assert.ok(Number.isFinite(resolvedLegacy.restMacros.carbs));
  assert.ok(Number.isFinite(resolvedLegacy.restMacros.fat));

  // Completely corrupted/undefined profile never returns NaN/undefined
  const emptyTargets = getActiveMacroTargets(
    {
      dailyCaloriesGoal: Number.NaN,
      proteinGoal: undefined,
      carbsGoal: Number.NaN,
      fatGoal: undefined,
    } as Partial<import('../types/app').UserProfile>,
    'rest'
  );
  assert.ok(Number.isFinite(emptyTargets.calories) && emptyTargets.calories >= 800);
  assert.ok(Number.isFinite(emptyTargets.protein) && emptyTargets.protein >= 20);
  assert.ok(Number.isFinite(emptyTargets.carbs) && emptyTargets.carbs >= 0);
  assert.ok(Number.isFinite(emptyTargets.fat) && emptyTargets.fat >= 10);

  // Rest-day nutrition summary + AI Coach context reflect Rest Day targets cleanly
  const restSummary = calculateDailySummary(
    [],
    {
      dailyCaloriesGoal: rest.calories,
      proteinGoal: rest.protein,
      carbsGoal: rest.carbs,
      fatGoal: rest.fat,
    },
    0
  );
  const restCtx = buildCoachChatContext({
    dateKey: '2026-12-05',
    dayType: 'rest',
    profile: dualProfile,
    nutritionSummary: restSummary,
    todayMeals: [],
    todaySteps: 5000,
    latestSleep: null,
    workoutPlan: null,
    todayAdaptation: null,
  });
  const restPrompt = formatCoachContextForPrompt(restCtx);
  assert.equal(restCtx.dayType, 'rest');
  assert.equal(restCtx.nutritionToday.goalKcal, 2500);
  assert.equal(restCtx.nutritionToday.goalCarbs, 245);
  assert.match(restPrompt, /AKTYWNY TRYB DNIA: Dzień Nietreningowy/);
  assert.match(restPrompt, /Profil makro Dzień Treningowy: 2900 kcal/);
  assert.match(restPrompt, /Profil makro Dzień Nietreningowy: 2500 kcal/);
});

test('upper-body muscle recovery map computes 0-100% scores, dynamic color states, sleep readiness weighting, and Polish time labels', async () => {
  const {
    UPPER_BODY_MUSCLE_ORDER,
    calculateUpperBodyMuscleRecovery,
    computeRecoveryScoreFromHours,
    formatHoursSincePolish,
    getSleepReadinessMultiplier,
  } = await import('./muscleRecovery');
  const { createStarterWorkoutPlan } = await import('../data/seedData');
  const { normalizeExerciseKey } = await import('./exerciseStats');

  assert.equal(UPPER_BODY_MUSCLE_ORDER.length, 8);
  assert.equal(formatHoursSincePolish(null), 'Brak logu');
  assert.equal(formatHoursSincePolish(0.4), 'Przed chwilą');
  assert.equal(formatHoursSincePolish(8), '8 godz. temu');
  assert.equal(formatHoursSincePolish(30), '30 godz. temu');
  assert.equal(formatHoursSincePolish(72), '3 dni temu');

  // Sleep readiness multiplier scales around baseline 7/10 = 1.00
  const lowSleepMult = getSleepReadinessMultiplier({
    id: 's_low',
    userId: 'u1',
    dateKey: '2026-12-06',
    bedTime: '02:00',
    wakeTime: '06:00',
    durationHours: 4,
    feeling: 'Zmęczony',
    source: 'text',
    recoveryScore: 2,
    aiSummary: '',
    trainingRecommendation: '',
  });
  const baseSleepMult = getSleepReadinessMultiplier({
    id: 's_mid',
    userId: 'u1',
    dateKey: '2026-12-06',
    bedTime: '23:00',
    wakeTime: '06:30',
    durationHours: 7.5,
    feeling: 'OK',
    source: 'text',
    recoveryScore: 7,
    aiSummary: '',
    trainingRecommendation: '',
  });
  const highSleepMult = getSleepReadinessMultiplier({
    id: 's_high',
    userId: 'u1',
    dateKey: '2026-12-06',
    bedTime: '22:30',
    wakeTime: '07:00',
    durationHours: 8.5,
    feeling: 'Świetny',
    source: 'text',
    recoveryScore: 10,
    aiSummary: '',
    trainingRecommendation: '',
  });
  assert.equal(baseSleepMult, 1);
  assert.ok(lowSleepMult < baseSleepMult);
  assert.ok(highSleepMult > baseSleepMult);

  // Threshold checks at baseline sleep (1.0x)
  const at10h = computeRecoveryScoreFromHours(10, 1);
  assert.equal(at10h.status, 'fatigued');
  assert.ok(at10h.recoveryPct < 50);

  const at32h = computeRecoveryScoreFromHours(32, 1);
  assert.equal(at32h.status, 'recovering');
  assert.ok(at32h.recoveryPct >= 50 && at32h.recoveryPct < 85);

  const at60h = computeRecoveryScoreFromHours(60, 1);
  assert.equal(at60h.status, 'ready');
  assert.ok(at60h.recoveryPct >= 85 && at60h.recoveryPct <= 100);

  // Full upper-body calculation from Firestore-like exerciseStats + sleep log
  const nowMs = new Date(2026, 11, 6, 16, 0, 0).getTime();
  const plan = createStarterWorkoutPlan('u1');
  const benchKey = normalizeExerciseKey('Wyciskanie sztangi na ławce płaskiej');
  const rowKey = normalizeExerciseKey('Wiosłowanie sztangą w opadzie tułowia');
  const shrugKey = normalizeExerciseKey('Szrugsy ze sztangą z przodu');

  const exerciseStats: Record<string, import('../types/app').ExerciseStat> = {
    [benchKey]: {
      userId: 'u1',
      exerciseKey: benchKey,
      exerciseName: 'Wyciskanie sztangi na ławce płaskiej',
      lastWeightKg: 82.5,
      lastReps: 8,
      lastDateKey: '2026-12-06',
      prWeightKg: 85,
      prReps: 6,
      prDateKey: '2026-12-01',
      recentSets: [
        { dateKey: '2026-12-06', weightKg: 82.5, reps: 8, loggedAtMs: nowMs - 8 * 3_600_000 },
      ],
    },
    [rowKey]: {
      userId: 'u1',
      exerciseKey: rowKey,
      exerciseName: 'Wiosłowanie sztangą w opadzie tułowia',
      lastWeightKg: 75,
      lastReps: 10,
      lastDateKey: '2026-12-05',
      prWeightKg: 75,
      prReps: 10,
      prDateKey: '2026-12-05',
      recentSets: [
        { dateKey: '2026-12-05', weightKg: 75, reps: 10, loggedAtMs: nowMs - 30 * 3_600_000 },
      ],
    },
    [shrugKey]: {
      userId: 'u1',
      exerciseKey: shrugKey,
      exerciseName: 'Szrugsy ze sztangą z przodu',
      lastWeightKg: 95,
      lastReps: 12,
      lastDateKey: '2026-12-03',
      prWeightKg: 95,
      prReps: 12,
      prDateKey: '2026-12-03',
      recentSets: [
        { dateKey: '2026-12-03', weightKg: 95, reps: 12, loggedAtMs: nowMs - 72 * 3_600_000 },
      ],
    },
  };

  const baselineSummary = calculateUpperBodyMuscleRecovery({
    exerciseStats,
    workoutPlan: plan,
    latestSleep: {
      id: 's1',
      userId: 'u1',
      dateKey: '2026-12-06',
      bedTime: '23:00',
      wakeTime: '06:30',
      durationHours: 7.5,
      feeling: 'OK',
      source: 'text',
      recoveryScore: 7,
      aiSummary: '',
      trainingRecommendation: '',
    },
    nowMs,
  });

  // Chest trained 8h ago => Coral (#FF5E3A) fatigued
  assert.equal(baselineSummary.muscles.klatka.status, 'fatigued');
  assert.equal(baselineSummary.muscles.klatka.color, '#FF5E3A');
  assert.equal(baselineSummary.muscles.klatka.lastTrainedLabel, '8 godz. temu');

  // Back trained 30h ago => Amber (#F59E0B) recovering
  assert.equal(baselineSummary.muscles.plecy.status, 'recovering');
  assert.equal(baselineSummary.muscles.plecy.color, '#F59E0B');
  assert.equal(baselineSummary.muscles.plecy.lastTrainedLabel, '30 godz. temu');

  // Traps trained 72h ago => Emerald (#10B981) ready
  assert.equal(baselineSummary.muscles.kaptury.status, 'ready');
  assert.equal(baselineSummary.muscles.kaptury.color, '#10B981');
  assert.equal(baselineSummary.muscles.kaptury.lastTrainedLabel, '3 dni temu');

  // Compound synergist triceps mildly affected by recent bench press
  assert.equal(baselineSummary.muscles.triceps.isSecondaryOnly, true);
  assert.ok(baselineSummary.muscles.triceps.recoveryPct > baselineSummary.muscles.klatka.recoveryPct);
  assert.ok(baselineSummary.muscles.triceps.recoveryPct < 100);

  // Untrained abs => 100% ready with "Brak logu"
  assert.equal(baselineSummary.muscles.brzuch.recoveryPct, 100);
  assert.equal(baselineSummary.muscles.brzuch.color, '#10B981');
  assert.equal(baselineSummary.muscles.brzuch.lastTrainedLabel, 'Brak logu');

  // Poor sleep readiness reduces recovery % for fatigued/recovering muscles
  const poorSleepSummary = calculateUpperBodyMuscleRecovery({
    exerciseStats,
    workoutPlan: plan,
    latestSleep: {
      id: 's_poor',
      userId: 'u1',
      dateKey: '2026-12-06',
      bedTime: '02:00',
      wakeTime: '06:00',
      durationHours: 4,
      feeling: 'Słabo',
      source: 'text',
      recoveryScore: 2,
      aiSummary: '',
      trainingRecommendation: '',
    },
    nowMs,
  });
  assert.ok(poorSleepSummary.muscles.plecy.recoveryPct < baselineSummary.muscles.plecy.recoveryPct);
  assert.ok(poorSleepSummary.muscles.klatka.recoveryPct < baselineSummary.muscles.klatka.recoveryPct);
});

test('plate calculator computes exact per-side plates for all barbell presets and 3-step 2.5 kg rounded warmups', async () => {
  const {
    BARBELL_WEIGHT_OPTIONS,
    STANDARD_PLATES_KG,
    calculatePlatesPerSide,
    calculateWarmupSteps,
    inferDefaultBarbellWeight,
    roundToNearest2_5Kg,
  } = await import('./plateCalculator');

  assert.deepEqual(
    BARBELL_WEIGHT_OPTIONS.map((o) => o.weightKg),
    [20, 15, 10, 0]
  );
  assert.deepEqual([...STANDARD_PLATES_KG], [20, 15, 10, 5, 2.5, 1.25]);

  // 80 kg on 20 kg Olympic barbell => 30 kg per side => [20, 10]
  const bench80 = calculatePlatesPerSide(80, 20);
  assert.deepEqual(bench80.platesPerSide, [20, 10]);
  assert.equal(bench80.perSideWeightKg, 30);
  assert.equal(bench80.achievedTotalKg, 80);
  assert.equal(bench80.remainderTotalKg, 0);

  // 77.5 kg on 20 kg barbell => 28.75 kg per side => [20, 5, 2.5, 1.25]
  const odd775 = calculatePlatesPerSide(77.5, 20);
  assert.deepEqual(odd775.platesPerSide, [20, 5, 2.5, 1.25]);
  assert.equal(odd775.perSideWeightKg, 28.75);
  assert.equal(odd775.achievedTotalKg, 77.5);
  assert.equal(odd775.remainderTotalKg, 0);

  // 0 kg / Maszyna at 70 kg => 35 kg per side => [20, 15]
  const machine70 = calculatePlatesPerSide(70, 0);
  assert.deepEqual(machine70.platesPerSide, [20, 15]);
  assert.equal(machine70.perSideWeightKg, 35);
  assert.equal(machine70.achievedTotalKg, 70);

  // 10 kg EZ-bar at 32.5 kg => 11.25 kg per side => [10, 1.25]
  const ez325 = calculatePlatesPerSide(32.5, 10);
  assert.deepEqual(ez325.platesPerSide, [10, 1.25]);
  assert.equal(ez325.perSideWeightKg, 11.25);

  // Edge cases: barbell only & target below barbell & non-2.5 remainder
  const barOnly = calculatePlatesPerSide(20, 20);
  assert.equal(barOnly.isBarbellOnly, true);
  assert.deepEqual(barOnly.platesPerSide, []);

  const belowBar = calculatePlatesPerSide(15, 20);
  assert.equal(belowBar.isBelowBarbell, true);
  assert.deepEqual(belowBar.platesPerSide, []);

  const rem81 = calculatePlatesPerSide(81, 20);
  assert.deepEqual(rem81.platesPerSide, [20, 10]);
  assert.equal(rem81.achievedTotalKg, 80);
  assert.equal(rem81.remainderTotalKg, 1);

  // Default barbell inference
  assert.equal(inferDefaultBarbellWeight('Wyciskanie sztangi na ławce płaskiej', 80), 20);
  assert.equal(inferDefaultBarbellWeight('Uginanie ramion ze sztangą łamaną', 32.5), 10);
  assert.equal(inferDefaultBarbellWeight('Prostowanie ramion z liną na wyciągu górnym', 27.5), 0);

  // 3-step warmup rounded to nearest 2.5 kg: 50% × 8, 70% × 5, 85% × 2
  assert.equal(roundToNearest2_5Kg(56), 55);
  assert.equal(roundToNearest2_5Kg(68), 67.5);
  const warmups80 = calculateWarmupSteps(80, 20);
  assert.equal(warmups80.length, 3);
  assert.deepEqual(
    warmups80.map((w) => ({ percent: w.percent, reps: w.reps, weightKg: w.weightKg, perSideKg: w.perSideKg })),
    [
      { percent: 50, reps: 8, weightKg: 40, perSideKg: 10 },
      { percent: 70, reps: 5, weightKg: 55, perSideKg: 17.5 },
      { percent: 85, reps: 2, weightKg: 67.5, perSideKg: 23.75 },
    ]
  );
});

test('AI Plateau & Deload Detector flags 3-session plateaus, detects systemic fatigue, and non-destructively scales deload targets', async () => {
  const {
    applyDeloadScalingToExercises,
    createDeloadModeState,
    createInactiveDeloadModeState,
    detectAllExercisePlateaus,
    detectExercisePlateau,
    detectSystemicDeloadNeed,
    getDeloadDaysRemaining,
    isDeloadModeActive,
    scaleExerciseForDeload,
  } = await import('./plateauDeload');

  // 1. Stagnant exercise across 3 consecutive sessions -> flagged
  const stagnantBench = {
    userId: 'u1',
    exerciseKey: 'wyciskanie_sztangi',
    exerciseName: 'Wyciskanie sztangi na ławce płaskiej',
    lastWeightKg: 80,
    lastReps: 6,
    lastDateKey: '2026-12-05',
    prWeightKg: 82.5,
    prReps: 6,
    prDateKey: '2026-11-20',
    recentSets: [
      { dateKey: '2026-11-25', weightKg: 80, reps: 7, loggedAtMs: 1 },
      { dateKey: '2026-11-30', weightKg: 80, reps: 6, loggedAtMs: 2 },
      { dateKey: '2026-12-05', weightKg: 80, reps: 6, loggedAtMs: 3 },
    ],
  };
  const plateau = detectExercisePlateau(stagnantBench);
  assert.ok(plateau);
  assert.equal(plateau.stagnantSessionsCount, 3);
  assert.equal(plateau.recentSessions.length, 3);

  // 2. Progressing exercise -> NOT flagged
  const progressingRow = {
    userId: 'u1',
    exerciseKey: 'wioslowanie_sztanga',
    exerciseName: 'Wiosłowanie sztangą w opadzie',
    lastWeightKg: 72.5,
    lastReps: 8,
    lastDateKey: '2026-12-05',
    prWeightKg: 72.5,
    prReps: 8,
    prDateKey: '2026-12-05',
    recentSets: [
      { dateKey: '2026-11-25', weightKg: 70, reps: 8, loggedAtMs: 1 },
      { dateKey: '2026-11-30', weightKg: 70, reps: 8, loggedAtMs: 2 },
      { dateKey: '2026-12-05', weightKg: 72.5, reps: 8, loggedAtMs: 3 },
    ],
  };
  assert.equal(detectExercisePlateau(progressingRow), null);

  const allPlateaus = detectAllExercisePlateaus({
    [stagnantBench.exerciseKey]: stagnantBench,
    [progressingRow.exerciseKey]: progressingRow,
  });
  assert.deepEqual(Object.keys(allPlateaus), ['wyciskanie_sztangi']);

  // 3. Systemic fatigue: 7-day avg sleep readiness < 60% + high workout frequency -> suggest Deload
  const lowSleepLogs = [
    { id: 's1', userId: 'u1', dateKey: '2026-12-01', bedTime: '00:30', wakeTime: '06:00', durationHours: 5.5, feeling: 'zmeczony' as const, recoveryScore: 5, aiSummary: '', trainingRecommendation: '', source: 'text' as const },
    { id: 's2', userId: 'u1', dateKey: '2026-12-03', bedTime: '01:00', wakeTime: '06:15', durationHours: 5.2, feeling: 'zmeczony' as const, recoveryScore: 5, aiSummary: '', trainingRecommendation: '', source: 'text' as const },
    { id: 's3', userId: 'u1', dateKey: '2026-12-05', bedTime: '00:15', wakeTime: '06:00', durationHours: 5.7, feeling: 'srednio' as const, recoveryScore: 6, aiSummary: '', trainingRecommendation: '', source: 'text' as const },
  ];
  const busyWeekDayTypes = {
    '2026-11-30': { id: '2026-11-30', userId: 'u1', dateKey: '2026-11-30', dayType: 'training' as const, workoutCompleted: true, completedVariantName: 'FBW A' },
    '2026-12-02': { id: '2026-12-02', userId: 'u1', dateKey: '2026-12-02', dayType: 'training' as const, workoutCompleted: true, completedVariantName: 'FBW B' },
    '2026-12-04': { id: '2026-12-04', userId: 'u1', dateKey: '2026-12-04', dayType: 'training' as const, workoutCompleted: true, completedVariantName: 'FBW C' },
    '2026-12-05': { id: '2026-12-05', userId: 'u1', dateKey: '2026-12-05', dayType: 'training' as const, workoutCompleted: true, completedVariantName: 'FBW A' },
  };
  const fatiguedReport = detectSystemicDeloadNeed({
    todayKey: '2026-12-05',
    sleepLogs: lowSleepLogs,
    dailyDayTypesByDate: busyWeekDayTypes,
    adaptations: {},
    exerciseStats: {},
  });
  assert.equal(fatiguedReport.shouldSuggestDeload, true);
  assert.ok(fatiguedReport.avgSleepReadinessPct !== null && fatiguedReport.avgSleepReadinessPct < 60);
  assert.equal(fatiguedReport.workoutsLast7Days, 4);

  // Good sleep -> no Deload suggestion
  const restedReport = detectSystemicDeloadNeed({
    todayKey: '2026-12-05',
    sleepLogs: lowSleepLogs.map((l) => ({ ...l, recoveryScore: 8 })),
    dailyDayTypesByDate: busyWeekDayTypes,
    adaptations: {},
    exerciseStats: {},
  });
  assert.equal(restedReport.shouldSuggestDeload, false);

  // 4. Deload 7-day toggle lifecycle + ~25-30% non-destructive scaling
  const deloadState = createDeloadModeState('2026-12-05');
  assert.equal(deloadState.active, true);
  assert.equal(deloadState.startedAtDateKey, '2026-12-05');
  assert.equal(deloadState.endsAtDateKey, '2026-12-11');
  assert.equal(isDeloadModeActive(deloadState, '2026-12-05'), true);
  assert.equal(getDeloadDaysRemaining(deloadState, '2026-12-05'), 7);
  assert.equal(getDeloadDaysRemaining(deloadState, '2026-12-11'), 1);
  assert.equal(isDeloadModeActive(deloadState, '2026-12-12'), false);

  const stoppedDeload = createInactiveDeloadModeState(deloadState, '2026-12-07');
  assert.equal(isDeloadModeActive(stoppedDeload, '2026-12-07'), false);

  const baseEx = {
    id: 'ex1',
    name: 'Wyciskanie sztangi na ławce płaskiej',
    muscleGroup: 'klatka' as const,
    cue: 'Kontrola',
    sets: 4,
    reps: '6-8',
    weightKg: 80,
    restSec: 150,
  };
  const scaled = scaleExerciseForDeload(baseEx, 28);
  assert.equal(baseEx.sets, 4); // original untouched
  assert.equal(baseEx.weightKg, 80); // original untouched
  assert.equal(scaled.sets, 3);
  assert.equal(scaled.weightKg, 57.5); // 80 * 0.72 = 57.6 -> 57.5 kg (~28% reduction)

  const scaledList = applyDeloadScalingToExercises([baseEx], deloadState, '2026-12-06');
  assert.equal(scaledList[0].sets, 3);
  assert.equal(scaledList[0].weightKg, 57.5);

  const normalList = applyDeloadScalingToExercises([baseEx], stoppedDeload, '2026-12-06');
  assert.equal(normalList[0].sets, 4);
  assert.equal(normalList[0].weightKg, 80);
});

test('Polish voice quick-log parser extracts weight & reps from numeric, decimal, spoken, and bodyweight transcripts', async () => {
  const {
    SPEECH_UNSUPPORTED_MESSAGE_PL,
    mapSpeechRecognitionErrorPolish,
    parsePolishWorkoutSetTranscript,
  } = await import('./voiceQuickLog');

  // Standard numeric Polish phrasing
  const r1 = parsePolishWorkoutSetTranscript('80 kilo, 8 powtórzeń');
  assert.equal(r1.matchedAny, true);
  assert.equal(r1.weightKg, 80);
  assert.equal(r1.reps, 8);

  // Decimal comma + "razy"
  const r2 = parsePolishWorkoutSetTranscript('82,5 kg 6 razy');
  assert.equal(r2.weightKg, 82.5);
  assert.equal(r2.reps, 6);

  // Spoken Polish numbers + "i pół"
  const r3 = parsePolishWorkoutSetTranscript('dwadzieścia dwa i pół kilo dziesięć powtórzeń');
  assert.equal(r3.weightKg, 22.5);
  assert.equal(r3.reps, 10);

  // Shorthand "60 na 12"
  const r4 = parsePolishWorkoutSetTranscript('60 na 12');
  assert.equal(r4.weightKg, 60);
  assert.equal(r4.reps, 12);

  // Bodyweight + reps
  const r5 = parsePolishWorkoutSetTranscript('masa ciała 14 powtórzeń');
  assert.equal(r5.weightKg, 0);
  assert.equal(r5.reps, 14);

  // Weight-only or reps-only partial updates
  const r6 = parsePolishWorkoutSetTranscript('95 kilogramów');
  assert.equal(r6.weightKg, 95);
  assert.equal(r6.reps, null);

  const r7 = parsePolishWorkoutSetTranscript('12 powtórzeń');
  assert.equal(r7.weightKg, null);
  assert.equal(r7.reps, 12);

  // Unmatched gibberish returns matchedAny = false
  const r8 = parsePolishWorkoutSetTranscript('zrób przerwę teraz');
  assert.equal(r8.matchedAny, false);
  assert.equal(r8.weightKg, null);
  assert.equal(r8.reps, null);

  // Polish error & unsupported messages
  assert.ok(SPEECH_UNSUPPORTED_MESSAGE_PL.includes('przeglądarka'));
  assert.ok(mapSpeechRecognitionErrorPolish('not-allowed').includes('mikrofonu'));
  assert.equal(mapSpeechRecognitionErrorPolish('aborted'), '');
});

test('quick recipe utilities expose method/time options, format Polish shopping checklist, and build valid meal payloads', async () => {
  const {
    QUICK_RECIPE_METHOD_OPTIONS,
    QUICK_RECIPE_TIME_OPTIONS,
    buildMealInputFromQuickRecipe,
    formatQuickRecipeShoppingChecklist,
  } = await import('./quickRecipe');

  assert.deepEqual(
    QUICK_RECIPE_METHOD_OPTIONS.map((o) => o.label),
    ['Air Fryer', 'Patelnia', 'Na zimno', 'Piekarnik']
  );
  assert.deepEqual([...QUICK_RECIPE_TIME_OPTIONS], [10, 15, 30]);

  const sampleRecipe = {
    title: 'Kurczak z ziemniakami z Air Fryera',
    method: 'air_fryer' as const,
    prepMinutes: 15,
    temperatureC: 195,
    cookMinutes: 12,
    budgetNote: 'Tani, sycący obiad z podstawowych składników (ok. 11 zł).',
    aiNotes: 'Wysoka podaż białka idealnie domyka dzisiejszy bilans.',
    ingredients: [
      { id: 'q1', name: 'Pierś z kurczaka', grams: 200, calories: 330, protein: 62, carbs: 0, fat: 7.2 },
      { id: 'q2', name: 'Ziemniaki', grams: 250, calories: 193, protein: 5, carbs: 43.8, fat: 0.3 },
      { id: 'q3', name: 'Oliwa z oliwek', grams: 10, calories: 88, protein: 0, carbs: 0, fat: 10 },
    ],
    steps: [
      'Pokrój kurczaka i ziemniaki w kostkę, skrop oliwą i dopraw papryką.',
      'Piecz w Air Fryerze w 195°C przez 12 minut, mieszając w połowie.',
    ],
  };

  const checklist = formatQuickRecipeShoppingChecklist(sampleRecipe);
  assert.ok(checklist.includes('Lista składników: Kurczak z ziemniakami z Air Fryera'));
  assert.ok(checklist.includes('Air Fryer'));
  assert.ok(checklist.includes('195°C'));
  assert.ok(checklist.includes('- [ ] Pierś z kurczaka — 200 g'));
  assert.ok(checklist.includes('- [ ] Ziemniaki — 250 g'));
  assert.ok(checklist.includes('611 kcal'));

  const mealPayload = buildMealInputFromQuickRecipe(sampleRecipe, 'obiad', '2026-12-06');
  assert.equal(mealPayload.dateKey, '2026-12-06');
  assert.equal(mealPayload.mealType, 'obiad');
  assert.equal(mealPayload.source, 'text');
  assert.equal(mealPayload.title, 'Kurczak z ziemniakami z Air Fryera');
  assert.equal(mealPayload.totalCalories, 611);
  assert.equal(mealPayload.totalProtein, 67);
  assert.equal(mealPayload.totalCarbs, 43.8);
  assert.equal(mealPayload.totalFat, 17.5);
  assert.equal(mealPayload.ingredients.length, 3);
  assert.ok(mealPayload.rawInput.includes('Air Fryer'));
});

test('weekly calorie balance detects >150 kcal surplus, spreads evenly across 2/3/5 days, and adjusts daily summary target', async () => {
  const {
    SURPLUS_SPREAD_DAY_OPTIONS,
    SURPLUS_SPREAD_THRESHOLD_KCAL,
    addDaysToDateKey,
    buildSurplusSpreadPlan,
    calculateCalorieSurplus,
    formatSignedKcal,
    getUpcomingCalorieAdjustments,
    shouldOfferSurplusSpread,
  } = await import('./calorieBalance');
  const { calculateDailySummary } = await import('./nutrition');

  assert.equal(SURPLUS_SPREAD_THRESHOLD_KCAL, 150);
  assert.deepEqual([...SURPLUS_SPREAD_DAY_OPTIONS], [2, 3, 5]);
  assert.equal(addDaysToDateKey('2026-12-30', 3), '2027-01-02');

  // Threshold strictly > 150 kcal
  assert.equal(calculateCalorieSurplus(2650, 2500), 150);
  assert.equal(shouldOfferSurplusSpread(2650, 2500), false);
  assert.equal(shouldOfferSurplusSpread(2651, 2500), true);
  assert.equal(shouldOfferSurplusSpread(2400, 2500), false);

  // Even spread: +600 kcal over 3 days -> -200/day for next 3 days
  const plan3 = buildSurplusSpreadPlan('2026-12-06', 600, 3);
  assert.equal(plan3.length, 3);
  assert.deepEqual(
    plan3.map((p) => [p.dateKey, p.deltaKcal]),
    [
      ['2026-12-07', -200],
      ['2026-12-08', -200],
      ['2026-12-09', -200],
    ]
  );

  // Remainder distribution preserves exact weekly sum: +500 kcal over 3 days -> -167, -167, -166
  const planRemainder = buildSurplusSpreadPlan('2026-12-06', 500, 3);
  assert.deepEqual(
    planRemainder.map((p) => p.deltaKcal),
    [-167, -167, -166]
  );
  assert.equal(
    planRemainder.reduce((sum, p) => sum + p.deltaKcal, 0),
    -500
  );

  // 5-day spread check
  const plan5 = buildSurplusSpreadPlan('2026-12-06', 500, 5);
  assert.equal(plan5.length, 5);
  assert.equal(plan5[4].dateKey, '2026-12-11');
  assert.equal(plan5[0].deltaKcal, -100);

  // Signed Polish formatting
  assert.equal(formatSignedKcal(-200), '-200 kcal');
  assert.equal(formatSignedKcal(150), '+150 kcal');

  // Upcoming adjustments sorted ascending strictly after todayKey
  const upcoming = getUpcomingCalorieAdjustments(
    {
      '2026-12-06': {
        userId: 'u1',
        dateKey: '2026-12-06',
        deltaKcal: -100,
        sourceDateKey: '2026-12-05',
        sourceSurplusKcal: 200,
        spreadDays: 2,
      },
      '2026-12-08': {
        userId: 'u1',
        dateKey: '2026-12-08',
        deltaKcal: -200,
        sourceDateKey: '2026-12-06',
        sourceSurplusKcal: 400,
        spreadDays: 2,
      },
      '2026-12-07': {
        userId: 'u1',
        dateKey: '2026-12-07',
        deltaKcal: -200,
        sourceDateKey: '2026-12-06',
        sourceSurplusKcal: 400,
        spreadDays: 2,
      },
    },
    '2026-12-06'
  );
  assert.deepEqual(
    upcoming.map((u) => u.dateKey),
    ['2026-12-07', '2026-12-08']
  );

  // Dashboard / Food daily summary target reflects balanceAdjustmentKcal
  const summary = calculateDailySummary(
    [],
    { dailyCaloriesGoal: 2500, proteinGoal: 170, carbsGoal: 260, fatGoal: 75 },
    0,
    -200
  );
  assert.equal(summary.baseGoalKcal, 2500);
  assert.equal(summary.balanceAdjustmentKcal, -200);
  assert.equal(summary.goalKcal, 2300);
  assert.equal(summary.remainingKcal, 2300);
});

test('Autopilot AI engine computes verified Mifflin-St Jeor BMR, 7-day step multiplier, ISSN macros, readiness, and weekly trigger', async () => {
  const {
    buildAutopilotState,
    buildAutopilotWorkoutAdaptation,
    calculate7DayAverageSteps,
    calculateGoalCalorieDelta,
    calculateMifflinStJeorBmr,
    calculateScienceBackedMacros,
    calculateStepAdjustedActivityMultiplier,
    evaluateAutopilotWorkoutReadiness,
    shouldRunWeeklyAutopilotRecalc,
  } = await import('./autopilot');
  const { calculateDailySummary } = await import('./nutrition');

  // 1. Mifflin-St Jeor BMR exact verification
  // Men: 10*80 + 6.25*180 - 5*30 + 5 = 800 + 1125 - 150 + 5 = 1780
  assert.equal(
    calculateMifflinStJeorBmr({ gender: 'mezczyzna', weightKg: 80, heightCm: 180, age: 30 }),
    1780
  );
  // Women: 10*60 + 6.25*165 - 5*28 - 161 = 600 + 1031.25 - 140 - 161 = 1330.25 -> 1330
  assert.equal(
    calculateMifflinStJeorBmr({ gender: 'kobieta', weightKg: 60, heightCm: 165, age: 28 }),
    1330
  );

  // 2. 7-day average steps & activity multiplier
  const stepsMap = {
    '2026-12-06': 12000,
    '2026-12-05': 10000,
    '2026-12-04': 11000,
    '2026-11-20': 2000, // outside 7-day window
  };
  const stepStats = calculate7DayAverageSteps(stepsMap, '2026-12-06', 8000);
  assert.equal(stepStats.avgSteps7d, 11000);
  assert.equal(stepStats.loggedDaysCount, 3);

  const multLow = calculateStepAdjustedActivityMultiplier('srednia', 4000);
  const multHigh = calculateStepAdjustedActivityMultiplier('srednia', 13000);
  assert.ok(multHigh > multLow);

  // 3. Goal calorie deltas within verified sports nutrition bands
  assert.equal(calculateGoalCalorieDelta('utrzymanie', 0.2), 0);
  assert.equal(calculateGoalCalorieDelta('redukcja', 0.1), -500);
  assert.equal(calculateGoalCalorieDelta('redukcja', -0.4), -400);
  assert.equal(calculateGoalCalorieDelta('redukcja', -1.1), -300);
  assert.equal(calculateGoalCalorieDelta('masa', 0.0), 350);
  assert.equal(calculateGoalCalorieDelta('masa', 0.25), 275);
  assert.equal(calculateGoalCalorieDelta('masa', 0.8), 200);

  // 4. Full science-backed plan: ISSN protein (1.8-2.2 g/kg), fats (0.8-1.0 g/kg), higher carbs on Training Days
  const plan = calculateScienceBackedMacros({
    profile: {
      gender: 'mezczyzna',
      age: 30,
      heightCm: 180,
      weightKg: 80,
      activityLevel: 'srednia',
      primaryGoal: 'redukcja',
      dailyStepsGoal: 10000,
    },
    dailyStepsByDate: stepsMap,
    weightLogs: [
      { id: '2026-11-26', userId: 'u1', dateKey: '2026-11-26', weightKg: 80.5 },
      { id: '2026-12-06', userId: 'u1', dateKey: '2026-12-06', weightKg: 80.0 },
    ],
    todayKey: '2026-12-06',
  });
  assert.equal(plan.bmrKcal, 1780);
  assert.ok(plan.proteinPerKg >= 1.8 && plan.proteinPerKg <= 2.2);
  assert.ok(plan.fatPerKg >= 0.8 && plan.fatPerKg <= 1.0);
  assert.ok(plan.trainingMacros.calories > plan.restMacros.calories);
  assert.ok(plan.trainingMacros.carbs > plan.restMacros.carbs);
  assert.equal(plan.trainingMacros.protein, plan.restMacros.protein);

  // 5. AutopilotState serialization has zero undefined/null fields
  const state = buildAutopilotState({
    todayKey: '2026-12-06',
    trigger: 'weight',
    notePl: 'Autopilot: zaktualizowano makro na podstawie nowej wagi i kroków.',
    plan,
  });
  assert.equal(state.lastRecalcDateKey, '2026-12-06');
  assert.equal(state.lastTrigger, 'weight');
  assert.equal(typeof state.weightTrendKg, 'number');

  // 6. Weekly recalc trigger (fires at 7+ days only when enabled)
  assert.equal(
    shouldRunWeeklyAutopilotRecalc({ autopilotEnabled: false, autopilotState: state }, '2026-12-20'),
    false
  );
  assert.equal(
    shouldRunWeeklyAutopilotRecalc({ autopilotEnabled: true, autopilotState: state }, '2026-12-12'),
    false
  );
  assert.equal(
    shouldRunWeeklyAutopilotRecalc({ autopilotEnabled: true, autopilotState: state }, '2026-12-13'),
    true
  );

  // 7. Workout readiness flags lighter session when Sleep Readiness < 65%
  const summaryNormal = calculateDailySummary(
    [],
    { dailyCaloriesGoal: 2500, proteinGoal: 170, carbsGoal: 260, fatGoal: 75 },
    0,
    0
  );
  const lowSleepReadiness = evaluateAutopilotWorkoutReadiness({
    dayType: 'training',
    todayKey: '2026-12-06',
    latestSleep: {
      id: 's1',
      userId: 'u1',
      dateKey: '2026-12-06',
      bedTime: '01:00',
      wakeTime: '06:00',
      durationHours: 5,
      feeling: 'Zmęczony',
      source: 'text',
      recoveryScore: 5, // 50% < 65%
      aiSummary: '',
      trainingRecommendation: '',
    },
    nutritionSummary: summaryNormal,
  });
  assert.equal(lowSleepReadiness.needsAdjustment, true);
  assert.equal(lowSleepReadiness.lowSleepFlag, true);
  assert.equal(lowSleepReadiness.status, 'lighter');

  const adaptation = buildAutopilotWorkoutAdaptation({
    activeDay: {
      id: 'day_a',
      name: 'FBW A',
      focus: 'Góra',
      exercises: [
        {
          id: 'ex1',
          name: 'Wyciskanie sztangi',
          sets: 4,
          reps: '6-8',
          weightKg: 80,
          restSec: 150,
        },
      ],
    },
    readiness: lowSleepReadiness,
    nutritionSummary: summaryNormal,
    latestSleep: null,
  });
  assert.equal(adaptation.adaptedExercises.length, 1);
  assert.equal(adaptation.adaptedExercises[0].sets, 3);
  assert.equal(adaptation.adaptedExercises[0].weightKg, 72.5);
});

test('normalizeDateKey enforces YYYY-MM-DD format and stripUndefinedDeep removes nested undefined values', async () => {
  const { normalizeDateKey, stripUndefinedDeep } = await import('./firestoreSanitize');

  assert.equal(normalizeDateKey('2026-12-06', '2026-01-01'), '2026-12-06');
  assert.equal(normalizeDateKey(' 2026-05-14 ', '2026-01-01'), '2026-05-14');
  assert.equal(normalizeDateKey('2026-12-06T14:22:00.000Z', '2026-01-01'), '2026-12-06');
  assert.equal(normalizeDateKey('invalid-date', '2026-12-06'), '2026-12-06');
  assert.equal(normalizeDateKey('', '2026-12-06'), '2026-12-06');
  assert.equal(normalizeDateKey(undefined, '2026-12-06'), '2026-12-06');
  assert.equal(normalizeDateKey(null, '2026-12-06'), '2026-12-06');

  const cleaned = stripUndefinedDeep({
    a: 1,
    b: undefined,
    nested: {
      ok: 'tak',
      bad: undefined,
      arr: [{ x: 1, y: undefined }, undefined, { z: 'ok' }],
    },
  });
  assert.deepEqual(cleaned, {
    a: 1,
    nested: {
      ok: 'tak',
      arr: [{ x: 1 }, { z: 'ok' }],
    },
  });
});

test('Autopilot AI activation handles empty weight, steps, sleep logs, and missing profile fields safely', async () => {
  const {
    buildAutopilotState,
    calculateScienceBackedMacros,
    evaluateAutopilotWorkoutReadiness,
  } = await import('./autopilot');
  const { stripUndefinedDeep } = await import('./firestoreSanitize');

  const plan = calculateScienceBackedMacros({
    profile: {},
    dailyStepsByDate: {},
    weightLogs: [],
    todayKey: '2026-12-06',
  });

  assert.ok(Number.isFinite(plan.bmrKcal) && plan.bmrKcal >= 800 && plan.bmrKcal <= 5000);
  assert.ok(Number.isFinite(plan.tdeeKcal) && plan.tdeeKcal >= 1000 && plan.tdeeKcal <= 10000);
  assert.equal(plan.avgSteps7d, 10000);
  assert.equal(plan.goalDeltaKcal, 0);
  assert.ok(plan.trainingMacros.calories >= 1100);
  assert.ok(plan.restMacros.calories >= 1000);

  const state = buildAutopilotState({
    todayKey: '2026-12-06',
    trigger: 'toggle',
    notePl: 'Autopilot włączony: wyliczono cele startowe.',
    plan,
  });
  const sanitized = stripUndefinedDeep({
    autopilotEnabled: true,
    autopilotState: state,
    trainingMacros: plan.trainingMacros,
    restMacros: plan.restMacros,
  });
  assert.equal(sanitized.autopilotEnabled, true);
  assert.equal(sanitized.autopilotState.weightTrendKg, 0);
  assert.equal(Object.values(sanitized.autopilotState).includes(undefined as never), false);

  const readiness = evaluateAutopilotWorkoutReadiness({
    dayType: 'training',
    todayKey: '2026-12-06',
    latestSleep: null,
    nutritionSummary: calculateDailySummary(
      [],
      {
        dailyCaloriesGoal: plan.trainingMacros.calories,
        proteinGoal: plan.trainingMacros.protein,
        carbsGoal: plan.trainingMacros.carbs,
        fatGoal: plan.trainingMacros.fat,
      },
      0,
      0
    ),
  });
  assert.equal(readiness.status, 'optimal');
  assert.equal(readiness.sleepReadinessPct, null);
});

test('strict anatomical exercise classifier maps rear delts to barki (NEVER klatka) and enforces all 10 muscle groups', async () => {
  const {
    classifyExerciseByName,
    resolveImportedExerciseMuscleGroup,
    isRearDeltExerciseName,
  } = await import('./exerciseClassifier');

  // Rear delts -> ALWAYS Barki (sub-tag: Tył barku), NEVER Klatka
  const rearDeltNames = [
    'Tył barku',
    'Odwrotne rozpiętki',
    'Odwrotne rozpiętki na maszynie',
    'Maszyna na tył barku',
    'Reverse Peck Deck',
    'Reverse Pec Deck',
    'Face Pull',
    'Face pull z liną',
    'Unoszenie hantli w opadzie',
    'Unoszenie hantli w opadzie tułowia',
  ];
  for (const name of rearDeltNames) {
    assert.equal(isRearDeltExerciseName(name), true, `${name} should be recognized as rear delt`);
    const res = classifyExerciseByName(name);
    assert.equal(res.primary, 'barki', `${name} must map to barki, got ${res.primary}`);
    assert.equal(res.subTag, 'Tył barku', `${name} must have subTag Tył barku`);
    // Even if AI wrongly outputs 'klatka', strict resolver overrides it to 'barki'
    assert.equal(
      resolveImportedExerciseMuscleGroup(name, 'klatka'),
      'barki',
      `resolveImportedExerciseMuscleGroup must override klatka -> barki for ${name}`
    );
  }

  // Chest -> Klatka
  for (const name of [
    'Rozpiętki na maszynie butterfly',
    'Rozpiętki na bramie',
    'Rozpiętki z hantlami',
    'Wyciskanie leżąc',
    'Wyciskanie skos dodatni',
    'Pompki na poręczach (dipy pod klatkę)',
  ]) {
    assert.equal(classifyExerciseByName(name).primary, 'klatka', `${name} -> klatka`);
  }

  // Front Delts -> Barki (Przód barku)
  for (const name of ['Wyciskanie żołnierskie', 'OHP', 'Wznosy przodem']) {
    const res = classifyExerciseByName(name);
    assert.equal(res.primary, 'barki', `${name} -> barki`);
    assert.equal(res.subTag, 'Przód barku', `${name} -> Przód barku`);
  }

  // Side Delts -> Barki (Bok barku)
  for (const name of ['Wznosy bokiem', 'Wznosy linki wyciągu bokiem jednorącz']) {
    const res = classifyExerciseByName(name);
    assert.equal(res.primary, 'barki', `${name} -> barki`);
    assert.equal(res.subTag, 'Bok barku', `${name} -> Bok barku`);
  }

  // Back -> Plecy
  for (const name of [
    'Podciąganie na drążku',
    'Ściąganie drążka wyciągu górnego',
    'Wiosłowanie sztangą',
    'Wiosłowanie hantlem',
    'Wiosłowanie na maszynie',
    'Narciarz na wyciągu',
  ]) {
    assert.equal(classifyExerciseByName(name).primary, 'plecy', `${name} -> plecy`);
  }

  // Traps -> Kaptury
  assert.equal(classifyExerciseByName('Szrugsy ze sztangą').primary, 'kaptury');
  assert.equal(classifyExerciseByName('Szrugsy hantlami').primary, 'kaptury');

  // Biceps (incl. hammer curls with forearm secondary)
  assert.equal(classifyExerciseByName('Uginanie ramion ze sztangą').primary, 'biceps');
  assert.equal(classifyExerciseByName('Modlitewnik').primary, 'biceps');
  const hammer = classifyExerciseByName('Uginanie młotkowe z hantlami');
  assert.equal(hammer.primary, 'biceps');
  assert.ok(hammer.secondary.includes('przedramie'), 'Hammer curls should include przedramie secondary');
  assert.equal(classifyExerciseByName('Młotki').primary, 'biceps');

  // Triceps
  for (const name of [
    'Prostowanie na wyciągu górnym',
    'Wyciskanie francuskie',
    'Pompki wąsko',
  ]) {
    assert.equal(classifyExerciseByName(name).primary, 'triceps', `${name} -> triceps`);
  }

  // Forearms
  for (const name of ['Uginanie nadgarstków', 'Spacer farmera', 'Zwis na drążku']) {
    assert.equal(classifyExerciseByName(name).primary, 'przedramie', `${name} -> przedramie`);
  }

  // Abs
  for (const name of ['Allahy na wyciągu', 'Plank (deska)', 'Unoszenie nóg w zwisie', 'Brzuszki']) {
    assert.equal(classifyExerciseByName(name).primary, 'brzuch', `${name} -> brzuch`);
  }

  // Legs
  for (const name of [
    'Przysiad ze sztangą',
    'Suwnica',
    'Wyprosty nóg na maszynie',
    'Uginanie nóg leżąc',
    'RDL',
    'Wspięcia na łydki',
  ]) {
    assert.equal(classifyExerciseByName(name).primary, 'nogi', `${name} -> nogi`);
  }

  // Cardio
  for (const name of ['Bieżnia', 'Rower stacjonarny', 'Orbitrek', 'Schody', 'Skakanka']) {
    assert.equal(classifyExerciseByName(name).primary, 'kardio', `${name} -> kardio`);
  }
});

test('Muscle Recovery Map lights up Barki (NOT Klatka) when logging rear-delt exercises even with legacy klatka tag', async () => {
  const { calculateUpperBodyMuscleRecovery } = await import('./muscleRecovery');
  const nowMs = new Date('2026-12-06T12:00:00Z').getTime();
  const twoHoursAgoMs = new Date('2026-12-06T10:00:00Z').getTime();

  const summary = calculateUpperBodyMuscleRecovery({
    nowMs,
    latestSleep: null,
    customExercises: [],
    workoutPlan: {
      id: 'default',
      userId: 'u1',
      name: 'Plan testowy',
      notes: '',
      days: [
        {
          id: 'd1',
          name: 'Dzień A',
          focus: 'Test',
          exercises: [
            {
              id: 'e1',
              name: 'Odwrotne rozpiętki na maszynie (Reverse Peck Deck)',
              muscleGroup: 'klatka', // Simulate legacy buggy saved plan
              sets: 3,
              reps: '12-15',
              weightKg: 35,
              restSec: 75,
              cue: '',
            },
          ],
        },
      ],
    },
    exerciseStats: {
      odwrotne_rozpietki_na_maszynie_reverse_peck_deck: {
        userId: 'u1',
        exerciseName: 'Odwrotne rozpiętki na maszynie (Reverse Peck Deck)',
        exerciseKey: 'odwrotne_rozpietki_na_maszynie_reverse_peck_deck',
        lastWeightKg: 35,
        lastReps: 15,
        lastDateKey: '2026-12-06',
        prWeightKg: 35,
        prReps: 15,
        prDateKey: '2026-12-06',
        recentSets: [
          {
            dateKey: '2026-12-06',
            weightKg: 35,
            reps: 15,
            loggedAtMs: twoHoursAgoMs,
          },
        ],
      },
    },
  });

  // Barki MUST be fatigued (<50%), while Klatka MUST remain untouched (100% ready)
  assert.ok(
    summary.muscles.barki.recoveryPct < 50,
    `Barki should be fatigued after Reverse Peck Deck, got ${summary.muscles.barki.recoveryPct}%`
  );
  assert.equal(summary.muscles.barki.status, 'fatigued');
  assert.equal(summary.muscles.klatka.recoveryPct, 100);
  assert.equal(summary.muscles.klatka.status, 'ready');
});

test('workout plan templates library provides 6 diverse anatomically valid Polish plans, duplication, and summaries', async () => {
  const {
    WORKOUT_PLAN_TEMPLATES,
    instantiateTemplateAsDraft,
    cloneWorkoutPlanForDuplication,
    summarizeWorkoutPlan,
    createBlankWorkoutPlanDraft,
  } = await import('../data/workoutPlanTemplates');
  const { classifyExercise } = await import('./exerciseClassifier');

  assert.equal(WORKOUT_PLAN_TEMPLATES.length, 6);

  for (const tpl of WORKOUT_PLAN_TEMPLATES) {
    assert.ok(tpl.title.length > 0);
    assert.ok(tpl.days.length >= 2);
    const summary = summarizeWorkoutPlan(tpl);
    assert.equal(summary.daysCount, tpl.days.length);
    assert.ok(summary.totalExercises >= 10, `${tpl.title} should have exercises`);
    assert.ok(summary.muscleEmojis.length >= 2, `${tpl.title} should report muscle emojis`);

    // Verify every exercise in every template adheres to strict anatomical classification
    for (const day of tpl.days) {
      for (const ex of day.exercises) {
        const classified = classifyExercise(ex.name, ex.muscleGroup);
        assert.equal(
          classified.primary,
          ex.muscleGroup,
          `Template "${tpl.title}" exercise "${ex.name}" expected ${ex.muscleGroup}, got ${classified.primary}`
        );
      }
    }

    // Instantiating as editable draft must create fresh IDs and keep exercises intact
    const draft = instantiateTemplateAsDraft(tpl);
    assert.equal(draft.name, tpl.title);
    assert.equal(draft.days.length, tpl.days.length);
    assert.notEqual(draft.days[0].id, tpl.days[0].id);
  }

  // Duplication clones with "(Kopia)" and unique IDs without mutating original
  const originalDraft = instantiateTemplateAsDraft(WORKOUT_PLAN_TEMPLATES[0]);
  const copy = cloneWorkoutPlanForDuplication(originalDraft);
  assert.equal(copy.name, `${originalDraft.name} (Kopia)`);
  assert.equal(copy.days.length, originalDraft.days.length);
  assert.notEqual(copy.days[0].id, originalDraft.days[0].id);
  assert.notEqual(copy.days[0].exercises[0].id, originalDraft.days[0].exercises[0].id);

  // Blank plan draft for "+ Stwórz własny plan" is valid and editable
  const blank = createBlankWorkoutPlanDraft();
  assert.ok(blank.name.length > 0);
  assert.equal(blank.days.length, 1);
  assert.equal(blank.days[0].exercises.length, 1);
});

test('Firestore sanitization strips NaN/Infinity in arrays, clamps Autopilot/Deload state, and enforces YYYY-MM-DD', async () => {
  const { stripUndefinedDeep, normalizeDateKey } = await import('./firestoreSanitize');
  const { buildAutopilotState } = await import('./autopilot');
  const { createDeloadModeState, createInactiveDeloadModeState } = await import('./plateauDeload');
  const { createDefaultProfile } = await import('../data/seedData');

  const cleaned = stripUndefinedDeep({
    ok: 42,
    badNum: Number.NaN,
    infNum: Number.POSITIVE_INFINITY,
    undef: undefined,
    nested: {
      arr: [1, undefined, Number.NaN, Number.NEGATIVE_INFINITY, 2],
    },
  });
  assert.deepEqual(cleaned, {
    ok: 42,
    nested: { arr: [1, 2] },
  });

  const dateKeyPattern = /^\d{4}-\d{2}-\d{2}$/;
  assert.match(normalizeDateKey('invalid-date', 'also-invalid'), dateKeyPattern);

  const autopilotState = buildAutopilotState({
    todayKey: 'bad-date',
    trigger: 'toggle',
    notePl: 'Test',
    plan: {
      bmrKcal: Number.NaN,
      activityMultiplier: 1.5,
      tdeeKcal: Number.POSITIVE_INFINITY,
      avgSteps7d: Number.NaN,
      loggedStepDays: 0,
      weightTrendKg: Number.NaN,
      goalDeltaKcal: Number.NaN,
      trainingMacros: { calories: 2500, protein: 170, carbs: 280, fat: 75 },
      restMacros: { calories: 2200, protein: 170, carbs: 205, fat: 75 },
      proteinPerKg: 2.0,
      fatPerKg: 0.9,
    },
  });
  assert.match(autopilotState.lastRecalcDateKey, dateKeyPattern);
  assert.equal(Number.isFinite(autopilotState.bmrKcal), true);
  assert.equal(Number.isFinite(autopilotState.tdeeKcal), true);
  assert.equal(Number.isFinite(autopilotState.avgSteps7d), true);
  assert.equal(Number.isFinite(autopilotState.weightTrendKg), true);
  assert.equal(Number.isFinite(autopilotState.goalDeltaKcal), true);

  const deload = createDeloadModeState('not-a-date', Number.NaN, Number.NaN);
  assert.match(deload.startedAtDateKey, dateKeyPattern);
  assert.match(deload.endsAtDateKey, dateKeyPattern);
  assert.equal(Number.isFinite(deload.reductionPct), true);

  const inactiveDeload = createInactiveDeloadModeState(
    { active: true, startedAtDateKey: 'bad', endsAtDateKey: 'bad', reductionPct: Number.NaN },
    'bad'
  );
  assert.match(inactiveDeload.startedAtDateKey, dateKeyPattern);
  assert.match(inactiveDeload.endsAtDateKey, dateKeyPattern);
  assert.equal(Number.isFinite(inactiveDeload.reductionPct), true);

  const defaultProf = createDefaultProfile('u_123', 'A'.repeat(120), '');
  assert.equal(defaultProf.displayName.length, 80);
  assert.ok(defaultProf.email.length >= 3);
  assert.equal(defaultProf.autopilotEnabled, false);
});

test('Exercise Picker equipment metadata, cue round-trip, and Barki sub-tag filtering work cleanly', async () => {
  const { BUILTIN_EXERCISE_LIBRARY } = await import('../data/exerciseLibrary');
  const {
    encodeEquipmentInCue,
    extractEquipmentFromCue,
    filterExercises,
    inferExerciseEquipment,
  } = await import('./exercises');

  assert.equal(inferExerciseEquipment('Wyciskanie sztangi na ławce płaskiej'), 'Sztanga');
  assert.equal(inferExerciseEquipment('Wznosy hantli bokiem'), 'Hantle');
  assert.equal(inferExerciseEquipment('Odwrotne rozpiętki na maszynie (Reverse Peck Deck)'), 'Maszyna');
  assert.equal(inferExerciseEquipment('Face pull na wyciągu górnym'), 'Wyciąg');
  assert.equal(inferExerciseEquipment('Podciąganie na drążku nachwytem'), 'Masa ciała');

  const encoded = encodeEquipmentInCue('Łokcie blisko tułowia', 'Wyciąg');
  const decoded = extractEquipmentFromCue(encoded);
  assert.equal(decoded.equipment, 'Wyciąg');
  assert.equal(decoded.cleanCue, 'Łokcie blisko tułowia');

  const rearDelts = filterExercises(BUILTIN_EXERCISE_LIBRARY, {
    muscleGroup: 'barki',
    subTag: 'Tył barku',
  });
  assert.ok(rearDelts.length >= 3);

  const sideDelts = filterExercises(BUILTIN_EXERCISE_LIBRARY, {
    muscleGroup: 'barki',
    subTag: 'Bok barku',
  });
  assert.ok(sideDelts.length >= 2);

  const frontDelts = filterExercises(BUILTIN_EXERCISE_LIBRARY, {
    muscleGroup: 'barki',
    subTag: 'Przód barku',
  });
  assert.ok(frontDelts.length >= 3);

  const byEquipment = filterExercises(BUILTIN_EXERCISE_LIBRARY, {
    query: 'Wyciąg',
    muscleGroup: 'all',
  });
  assert.ok(byEquipment.length >= 5);
});

test('Training Calendar grid, Auto-Scheduler (fixed weekdays & smart rotation shift), past summary, and repeat workout work accurately', async () => {
  const {
    buildMonthCalendarCells,
    buildRepeatWorkoutDayFromSummary,
    POLISH_MONTH_NAMES,
    POLISH_WEEKDAY_SHORT,
    resolvePastWorkoutSummary,
    resolveScheduledDay,
    sanitizeTrainingCalendarState,
  } = await import('./trainingCalendar');

  assert.equal(POLISH_MONTH_NAMES[0], 'Styczeń');
  assert.equal(POLISH_MONTH_NAMES[11], 'Grudzień');
  assert.deepEqual(Array.from(POLISH_WEEKDAY_SHORT), ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb', 'Nd']);

  // December 2026 starts on Tuesday -> Monday-first grid starts with 2026-11-30
  const cells = buildMonthCalendarCells(2026, 11);
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].weekdayIso, 1);
  assert.equal(cells[cells.length - 1].weekdayIso, 7);
  assert.equal(cells.some((c) => c.dateKey === '2026-12-07' && c.inCurrentMonth), true);

  const samplePlans: import('../types/app').WorkoutPlan[] = [
    {
      id: 'plan_1',
      userId: 'u1',
      name: 'Góra / Dół',
      notes: '',
      days: [
        {
          id: 'd1',
          name: 'Góra A',
          focus: 'Klatka + Plecy',
          exercises: [
            {
              id: 'e1',
              name: 'Wyciskanie sztangi na ławce płaskiej',
              muscleGroup: 'klatka',
              sets: 4,
              reps: '6-8',
              weightKg: 80,
              restSec: 120,
            },
          ],
        },
        {
          id: 'd2',
          name: 'Dół',
          focus: 'Nogi',
          exercises: [
            {
              id: 'e2',
              name: 'Przysiad ze sztangą z tyłu',
              muscleGroup: 'nogi',
              sets: 4,
              reps: '6-8',
              weightKg: 100,
              restSec: 150,
            },
          ],
        },
      ],
    },
  ];

  // Mode A — Stałe dni tygodnia (Mon = Góra A, Wed = Dół)
  const fixedState = sanitizeTrainingCalendarState(
    {
      autoSchedule: {
        mode: 'fixed_weekdays',
        fixedWeekdays: {
          '1': { planId: 'plan_1', dayIndex: 0 },
          '3': { planId: 'plan_1', dayIndex: 1 },
        },
        rotationSequence: [],
        rotationFrequency: '3x_week',
        startDateKey: '2026-12-07',
      },
      overrides: {},
    },
    '2026-12-07'
  );
  // 2026-12-07 is Monday
  const monSched = resolveScheduledDay({
    dateKey: '2026-12-07',
    todayKey: '2026-12-07',
    calendarState: fixedState,
    plans: samplePlans,
    completedDateKeys: new Set(),
  });
  assert.equal(monSched.kind, 'plan');
  assert.equal(monSched.dayName, 'Góra A');
  assert.equal(monSched.muscleEmojis[0], '🏋️');

  // 2026-12-08 is Tuesday -> rest day
  const tueSched = resolveScheduledDay({
    dateKey: '2026-12-08',
    todayKey: '2026-12-07',
    calendarState: fixedState,
    plans: samplePlans,
    completedDateKeys: new Set(),
  });
  assert.equal(tueSched.kind, 'rest');

  // Mode B — Inteligentna rotacja (3x/week: Pn/Śr/Pt). If Mon (2026-12-07) is marked manual rest, Góra A shifts to Wed (2026-12-09)!
  const rotState = sanitizeTrainingCalendarState(
    {
      autoSchedule: {
        mode: 'smart_rotation',
        fixedWeekdays: {},
        rotationSequence: [
          { planId: 'plan_1', dayIndex: 0 },
          { planId: 'plan_1', dayIndex: 1 },
        ],
        rotationFrequency: '3x_week',
        startDateKey: '2026-12-07',
      },
      overrides: {
        '2026-12-07': { dateKey: '2026-12-07', kind: 'rest', note: 'Choroba' },
      },
    },
    '2026-12-07'
  );
  const shiftedWed = resolveScheduledDay({
    dateKey: '2026-12-09',
    todayKey: '2026-12-07',
    calendarState: rotState,
    plans: samplePlans,
    completedDateKeys: new Set(),
  });
  assert.equal(shiftedWed.kind, 'plan');
  assert.equal(shiftedWed.dayName, 'Góra A');

  const shiftedFri = resolveScheduledDay({
    dateKey: '2026-12-11',
    todayKey: '2026-12-07',
    calendarState: rotState,
    plans: samplePlans,
    completedDateKeys: new Set(),
  });
  assert.equal(shiftedFri.kind, 'plan');
  assert.equal(shiftedFri.dayName, 'Dół');

  // Past workout summary & "Powtórz ten trening dziś"
  const pastSummary = resolvePastWorkoutSummary(
    '2026-12-05',
    {
      ex_bench: {
        userId: 'u1',
        exerciseKey: 'ex_bench',
        exerciseName: 'Wyciskanie sztangi na ławce płaskiej',
        lastWeightKg: 85,
        lastReps: 8,
        lastDateKey: '2026-12-05',
        prWeightKg: 85,
        prReps: 8,
        prDateKey: '2026-12-05',
        recentSets: [
          { dateKey: '2026-12-05', weightKg: 80, reps: 8, loggedAtMs: 1000 },
          { dateKey: '2026-12-05', weightKg: 85, reps: 8, loggedAtMs: 2000 },
        ],
      },
    },
    {
      '2026-12-05': {
        userId: 'u1',
        dateKey: '2026-12-05',
        dayType: 'training',
        workoutCompleted: true,
        completedVariantName: 'Góra A',
      },
    },
    {}
  );
  assert.ok(pastSummary);
  assert.equal(pastSummary.totalSets, 2);
  assert.equal(pastSummary.prCount, 1);
  const repeatDay = buildRepeatWorkoutDayFromSummary(pastSummary);
  assert.equal(repeatDay.exercises.length, 1);
  assert.equal(repeatDay.exercises[0].weightKg, 85);
});

test('Gemini scanner JSON extractor, numeric sanitizer, and transient error classifier handle malformed/noisy outputs safely', async () => {
  const {
    extractSafeGeminiJson,
    sanitizeAiNumber,
    isTransientGeminiError,
  } = await import('../../server/gemini.ts');

  // Strips markdown code fences and leading/trailing prose
  const fenced = extractSafeGeminiJson<{ caloriesPer100g: number; productName: string }>(
    'Oto odczytana tabela:\n```json\n{"productName":"Skyr naturalny","caloriesPer100g":64}\n```\nGotowe!'
  );
  assert.deepEqual(fenced, { productName: 'Skyr naturalny', caloriesPer100g: 64 });

  // Extracts outermost object when prose wraps JSON without fences
  const noisy = extractSafeGeminiJson<{ title: string }>('Wynik analizy: {"title":"Owsianka"} — smacznego.');
  assert.deepEqual(noisy, { title: 'Owsianka' });

  // Returns null cleanly on garbage without throwing
  assert.equal(extractSafeGeminiJson('niepoprawny tekst bez jsona'), null);

  // Sanitizes NaN, undefined, negative, comma decimals, and out-of-range numbers
  assert.equal(sanitizeAiNumber(undefined, 0, 0, 1000, 0), 0);
  assert.equal(sanitizeAiNumber(Number.NaN, 0, 0, 1000, 1), 0);
  assert.equal(sanitizeAiNumber('12,46', 0, 0, 100, 1), 12.5);
  assert.equal(sanitizeAiNumber(-50, 0, 0, 1000, 0), 0);
  assert.equal(sanitizeAiNumber(99999, 0, 0, 1000, 0), 1000);

  // Identifies temporary 429/500/503 and network errors for silent retry
  assert.equal(isTransientGeminiError(new Error('429 RESOURCE_EXHAUSTED')), true);
  assert.equal(isTransientGeminiError(new Error('503 Service Unavailable')), true);
  assert.equal(isTransientGeminiError(new Error('500 INTERNAL')), true);
  assert.equal(isTransientGeminiError(new Error('fetch failed: ECONNRESET')), true);
  assert.equal(isTransientGeminiError(new Error('403 PERMISSION_DENIED')), false);
});

test('unified classifyExercise strictly prevents rear-delt exercises from ever becoming klatka even with legacy stored tag', async () => {
  const { classifyExercise } = await import('./exerciseClassifier');
  const rearDeltNames = [
    'Tył barku na maszynie',
    'Odwrotne rozpiętki',
    'Reverse Peck Deck',
    'Face Pull',
    'Unoszenie w opadzie',
  ];
  for (const name of rearDeltNames) {
    const res = classifyExercise(name, 'klatka');
    assert.equal(res.primary, 'barki', `${name} with legacy klatka tag must map to barki`);
    assert.equal(res.subTag, 'Tył barku', `${name} must carry Tył barku sub-tag`);
    assert.equal(res.displayLabel, '🥥 Barki • Tył barku');
  }
  // Valid manual override for non-rear-delt exercise is still honored
  const manualOverride = classifyExercise('Wyciskanie hantli', 'barki');
  assert.equal(manualOverride.primary, 'barki');
});

test('non-blocking AI scanner postJson honors AbortSignal cancellation, retries transient 503s, and sanitizes numbers safely', async () => {
  const { postJson, isScanCancelledError, sanitizeClientNumber } = await import('../services/aiApi');

  assert.equal(sanitizeClientNumber(undefined, 0, 0, 1000, 0), 0);
  assert.equal(sanitizeClientNumber(Number.NaN, 0, 0, 1000, 1), 0);
  assert.equal(sanitizeClientNumber('24,8', 0, 0, 100, 1), 24.8);

  // Pre-aborted signal cancels immediately without throwing generic error
  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(
    () => postJson('/api/ai/scan-nutrition-label', {}, { signal: preAborted.signal }),
    (err) => isScanCancelledError(err)
  );

  // Automatic retry on transient 503 succeeds on 2nd attempt
  const origFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return new Response(JSON.stringify({ error: 'chwilowo przeciążone' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true, value: 42 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const res = await postJson<{ ok: boolean; value: number }>(
      '/api/ai/scan-nutrition-label',
      { imageBase64: 'test' },
      { retries: 2, retryDelayMs: 10, timeoutMs: 2000 }
    );
    assert.equal(callCount, 2);
    assert.equal(res.ok, true);
    assert.equal(res.value, 42);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('daily convenience helpers deduplicate recent meals, scale editable grams, and resolve last-session / previous-set targets', async () => {
  const {
    extractRecentMeals,
    scaleRecentMealByGrams,
    resolveLastSessionSetHint,
    resolveCopyPreviousSetTarget,
  } = await import('./convenience');

  const meals = [
    {
      id: 'm1',
      userId: 'u1',
      dateKey: '2026-12-06',
      mealType: 'obiad' as const,
      title: 'Kurczak z ryżem',
      rawInput: 'Kurczak z ryżem',
      source: 'manual' as const,
      ingredients: [
        { id: 'i1', name: 'Kurczak', grams: 200, calories: 330, protein: 62, carbs: 0, fat: 7 },
        { id: 'i2', name: 'Ryż', grams: 100, calories: 350, protein: 7, carbs: 78, fat: 1 },
      ],
      totalCalories: 680,
      totalProtein: 69,
      totalCarbs: 78,
      totalFat: 8,
      aiNotes: '',
      createdAtMs: 1000,
    },
    {
      id: 'm2',
      userId: 'u1',
      dateKey: '2026-12-07',
      mealType: 'obiad' as const,
      title: '  kurczak   z ryżem ',
      rawInput: 'Kurczak z ryżem',
      source: 'manual' as const,
      ingredients: [
        { id: 'i3', name: 'Kurczak', grams: 150, calories: 250, protein: 46, carbs: 0, fat: 5 },
      ],
      totalCalories: 250,
      totalProtein: 46,
      totalCarbs: 0,
      totalFat: 5,
      aiNotes: '',
      createdAtMs: 2000,
    },
    {
      id: 'm3',
      userId: 'u1',
      dateKey: '2026-12-07',
      mealType: 'sniadanie' as const,
      title: 'Owsianka białkowa',
      rawInput: 'Owsianka',
      source: 'manual' as const,
      ingredients: [
        { id: 'i4', name: 'Owsianka', grams: 100, calories: 400, protein: 30, carbs: 50, fat: 8 },
      ],
      totalCalories: 400,
      totalProtein: 30,
      totalCarbs: 50,
      totalFat: 8,
      aiNotes: '',
      createdAtMs: 1500,
    },
  ];

  const recent = extractRecentMeals(meals, 8);
  assert.equal(recent.length, 2);
  assert.equal(recent[0].id, 'm2'); // newest duplicate wins
  assert.equal(recent[0].baseGrams, 150);
  assert.equal(recent[1].title, 'Owsianka białkowa');

  // Proportional scaling to 200 g (2x of 100 g)
  const scaled = scaleRecentMealByGrams(recent[1], 200, '2026-12-07');
  assert.equal(scaled.totalCalories, 800);
  assert.equal(scaled.totalProtein, 60);
  assert.equal(scaled.ingredients[0].grams, 200);

  // Last-session hint prefers prior day over today's logged set
  const stat = {
    id: 'bench',
    userId: 'u1',
    exerciseKey: 'bench',
    exerciseName: 'Wyciskanie',
    lastWeightKg: 82.5,
    lastReps: 7,
    lastDateKey: '2026-12-07',
    prWeightKg: 90,
    prReps: 5,
    prDateKey: '2026-11-20',
    recentSets: [
      { dateKey: '2026-12-07', weightKg: 82.5, reps: 7, loggedAtMs: 3000 },
      { dateKey: '2026-12-04', weightKg: 80, reps: 8, loggedAtMs: 2000 },
    ],
  };

  const hint = resolveLastSessionSetHint(stat, '2026-12-07');
  assert.ok(hint);
  assert.equal(hint.weightKg, 80);
  assert.equal(hint.reps, 8);
  assert.equal(hint.isFromToday, false);

  // Copy previous set prefers current session's logged set, falls back to stat
  const fromSession = resolveCopyPreviousSetTarget({ weightKg: 85, reps: 6 }, stat);
  assert.deepEqual(fromSession, { weightKg: 85, reps: 6, source: 'session' });

  const fromStat = resolveCopyPreviousSetTarget(null, stat);
  assert.deepEqual(fromStat, { weightKg: 82.5, reps: 7, source: 'last_session' });
});

test('AI scanning stress test: rejects raw technical errors, handles timeout/retry exhaustion, and sanitizes NaN/undefined across label, meal, and plan scanners', async () => {
  const {
    analyzeMealApi,
    scanNutritionLabelApi,
    parseWorkoutPlanApi,
    sanitizeAiErrorMessage,
    SCAN_FAILED_FALLBACK_PL,
  } = await import('../services/aiApi');

  // 1. Never leaks raw English / HTML / technical errors
  assert.equal(
    sanitizeAiErrorMessage('<html>502 Bad Gateway</html>', SCAN_FAILED_FALLBACK_PL),
    SCAN_FAILED_FALLBACK_PL
  );
  assert.equal(
    sanitizeAiErrorMessage('SyntaxError: Unexpected token < in JSON', SCAN_FAILED_FALLBACK_PL),
    SCAN_FAILED_FALLBACK_PL
  );
  assert.equal(
    sanitizeAiErrorMessage('RESOURCE_EXHAUSTED: quota exceeded', SCAN_FAILED_FALLBACK_PL),
    SCAN_FAILED_FALLBACK_PL
  );
  assert.equal(
    sanitizeAiErrorMessage('Wybierz lub zrób zdjęcie etykiety.', SCAN_FAILED_FALLBACK_PL),
    'Wybierz lub zrób zdjęcie etykiety.'
  );

  const origFetch = globalThis.fetch;
  try {
    // 2. Retry exhaustion on 503 throws clean Polish message (never raw English)
    let attempts503 = 0;
    globalThis.fetch = (async () => {
      attempts503 += 1;
      return new Response(JSON.stringify({ error: 'Internal Server Error: fetch failed' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        scanNutritionLabelApi(
          { imageBase64: 'abc', imageMimeType: 'image/jpeg' },
          { retries: 2, retryDelayMs: 5, timeoutMs: 2000 }
        ),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(!/Internal Server Error|fetch failed/i.test(err.message));
        assert.ok(err.message.includes('AI'));
        return true;
      }
    );
    assert.equal(attempts503, 3);

    // 3. Noisy / malformed numeric fields from Gemini are sanitized to finite numbers (zero NaN/undefined)
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('scan-nutrition-label')) {
        return new Response(
          JSON.stringify({
            productName: '',
            caloriesPer100g: 'NaN',
            proteinPer100g: '21,5',
            carbsPer100g: null,
            fatPer100g: -5,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('analyze-meal')) {
        return new Response(
          JSON.stringify({
            title: '  ',
            ingredients: [{ name: 'Kurczak', grams: 'bad', calories: undefined, protein: '32,4', carbs: null, fat: 4 }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          name: '',
          days: [
            {
              name: 'Góra',
              exercises: [
                { name: 'Face Pull', sets: 'abc', reps: '', weightKg: '22,3', restSec: 9999 },
                { name: '   ', sets: 3 },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const label = await scanNutritionLabelApi({ imageBase64: 'x', imageMimeType: 'image/jpeg' });
    assert.equal(label.productName, 'Zeskanowany produkt');
    assert.equal(label.caloriesPer100g, 0);
    assert.equal(label.proteinPer100g, 21.5);
    assert.equal(label.carbsPer100g, 0);
    assert.equal(label.fatPer100g, 0);

    const meal = await analyzeMealApi({ description: 'kurczak' });
    assert.equal(meal.title, 'Rozpoznany posiłek');
    assert.equal(meal.ingredients[0].grams, 100);
    assert.equal(meal.ingredients[0].calories, 0);
    assert.equal(meal.ingredients[0].protein, 32.4);

    const plan = await parseWorkoutPlanApi({ rawText: 'Góra: Face Pull' });
    assert.equal(plan.name, 'Mój plan treningowy');
    assert.equal(plan.days.length, 1);
    assert.equal(plan.days[0].exercises.length, 1);
    assert.equal(plan.days[0].exercises[0].sets, 3);
    assert.equal(plan.days[0].exercises[0].reps, '8-12');
    assert.equal(plan.days[0].exercises[0].weightKg, 22.5);
    assert.equal(plan.days[0].exercises[0].restSec, 600);
    assert.equal('muscleGroup' in plan.days[0].exercises[0], false);
  } finally {
    globalThis.fetch = origFetch;
  }
});






