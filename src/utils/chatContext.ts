import {
  ACTIVITY_LEVEL_LABELS,
  GENDER_LABELS,
  MEAL_TYPE_LABELS,
  MUSCLE_GROUP_LABELS,
  PRIMARY_GOAL_LABELS,
  type ChatMessage,
  type CoachChatContextPayload,
  type DayType,
  type MealEntry,
  type SleepLog,
  type UserProfile,
  type WorkoutAdaptation,
  type WorkoutPlan,
} from '../types/app';
import { normalizeDayType, resolveProfileDualMacros } from './dayType';
import type { DailyNutritionSummary } from './nutrition';
import { estimateStepsBurnedKcal } from './steps';

export interface QuickChatChip {
  id: string;
  label: string;
  prompt: string;
}

export const QUICK_CHAT_CHIPS: QuickChatChip[] = [
  {
    id: 'close-macros',
    label: 'Co zjeść, żeby domknąć dzisiejsze makro?',
    prompt: 'Co konkretnego zjeść dzisiaj (z dokładnymi gramaturami), żeby idealnie domknąć moje pozostałe kalorie i makroskładniki?',
  },
  {
    id: 'rate-day',
    label: 'Oceń mój dzisiejszy dzień',
    prompt: 'Oceń kompleksowo mój dzisiejszy dzień: zjedzone kalorie i makro, kroki, sen oraz planowany trening. Co robię świetnie, a co warto skorygować?',
  },
  {
    id: 'fbw-tweak',
    label: 'Co zmienić w dzisiejszym FBW?',
    prompt: 'Spójrz na mój dzisiejszy wariant FBW, regenerację ze snu, kroki i zjedzone paliwo. Czy powinienem coś zmodyfikować w seriach, powtórzeniach albo ciężarach?',
  },
  {
    id: 'machine-swap',
    label: 'Zajęta maszyna – daj zamiennik',
    prompt: 'Na siłowni jest zajęta maszyna / wyciąg z mojego dzisiejszego planu FBW. Podaj najlepsze zamienniki dla głównych ćwiczeń z mojego planu, które angażują te same partie.',
  },
  {
    id: 'recovery-sleep',
    label: 'Jak poprawić regenerację?',
    prompt: 'Na podstawie mojego ostatniego wpisu o śnie i dzisiejszego obciążenia podpowiedz 3 konkretne kroki na lepszą regenerację przed kolejną sesją.',
  },
  {
    id: 'supplements',
    label: 'Suplementacja pod mój cel',
    prompt: 'Jaką prostą, opartą na badaniach suplementację (z dawkami i porami) polecasz dokładnie pod mój cel, wagę i plan treningowy?',
  },
];

