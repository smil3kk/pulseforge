import { normalizePolishText } from './exercises';

export type BarbellWeightKg = 20 | 15 | 10 | 0;

export type StandardPlateKg = 20 | 15 | 10 | 5 | 2.5 | 1.25;

export const STANDARD_PLATES_KG: readonly StandardPlateKg[] = [20, 15, 10, 5, 2.5, 1.25];

export interface BarbellOption {
  weightKg: BarbellWeightKg;
  label: string;
  sublabel: string;
}

export const BARBELL_WEIGHT_OPTIONS: readonly BarbellOption[] = [
  { weightKg: 20, label: '20 kg', sublabel: 'Olimpijska' },
  { weightKg: 15, label: '15 kg', sublabel: 'Lekka' },
  { weightKg: 10, label: '10 kg', sublabel: 'Łamana' },
  { weightKg: 0, label: '0 kg', sublabel: 'Maszyna' },
];

export interface PlateVisualStyle {
  weightKg: StandardPlateKg;
  label: string;
  accentHex: string;
  bgTint: string;
  borderTint: string;
  textHex: string;
  heightPx: number;
}

export const PLATE_VISUAL_STYLES: Record<StandardPlateKg, PlateVisualStyle> = {
  20: {
    weightKg: 20,
    label: '20 kg',
    accentHex: '#3B82F6',
    bgTint: 'rgba(59, 130, 246, 0.18)',
    borderTint: 'rgba(59, 130, 246, 0.52)',
    textHex: '#93C5FD',
    heightPx: 54,
  },
  15: {
    weightKg: 15,
    label: '15 kg',
    accentHex: '#F59E0B',
    bgTint: 'rgba(245, 158, 11, 0.18)',
    borderTint: 'rgba(245, 158, 11, 0.52)',
    textHex: '#FCD34D',
    heightPx: 48,
  },
  10: {
    weightKg: 10,
    label: '10 kg',
    accentHex: '#10B981',
    bgTint: 'rgba(16, 185, 129, 0.18)',
    borderTint: 'rgba(16, 185, 129, 0.52)',
    textHex: '#6EE7B7',
    heightPx: 42,
  },
  5: {
    weightKg: 5,
    label: '5 kg',
    accentHex: '#E4E4E7',
    bgTint: 'rgba(228, 228, 231, 0.14)',
    borderTint: 'rgba(228, 228, 231, 0.44)',
    textHex: '#FAFAFA',
    heightPx: 36,
  },
  2.5: {
    weightKg: 2.5,
    label: '2.5 kg',
    accentHex: '#FF5E3A',
    bgTint: 'rgba(255, 94, 58, 0.18)',
    borderTint: 'rgba(255, 94, 58, 0.52)',
    textHex: '#FF9E88',
    heightPx: 30,
  },
  1.25: {
    weightKg: 1.25,
    label: '1.25 kg',
    accentHex: '#A855F7',
    bgTint: 'rgba(168, 85, 247, 0.18)',
    borderTint: 'rgba(168, 85, 247, 0.52)',
    textHex: '#D8B4FE',
    heightPx: 24,
  },
};

export interface PlateLoadCalculation {
  targetWeightKg: number;
  barbellWeightKg: BarbellWeightKg;
  platesPerSide: StandardPlateKg[];
  perSideWeightKg: number;
  achievedTotalKg: number;
  remainderTotalKg: number;
  isBelowBarbell: boolean;
  isBarbellOnly: boolean;
}

export interface WarmupStep {
  stepNumber: 1 | 2 | 3;
  percent: 50 | 70 | 85;
  reps: 8 | 5 | 2;
  weightKg: number;
  perSideKg: number | null;
}

/**
 * Formats plate or weight kg nicely without trailing .00 (e.g. 20 -> "20", 2.5 -> "2.5", 1.25 -> "1.25").
 */
