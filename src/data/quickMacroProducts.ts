import type {
  MealEntry,
  PortionMultiplier,
  QuickMacroCategory,
  QuickMacroFilter,
  QuickMacroProduct,
} from '../types/app';
import type { DailyNutritionSummary } from '../utils/nutrition';
import { makeSafeId } from '../utils/workout';

export const PORTION_MULTIPLIERS: PortionMultiplier[] = [0.5, 1, 2];

export const QUICK_MACRO_CATEGORY_META: Record<
  QuickMacroCategory,
  { label: string; filterLabel: string; shortLabel: string; color: string }
> = {
  protein: {
    label: 'Białko',
    filterLabel: 'Dobij Białko',
    shortLabel: 'B',
    color: '#A855F7',
  },
  carbs: {
    label: 'Węglowodany',
    filterLabel: 'Dobij Węgle',
    shortLabel: 'W',
    color: '#06B6D4',
  },
  fat: {
    label: 'Tłuszcze',
    filterLabel: 'Dobij Tłuszcze',
    shortLabel: 'T',
    color: '#F59E0B',
  },
};

export const BUILTIN_QUICK_MACRO_PRODUCTS: QuickMacroProduct[] = [
  // Białko (7 produktów)
  {
    id: 'builtin_skyr_naturalny',
    name: 'Skyr naturalny',
    category: 'protein',
    portionLabel: '150g',
    baseGrams: 150,
    calories: 96,
    protein: 18,
    carbs: 6,
    fat: 0,
    isCustom: false,
  },
  {
    id: 'builtin_twarog_chudy',
    name: 'Twaróg chudy',
    category: 'protein',
    portionLabel: '100g',
    baseGrams: 100,
    calories: 99,
    protein: 19.8,
    carbs: 3.5,
    fat: 0.5,
    isCustom: false,
  },
  {
    id: 'builtin_serek_wiejski_lekki',
    name: 'Serek wiejski lekki',
    category: 'protein',
    portionLabel: '200g',
    baseGrams: 200,
    calories: 162,
    protein: 22,
    carbs: 4.8,
    fat: 6,
    isCustom: false,
  },
  {
    id: 'builtin_odzywka_wpc',
    name: 'Odżywka WPC',
    category: 'protein',
    portionLabel: '30g',
    baseGrams: 30,
    calories: 120,
    protein: 24,
    carbs: 2,
    fat: 2,
    isCustom: false,
  },
  {
    id: 'builtin_jajka_2szt',
    name: 'Jajka',
    category: 'protein',
    portionLabel: '2 szt.',
    baseGrams: 120,
    calories: 170,
    protein: 15,
    carbs: 1,
    fat: 11.6,
    isCustom: false,
  },
  {
    id: 'builtin_tunczyk_sos_wlasny',
    name: 'Tuńczyk w sosie własnym',
    category: 'protein',
    portionLabel: '100g',
    baseGrams: 100,
    calories: 108,
    protein: 25,
    carbs: 0,
    fat: 0.8,
    isCustom: false,
  },
  {
    id: 'builtin_szynka_z_kurczaka',
    name: 'Szynka z kurczaka',
    category: 'protein',
    portionLabel: '100g',
    baseGrams: 100,
    calories: 102,
    protein: 20,
    carbs: 1.5,
    fat: 1.8,
    isCustom: false,
  },

  // Węgle (6 produktów)
  {
    id: 'builtin_banan',
    name: 'Banan',
    category: 'carbs',
    portionLabel: '120g',
    baseGrams: 120,
    calories: 107,
    protein: 1.3,
    carbs: 27.4,
    fat: 0.4,
    isCustom: false,
  },
  {
    id: 'builtin_wafle_ryzowe',
    name: 'Wafle ryżowe',
    category: 'carbs',
    portionLabel: '4 szt.',
    baseGrams: 40,
    calories: 148,
    protein: 3,
    carbs: 32.4,
    fat: 1.1,
    isCustom: false,
  },
  {
    id: 'builtin_platki_owsiane',
    name: 'Płatki owsiane',
    category: 'carbs',
    portionLabel: '50g',
    baseGrams: 50,
    calories: 189,
    protein: 6.6,
    carbs: 31.2,
    fat: 3.5,
    isCustom: false,
  },
  {
    id: 'builtin_kajzerka',
    name: 'Kajzerka',
    category: 'carbs',
    portionLabel: '1 szt.',
    baseGrams: 55,
    calories: 148,
    protein: 4.6,
    carbs: 30.8,
    fat: 0.9,
    isCustom: false,
  },
  {
    id: 'builtin_ryz_bialy',
    name: 'Ryż biały',
    category: 'carbs',
    portionLabel: '100g',
    baseGrams: 100,
    calories: 344,
    protein: 6.7,
    carbs: 78.9,
    fat: 0.7,
    isCustom: false,
  },
  {
    id: 'builtin_dzem_niskoslodzony',
    name: 'Dżem niskosłodzony',
    category: 'carbs',
    portionLabel: '30g',
    baseGrams: 30,
    calories: 45,
    protein: 0.2,
    carbs: 10.8,
    fat: 0,
    isCustom: false,
  },

  // Tłuszcze (3 produkty)
  {
    id: 'builtin_maslo_orzechowe',
    name: 'Masło orzechowe',
    category: 'fat',
    portionLabel: '20g',
    baseGrams: 20,
    calories: 124,
    protein: 5.2,
    carbs: 2.8,
    fat: 10.2,
    isCustom: false,
  },
  {
    id: 'builtin_oliwa_z_oliwek',
    name: 'Oliwa z oliwek',
    category: 'fat',
    portionLabel: '10g',
    baseGrams: 10,
    calories: 88,
    protein: 0,
    carbs: 0,
    fat: 10,
    isCustom: false,
  },
  {
    id: 'builtin_garsc_orzechow',
    name: 'Garść orzechów',
    category: 'fat',
    portionLabel: '30g',
    baseGrams: 30,
    calories: 196,
    protein: 4.5,
    carbs: 4.1,
    fat: 19.6,
    isCustom: false,
  },
];

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export interface ScaledQuickProduct {
  multiplier: PortionMultiplier;
  multiplierLabel: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export function formatMultiplierLabel(multiplier: PortionMultiplier): string {
  if (multiplier === 0.5) return '×0.5';
  if (multiplier === 2) return '×2';
  return '×1';
}

export function scaleQuickProductMacros(
  product: Pick<QuickMacroProduct, 'baseGrams' | 'calories' | 'protein' | 'carbs' | 'fat'>,
  multiplier: PortionMultiplier
): ScaledQuickProduct {
  const safeMult: PortionMultiplier = multiplier === 0.5 || multiplier === 2 ? multiplier : 1;
  return {
    multiplier: safeMult,
    multiplierLabel: formatMultiplierLabel(safeMult),
    grams: Math.max(1, Math.round(product.baseGrams * safeMult)),
    calories: Math.max(0, Math.round(product.calories * safeMult)),
    protein: Math.max(0, round1(product.protein * safeMult)),
    carbs: Math.max(0, round1(product.carbs * safeMult)),
    fat: Math.max(0, round1(product.fat * safeMult)),
  };
}

export interface RemainingMacrosSnapshot {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export function calculateRemainingMacros(
  summary: Pick<
    DailyNutritionSummary,
    | 'goalKcal'
    | 'eatenKcal'
    | 'goalProtein'
    | 'eatenProtein'
    | 'goalCarbs'
    | 'eatenCarbs'
    | 'goalFat'
    | 'eatenFat'
  >
): RemainingMacrosSnapshot {
  return {
    kcal: Math.round(summary.goalKcal - summary.eatenKcal),
    protein: round1(summary.goalProtein - summary.eatenProtein),
    carbs: round1(summary.goalCarbs - summary.eatenCarbs),
    fat: round1(summary.goalFat - summary.eatenFat),
  };
}

export function filterQuickProducts(
  items: QuickMacroProduct[],
  filter: QuickMacroFilter
): QuickMacroProduct[] {
  if (filter === 'all') return items;
  return items.filter((item) => item.category === filter);
}

export function buildQuickFillMealInput(
  product: QuickMacroProduct,
  multiplier: PortionMultiplier,
  dateKey: string
): Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'> {
  const scaled = scaleQuickProductMacros(product, multiplier);
  const portionDesc =
    multiplier === 1
      ? product.portionLabel
      : `${scaled.multiplierLabel} · ${product.portionLabel} (${scaled.grams}g)`;
  const title = `${product.name} (${portionDesc})`.slice(0, 120);

  return {
    dateKey,
    mealType: 'przekaska',
    title,
    rawInput: `Szybkie Dopięcie: ${product.name} ${scaled.multiplierLabel} (${product.portionLabel})`.slice(0, 1000),
    source: 'manual',
    ingredients: [
      {
        id: makeSafeId('qf'),
        name: `${product.name} (${scaled.multiplierLabel} · ${product.portionLabel})`.slice(0, 100),
        grams: scaled.grams,
        calories: scaled.calories,
        protein: scaled.protein,
        carbs: scaled.carbs,
        fat: scaled.fat,
      },
    ],
    totalCalories: scaled.calories,
    totalProtein: scaled.protein,
    totalCarbs: scaled.carbs,
    totalFat: scaled.fat,
    aiNotes: `Dodano z zakładki Szybkie Dopięcie (${QUICK_MACRO_CATEGORY_META[product.category].label}).`,
  };
}
