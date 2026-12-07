import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Image as ImageIcon,
  Loader2,
  Minimize2,
  Plus,
  RefreshCw,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  UtensilsCrossed,
  X,
  Zap,
} from 'lucide-react';
import {
  analyzeMealApi,
  compressImageFile,
  isScanCancelledError,
  SCAN_FAILED_FALLBACK_PL,
  type CompressedImage,
} from '../services/aiApi';
import { useBackgroundScan } from '../context/BackgroundScanContext';
import { formatMealCountPolish } from '../utils/firestoreSanitize';
import type {
  DailyCalorieAdjustment,
  DayType,
  FavoriteMeal,
  FoodSubTab,
  MealEntry,
  MealIngredient,
  MealType,
  QuickMacroProduct,
  SurplusSpreadDays,
} from '../types/app';
import { MEAL_TYPE_LABELS } from '../types/app';
import {
  formatDaysCountPolish,
  formatSignedKcal,
  getUpcomingCalorieAdjustments,
} from '../utils/calorieBalance';
import { findFavoriteForMeal } from '../utils/foodHelpers';
import {
  extractRecentMeals,
  scaleRecentMealByGrams,
  type RecentMealQuickItem,
} from '../utils/convenience';
import {
  calculateMealTotals,
  calculatePortionMacrosFromPer100g,
  scaleIngredientMacros,
  type DailyNutritionSummary,
} from '../utils/nutrition';
import { useVoiceRecognition } from '../hooks/useVoiceRecognition';
import { makeSafeId } from '../utils/workout';
import { CollapsibleSection } from './CollapsibleSection';
import { FridgeMealModal } from './FridgeMealModal';
import { MacroSummaryBar } from './MacroSummaryBar';
import { QuickMacroFillPanel } from './QuickMacroFillPanel';
import { QuickRecipeModal } from './QuickRecipeModal';
import { SurplusSpreadModal } from './SurplusSpreadModal';
import {
  VoiceErrorNotice,
  VoiceListeningIndicator,
  VoiceMicButton,
} from './VoiceMicButton';

interface FoodViewProps {
  todayKey: string;
  dayType: DayType;
  allMeals?: MealEntry[];
  todayMeals: MealEntry[];
  yesterdayMealsCount: number;
  favoriteMeals: FavoriteMeal[];
  nutritionSummary: DailyNutritionSummary;
  todayCalorieAdjustment?: DailyCalorieAdjustment | null;
  dailyCalorieAdjustmentsByDate?: Record<string, DailyCalorieAdjustment>;
  activeSubTab: FoodSubTab;
  onChangeSubTab: (subTab: FoodSubTab) => void;
  customQuickProducts: QuickMacroProduct[];
  onAddCustomQuickProduct: (
    product: Omit<QuickMacroProduct, 'id' | 'isCustom' | 'userId'>
  ) => Promise<QuickMacroProduct>;
  onDeleteCustomQuickProduct: (productId: string) => Promise<void>;
  onAddMeal: (meal: Omit<MealEntry, 'id' | 'userId' | 'createdAtMs'>) => Promise<void>;
  onDeleteMeal: (mealId: string) => Promise<void>;
  onToggleFavoriteMeal: (meal: MealEntry) => Promise<{ added: boolean }>;
  onDeleteFavoriteMeal: (favoriteId: string) => Promise<void>;
  onRelogFavoriteMeal: (favorite: FavoriteMeal) => Promise<void>;
  onCopyYesterdayMeals: () => Promise<number>;
  onApplySurplusSpread?: (surplusKcal: number, spreadDays: SurplusSpreadDays) => Promise<void>;
  onResetCalorieAdjustments?: (scope: 'today' | 'upcoming' | 'all') => Promise<void>;
}

const MEAL_TYPES: MealType[] = ['sniadanie', 'obiad', 'kolacja', 'przekaska'];

