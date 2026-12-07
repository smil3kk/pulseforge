import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Plus, Trash2, X, Zap } from 'lucide-react';
import {
  BUILTIN_QUICK_MACRO_PRODUCTS,
  buildQuickFillMealInput,
  calculateRemainingMacros,
  filterQuickProducts,
  formatMultiplierLabel,
  PORTION_MULTIPLIERS,
  QUICK_MACRO_CATEGORY_META,
  scaleQuickProductMacros,
} from '../data/quickMacroProducts';
import type {
  DayType,
  MealEntry,
  PortionMultiplier,
  QuickMacroCategory,
  QuickMacroFilter,
  QuickMacroProduct,
} from '../types/app';
import type { DailyNutritionSummary } from '../utils/nutrition';
import { ActiveMacroTargetPill } from './ActiveMacroTargetPill';

interface QuickMacroFillPanelProps {
  todayKey: string;
  dayType?: DayType;
  nutritionSummary: DailyNutritionSummary;
  customProducts: QuickMacroProduct[];
  onAddMeal: (meal: Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'>) => Promise<void>;
  onAddCustomProduct: (
    product: Omit<QuickMacroProduct, 'id' | 'isCustom' | 'userId'>
  ) => Promise<QuickMacroProduct>;
  onDeleteCustomProduct: (productId: string) => Promise<void>;
}

interface FilterOption {
  id: QuickMacroFilter;
  label: string;
  accent?: string;
}

const FILTER_OPTIONS: FilterOption[] = [
  { id: 'all', label: 'Wszystkie' },
  { id: 'protein', label: 'Dobij Białko', accent: '#A855F7' },
  { id: 'carbs', label: 'Dobij Węgle', accent: '#06B6D4' },
  { id: 'fat', label: 'Dobij Tłuszcze', accent: '#F59E0B' },
];

const CATEGORY_OPTIONS: QuickMacroCategory[] = ['protein', 'carbs', 'fat'];

function formatMacroNum(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export const QuickMacroFillPanel: React.FC<QuickMacroFillPanelProps> = ({
  todayKey,
  dayType = 'training',
  nutritionSummary,
  customProducts,
  onAddMeal,
  onAddCustomProduct,
  onDeleteCustomProduct,
}) => {
  const [activeFilter, setActiveFilter] = useState<QuickMacroFilter>('all');
  const [multipliers, setMultipliers] = useState<Record<string, PortionMultiplier>>({});
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Custom product modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<QuickMacroCategory>('protein');
  const [customPortionLabel, setCustomPortionLabel] = useState('100g');
  const [customBaseGrams, setCustomBaseGrams] = useState('100');
  const [customCalories, setCustomCalories] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFat, setCustomFat] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [savingCustom, setSavingCustom] = useState(false);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const remaining = useMemo(
    () => calculateRemainingMacros(nutritionSummary),
    [nutritionSummary]
  );

  const allProducts = useMemo(
    () => [...customProducts, ...BUILTIN_QUICK_MACRO_PRODUCTS],
    [customProducts]
  );

  const visibleProducts = useMemo(
    () => filterQuickProducts(allProducts, activeFilter),
    [allProducts, activeFilter]
  );

  const getMultiplier = (productId: string): PortionMultiplier => multipliers[productId] ?? 1;

  const setProductMultiplier = (productId: string, mult: PortionMultiplier) => {
    setMultipliers((prev) => ({ ...prev, [productId]: mult }));
  };

  const handleQuickAdd = async (product: QuickMacroProduct) => {
    const mult = getMultiplier(product.id);
    setLoggingId(product.id);
    setActionError(null);
    try {
      const mealPayload = buildQuickFillMealInput(product, mult, todayKey);
      await onAddMeal(mealPayload);
      setRecentlyAddedId(product.id);
      setLastFeedback(
        `Dodano: ${product.name} (${formatMultiplierLabel(mult)}) · +${mealPayload.totalCalories} kcal`
      );
      window.setTimeout(() => {
        setRecentlyAddedId((prev) => (prev === product.id ? null : prev));
      }, 1500);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Nie udało się zapisać produktu do dziennika.'
      );
    } finally {
      setLoggingId(null);
    }
  };

  const resetModalForm = () => {
    setCustomName('');
    setCustomCategory('protein');
    setCustomPortionLabel('100g');
    setCustomBaseGrams('100');
    setCustomCalories('');
    setCustomProtein('');
    setCustomCarbs('');
    setCustomFat('');
    setModalError(null);
  };

  const handleOpenModal = () => {
    resetModalForm();
    if (activeFilter !== 'all') {
      setCustomCategory(activeFilter);
    }
    setModalOpen(true);
  };

  const parseNumeric = (raw: string): number => {
    const parsed = parseFloat(raw.replace(',', '.').trim());
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  };

