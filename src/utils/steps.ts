export const KCAL_PER_STEP = 0.04;
export const MAX_DAILY_STEPS = 150000;

export function clampSteps(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_DAILY_STEPS, Math.round(value)));
}

export function estimateStepsBurnedKcal(steps: number): number {
  const safeSteps = clampSteps(steps);
  return Math.round(safeSteps * KCAL_PER_STEP);
}

export interface StepProgressSummary {
  steps: number;
  goalSteps: number;
  pct: number;
  burnedKcal: number;
  remainingSteps: number;
}

export function calculateStepProgress(steps: number, goalSteps: number): StepProgressSummary {
  const safeSteps = clampSteps(steps);
  const safeGoal = Math.max(1000, Math.min(100000, Math.round(Number.isFinite(goalSteps) ? goalSteps : 10000)));
  const pct = Math.min(100, Math.round((safeSteps / safeGoal) * 100));
  return {
    steps: safeSteps,
    goalSteps: safeGoal,
    pct,
    burnedKcal: estimateStepsBurnedKcal(safeSteps),
    remainingSteps: Math.max(0, safeGoal - safeSteps),
  };
}

export interface DailyCalorieBalance {
  eatenKcal: number;
  baseGoalKcal: number;
  stepsBurnedKcal: number;
  effectiveGoalKcal: number;
  remainingKcal: number;
  includeStepsBonus: boolean;
}

export function calculateDailyCalorieBalance(
  eatenKcal: number,
  baseGoalKcal: number,
  stepsBurnedKcal: number,
  includeStepsBonus: boolean
): DailyCalorieBalance {
  const safeEaten = Math.max(0, Math.round(Number.isFinite(eatenKcal) ? eatenKcal : 0));
  const safeBase = Math.max(800, Math.round(Number.isFinite(baseGoalKcal) ? baseGoalKcal : 2500));
  const safeBonus = Math.max(0, Math.round(Number.isFinite(stepsBurnedKcal) ? stepsBurnedKcal : 0));
  const effectiveGoalKcal = includeStepsBonus ? safeBase + safeBonus : safeBase;

  return {
    eatenKcal: safeEaten,
    baseGoalKcal: safeBase,
    stepsBurnedKcal: safeBonus,
    effectiveGoalKcal,
    remainingKcal: effectiveGoalKcal - safeEaten,
    includeStepsBonus,
  };
}

export function formatPolishNumber(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