export const FoodView: React.FC<FoodViewProps> = ({
  todayKey,
  dayType,
  allMeals,
  todayMeals,
  yesterdayMealsCount,
  favoriteMeals,
  nutritionSummary,
  dailyCalorieAdjustmentsByDate = {},
  activeSubTab,
  onChangeSubTab,
  customQuickProducts,
  onAddCustomQuickProduct,
  onDeleteCustomQuickProduct,
  onAddMeal,
  onDeleteMeal,
  onToggleFavoriteMeal,
  onDeleteFavoriteMeal,
  onRelogFavoriteMeal,
  onCopyYesterdayMeals,
  onApplySurplusSpread,
  onResetCalorieAdjustments,
}) => {
  const {
    jobs: bgScanJobs,
    pendingIntent,
    startLabelScan,
    startMealPhotoScan,
    cancelJob,
    retryJob,
    minimizeJob,
    dismissJob,
    consumeJob,
    clearIntent,
  } = useBackgroundScan();

  const activeLabelJob = useMemo(
    () => bgScanJobs.find((j) => j.kind === 'nutrition_label') || null,
    [bgScanJobs]
  );
  const activeMealPhotoJob = useMemo(
    () => bgScanJobs.find((j) => j.kind === 'meal_photo') || null,
    [bgScanJobs]
  );

  const [mealType, setMealType] = useState<MealType>('obiad');
  const [description, setDescription] = useState('');
  const [capturedImage, setCapturedImage] = useState<CompressedImage | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoScanFailed, setPhotoScanFailed] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);

  // Editable draft returned by AI (or manual) BEFORE saving to journal
  const [draftTitle, setDraftTitle] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftSource, setDraftSource] = useState<'text' | 'photo' | 'manual'>('text');
  const [draftIngredients, setDraftIngredients] = useState<MealIngredient[] | null>(null);
  const [draftFromVoice, setDraftFromVoice] = useState(false);
  const draftSectionRef = useRef<HTMLElement | null>(null);
  const labelInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const textAnalysisCtrlRef = useRef<AbortController | null>(null);

  // Nutrition label scanner state (per 100g + portion grams)
  const labelScanStage: 'idle' | 'compressing' | 'analyzing' =
    activeLabelJob?.status === 'compressing'
      ? 'compressing'
      : activeLabelJob?.status === 'scanning'
        ? 'analyzing'
        : 'idle';
  const scanningLabel = labelScanStage !== 'idle';
  const isMealPhotoScanning =
    activeMealPhotoJob?.status === 'compressing' || activeMealPhotoJob?.status === 'scanning';
  const [labelPreviewUrl, setLabelPreviewUrl] = useState<string | null>(null);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [savingLabel, setSavingLabel] = useState(false);
  const [labelDraft, setLabelDraft] = useState<{
    productName: string;
    caloriesPer100g: number;
    proteinPer100g: number;
    carbsPer100g: number;
    fatPer100g: number;
    aiNotes: string;
  } | null>(null);
  const [portionGramsInput, setPortionGramsInput] = useState<string>('100');

  const [expandedMealId, setExpandedMealId] = useState<string | null>(null);
  const [fridgeModalOpen, setFridgeModalOpen] = useState(false);
  const [quickRecipeModalOpen, setQuickRecipeModalOpen] = useState(false);
  const [surplusModalOpen, setSurplusModalOpen] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);

  const upcomingCalorieAdjustments = useMemo(
    () => getUpcomingCalorieAdjustments(dailyCalorieAdjustmentsByDate, todayKey),
    [dailyCalorieAdjustmentsByDate, todayKey]
  );
  const [reloggingFavId, setReloggingFavId] = useState<string | null>(null);
  const [copyingYesterday, setCopyingYesterday] = useState(false);
  const [selectedRecentItem, setSelectedRecentItem] = useState<RecentMealQuickItem | null>(null);
  const [recentGramsInput, setRecentGramsInput] = useState('100');
  const [savingRecent, setSavingRecent] = useState(false);

  const recentMeals = useMemo(
    () => extractRecentMeals(allMeals && allMeals.length > 0 ? allMeals : todayMeals, 8),
    [allMeals, todayMeals]
  );

  const parsedRecentGrams = useMemo(() => {
    const num = parseFloat(recentGramsInput.replace(',', '.').trim());
    return Number.isFinite(num) && num > 0 ? Math.min(5000, Math.round(num)) : 0;
  }, [recentGramsInput]);

  const scaledRecentPreview = useMemo(() => {
    if (!selectedRecentItem || parsedRecentGrams <= 0) return null;
    return scaleRecentMealByGrams(selectedRecentItem, parsedRecentGrams, todayKey);
  }, [selectedRecentItem, parsedRecentGrams, todayKey]);

  const handleSelectRecentChip = (item: RecentMealQuickItem) => {
    if (selectedRecentItem?.id === item.id) {
      setSelectedRecentItem(null);
      return;
    }
    setSelectedRecentItem(item);
    setRecentGramsInput(String(item.baseGrams));
  };

  const handleQuickAddRecent = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedRecentItem || !scaledRecentPreview || savingRecent) return;
    setSavingRecent(true);
    try {
      await onAddMeal(scaledRecentPreview);
      setSelectedRecentItem(null);
    } finally {
      setSavingRecent(false);
    }
  };
  const [journalNotice, setJournalNotice] = useState<string | null>(null);

  const showJournalNotice = (message: string) => {
    setJournalNotice(message);
    window.setTimeout(() => {
      setJournalNotice((prev) => (prev === message ? null : prev));
    }, 3500);
  };

  const handleToggleFavorite = async (meal: MealEntry) => {
    const res = await onToggleFavoriteMeal(meal);
    showJournalNotice(
      res.added
        ? `Dodano „${meal.title}” do Ulubionych.`
        : `Usunięto „${meal.title}” z Ulubionych.`
    );
  };

  const handleRelogFavorite = async (favorite: FavoriteMeal) => {
    setReloggingFavId(favorite.id);
    try {
      await onRelogFavoriteMeal(favorite);
      showJournalNotice(`Dodano ponownie „${favorite.title}” do dzisiejszego dziennika.`);
    } finally {
      setReloggingFavId(null);
    }
  };

  const handleCopyYesterday = async () => {
    setCopyingYesterday(true);
    try {
      const copied = await onCopyYesterdayMeals();
      if (copied === 0) {
        showJournalNotice('Brak zapisanych posiłków z wczoraj do skopiowania.');
      } else {
        showJournalNotice(
          `Skopiowano ${formatMealCountPolish(copied, 'copied')} z wczoraj do dzisiejszego dziennika.`
        );
      }
    } finally {
      setCopyingYesterday(false);
    }
  };

  const draftTotals = useMemo(
    () => (draftIngredients ? calculateMealTotals(draftIngredients) : null),
    [draftIngredients]
  );

  const parsedPortionGrams = useMemo(() => {
    const cleaned = portionGramsInput.replace(',', '.').trim();
    const num = parseFloat(cleaned);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  }, [portionGramsInput]);

  const labelPortionMacros = useMemo(() => {
    if (!labelDraft) return null;
    return calculatePortionMacrosFromPer100g(
      {
        calories: labelDraft.caloriesPer100g,
        protein: labelDraft.proteinPer100g,
        carbs: labelDraft.carbsPer100g,
        fat: labelDraft.fatPer100g,
      },
      parsedPortionGrams
    );
  }, [labelDraft, parsedPortionGrams]);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setComposerOpen(true);
    setError(null);
    setPhotoScanFailed(false);
    setCompressingPhoto(true);
    try {
      const compressed = await compressImageFile(file);
      setCapturedImage(compressed);
    } catch {
      setPhotoScanFailed(true);
      setError(SCAN_FAILED_FALLBACK_PL);
    } finally {
      setCompressingPhoto(false);
      e.target.value = '';
    }
  };

  const handleLabelScanSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onChangeSubTab('journal');
    setLabelError(null);
    setError(null);
    setPhotoScanFailed(false);
    setLabelDraft(null);
    startLabelScan(file, mealType);
    e.target.value = '';
  };

  const handleLabelPer100gChange = (
    field: 'productName' | 'caloriesPer100g' | 'proteinPer100g' | 'carbsPer100g' | 'fatPer100g',
    rawValue: string
  ) => {
    if (!labelDraft) return;
    if (field === 'productName') {
      setLabelDraft({ ...labelDraft, productName: rawValue.slice(0, 80) });
      return;
    }
    const parsed = parseFloat(rawValue.replace(',', '.'));
    const maxLimit = field === 'caloriesPer100g' ? 1000 : 100;
    const safeVal = Number.isFinite(parsed) && parsed >= 0 ? Math.min(maxLimit, parsed) : 0;
    setLabelDraft({ ...labelDraft, [field]: safeVal });
  };

  const handleSaveScannedLabel = async () => {
    if (!labelDraft || !labelPortionMacros) return;
    if (labelPortionMacros.grams <= 0) {
      setLabelError('Wpisz zjedzoną gramaturę większą niż 0 g przed zapisaniem.');
      return;
    }
    setSavingLabel(true);
    setLabelError(null);
    try {
      const cleanName = labelDraft.productName.trim() || 'Zeskanowany produkt';
      await onAddMeal({
        dateKey: todayKey,
        mealType,
        title: cleanName,
        rawInput: `Skan etykiety (tabela makro) · ${labelPortionMacros.grams} g`,
        source: 'photo',
        ingredients: [
          {
            id: makeSafeId('ing'),
            name: cleanName,
            grams: labelPortionMacros.grams,
            calories: labelPortionMacros.calories,
            protein: labelPortionMacros.protein,
            carbs: labelPortionMacros.carbs,
            fat: labelPortionMacros.fat,
          },
        ],
        totalCalories: labelPortionMacros.calories,
        totalProtein: labelPortionMacros.protein,
        totalCarbs: labelPortionMacros.carbs,
        totalFat: labelPortionMacros.fat,
        aiNotes:
          labelDraft.aiNotes ||
          `Zeskanowano etykietę (w 100 g: ${labelDraft.caloriesPer100g} kcal, B ${labelDraft.proteinPer100g}g, W ${labelDraft.carbsPer100g}g, T ${labelDraft.fatPer100g}g).`,
      });
      setLabelDraft(null);
      setLabelPreviewUrl(null);
      setPortionGramsInput('100');
    } catch (err) {
      setLabelError(err instanceof Error ? err.message : 'Nie udało się zapisać produktu do dziennika.');
    } finally {
      setSavingLabel(false);
    }
  };

  const runMealAnalysis = async (
    textInput: string,
    imageInput: CompressedImage | null,
    triggeredByVoice = false
  ) => {
    setError(null);
    setPhotoScanFailed(false);

    if (!textInput.trim() && !imageInput) {
      setError('Wpisz opis posiłku, podyktuj głosowo lub zrób zdjęcie aparatem przed analizą.');
      return;
    }

    // Photo meal scans always run in the non-blocking background queue so the UI never locks
    if (imageInput) {
      startMealPhotoScan({
        compressed: imageInput,
        description: textInput.trim() || undefined,
        mealType,
      });
      return;
    }

    textAnalysisCtrlRef.current?.abort();
    const ctrl = new AbortController();
    textAnalysisCtrlRef.current = ctrl;

    setAnalyzing(true);
    try {
      const result = await analyzeMealApi(
        {
          description: textInput.trim() || undefined,
          mealType: MEAL_TYPE_LABELS[mealType],
        },
        { signal: ctrl.signal, timeoutMs: 20_000, retries: 2 }
      );
      if (ctrl.signal.aborted) return;
      setDraftTitle(result.title);
      setDraftNotes(result.aiNotes);
      setDraftSource('text');
      setDraftFromVoice(triggeredByVoice);
      setDraftIngredients(result.ingredients);
      if (triggeredByVoice) {
        window.requestAnimationFrame(() => {
          draftSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }
    } catch (err) {
      if (ctrl.signal.aborted || isScanCancelledError(err)) return;
      setError('Nie udało się przeliczyć opisu posiłku. Doprecyzuj składniki, spróbuj ponownie lub wpisz ręcznie.');
    } finally {
      if (textAnalysisCtrlRef.current === ctrl) {
        textAnalysisCtrlRef.current = null;
      }
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    return () => {
      textAnalysisCtrlRef.current?.abort();
    };
  }, []);

  const foodVoice = useVoiceRecognition({
    lang: 'pl-PL',
    onFinalTranscript: (transcript) => {
      const clean = transcript.trim();
      if (!clean) return;
      setDescription(clean);
      void runMealAnalysis(clean, capturedImage, true);
    },
  });

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (foodVoice.listening) {
      foodVoice.stopListening();
    }
    await runMealAnalysis(description, capturedImage, false);
  };

  const handleStartManual = useCallback(() => {
    onChangeSubTab('journal');
    setComposerOpen(true);
    setError(null);
    setPhotoScanFailed(false);
    setLabelError(null);
    setLabelDraft(null);
    setDraftTitle(description.trim().slice(0, 80) || `${MEAL_TYPE_LABELS[mealType]} (własny wpis)`);
    setDraftNotes('');
    setDraftSource('manual');
    setDraftIngredients([
      {
        id: makeSafeId('ing'),
        name: 'Składnik 1',
        grams: 100,
        calories: 150,
        protein: 15,
        carbs: 15,
        fat: 4,
      },
    ]);
    window.requestAnimationFrame(() => {
      draftSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, [description, mealType, onChangeSubTab]);

  // Auto-consume completed background label scans when user is viewing Jedzenie
  useEffect(() => {
    if (!activeLabelJob || activeLabelJob.status !== 'success' || !activeLabelJob.labelResult) return;
    const consumed = consumeJob(activeLabelJob.id);
    if (!consumed?.labelResult) return;
    if (consumed.mealType) setMealType(consumed.mealType);
    setLabelPreviewUrl(consumed.previewUrl || null);
    setLabelError(null);
    setLabelDraft({
      productName: consumed.labelResult.productName,
      caloriesPer100g: consumed.labelResult.caloriesPer100g,
      proteinPer100g: consumed.labelResult.proteinPer100g,
      carbsPer100g: consumed.labelResult.carbsPer100g,
      fatPer100g: consumed.labelResult.fatPer100g,
      aiNotes: consumed.labelResult.aiNotes,
    });
    setPortionGramsInput('100');
  }, [activeLabelJob, consumeJob]);

  // Auto-consume completed background meal photo scans when user is viewing Jedzenie
  useEffect(() => {
    if (!activeMealPhotoJob || activeMealPhotoJob.status !== 'success' || !activeMealPhotoJob.mealResult) return;
    const consumed = consumeJob(activeMealPhotoJob.id);
    if (!consumed?.mealResult) return;
    if (consumed.mealType) setMealType(consumed.mealType);
    setError(null);
    setPhotoScanFailed(false);
    setDraftTitle(consumed.mealResult.title);
    setDraftNotes(consumed.mealResult.aiNotes);
    setDraftSource('photo');
    setDraftFromVoice(false);
    setDraftIngredients(consumed.mealResult.ingredients);
    window.requestAnimationFrame(() => {
      draftSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, [activeMealPhotoJob, consumeJob]);

  // Handle deep-link intents triggered from the floating BackgroundScanBanner
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.kind !== 'nutrition_label' && pendingIntent.kind !== 'meal_photo') return;
    if (pendingIntent.action === 'manual') {
      handleStartManual();
      clearIntent();
    } else if (pendingIntent.action === 'open_result') {
      onChangeSubTab('journal');
      clearIntent();
    }
  }, [clearIntent, handleStartManual, onChangeSubTab, pendingIntent]);

  const handleGramsChange = (id: string, nextGramsStr: string) => {
    const nextGrams = parseFloat(nextGramsStr);
    if (!draftIngredients) return;
    setDraftIngredients(
      draftIngredients.map((item) => {
        if (item.id !== id) return item;
        if (!Number.isFinite(nextGrams) || nextGrams < 0) {
          return { ...item, grams: 0 };
        }
        return scaleIngredientMacros(item, nextGrams);
      })
    );
  };

  const handleFieldChange = (
    id: string,
    field: 'name' | 'calories' | 'protein' | 'carbs' | 'fat',
    value: string
  ) => {
    if (!draftIngredients) return;
    setDraftIngredients(
      draftIngredients.map((item) => {
        if (item.id !== id) return item;
        if (field === 'name') {
          return { ...item, name: value.slice(0, 80) };
        }
        const num = parseFloat(value);
        return { ...item, [field]: Number.isFinite(num) && num >= 0 ? num : 0 };
      })
    );
  };

  const handleAddDraftIngredient = () => {
    if (!draftIngredients || draftIngredients.length >= 30) return;
    setDraftIngredients([
      ...draftIngredients,
      {
        id: makeSafeId('ing'),
        name: 'Nowy składnik',
        grams: 100,
        calories: 100,
        protein: 5,
        carbs: 15,
        fat: 2,
      },
    ]);
  };

  const handleRemoveDraftIngredient = (id: string) => {
    if (!draftIngredients) return;
    setDraftIngredients(draftIngredients.filter((item) => item.id !== id));
  };

  const handleSaveDraft = async () => {
    if (!draftIngredients || draftIngredients.length === 0 || !draftTotals) {
      setError('Dodaj co najmniej jeden składnik przed zapisaniem posiłku.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onAddMeal({
        dateKey: todayKey,
        mealType,
        title: draftTitle.trim() || MEAL_TYPE_LABELS[mealType],
        rawInput: description.trim() || (capturedImage ? 'Analiza ze zdjęcia' : draftTitle),
        source: draftSource,
        ingredients: draftIngredients,
        totalCalories: draftTotals.totalCalories,
        totalProtein: draftTotals.totalProtein,
        totalCarbs: draftTotals.totalCarbs,
        totalFat: draftTotals.totalFat,
        aiNotes: draftNotes,
      });
      setDraftIngredients(null);
      setDraftTitle('');
      setDraftNotes('');
      setDescription('');
      setCapturedImage(null);
      setPhotoScanFailed(false);
      setComposerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się zapisać posiłku.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Hidden Safari-safe native camera/scanner inputs kept always mounted for 1-tap retries */}
      <input
        ref={cameraInputRef}
        id="meal-camera-input"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleImageSelect}
        className="sr-only"
        aria-label="Zrób zdjęcie posiłku aparatem"
      />
      <input
        ref={labelInputRef}
        id="meal-label-scan-input"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleLabelScanSelect}
        disabled={scanningLabel}
        className="sr-only"
        aria-label="Skanuj etykietę (tabela makro)"
      />
      <input
        id="meal-gallery-input"
        type="file"
        accept="image/*"
        onChange={handleImageSelect}
        className="sr-only"
        aria-label="Wybierz zdjęcie posiłku z galerii"
      />

      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {activeSubTab === 'quick' ? 'Szybkie Dopięcie' : 'Jedzenie'}
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400">
            {activeSubTab === 'quick'
              ? 'Dopnij brakujące makro jednym kliknięciem.'
              : 'Dzisiejszy bilans makro i dziennik posiłków.'}
          </p>
        </div>

        {activeSubTab === 'quick' && (
          <button
            type="button"
            onClick={() => onChangeSubTab('journal')}
            className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-xs sm:text-sm font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Dziennik</span>
          </button>
        )}
      </div>

      {activeSubTab === 'quick' ? (
        <QuickMacroFillPanel
          todayKey={todayKey}
          dayType={dayType}
          nutritionSummary={nutritionSummary}
          customProducts={customQuickProducts}
          onAddMeal={onAddMeal}
          onAddCustomProduct={onAddCustomQuickProduct}
          onDeleteCustomProduct={onDeleteCustomQuickProduct}
        />
      ) : (
        <>
          {/* 1. Core Essential: Daily Eaten vs Goal Macro Bar */}
          <MacroSummaryBar
            summary={nutritionSummary}
            dayType={dayType}
            compact
            todayKey={todayKey}
            upcomingAdjustments={upcomingCalorieAdjustments}
            onOpenSurplusSpread={
              onApplySurplusSpread ? () => setSurplusModalOpen(true) : undefined
            }
            onResetCalorieAdjustments={onResetCalorieAdjustments}
          />

          {/* 2. Core Essential: Single Crisp "+ Dodaj posiłek" Action Bar */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-expanded={composerOpen}
              onClick={() => setComposerOpen((prev) => !prev)}
              className="pf-primary-btn flex-1 min-h-[50px] px-5 py-3 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
            >
              {composerOpen ? (
                <>
                  <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Ukryj panel dodawania</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Dodaj posiłek</span>
                </>
              )}
            </button>
            <label
              htmlFor="meal-label-scan-input"
              className={`min-h-[50px] px-4 py-3 rounded-2xl bg-[#121216] hover:bg-white/[0.07] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer select-none shrink-0 ${
                scanningLabel ? 'opacity-65 pointer-events-none' : ''
              }`}
            >
              {scanningLabel ? (
                <>
                  <Loader2 className="w-4 h-4 text-[#22D3EE] animate-spin shrink-0" />
                  <span>
                    {labelScanStage === 'compressing' ? 'Zmniejszam zdjęcie...' : 'Analizuję etykietę...'}
                  </span>
                </>
              ) : (
                <>
                  <ScanLine className="w-4 h-4 text-[#22D3EE] shrink-0" />
                  <span>Etykieta</span>
                </>
              )}
            </label>
          </div>

          {journalNotice && (
            <div
              role="status"
              className="rounded-2xl bg-[#10B981]/12 border border-[#10B981]/30 px-4 py-3 text-xs text-[#A7F3D0]"
            >
              {journalNotice}
            </div>
          )}

          {/* Compact "Ostatnie" 1-Tap Repeat Strip with Editable Grams */}
          {recentMeals.length > 0 && (
            <section aria-label="Ostatnio dodane posiłki" className="space-y-2.5 min-w-0">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 shrink-0 pr-0.5">
                  <Clock className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
                  <span>Ostatnie</span>
                </span>
                {recentMeals.map((item) => {
                  const isSelected = selectedRecentItem?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-expanded={isSelected}
                      onClick={() => handleSelectRecentChip(item)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-2xl border text-xs inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 active:scale-[0.98] ${
                        isSelected
                          ? 'bg-white/[0.12] border-white/25 text-white font-semibold'
                          : 'bg-[#121216] hover:bg-white/[0.07] border-white/10 text-zinc-200 font-medium'
                      }`}
                    >
                      <span className="max-w-[150px] truncate">{item.title}</span>
                      <span className="font-mono tabular-nums text-[11px] text-zinc-400">
                        {item.totalCalories} kcal
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedRecentItem && (
                <form
                  onSubmit={(e) => void handleQuickAddRecent(e)}
                  className="glass-card rounded-2xl p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {selectedRecentItem.title}
                      </p>
                      {scaledRecentPreview ? (
                        <p className="font-mono tabular-nums text-[11px] text-zinc-400 mt-0.5">
                          <span className="text-[#FF5E3A] font-semibold">
                            {scaledRecentPreview.totalCalories} kcal
                          </span>{' '}
                          · B {scaledRecentPreview.totalProtein}g · W {scaledRecentPreview.totalCarbs}g · T{' '}
                          {scaledRecentPreview.totalFat}g
                        </p>
                      ) : (
                        <p className="text-[11px] text-amber-300 mt-0.5">
                          Wpisz gramaturę większą niż 0 g
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedRecentItem(null)}
                      aria-label="Zamknij szybkie dodawanie z ostatnich"
                      className="w-8 h-8 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center shrink-0"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <label htmlFor="recent-meal-grams" className="sr-only">
                      Gramatura posiłku (g)
                    </label>
                    <div className="flex items-center gap-1.5 bg-[#09090B] border border-white/15 rounded-xl px-3 min-h-[42px] w-28 shrink-0">
                      <input
                        id="recent-meal-grams"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={5000}
                        value={recentGramsInput}
                        onChange={(e) => setRecentGramsInput(e.target.value)}
                        className="w-full bg-transparent font-mono tabular-nums text-sm font-semibold text-white text-center focus:outline-none"
                      />
                      <span className="text-xs text-zinc-400 shrink-0">g</span>
                    </div>

                    <button
                      type="submit"
                      disabled={savingRecent || !scaledRecentPreview}
                      className="pf-primary-btn flex-1 min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] disabled:opacity-45 whitespace-nowrap"
                    >
                      {savingRecent ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                      ) : (
                        <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{savingRecent ? 'Dodawanie...' : 'Dodaj'}</span>
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {/* Collapsible Clean Meal Composer (opens on "+ Dodaj posiłek" or scan) */}
          {composerOpen && (
            <form
              onSubmit={handleAnalyze}
              className="glass-card rounded-3xl p-5 sm:p-6 space-y-5"
            >
              {/* Meal Type Segmented Control */}
              <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-black/40 border border-white/[0.07]">
                {MEAL_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setMealType(type)}
                    className={`min-h-[40px] rounded-xl text-[11px] sm:text-xs font-medium transition-all whitespace-nowrap px-1 sm:px-2 truncate ${
                      mealType === type
                        ? 'bg-white/[0.12] text-white shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {MEAL_TYPE_LABELS[type]}
                  </button>
                ))}
              </div>

              {/* Clean Camera / Label / Gallery Triggers */}
              <div className="grid grid-cols-3 gap-2">
                <label
                  htmlFor="meal-camera-input"
                  className="min-h-[46px] px-2.5 py-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer select-none"
                >
                  <Camera className="w-4 h-4 text-zinc-300 shrink-0" />
                  <span>Aparat</span>
                </label>
                <label
                  htmlFor="meal-label-scan-input"
                  className={`min-h-[46px] px-2.5 py-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer select-none ${
                    scanningLabel ? 'opacity-65 pointer-events-none' : ''
                  }`}
                >
                  <ScanLine className="w-4 h-4 text-[#22D3EE] shrink-0" />
                  <span>Etykieta</span>
                </label>
                <label
                  htmlFor="meal-gallery-input"
                  className="min-h-[46px] px-2.5 py-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer select-none"
                >
                  <ImageIcon className="w-4 h-4 text-zinc-300 shrink-0" />
                  <span>Galeria</span>
                </label>
              </div>

              {compressingPhoto && (
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] px-4 py-3 flex items-center gap-2.5 text-xs text-zinc-200">
                  <Loader2 className="w-4 h-4 text-[#22D3EE] animate-spin shrink-0" />
                  <span>Zmniejszam zdjęcie...</span>
                </div>
              )}

              {/* Image Preview */}
              {capturedImage && !compressingPhoto && (
                <div className="relative rounded-2xl overflow-hidden border border-white/[0.10] bg-[#09090B]">
                  <img
                    src={capturedImage.previewUrl}
                    alt="Podgląd zdjęcia posiłku"
                    className="w-full max-h-56 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setCapturedImage(null);
                      setPhotoScanFailed(false);
                    }}
                    aria-label="Usuń wybrane zdjęcie posiłku"
                    className="absolute top-2.5 right-2.5 min-h-[38px] min-w-[38px] rounded-full bg-black/75 backdrop-blur-md text-white flex items-center justify-center hover:bg-black"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Text & Voice Meal Description */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="meal-description" className="block text-xs font-medium text-zinc-300">
                    Opis posiłku (tekst lub głos)
                  </label>
                  <VoiceMicButton
                    listening={foodVoice.listening}
                    supported={foodVoice.supported}
                    disabled={analyzing}
                    size="compact"
                    label="Głosowo"
                    listeningLabel="Słucham..."
                    ariaLabel="Szybki wpis głosowy posiłku po polsku"
                    title="Podyktuj posiłek po polsku"
                    onClick={() => {
                      setError(null);
                      setPhotoScanFailed(false);
                      foodVoice.toggleListening();
                    }}
                  />
                </div>

                <VoiceListeningIndicator
                  listening={foodVoice.listening}
                  interimTranscript={foodVoice.interimTranscript}
                  hintPolish='Powiedz np. „200 g kurczaka z air fryera, 100 g ryżu i łyżka oliwy”'
                  onStop={foodVoice.stopListening}
                  onCancel={foodVoice.cancelListening}
                />

                <VoiceErrorNotice
                  message={foodVoice.error}
                  onDismiss={foodVoice.clearError}
                />

                <textarea
                  id="meal-description"
                  rows={2}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder='np. "200g kurczaka, 100g ryżu i łyżka oliwy"'
                  className="w-full rounded-2xl bg-black/40 border border-white/[0.10] p-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF5E3A]/70 resize-none"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl bg-[#16141A] border border-amber-500/30 p-4 space-y-3"
                >
                  <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">{error}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        if (photoScanFailed && !capturedImage) {
                          cameraInputRef.current?.click();
                        } else {
                          void runMealAnalysis(description, capturedImage, false);
                        }
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Spróbuj ponownie</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStartManual}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.10] text-xs font-medium text-zinc-200 transition-colors"
                    >
                      Wpisz ręcznie
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="submit"
                  disabled={analyzing || compressingPhoto || isMealPhotoScanning}
                  className="pf-primary-btn flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50 whitespace-nowrap"
                >
                  {analyzing || isMealPhotoScanning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {isMealPhotoScanning
                          ? 'Analizuję zdjęcie w tle...'
                          : 'Analizuję posiłek...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Analizuj przez AI</span>
                    </>
                  )}
                </button>
                {(analyzing || isMealPhotoScanning) ? (
                  <div className="flex items-center gap-2">
                    {isMealPhotoScanning && activeMealPhotoJob && (
                      <button
                        type="button"
                        onClick={() => {
                          minimizeJob(activeMealPhotoJob.id, true);
                          setComposerOpen(false);
                        }}
                        className="flex-1 min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Tylko w tle</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (isMealPhotoScanning && activeMealPhotoJob) {
                          cancelJob(activeMealPhotoJob.id);
                        } else {
                          textAnalysisCtrlRef.current?.abort();
                        }
                      }}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-red-500/12 hover:bg-red-500/20 border border-red-500/30 text-xs font-semibold text-red-200 transition-colors whitespace-nowrap"
                    >
                      Anuluj
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartManual}
                    className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-sm font-medium text-zinc-200 transition-colors whitespace-nowrap"
                  >
                    Wpisz ręcznie
                  </button>
                )}
              </div>
            </form>
          )}

          {/* Nutrition Label Scanner Loading / Friendly Fallback / Editable Preview Card */}
          {(scanningLabel ||
            activeLabelJob?.status === 'error' ||
            labelError ||
            (labelDraft && labelPortionMacros)) && (
            <section
              aria-label="Podgląd zeskanowanej etykiety"
              className="glass-card rounded-3xl border-[#22D3EE]/35 p-5 space-y-4"
            >
              {scanningLabel && activeLabelJob && (
                <div className="space-y-3 py-1">
                  <div className="flex items-center gap-3.5">
                    {activeLabelJob.previewUrl || labelPreviewUrl ? (
                      <img
                        src={activeLabelJob.previewUrl || labelPreviewUrl || ''}
                        alt="Podgląd skanowanej etykiety"
                        className="w-14 h-14 rounded-2xl object-cover border border-white/[0.12] shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-[#22D3EE]/12 border border-[#22D3EE]/30 flex items-center justify-center shrink-0">
                        <ScanLine className="w-6 h-6 text-[#22D3EE]" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex items-center gap-2 text-sm font-semibold text-white">
                        <Loader2 className="w-4 h-4 text-[#22D3EE] animate-spin shrink-0" />
                        <span>
                          {labelScanStage === 'compressing'
                            ? 'Zmniejszam zdjęcie...'
                            : 'Skanuję etykietę w tle...'}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400">
                        Możesz swobodnie przeglądać inne zakładki — dam znać, gdy etykieta będzie gotowa.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => minimizeJob(activeLabelJob.id, true)}
                      className="min-h-[36px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5"
                    >
                      <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Tylko w tle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => cancelJob(activeLabelJob.id)}
                      className="min-h-[36px] px-3 rounded-xl bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-red-200"
                    >
                      Anuluj
                    </button>
                  </div>
                </div>
              )}

              {(activeLabelJob?.status === 'error' || labelError) && !scanningLabel && (
                <div
                  role="alert"
                  className="rounded-2xl bg-[#16141A] border border-amber-500/30 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                      {labelError || activeLabelJob?.errorMessage || SCAN_FAILED_FALLBACK_PL}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setLabelError(null);
                        if (activeLabelJob) dismissJob(activeLabelJob.id);
                      }}
                      aria-label="Zamknij komunikat błędu etykiety"
                      className="text-zinc-400 hover:text-white shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLabelError(null);
                        if (activeLabelJob?.compressed) {
                          retryJob(activeLabelJob.id);
                        } else {
                          labelInputRef.current?.click();
                        }
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Spróbuj ponownie</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeLabelJob) dismissJob(activeLabelJob.id);
                        handleStartManual();
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.10] text-xs font-medium text-zinc-200 transition-colors"
                    >
                      Wpisz ręcznie
                    </button>
                  </div>
                </div>
              )}

              {!scanningLabel && labelDraft && labelPortionMacros && (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      {labelPreviewUrl && (
                        <img
                          src={labelPreviewUrl}
                          alt="Zeskanowana etykieta produktu"
                          className="w-14 h-14 rounded-2xl object-cover border border-white/[0.12] shrink-0 mt-0.5"
                        />
                      )}
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <label
                          htmlFor="scanned-label-name"
                          className="block text-xs font-semibold text-[#22D3EE]"
                        >
                          Zeskanowana etykieta · Nazwa produktu
                        </label>
                        <input
                          id="scanned-label-name"
                          type="text"
                          maxLength={80}
                          value={labelDraft.productName}
                          onChange={(e) => handleLabelPer100gChange('productName', e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-black/45 border border-white/[0.12] px-3 text-sm sm:text-base font-semibold text-white focus:outline-none focus:border-[#22D3EE]/70"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setLabelDraft(null);
                        setLabelPreviewUrl(null);
                        setLabelError(null);
                      }}
                      aria-label="Zamknij podgląd zeskanowanej etykiety"
                      className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition-colors shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {labelDraft.aiNotes && (
                    <p className="text-xs text-zinc-400 leading-relaxed">{labelDraft.aiNotes}</p>
                  )}

                  {/* Editable Per-100g Nutrition Table */}
                  <div className="rounded-2xl bg-black/35 border border-white/[0.08] p-3.5 space-y-2.5">
                    <p className="text-xs font-medium text-zinc-300">
                      Wartości w 100 g (możesz ręcznie skorygować)
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label htmlFor="label-kcal-100" className="block text-[11px] font-medium text-[#FF5E3A] mb-1">
                          Kalorie (kcal)
                        </label>
                        <input
                          id="label-kcal-100"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={1000}
                          value={labelDraft.caloriesPer100g}
                          onChange={(e) => handleLabelPer100gChange('caloriesPer100g', e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-2.5 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#FF5E3A]/70"
                        />
                      </div>
                      <div>
                        <label htmlFor="label-protein-100" className="block text-[11px] font-medium text-[#A855F7] mb-1">
                          Białko (g)
                        </label>
                        <input
                          id="label-protein-100"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          step={0.1}
                          value={labelDraft.proteinPer100g}
                          onChange={(e) => handleLabelPer100gChange('proteinPer100g', e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-2.5 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#A855F7]/70"
                        />
                      </div>
                      <div>
                        <label htmlFor="label-carbs-100" className="block text-[11px] font-medium text-[#06B6D4] mb-1">
                          Węglowodany (g)
                        </label>
                        <input
                          id="label-carbs-100"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          step={0.1}
                          value={labelDraft.carbsPer100g}
                          onChange={(e) => handleLabelPer100gChange('carbsPer100g', e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-2.5 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#06B6D4]/70"
                        />
                      </div>
                      <div>
                        <label htmlFor="label-fat-100" className="block text-[11px] font-medium text-[#F59E0B] mb-1">
                          Tłuszcze (g)
                        </label>
                        <input
                          id="label-fat-100"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          step={0.1}
                          value={labelDraft.fatPer100g}
                          onChange={(e) => handleLabelPer100gChange('fatPer100g', e.target.value)}
                          className="w-full min-h-[42px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-2.5 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#F59E0B]/70"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Portion Weight Input ("Ile gramów zjadłeś?") */}
                  <div className="rounded-2xl bg-[#22D3EE]/[0.07] border border-[#22D3EE]/30 p-3.5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <label
                        htmlFor="label-portion-grams"
                        className="text-sm font-semibold text-white"
                      >
                        Ile gramów zjadłeś?
                      </label>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5 rounded-xl bg-black/55 border border-[#22D3EE]/50 px-3 min-h-[44px]">
                          <input
                            id="label-portion-grams"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={5000}
                            step={5}
                            value={portionGramsInput}
                            onChange={(e) => setPortionGramsInput(e.target.value)}
                            className="w-20 bg-transparent font-mono tabular-nums text-base font-bold text-white text-center focus:outline-none"
                          />
                          <span className="text-xs font-medium text-[#67E8F9]">g</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {[30, 50, 100, 150, 200].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setPortionGramsInput(String(preset))}
                          className={`min-h-[34px] px-2.5 rounded-xl font-mono tabular-nums text-xs font-medium border transition-colors ${
                            parsedPortionGrams === preset
                              ? 'bg-[#22D3EE]/20 border-[#22D3EE]/60 text-white'
                              : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-zinc-300'
                          }`}
                        >
                          {preset} g
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Live Calculated Exact Portion Macros & Save Button */}
                  <div className="pt-3 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium text-zinc-400">
                        Przeliczone dla Twojej porcji ({labelPortionMacros.grams} g):
                      </p>
                      <div
                        data-testid="label-live-macros"
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-xs"
                      >
                        <span className="text-sm font-bold text-[#FF5E3A]">
                          {labelPortionMacros.calories} kcal
                        </span>
                        <span className="text-[#A855F7] font-semibold">
                          B: {labelPortionMacros.protein}g
                        </span>
                        <span className="text-[#06B6D4] font-semibold">
                          W: {labelPortionMacros.carbs}g
                        </span>
                        <span className="text-[#F59E0B] font-semibold">
                          T: {labelPortionMacros.fat}g
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingLabel || labelPortionMacros.grams <= 0}
                      onClick={() => void handleSaveScannedLabel()}
                      className="pf-primary-btn min-h-[46px] px-5 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50 whitespace-nowrap"
                    >
                      <Check className="w-4 h-4" />
                      <span>{savingLabel ? 'Zapisywanie...' : 'Zapisz do dziennika'}</span>
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          {/* Editable AI Result / Review Panel BEFORE Saving */}
          {draftIngredients && draftTotals && (
            <section
              ref={draftSectionRef}
              aria-label="Edycja rozpoznanych składników przed zapisem"
              className="glass-card rounded-3xl border-[#FF5E3A]/35 p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 space-y-1.5">
                  <label htmlFor="draft-meal-title" className="block text-xs font-medium text-[#FF5E3A]">
                    {draftFromVoice
                      ? 'Wpis głosowy (AI) · Podgląd i edycja przed zapisem'
                      : 'Podgląd i edycja przed zapisem'}
                  </label>
                  <input
                    id="draft-meal-title"
                    type="text"
                    maxLength={120}
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl bg-black/40 border border-white/[0.10] px-3 text-base font-semibold text-white focus:outline-none focus:border-[#FF5E3A]/70"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setDraftIngredients(null)}
                  aria-label="Anuluj edycję posiłku"
                  className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {draftNotes && (
                <p className="text-xs text-zinc-400 leading-relaxed">{draftNotes}</p>
              )}

              <p className="text-xs text-zinc-400">
                Zmiana gramatury automatycznie przelicza kalorie i makroskładniki danego składnika.
              </p>

              <div className="space-y-3">
                {draftIngredients.map((ing) => (
                  <div
                    key={ing.id}
                    className="rounded-2xl bg-black/35 border border-white/[0.07] p-3.5 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Nazwa składnika ${ing.name}`}
                        value={ing.name}
                        onChange={(e) => handleFieldChange(ing.id, 'name', e.target.value)}
                        className="flex-1 min-h-[40px] rounded-xl bg-white/[0.05] border border-white/[0.08] px-2.5 text-sm font-medium text-white focus:outline-none focus:border-[#FF5E3A]/70"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftIngredient(ing.id)}
                        aria-label={`Usuń składnik ${ing.name}`}
                        className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-400 hover:text-[#FF5E3A] hover:bg-[#FF5E3A]/10 flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-[#FF5E3A] mb-1">Gramy</label>
                        <input
                          type="number"
                          min={0}
                          max={5000}
                          step={5}
                          aria-label={`Gramatura dla ${ing.name}`}
                          value={ing.grams}
                          onChange={(e) => handleGramsChange(ing.id, e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-white/[0.05] border border-[#FF5E3A]/35 px-2 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#FF5E3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#FF5E3A]/85 mb-1">kcal</label>
                        <input
                          type="number"
                          min={0}
                          aria-label={`Kalorie dla ${ing.name}`}
                          value={ing.calories}
                          onChange={(e) => handleFieldChange(ing.id, 'calories', e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-white/[0.05] border border-white/[0.08] px-2 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#FF5E3A]/60"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#A855F7] mb-1">B (g)</label>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          aria-label={`Białko dla ${ing.name}`}
                          value={ing.protein}
                          onChange={(e) => handleFieldChange(ing.id, 'protein', e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-white/[0.05] border border-white/[0.08] px-2 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#A855F7]/60"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#06B6D4] mb-1">W (g)</label>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          aria-label={`Węglowodany dla ${ing.name}`}
                          value={ing.carbs}
                          onChange={(e) => handleFieldChange(ing.id, 'carbs', e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-white/[0.05] border border-white/[0.08] px-2 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#06B6D4]/60"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#F59E0B] mb-1">T (g)</label>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          aria-label={`Tłuszcze dla ${ing.name}`}
                          value={ing.fat}
                          onChange={(e) => handleFieldChange(ing.id, 'fat', e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-white/[0.05] border border-white/[0.08] px-2 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#F59E0B]/60"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleAddDraftIngredient}
                className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Dodaj składnik</span>
              </button>

              {/* Live Meal Totals & Save */}
              <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-xs">
                  <span className="text-sm font-bold text-[#FF5E3A]">{draftTotals.totalCalories} kcal</span>
                  <span className="text-[#A855F7]">B: {draftTotals.totalProtein}g</span>
                  <span className="text-[#06B6D4]">W: {draftTotals.totalCarbs}g</span>
                  <span className="text-[#F59E0B]">T: {draftTotals.totalFat}g</span>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveDraft}
                  className="pf-primary-btn min-h-[46px] px-5 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50 whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>{saving ? 'Zapisywanie...' : 'Zapisz do dziennika'}</span>
                </button>
              </div>
            </section>
          )}

          {/* 3. Core Essential: Today's Logged Meals (calm & spacious) */}
          <section className="glass-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">Dzisiejsze posiłki</h2>
              <span className="font-mono tabular-nums text-xs text-zinc-400">
                {todayMeals.length} poz.
              </span>
            </div>

            {todayMeals.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-200">Brak posiłków dzisiaj</p>
                <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                  Kliknij „Dodaj posiłek” powyżej lub zeskanuj etykietę produktu.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.07]">
              {todayMeals.map((meal) => {
                const isExpanded = expandedMealId === meal.id;
                const isStarred = Boolean(findFavoriteForMeal(favoriteMeals, meal));
                return (
                  <li key={meal.id} className="py-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedMealId(isExpanded ? null : meal.id)}
                        aria-expanded={isExpanded}
                        className="flex-1 text-left min-w-0 group"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-white group-hover:text-[#FF5E3A] transition-colors truncate">
                            {meal.title}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {MEAL_TYPE_LABELS[meal.mealType]} ·{' '}
                          {meal.source === 'photo'
                            ? 'Ze zdjęcia AI'
                            : meal.source === 'text'
                              ? 'Z opisu AI'
                              : 'Wpis ręczny'}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleFavorite(meal)}
                          aria-pressed={isStarred}
                          aria-label={
                            isStarred
                              ? `Usuń posiłek ${meal.title} z ulubionych`
                              : `Zapisz posiłek ${meal.title} w ulubionych`
                          }
                          className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                            isStarred
                              ? 'text-[#F59E0B] bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25'
                              : 'text-zinc-500 hover:text-[#F59E0B] hover:bg-[#F59E0B]/10'
                          }`}
                        >
                          <Star
                            className={`w-4 h-4 ${isStarred ? 'fill-[#F59E0B]' : ''}`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteMeal(meal.id)}
                          aria-label={`Usuń posiłek ${meal.title}`}
                          className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-500 hover:text-[#FF5E3A] hover:bg-[#FF5E3A]/10 flex items-center justify-center transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-xs">
                      <span className="font-semibold text-[#FF5E3A]">{meal.totalCalories} kcal</span>
                      <span className="text-[#A855F7]">B {meal.totalProtein}g</span>
                      <span className="text-[#06B6D4]">W {meal.totalCarbs}g</span>
                      <span className="text-[#F59E0B]">T {meal.totalFat}g</span>
                    </div>

                    {isExpanded && (
                      <div className="pt-2 space-y-2 border-t border-white/[0.06]">
                        {meal.aiNotes && (
                          <p className="text-xs text-zinc-400 leading-relaxed">{meal.aiNotes}</p>
                        )}
                        <ul className="space-y-1.5 text-xs">
                          {meal.ingredients.map((ing, i) => (
                            <li key={ing.id || `ing_${i}`} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-zinc-300">
                              <span className="min-w-0 truncate">
                                {ing.name} ({ing.grams}g)
                              </span>
                              <span className="font-mono tabular-nums text-zinc-400">
                                {ing.calories} kcal · B{ing.protein} W{ing.carbs} T{ing.fat}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
              </ul>
            )}
          </section>

          {/* Progressive Disclosure: Secondary & AI Nutrition Tools */}
          <CollapsibleSection
            title="Więcej opcji"
            subtitle="Szybkie Dopięcie, przepisy AI, ulubione, kopia z wczoraj"
            icon={<SlidersHorizontal className="w-4 h-4" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => onChangeSubTab('quick')}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0E0E12] hover:bg-white/[0.07] border border-white/10 text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors"
              >
                <Zap className="w-4 h-4 text-[var(--pf-accent)] shrink-0" />
                <span>Szybkie Dopięcie makro</span>
              </button>

              <button
                type="button"
                aria-expanded={favoritesOpen}
                onClick={() => setFavoritesOpen((prev) => !prev)}
                className={`min-h-[46px] px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-medium border flex items-center justify-center gap-2 transition-colors ${
                  favoritesOpen
                    ? 'bg-white/[0.09] border-white/20 text-white'
                    : 'bg-[#0E0E12] hover:bg-white/[0.07] border-white/10 text-zinc-100'
                }`}
              >
                <Star
                  className={`w-4 h-4 shrink-0 ${
                    favoritesOpen || favoriteMeals.length > 0
                      ? 'text-[#F59E0B] fill-[#F59E0B]'
                      : 'text-zinc-400'
                  }`}
                />
                <span>
                  Ulubione posiłki{favoriteMeals.length > 0 ? ` (${favoriteMeals.length})` : ''}
                </span>
              </button>

              <button
                type="button"
                disabled={copyingYesterday}
                onClick={() => void handleCopyYesterday()}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0E0E12] hover:bg-white/[0.07] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                {copyingYesterday ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#06B6D4] shrink-0" />
                ) : (
                  <Copy className="w-4 h-4 text-zinc-300 shrink-0" />
                )}
                <span>
                  Skopiuj wczorajsze{yesterdayMealsCount > 0 ? ` (${yesterdayMealsCount})` : ''}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setFridgeModalOpen(true)}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0E0E12] hover:bg-white/[0.07] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors"
              >
                <ChefHat className="w-4 h-4 text-zinc-300 shrink-0" />
                <span>Złóż posiłek z lodówki (AI)</span>
              </button>

              <button
                type="button"
                onClick={() => setQuickRecipeModalOpen(true)}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0E0E12] hover:bg-white/[0.07] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors"
              >
                <UtensilsCrossed className="w-4 h-4 text-zinc-300 shrink-0" />
                <span>Szybki Przepis (AI)</span>
              </button>

              {onApplySurplusSpread && onResetCalorieAdjustments && (
                <button
                  type="button"
                  onClick={() => setSurplusModalOpen(true)}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0E0E12] hover:bg-white/[0.07] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors"
                >
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Rozłóż nadwyżkę kalorii</span>
                </button>
              )}
            </div>

            {favoritesOpen && (
              <div
                aria-label="Ulubione posiłki"
                className="rounded-2xl bg-black/45 border border-[#F59E0B]/30 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#FDE68A] flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5 text-[#F59E0B] fill-[#F59E0B]" />
                    <span>Zapisane ulubione posiłki</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setFavoritesOpen(false)}
                    aria-label="Zamknij listę ulubionych"
                    className="text-zinc-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {favoriteMeals.length === 0 ? (
                  <p className="text-xs text-zinc-400 leading-relaxed py-2">
                    Brak ulubionych posiłków. Kliknij gwiazdkę przy zapisanym posiłku powyżej, aby dodać go do Ulubionych.
                  </p>
                ) : (
                  <ul className="divide-y divide-white/[0.06]">
                    {favoriteMeals.map((fav) => {
                      const isRelogging = reloggingFavId === fav.id;
                      return (
                        <li
                          key={fav.id}
                          data-testid={`favorite-meal-${fav.id}`}
                          className="py-2.5 flex items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {fav.title}
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-zinc-400">
                              <span className="text-[#FF5E3A]">{fav.totalCalories} kcal</span> · B{' '}
                              {fav.totalProtein}g · W {fav.totalCarbs}g · T {fav.totalFat}g
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isRelogging}
                              onClick={() => void handleRelogFavorite(fav)}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 border border-[#F59E0B]/45 text-xs font-semibold text-[#FDE68A] inline-flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-50"
                            >
                              {isRelogging ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Plus className="w-3.5 h-3.5" />
                              )}
                              <span>Dodaj</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteFavoriteMeal(fav.id)}
                              aria-label={`Usuń ${fav.title} z ulubionych`}
                              className="min-h-[36px] min-w-[36px] rounded-xl text-zinc-500 hover:text-red-300 hover:bg-red-500/10 flex items-center justify-center transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </CollapsibleSection>

      <FridgeMealModal
        open={fridgeModalOpen}
        todayKey={todayKey}
        dayType={dayType}
        mealType={mealType}
        nutritionSummary={nutritionSummary}
        onClose={() => setFridgeModalOpen(false)}
        onAddMeal={onAddMeal}
        onLoggedSuccess={(title) =>
          showJournalNotice(`Dodano posiłek z lodówki „${title}” do dzisiejszego dziennika.`)
        }
      />

      <QuickRecipeModal
        open={quickRecipeModalOpen}
        todayKey={todayKey}
        dayType={dayType}
        mealType={mealType}
        nutritionSummary={nutritionSummary}
        onClose={() => setQuickRecipeModalOpen(false)}
        onAddMeal={onAddMeal}
        onLoggedSuccess={(title) =>
          showJournalNotice(`Dodano szybki przepis „${title}” do dzisiejszego dziennika.`)
        }
      />

      {onApplySurplusSpread && onResetCalorieAdjustments && (
        <SurplusSpreadModal
          open={surplusModalOpen}
          todayKey={todayKey}
          nutritionSummary={nutritionSummary}
          upcomingAdjustments={upcomingCalorieAdjustments}
          onClose={() => setSurplusModalOpen(false)}
          onApplySpread={onApplySurplusSpread}
          onResetAdjustments={onResetCalorieAdjustments}
          onAppliedSuccess={(surplus, days, perDayDelta) =>
            showJournalNotice(
              `Rozłożono nadwyżkę +${surplus} kcal na kolejne ${formatDaysCountPolish(days)} (${formatSignedKcal(perDayDelta)}/dzień).`
            )
          }
          onResetSuccess={() =>
            showJournalNotice('Zresetowano zaplanowane korekty bilansu kalorycznego.')
          }
        />
      )}
        </>
      )}
    </div>
  );
};