  const handleSaveCustomProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = customName.trim();
    if (!trimmedName) {
      setModalError('Podaj nazwę produktu.');
      return;
    }

    const baseGrams = Math.max(1, Math.min(2000, Math.round(parseNumeric(customBaseGrams) || 100)));
    const calories = parseNumeric(customCalories);
    const protein = parseNumeric(customProtein);
    const carbs = parseNumeric(customCarbs);
    const fat = parseNumeric(customFat);

    if (calories === 0 && protein === 0 && carbs === 0 && fat === 0) {
      setModalError('Uzupełnij kalorie lub wartości makroskładników dla porcji.');
      return;
    }

    setSavingCustom(true);
    setModalError(null);
    try {
      await onAddCustomProduct({
        name: trimmedName.slice(0, 80),
        category: customCategory,
        portionLabel: customPortionLabel.trim().slice(0, 40) || `${baseGrams}g`,
        baseGrams,
        calories,
        protein,
        carbs,
        fat,
      });
      setModalOpen(false);
      setLastFeedback(`Zapisano własny produkt: ${trimmedName}`);
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : 'Nie udało się zapisać własnego produktu.'
      );
    } finally {
      setSavingCustom(false);
    }
  };

  const remainingTiles = [
    {
      key: 'kcal',
      label: 'Kalorie',
      unit: 'kcal',
      remaining: remaining.kcal,
      eaten: nutritionSummary.eatenKcal,
      goal: nutritionSummary.goalKcal,
      color: '#FF5E3A',
      borderClass: 'border-[#FF5E3A]/25',
    },
    {
      key: 'protein',
      label: 'Białko (B)',
      unit: 'g',
      remaining: remaining.protein,
      eaten: nutritionSummary.eatenProtein,
      goal: nutritionSummary.goalProtein,
      color: '#A855F7',
      borderClass: 'border-[#A855F7]/25',
    },
    {
      key: 'carbs',
      label: 'Węgle (W)',
      unit: 'g',
      remaining: remaining.carbs,
      eaten: nutritionSummary.eatenCarbs,
      goal: nutritionSummary.goalCarbs,
      color: '#06B6D4',
      borderClass: 'border-[#06B6D4]/25',
    },
    {
      key: 'fat',
      label: 'Tłuszcze (T)',
      unit: 'g',
      remaining: remaining.fat,
      eaten: nutritionSummary.eatenFat,
      goal: nutritionSummary.goalFat,
      color: '#F59E0B',
      borderClass: 'border-[#F59E0B]/25',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top Summary Bar: Exact Remaining Macros for Today */}
      <section
        aria-label="Pozostałe makroskładniki na dziś"
        className="glass-card rounded-3xl p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#A855F7]/15 border border-[#A855F7]/30 flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 text-[#A855F7]" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-white">
                Pozostało dzisiaj do domknięcia
              </h2>
              <p className="text-[11px] text-zinc-400">
                Wartości przeliczają się natychmiast po każdym kliknięciu „+ Dodaj”.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ActiveMacroTargetPill dayType={dayType} calories={nutritionSummary.goalKcal} />
            {lastFeedback && (
              <span className="text-xs font-medium text-[#10B981] bg-[#10B981]/10 border border-[#10B981]/25 px-3 py-1 rounded-xl">
                {lastFeedback}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {remainingTiles.map((tile) => {
            const isOver = tile.remaining < 0;
            const isExactZero = tile.remaining === 0;
            const displayVal = isOver
              ? `+${formatMacroNum(Math.abs(tile.remaining))} ${tile.unit}`
              : `${formatMacroNum(tile.remaining)} ${tile.unit}`;

            return (
              <div
                key={tile.key}
                data-testid={`remaining-${tile.key}`}
                className={`rounded-2xl bg-black/40 border ${tile.borderClass} px-3.5 py-3 flex flex-col justify-between gap-1`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-zinc-400">{tile.label}</span>
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: tile.color }}
                  />
                </div>
                <p
                  className="text-lg sm:text-xl font-bold font-mono tabular-nums tracking-tight"
                  style={{ color: isOver ? '#F59E0B' : isExactZero ? '#10B981' : tile.color }}
                >
                  {displayVal}
                </p>
                <p className="text-[10px] font-mono tabular-nums text-zinc-500">
                  {isOver
                    ? `ponad cel · ${formatMacroNum(tile.eaten)}/${formatMacroNum(tile.goal)}`
                    : isExactZero
                      ? 'Cel domknięty'
                      : `${formatMacroNum(tile.eaten)} / ${formatMacroNum(tile.goal)} ${tile.unit}`}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4 Thumb-Friendly Filter Pills + Add Custom Product CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filtruj produkty według makroskładnika"
          className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2"
        >
          {FILTER_OPTIONS.map((opt) => {
            const isActive = activeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveFilter(opt.id)}
                style={
                  isActive && opt.accent
                    ? {
                        borderColor: `${opt.accent}80`,
                        backgroundColor: `${opt.accent}22`,
                        color: '#FFFFFF',
                        boxShadow: `0 0 18px ${opt.accent}28`,
                      }
                    : undefined
                }
                className={`min-h-[44px] px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-semibold border transition-all flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.98] ${
                  isActive
                    ? opt.accent
                      ? ''
                      : 'bg-white/[0.14] border-white/25 text-white shadow-sm'
                    : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {opt.accent && (
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: opt.accent }}
                  />
                )}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleOpenModal}
          className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.14] text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 active:scale-[0.98]"
        >
          <span>+ Dodaj własny produkt</span>
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-xs text-red-200"
        >
          {actionError}
        </div>
      )}

      {/* Pre-populated & Custom Quick-Fill Products Grid */}
      <section aria-label="Lista produktów do szybkiego dopięcia makro">
        <div className="flex items-center justify-between mb-3 px-0.5">
          <p className="text-xs text-zinc-400">
            Wyświetlane produkty:{' '}
            <span className="font-mono tabular-nums text-zinc-200 font-semibold">
              {visibleProducts.length}
            </span>
          </p>
          <p className="text-[11px] text-zinc-500">Wybierz mnożnik porcji i kliknij + Dodaj</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {visibleProducts.map((product) => {
            const mult = getMultiplier(product.id);
            const scaled = scaleQuickProductMacros(product, mult);
            const catMeta = QUICK_MACRO_CATEGORY_META[product.category];
            const isLogging = loggingId === product.id;
            const justAdded = recentlyAddedId === product.id;

            return (
              <article
                key={product.id}
                data-testid={`quick-product-${product.id}`}
                className="glass-card rounded-3xl p-4 flex flex-col justify-between gap-3.5 transition-colors hover:border-white/[0.16]"
              >
                {/* Header: Name, Portion & Category Accent */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: catMeta.color }}
                      />
                      <h3 className="text-sm sm:text-base font-semibold text-white leading-snug">
                        {product.name}{' '}
                        <span className="text-xs font-normal text-zinc-400">
                          ({product.portionLabel})
                        </span>
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className="font-medium"
                        style={{ color: catMeta.color }}
                      >
                        {catMeta.label}
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span className="font-mono tabular-nums text-zinc-400">
                        Porcja: {scaled.grams}g ({scaled.multiplierLabel})
                      </span>
                      {product.isCustom && (
                        <>
                          <span aria-hidden="true" className="text-zinc-600">·</span>
                          <span className="text-[10px] font-semibold text-[#06B6D4] bg-[#06B6D4]/10 border border-[#06B6D4]/25 px-1.5 py-0.5 rounded-md">
                            Własny
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {product.isCustom && (
                    <button
                      type="button"
                      onClick={() => void onDeleteCustomProduct(product.id)}
                      aria-label={`Usuń własny produkt ${product.name}`}
                      className="w-9 h-9 rounded-xl bg-white/[0.04] hover:bg-red-500/15 text-zinc-400 hover:text-red-300 flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Live Scaled Macro Values */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/35 border border-white/[0.06] px-3 py-2.5 font-mono tabular-nums text-xs">
                  <span className="font-bold text-[#FF5E3A]">{scaled.calories} kcal</span>
                  <div className="flex items-center gap-3">
                    <span className="text-[#A855F7] font-semibold">
                      B {formatMacroNum(scaled.protein)}g
                    </span>
                    <span className="text-[#06B6D4] font-semibold">
                      W {formatMacroNum(scaled.carbs)}g
                    </span>
                    <span className="text-[#F59E0B] font-semibold">
                      T {formatMacroNum(scaled.fat)}g
                    </span>
                  </div>
                </div>

                {/* Controls: Portion Multipliers (×0.5, ×1, ×2) + One-Tap + Dodaj */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label={`Mnożnik porcji dla ${product.name}`}
                    className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/45 border border-white/[0.08] flex-1 min-w-[140px] max-w-[200px]"
                  >
                    {PORTION_MULTIPLIERS.map((m) => {
                      const active = mult === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setProductMultiplier(product.id, m)}
                          className={`min-h-[36px] rounded-lg text-xs font-mono font-semibold transition-all ${
                            active
                              ? 'bg-white/[0.16] text-white shadow-sm'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {formatMultiplierLabel(m)}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={isLogging}
                    onClick={() => void handleQuickAdd(product)}
                    className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.97] whitespace-nowrap shrink-0 ${
                      justAdded
                        ? 'bg-[#10B981]/20 border border-[#10B981]/45 text-[#10B981]'
                        : 'pf-primary-btn'
                    }`}
                  >
                    {isLogging ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : justAdded ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Dodano</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4" />
                        <span>Dodaj</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* "+ Dodaj własny produkt" Modal (Portaled above mobile bottom nav & FAB) */}
      {modalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] bg-black/75 backdrop-blur-md"
            onClick={() => setModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="custom-quick-product-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl bg-[#111116] border border-white/[0.12] shadow-2xl p-5 sm:p-6 space-y-5 max-h-[88dvh] overflow-y-auto"
            >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="custom-quick-product-title"
                  className="text-lg font-bold text-white"
                >
                  Dodaj własny produkt
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Zapisz swój ulubiony produkt do Szybkiego Dopięcia, aby dodawać go jednym kliknięciem.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Zamknij okno"
                className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomProduct} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="custom-product-name"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Nazwa produktu
                </label>
                <input
                  id="custom-product-name"
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="np. Kefir 0% lub Baton proteinowy"
                  maxLength={80}
                  required
                  className="w-full min-h-[44px] rounded-2xl bg-black/50 border border-white/[0.1] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#06B6D4]/60"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-300">
                  Kategoria makro
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {CATEGORY_OPTIONS.map((cat) => {
                    const meta = QUICK_MACRO_CATEGORY_META[cat];
                    const selected = customCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setCustomCategory(cat)}
                        style={
                          selected
                            ? {
                                borderColor: `${meta.color}88`,
                                backgroundColor: `${meta.color}22`,
                                color: '#FFFFFF',
                              }
                            : undefined
                        }
                        className={`min-h-[42px] rounded-2xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                          selected
                            ? ''
                            : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.08]'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span>{cat === 'carbs' ? 'Węgle' : meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-product-portion"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Opis porcji (×1)
                  </label>
                  <input
                    id="custom-product-portion"
                    type="text"
                    value={customPortionLabel}
                    onChange={(e) => setCustomPortionLabel(e.target.value)}
                    placeholder="np. 200g, 1 szt."
                    maxLength={40}
                    className="w-full min-h-[44px] rounded-2xl bg-black/50 border border-white/[0.1] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#06B6D4]/60"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-product-grams"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Gramatura bazowa (g)
                  </label>
                  <input
                    id="custom-product-grams"
                    type="number"
                    min={1}
                    max={2000}
                    step={1}
                    value={customBaseGrams}
                    onChange={(e) => setCustomBaseGrams(e.target.value)}
                    className="w-full min-h-[44px] rounded-2xl bg-black/50 border border-white/[0.1] px-3.5 py-2.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#06B6D4]/60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="custom-product-kcal"
                    className="block text-[11px] font-medium text-[#FF5E3A]"
                  >
                    Kalorie (kcal)
                  </label>
                  <input
                    id="custom-product-kcal"
                    type="number"
                    min={0}
                    max={5000}
                    step={1}
                    value={customCalories}
                    onChange={(e) => setCustomCalories(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[44px] rounded-2xl bg-black/50 border border-white/[0.1] px-3 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#FF5E3A]/60"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="custom-product-protein"
                    className="block text-[11px] font-medium text-[#A855F7]"
                  >
                    Białko (g)
                  </label>
                  <input
                    id="custom-product-protein"
                    type="number"
                    min={0}
                    max={300}
                    step="0.1"
                    value={customProtein}
                    onChange={(e) => setCustomProtein(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[44px] rounded-2xl bg-black/50 border border-white/[0.1] px-3 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#A855F7]/60"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="custom-product-carbs"
                    className="block text-[11px] font-medium text-[#06B6D4]"
                  >
                    Węgle (g)
                  </label>
                  <input
                    id="custom-product-carbs"
                    type="number"
                    min={0}
                    max={600}
                    step="0.1"
                    value={customCarbs}
                    onChange={(e) => setCustomCarbs(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[44px] rounded-2xl bg-black/50 border border-white/[0.1] px-3 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#06B6D4]/60"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="custom-product-fat"
                    className="block text-[11px] font-medium text-[#F59E0B]"
                  >
                    Tłuszcze (g)
                  </label>
                  <input
                    id="custom-product-fat"
                    type="number"
                    min={0}
                    max={300}
                    step="0.1"
                    value={customFat}
                    onChange={(e) => setCustomFat(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[44px] rounded-2xl bg-black/50 border border-white/[0.1] px-3 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#F59E0B]/60"
                  />
                </div>
              </div>

              {modalError && (
                <p
                  role="alert"
                  className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl px-3 py-2"
                >
                  {modalError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] text-sm font-medium text-zinc-300 transition-colors"
                >
                  Anuluj
                </button>
                <button
                  type="submit"
                  disabled={savingCustom}
                  className="pf-primary-btn min-h-[44px] px-5 py-2 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                >
                  {savingCustom ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Zapisywanie...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Zapisz produkt</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
};