export function buildCoachChatContext(params: {
  dateKey: string;
  dayType?: DayType;
  profile: UserProfile;
  nutritionSummary: DailyNutritionSummary;
  todayMeals: MealEntry[];
  todaySteps: number;
  latestSleep: SleepLog | null;
  workoutPlan: WorkoutPlan | null;
  todayAdaptation: WorkoutAdaptation | null;
}): CoachChatContextPayload {
  const {
    dateKey,
    dayType,
    profile,
    nutritionSummary,
    todayMeals,
    todaySteps,
    latestSleep,
    workoutPlan,
    todayAdaptation,
  } = params;

  const activeDayType = normalizeDayType(dayType);
  const { trainingMacros, restMacros } = resolveProfileDualMacros(profile);
  const burnedKcal = estimateStepsBurnedKcal(todaySteps);
  const safeDayIdx =
    workoutPlan && workoutPlan.days.length > 0
      ? Math.max(0, Math.min(profile.activeDayIndex, workoutPlan.days.length - 1))
      : 0;
  const activeDay = workoutPlan?.days[safeDayIdx] || null;

  return {
    dateKey,
    dayType: activeDayType,
    profile: {
      displayName: profile.displayName,
      gender: profile.gender,
      age: profile.age,
      heightCm: profile.heightCm,
      weightKg: profile.weightKg,
      activityLevel: profile.activityLevel,
      primaryGoal: profile.primaryGoal,
      dailyStepsGoal: profile.dailyStepsGoal,
      sleepHoursGoal: profile.sleepHoursGoal,
      includeStepsInCalorieBudget: profile.includeStepsInCalorieBudget,
      trainingMacros,
      restMacros,
    },
    nutritionToday: {
      dayType: activeDayType,
      eatenKcal: Math.round(nutritionSummary.eatenKcal),
      goalKcal: Math.round(nutritionSummary.goalKcal),
      remainingKcal: Math.round(nutritionSummary.remainingKcal),
      eatenProtein: Math.round(nutritionSummary.eatenProtein * 10) / 10,
      goalProtein: Math.round(nutritionSummary.goalProtein),
      remainingProtein: Math.round((nutritionSummary.goalProtein - nutritionSummary.eatenProtein) * 10) / 10,
      eatenCarbs: Math.round(nutritionSummary.eatenCarbs * 10) / 10,
      goalCarbs: Math.round(nutritionSummary.goalCarbs),
      remainingCarbs: Math.round((nutritionSummary.goalCarbs - nutritionSummary.eatenCarbs) * 10) / 10,
      eatenFat: Math.round(nutritionSummary.eatenFat * 10) / 10,
      goalFat: Math.round(nutritionSummary.goalFat),
      remainingFat: Math.round((nutritionSummary.goalFat - nutritionSummary.eatenFat) * 10) / 10,
      meals: todayMeals.slice(0, 12).map((m) => ({
        title: m.title,
        mealType: m.mealType,
        calories: Math.round(m.totalCalories),
        protein: Math.round(m.totalProtein * 10) / 10,
        carbs: Math.round(m.totalCarbs * 10) / 10,
        fat: Math.round(m.totalFat * 10) / 10,
      })),
    },
    stepsToday: {
      steps: Math.max(0, Math.round(todaySteps)),
      goalSteps: Math.max(1000, Math.round(profile.dailyStepsGoal)),
      burnedKcal,
    },
    latestSleep: latestSleep
      ? {
          dateKey: latestSleep.dateKey,
          bedTime: latestSleep.bedTime,
          wakeTime: latestSleep.wakeTime,
          durationHours: latestSleep.durationHours,
          recoveryScore: latestSleep.recoveryScore,
          feeling: latestSleep.feeling,
          trainingRecommendation: latestSleep.trainingRecommendation,
        }
      : null,
    workoutPlan: workoutPlan
      ? {
          name: workoutPlan.name,
          activeDayIndex: safeDayIdx,
          activeDayName: activeDay?.name || workoutPlan.days[0]?.name || 'Brak wybranego dnia',
          days: workoutPlan.days.slice(0, 10).map((d) => ({
            name: d.name,
            focus: d.focus,
            exercises: d.exercises.slice(0, 20).map((ex) => ({
              name: ex.name,
              muscleGroup: ex.muscleGroup,
              sets: ex.sets,
              reps: ex.reps,
              weightKg: ex.weightKg,
              restSec: ex.restSec,
            })),
          })),
        }
      : null,
    todayAdaptation: todayAdaptation
      ? {
          baseDayName: todayAdaptation.baseDayName,
          intensityLevel: todayAdaptation.intensityLevel,
          status: todayAdaptation.status,
          rationale: todayAdaptation.rationale,
        }
      : null,
  };
}