export function formatPlateWeightKg(kg: number): string {
  if (!Number.isFinite(kg) || kg <= 0) return '0';
  const rounded = Math.round(kg * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Rounds any weight to the nearest 2.5 kg increment (minimum 0).
 */
export function roundToNearest2_5Kg(kg: number): number {
  if (!Number.isFinite(kg) || kg <= 0) return 0;
  return Math.round(kg / 2.5) * 2.5;
}

/**
 * Infers a sensible initial barbell weight from exercise name while keeping 20 kg default for barbells.
 */
export function inferDefaultBarbellWeight(
  exerciseName?: string,
  targetWeightKg?: number
): BarbellWeightKg {
  const n = normalizePolishText(exerciseName || '');
  if (/(maszyn|wyciag|bram|link|suwnic|hammer|smith|hantle|hantl|podciag|dipy|porecz|allah|allach)/.test(n)) {
    return 0;
  }
  if (/(laman|ez\b|modlitewnik|francusk)/.test(n)) {
    return 10;
  }
  if (typeof targetWeightKg === 'number' && Number.isFinite(targetWeightKg) && targetWeightKg > 0 && targetWeightKg < 20) {
    return targetWeightKg >= 10 ? 10 : 0;
  }
  return 20;
}

/**
 * Calculates exact standard plates per side using quarter-kg integer math
 * to avoid floating-point drift (1.25 kg = 5 quarter-kg units).
 */
export function calculatePlatesPerSide(
  rawTargetWeightKg: number,
  barbellWeightKg: BarbellWeightKg
): PlateLoadCalculation {
  const targetWeightKg =
    Number.isFinite(rawTargetWeightKg) && rawTargetWeightKg > 0
      ? Math.min(500, Math.round(rawTargetWeightKg * 100) / 100)
      : 0;

  if (targetWeightKg < barbellWeightKg) {
    return {
      targetWeightKg,
      barbellWeightKg,
      platesPerSide: [],
      perSideWeightKg: 0,
      achievedTotalKg: barbellWeightKg,
      remainderTotalKg: Math.round((barbellWeightKg - targetWeightKg) * 100) / 100,
      isBelowBarbell: true,
      isBarbellOnly: false,
    };
  }

  const weightToLoadTotal = targetWeightKg - barbellWeightKg;
  if (weightToLoadTotal <= 0) {
    return {
      targetWeightKg,
      barbellWeightKg,
      platesPerSide: [],
      perSideWeightKg: 0,
      achievedTotalKg: barbellWeightKg,
      remainderTotalKg: 0,
      isBelowBarbell: false,
      isBarbellOnly: barbellWeightKg > 0,
    };
  }

  const perSideTarget = weightToLoadTotal / 2;
  // Convert to quarter-kg units (floor to never exceed target weight per side)
  let remainingQuarterKg = Math.floor(perSideTarget * 4 + 1e-6);

  const platesPerSide: StandardPlateKg[] = [];
  let loadedQuarterKg = 0;

  for (const plate of STANDARD_PLATES_KG) {
    const plateQuarterKg = Math.round(plate * 4);
    while (remainingQuarterKg >= plateQuarterKg) {
      platesPerSide.push(plate);
      remainingQuarterKg -= plateQuarterKg;
      loadedQuarterKg += plateQuarterKg;
    }
  }

  const perSideWeightKg = loadedQuarterKg / 4;
  const achievedTotalKg = Math.round((barbellWeightKg + perSideWeightKg * 2) * 100) / 100;
  const remainderTotalKg = Math.max(0, Math.round((targetWeightKg - achievedTotalKg) * 100) / 100);

  return {
    targetWeightKg,
    barbellWeightKg,
    platesPerSide,
    perSideWeightKg,
    achievedTotalKg,
    remainderTotalKg,
    isBelowBarbell: false,
    isBarbellOnly: platesPerSide.length === 0 && barbellWeightKg > 0,
  };
}

/**
 * Generates the 3-step warmup progression:
 * - 50% × 8
 * - 70% × 5
 * - 85% × 2
 * each rounded to the nearest 2.5 kg.
 */
export function calculateWarmupSteps(
  rawTargetWeightKg: number,
  barbellWeightKg: BarbellWeightKg
): WarmupStep[] {
  const target =
    Number.isFinite(rawTargetWeightKg) && rawTargetWeightKg > 0
      ? Math.min(500, rawTargetWeightKg)
      : 0;

  const definitions: Array<{ stepNumber: 1 | 2 | 3; percent: 50 | 70 | 85; reps: 8 | 5 | 2 }> = [
    { stepNumber: 1, percent: 50, reps: 8 },
    { stepNumber: 2, percent: 70, reps: 5 },
    { stepNumber: 3, percent: 85, reps: 2 },
  ];

  return definitions.map((def) => {
    const weightKg = roundToNearest2_5Kg((target * def.percent) / 100);
    const perSideKg =
      weightKg > barbellWeightKg
        ? Math.round(((weightKg - barbellWeightKg) / 2) * 100) / 100
        : null;

    return {
      stepNumber: def.stepNumber,
      percent: def.percent,
      reps: def.reps,
      weightKg,
      perSideKg,
    };
  });
}