export function formatCoachContextForPrompt(ctx: CoachChatContextPayload): string {
  const lines: string[] = [];
  const activeDayTypeLabel =
    ctx.dayType === 'rest' ? 'Dzień Nietreningowy' : 'Dzień Treningowy';

  lines.push(`DATA: ${ctx.dateKey}`);
  lines.push(`AKTYWNY TRYB DNIA: ${activeDayTypeLabel}`);
  lines.push('');
  lines.push('1. PROFIL I CEL UŻYTKOWNIKA:');
  lines.push(
    `- Imię: ${ctx.profile.displayName}, Płeć: ${GENDER_LABELS[ctx.profile.gender] || ctx.profile.gender}, Wiek: ${ctx.profile.age} lat`
  );
  lines.push(`- Wzrost: ${ctx.profile.heightCm} cm, Aktualna waga: ${ctx.profile.weightKg} kg`);
  lines.push(
    `- Poziom aktywności: ${ACTIVITY_LEVEL_LABELS[ctx.profile.activityLevel] || ctx.profile.activityLevel}`
  );
  lines.push(
    `- Główny cel: ${PRIMARY_GOAL_LABELS[ctx.profile.primaryGoal] || ctx.profile.primaryGoal}`
  );
  lines.push(
    `- Cel snu: ${ctx.profile.sleepHoursGoal} h, Cel kroków: ${ctx.profile.dailyStepsGoal} kroków (wliczanie kroków do budżetu kcal: ${ctx.profile.includeStepsInCalorieBudget ? 'TAK' : 'NIE'})`
  );
  lines.push(
    `- Profil makro Dzień Treningowy: ${ctx.profile.trainingMacros.calories} kcal (B ${ctx.profile.trainingMacros.protein}g, W ${ctx.profile.trainingMacros.carbs}g, T ${ctx.profile.trainingMacros.fat}g)`
  );
  lines.push(
    `- Profil makro Dzień Nietreningowy: ${ctx.profile.restMacros.calories} kcal (B ${ctx.profile.restMacros.protein}g, W ${ctx.profile.restMacros.carbs}g, T ${ctx.profile.restMacros.fat}g)`
  );

  lines.push('');
  lines.push(`2. DZISIEJSZE ODŻYWIANIE — AKTYWNY CEL: ${activeDayTypeLabel.toUpperCase()} (ZJEDZONE VS CEL):`);
  lines.push(
    `- Kalorie: ${ctx.nutritionToday.eatenKcal} / ${ctx.nutritionToday.goalKcal} kcal (pozostało: ${ctx.nutritionToday.remainingKcal} kcal)`
  );
  lines.push(
    `- Białko: ${ctx.nutritionToday.eatenProtein} / ${ctx.nutritionToday.goalProtein} g (pozostało: ${ctx.nutritionToday.remainingProtein} g)`
  );
  lines.push(
    `- Węglowodany: ${ctx.nutritionToday.eatenCarbs} / ${ctx.nutritionToday.goalCarbs} g (pozostało: ${ctx.nutritionToday.remainingCarbs} g)`
  );
  lines.push(
    `- Tłuszcze: ${ctx.nutritionToday.eatenFat} / ${ctx.nutritionToday.goalFat} g (pozostało: ${ctx.nutritionToday.remainingFat} g)`
  );
  if (ctx.nutritionToday.meals.length > 0) {
    lines.push('- Dzisiejsze zapisane posiłki:');
    for (const m of ctx.nutritionToday.meals) {
      const typeLabel = MEAL_TYPE_LABELS[m.mealType] || m.mealType;
      lines.push(
        `  * [${typeLabel}] ${m.title}: ${m.calories} kcal (B ${m.protein}g, W ${m.carbs}g, T ${m.fat}g)`
      );
    }
  } else {
    lines.push('- Brak zapisanych posiłków dzisiaj.');
  }

  lines.push('');
  lines.push('3. DZISIEJSZE KROKI I RUCH (NEAT):');
  lines.push(
    `- Kroki: ${ctx.stepsToday.steps} / ${ctx.stepsToday.goalSteps} kroków (szacunkowo spalone: ~${ctx.stepsToday.burnedKcal} kcal)`
  );

  lines.push('');
  lines.push('4. OSTATNI SEN I REGENERACJA:');
  if (ctx.latestSleep) {
    lines.push(
      `- Data: ${ctx.latestSleep.dateKey}, Godziny: ${ctx.latestSleep.bedTime}–${ctx.latestSleep.wakeTime} (${ctx.latestSleep.durationHours} h)`
    );
    lines.push(`- Wskaźnik gotowości/regeneracji: ${ctx.latestSleep.recoveryScore}/10`);
    if (ctx.latestSleep.feeling) {
      lines.push(`- Samopoczucie: ${ctx.latestSleep.feeling}`);
    }
    if (ctx.latestSleep.trainingRecommendation) {
      lines.push(`- Rekomendacja z modułu snu: ${ctx.latestSleep.trainingRecommendation}`);
    }
  } else {
    lines.push('- Brak zapisanego wpisu o śnie.');
  }

  lines.push('');
  lines.push('5. AKTUALNY PLAN TRENINGOWY I WARIANTY FBW:');
  if (ctx.workoutPlan) {
    lines.push(`- Nazwa planu: ${ctx.workoutPlan.name}`);
    lines.push(`- Wybrany na dziś dzień/wariant: ${ctx.workoutPlan.activeDayName}`);
    for (const day of ctx.workoutPlan.days) {
      const isToday = day.name === ctx.workoutPlan.activeDayName;
      lines.push(`  > ${day.name}${isToday ? ' [AKTYWNY NA DZIŚ]' : ''} (${day.focus}):`);
      for (const ex of day.exercises) {
        const part = ex.muscleGroup ? ` [${MUSCLE_GROUP_LABELS[ex.muscleGroup] || ex.muscleGroup}]` : '';
        lines.push(`    - ${ex.name}${part}: ${ex.sets}×${ex.reps} @ ${ex.weightKg} kg (przerwa ${ex.restSec}s)`);
      }
    }
  } else {
    lines.push('- Brak zapisanego planu treningowego.');
  }

  if (ctx.todayAdaptation) {
    lines.push('');
    lines.push('6. DZISIEJSZA ADAPTACJA AI COACH:');
    lines.push(
      `- Dzień: ${ctx.todayAdaptation.baseDayName}, Intensywność: ${ctx.todayAdaptation.intensityLevel}, Status: ${ctx.todayAdaptation.status}`
    );
    lines.push(`- Uzasadnienie: ${ctx.todayAdaptation.rationale}`);
  }

  return lines.join('\n');
}

export function trimChatHistoryForApi(
  messages: Array<Pick<ChatMessage, 'role' | 'content'>>,
  maxMessages = 14
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim().length > 0)
    .slice(-maxMessages)
    .map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 3000),
    }));
}

export function formatChatTime(timestampMs: number): string {
  try {
    return new Date(timestampMs).toLocaleTimeString('pl-PL', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
