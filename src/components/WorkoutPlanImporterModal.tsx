import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  FileText,
  ImagePlus,
  Loader2,
  Minimize2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  compressImageFile,
  isScanCancelledError,
  parseWorkoutPlanApi,
  SCAN_FAILED_FALLBACK_PL,
  type CompressedImage,
} from '../services/aiApi';
import { useBackgroundScan } from '../context/BackgroundScanContext';
import {
  MUSCLE_GROUP_EMOJIS,
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUP_ORDER,
  type MuscleGroup,
  type WorkoutDay,
  type WorkoutExercise,
} from '../types/app';
import {
  classifyExercise,
  inferMuscleGroupFromName,
  resolveImportedExerciseMuscleGroup,
} from '../utils/exercises';
import { createEmptyDay, createEmptyExercise, makeSafeId, parsePlainTextWorkoutPlan } from '../utils/workout';
import { MAX_WORKOUT_DAYS } from '../utils/workoutBackups';

export type ImportSaveMode = 'new' | 'replace' | 'append';

interface WorkoutPlanImporterModalProps {
  open: boolean;
  existingPlanName: string;
  existingDaysCount: number;
  onClose: () => void;
  onSaveImportedPlan: (payload: {
    planName: string;
    days: WorkoutDay[];
    mode: ImportSaveMode;
  }) => Promise<void>;
}

export const WorkoutPlanImporterModal: React.FC<WorkoutPlanImporterModalProps> = ({
  open,
  existingPlanName,
  existingDaysCount,
  onClose,
  onSaveImportedPlan,
}) => {
  const {
    jobs: bgScanJobs,
    startPlanPhotoScan,
    cancelJob,
    retryJob,
    minimizeJob,
    dismissJob,
    consumeJob,
  } = useBackgroundScan();

  const activePlanJob = useMemo(
    () => bgScanJobs.find((j) => j.kind === 'plan_photo') || null,
    [bgScanJobs]
  );
  const isPhotoScanning =
    activePlanJob?.status === 'compressing' || activePlanJob?.status === 'scanning';

  const [stage, setStage] = useState<'input' | 'preview'>('input');
  const [inputMode, setInputMode] = useState<'text' | 'screenshot'>('text');

  // Input state
  const [rawText, setRawText] = useState('');
  const [screenshotNote, setScreenshotNote] = useState('');
  const [uploadedImage, setUploadedImage] = useState<CompressedImage | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Editable preview state
  const [draftPlanName, setDraftPlanName] = useState('');
  const [draftDays, setDraftDays] = useState<WorkoutDay[]>([]);
  const [saveMode, setSaveMode] = useState<ImportSaveMode>('new');
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textParseCtrlRef = useRef<AbortController | null>(null);

  const openPreviewWithResult = useCallback(
    (name: string, days: WorkoutDay[]) => {
      setDraftPlanName(name.trim() || existingPlanName || 'Mój plan treningowy');
      setDraftDays(days);
      setSaveMode('new');
      setErrorMsg(null);
      setStage('preview');
    },
    [existingPlanName]
  );

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setParsing(false);
    setSaving(false);
    if (!activePlanJob || activePlanJob.status !== 'success') {
      setStage('input');
    }
  }, [open, activePlanJob]);

  // Auto-consume completed background plan screenshot scan when modal is open
  useEffect(() => {
    if (!open || !activePlanJob || activePlanJob.status !== 'success' || !activePlanJob.planResult) {
      return;
    }
    const consumed = consumeJob(activePlanJob.id);
    if (!consumed?.planResult) return;
    const structuredDays: WorkoutDay[] = consumed.planResult.days.map((d, dIdx) => ({
      id: makeSafeId(`imp_day_${dIdx}`),
      name: d.name,
      focus: d.focus || 'Trening siłowy',
      exercises: d.exercises.map((ex, eIdx) => ({
        id: makeSafeId(`imp_ex_${dIdx}_${eIdx}`),
        name: ex.name,
        sets: ex.sets,
        reps: ex.reps,
        weightKg: ex.weightKg,
        restSec: ex.restSec,
        muscleGroup: resolveImportedExerciseMuscleGroup(ex.name, ex.muscleGroup),
      })),
    }));
    openPreviewWithResult(consumed.planResult.name, structuredDays);
  }, [activePlanJob, consumeJob, open, openPreviewWithResult]);

  useEffect(() => {
    if (open && activePlanJob?.status === 'error') {
      setInputMode('screenshot');
      setErrorMsg(activePlanJob.errorMessage || SCAN_FAILED_FALLBACK_PL);
    }
  }, [activePlanJob, open]);

  useEffect(() => {
    return () => {
      textParseCtrlRef.current?.abort();
    };
  }, []);

  if (!open || typeof document === 'undefined') return null;

  // Never block closing the modal while a photo scan runs in the background!
  const handleResetAndClose = () => {
    if (saving) return;
    textParseCtrlRef.current?.abort();
    setErrorMsg(null);
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingImage(true);
    try {
      const compressed = await compressImageFile(file);
      setUploadedImage(compressed);
    } catch {
      setErrorMsg(SCAN_FAILED_FALLBACK_PL);
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleParseWithAI = async () => {
    setErrorMsg(null);
    if (inputMode === 'text') {
      if (!rawText.trim()) {
        setErrorMsg('Wklej treść planu treningowego przed uruchomieniem analizy AI.');
        return;
      }
    } else if (!uploadedImage) {
      setErrorMsg('Dodaj zrzut ekranu lub zdjęcie planu treningowego.');
      return;
    }

    // Photo imports run in the non-blocking background queue so the user can close the modal freely!
    if (inputMode === 'screenshot' && uploadedImage) {
      startPlanPhotoScan({
        compressed: uploadedImage,
        note: screenshotNote.trim() || undefined,
      });
      return;
    }

    textParseCtrlRef.current?.abort();
    const ctrl = new AbortController();
    textParseCtrlRef.current = ctrl;

    setParsing(true);
    try {
      const result = await parseWorkoutPlanApi(
        { rawText: rawText.trim() },
        { signal: ctrl.signal, timeoutMs: 20_000, retries: 2 }
      );
      if (ctrl.signal.aborted) return;

      if (!result.days || result.days.length === 0) {
        setErrorMsg('AI nie rozpoznało żadnych dni ani ćwiczeń. Spróbuj doprecyzować wejście.');
        return;
      }

      const structuredDays: WorkoutDay[] = result.days.map((d, dIdx) => ({
        id: makeSafeId(`imp_day_${dIdx}`),
        name: d.name,
        focus: d.focus || 'Trening siłowy',
        exercises: d.exercises.map((ex, eIdx) => ({
          id: makeSafeId(`imp_ex_${dIdx}_${eIdx}`),
          name: ex.name,
          sets: ex.sets,
          reps: ex.reps,
          weightKg: ex.weightKg,
          restSec: ex.restSec,
          muscleGroup: resolveImportedExerciseMuscleGroup(ex.name, ex.muscleGroup),
        })),
      }));

      openPreviewWithResult(result.name, structuredDays);
    } catch (err) {
      if (ctrl.signal.aborted || isScanCancelledError(err)) return;
      setErrorMsg(
        'Nie udało się odczytać planu z tekstu. Sprawdź format listy ćwiczeń lub spróbuj ponownie.'
      );
    } finally {
      if (textParseCtrlRef.current === ctrl) {
        textParseCtrlRef.current = null;
      }
      setParsing(false);
    }
  };

  const handleParseLocally = () => {
    setErrorMsg(null);
    const parsedDays = parsePlainTextWorkoutPlan(rawText);
    if (parsedDays.length === 0) {
      setErrorMsg(
        'Nie rozpoznano ćwiczeń lokalnie. Użyj formatu np. „Wyciskanie sztangi 4x8 80kg” albo kliknij „Analizuj przez AI”.'
      );
      return;
    }
    const enriched = parsedDays.map((d) => ({
      ...d,
      exercises: d.exercises.map((ex) => ({
        ...ex,
        muscleGroup: ex.muscleGroup || inferMuscleGroupFromName(ex.name),
      })),
    }));
    openPreviewWithResult(existingPlanName || 'Mój plan treningowy', enriched);
  };

  // Preview editors
  const updatePreviewDay = (dayId: string, patch: Partial<Pick<WorkoutDay, 'name' | 'focus'>>) => {
    setDraftDays((prev) => prev.map((d) => (d.id === dayId ? { ...d, ...patch } : d)));
  };

  const removePreviewDay = (dayId: string) => {
    setDraftDays((prev) => (prev.length <= 1 ? prev : prev.filter((d) => d.id !== dayId)));
  };

  const addPreviewDay = () => {
    setDraftDays((prev) => {
      if (prev.length >= MAX_WORKOUT_DAYS) return prev;
      return [...prev, createEmptyDay(prev.length)];
    });
  };

  const updatePreviewExercise = (
    dayId: string,
    exId: string,
    field: keyof Pick<WorkoutExercise, 'name' | 'muscleGroup' | 'sets' | 'reps' | 'weightKg' | 'restSec'>,
    rawVal: string
  ) => {
    setDraftDays((prev) =>
      prev.map((d) => {
        if (d.id !== dayId) return d;
        return {
          ...d,
          exercises: d.exercises.map((ex) => {
            if (ex.id !== exId) return ex;
            if (field === 'name') {
              const name = rawVal.slice(0, 100);
              return { ...ex, name, muscleGroup: inferMuscleGroupFromName(name) };
            }
            if (field === 'muscleGroup') {
              return { ...ex, muscleGroup: rawVal as MuscleGroup };
            }
            if (field === 'reps') {
              return { ...ex, reps: rawVal.slice(0, 30) };
            }
            const parsed = parseFloat(rawVal.replace(',', '.'));
            if (field === 'sets') {
              return {
                ...ex,
                sets: Number.isFinite(parsed) ? Math.max(1, Math.min(20, Math.round(parsed))) : 1,
              };
            }
            if (field === 'weightKg') {
              return {
                ...ex,
                weightKg: Number.isFinite(parsed)
                  ? Math.max(0, Math.min(500, Math.round(parsed * 2) / 2))
                  : 0,
              };
            }
            if (field === 'restSec') {
              return {
                ...ex,
                restSec: Number.isFinite(parsed)
                  ? Math.max(15, Math.min(600, Math.round(parsed)))
                  : 60,
              };
            }
            return ex;
          }),
        };
      })
    );
  };

  const addPreviewExercise = (dayId: string) => {
    setDraftDays((prev) =>
      prev.map((d) => {
        if (d.id !== dayId || d.exercises.length >= 25) return d;
        return {
          ...d,
          exercises: [...d.exercises, createEmptyExercise('Nowe ćwiczenie')],
        };
      })
    );
  };

  const removePreviewExercise = (dayId: string, exId: string) => {
    setDraftDays((prev) =>
      prev.map((d) => {
        if (d.id !== dayId) return d;
        return {
          ...d,
          exercises: d.exercises.filter((ex) => ex.id !== exId),
        };
      })
    );
  };

  const handleConfirmSave = async () => {
    setErrorMsg(null);
    const nonEmptyDays = draftDays
      .map((d, idx) => ({
        ...d,
        name: d.name.trim() || `Dzień ${idx + 1}`,
        focus: d.focus.trim() || 'Trening siłowy',
        exercises: d.exercises
          .map((ex) => ({
            ...ex,
            name: ex.name.trim(),
            reps: ex.reps.trim() || '8-12',
            muscleGroup: ex.muscleGroup || inferMuscleGroupFromName(ex.name),
          }))
          .filter((ex) => ex.name.length > 0),
      }))
      .filter((d) => d.exercises.length > 0);

    if (nonEmptyDays.length === 0) {
      setErrorMsg('Dodaj przynajmniej jedno ćwiczenie z nazwą przed zapisaniem planu.');
      return;
    }

    if (saveMode === 'append' && existingDaysCount >= MAX_WORKOUT_DAYS) {
      setErrorMsg(
        `Masz już maksymalną liczbę ${MAX_WORKOUT_DAYS} dni w planie. Wybierz opcję „Zastąp obecny plan” lub usuń niepotrzebne dni.`
      );
      return;
    }

    setSaving(true);
    try {
      await onSaveImportedPlan({
        planName: draftPlanName.trim() || existingPlanName || 'Mój plan treningowy',
        days: nonEmptyDays,
        mode: saveMode,
      });
      setRawText('');
      setScreenshotNote('');
      setUploadedImage(null);
      setStage('input');
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Nie udało się zapisać zaimportowanego planu.'
      );
    } finally {
      setSaving(false);
    }
  };

  const totalAfterAppend = Math.min(MAX_WORKOUT_DAYS, existingDaysCount + draftDays.length);
  const appendOverflow = Math.max(0, existingDaysCount + draftDays.length - MAX_WORKOUT_DAYS);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-plan-modal-title"
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/82 backdrop-blur-md p-0 sm:p-4"
    >
      <div className="glass-card w-full sm:max-w-2xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] rounded-t-3xl sm:rounded-3xl border-white/[0.12] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {stage === 'preview' && (
                <button
                  type="button"
                  onClick={() => {
                    setStage('input');
                    setErrorMsg(null);
                  }}
                  aria-label="Wróć do wprowadzania planu"
                  className="min-h-[34px] min-w-[34px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <h2
                id="import-plan-modal-title"
                className="text-base sm:text-lg font-bold text-white truncate"
              >
                {stage === 'input'
                  ? 'Importuj własny plan (Tekst / Screen)'
                  : 'Podgląd i edycja przed zapisem'}
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-1">
              {stage === 'input'
                ? 'Wklej tekst z notatek albo wgraj zrzut ekranu — Gemini rozpisze dni, serie, powtórzenia i ciężary.'
                : 'Sprawdź i popraw dowolne pole, a potem zapisz plan bezpośrednio na koncie.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleResetAndClose}
            disabled={parsing || saving}
            aria-label="Zamknij importer planu"
            className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {stage === 'input' ? (
            <>
              {/* Segmented Input Mode Switch */}
              <div
                role="tablist"
                aria-label="Źródło importu planu"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/50 border border-white/[0.08]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'text'}
                  onClick={() => {
                    setInputMode('text');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                    inputMode === 'text'
                      ? 'bg-white/[0.12] border border-white/[0.16] text-white'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <FileText className="w-4 h-4 text-zinc-200" aria-hidden="true" />
                  <span>Wklej tekst</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'screenshot'}
                  onClick={() => {
                    setInputMode('screenshot');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                    inputMode === 'screenshot'
                      ? 'bg-white/[0.12] border border-white/[0.16] text-white'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <ImagePlus className="w-4 h-4 text-zinc-200" aria-hidden="true" />
                  <span>Zrzut ekranu</span>
                </button>
              </div>

              {inputMode === 'text' ? (
                <div className="space-y-2">
                  <label htmlFor="importer-raw-text" className="block text-xs font-medium text-zinc-300">
                    Treść Twojego planu treningowego
                  </label>
                  <textarea
                    id="importer-raw-text"
                    rows={9}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder={`Dzień A: FBW + Kaptury\n- Wyciskanie sztangi leżąc 4x8 80kg 150s\n- Podciąganie na drążku 4x8 0kg 120s\n- Szrugsy ze sztangą 4x12 90kg 75s\n\nDzień B: FBW + Przedramię\n- Wyciskanie hantli skos 4x10 30kg\n- Wiosłowanie sztangą 4x8 70kg`}
                    className="w-full rounded-2xl bg-black/50 border border-white/[0.10] p-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#A855F7]/70 leading-relaxed"
                  />
                  <p className="text-[11px] text-zinc-500">
                    Możesz wkleić notatki w dowolnym formacie — Gemini uporządkuje warianty dni, serie, powtórzenia i ciężary.
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <input
                    ref={fileInputRef}
                    id="importer-screenshot-file"
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleFileChange(e)}
                    className="sr-only"
                  />

                  {!uploadedImage ? (
                    <label
                      htmlFor="importer-screenshot-file"
                      className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#22D3EE]/35 hover:border-[#22D3EE]/65 bg-black/45 hover:bg-[#22D3EE]/[0.05] p-7 text-center cursor-pointer transition-all min-h-[200px]"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-[#22D3EE]/15 border border-[#22D3EE]/35 flex items-center justify-center">
                        {uploadingImage ? (
                          <Loader2 className="w-6 h-6 text-[#22D3EE] animate-spin" aria-hidden="true" />
                        ) : (
                          <Upload className="w-6 h-6 text-[#22D3EE]" aria-hidden="true" />
                        )}
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-white">
                          {uploadingImage
                            ? 'Zmniejszam zdjęcie...'
                            : 'Wybierz zrzut ekranu lub zdjęcie planu'}
                        </p>
                        <p className="text-xs text-zinc-400">
                          Obsługuje zrzuty z notatek, PDF, Excela i aplikacji treningowych (JPG, PNG, WebP, HEIC).
                        </p>
                      </div>
                    </label>
                  ) : (
                    <div className="rounded-2xl bg-black/50 border border-white/[0.10] p-3 space-y-3">
                      <div className="relative rounded-xl overflow-hidden bg-black/70 border border-white/[0.08] max-h-64 flex items-center justify-center">
                        <img
                          src={uploadedImage.previewUrl}
                          alt="Podgląd wgranego zrzutu ekranu planu treningowego"
                          className="max-h-64 w-auto object-contain"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="importer-screenshot-file"
                          className="min-h-[38px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <ImagePlus className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
                          <span>Zmień obraz</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => setUploadedImage(null)}
                          className="min-h-[38px] px-3 rounded-xl bg-[#FF5E3A]/10 hover:bg-[#FF5E3A]/20 border border-[#FF5E3A]/30 text-xs font-medium text-[#FF8C73] flex items-center gap-1.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Usuń</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label htmlFor="importer-screenshot-note" className="block text-xs text-zinc-400">
                      Dodatkowa wskazówka dla AI (opcjonalnie)
                    </label>
                    <input
                      id="importer-screenshot-note"
                      type="text"
                      maxLength={200}
                      value={screenshotNote}
                      onChange={(e) => setScreenshotNote(e.target.value)}
                      placeholder="np. Pomiń serię rozgrzewkową, podziel na Dzień A i Dzień B"
                      className="w-full min-h-[42px] rounded-xl bg-black/50 border border-white/[0.10] px-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#22D3EE]/70"
                    />
                  </div>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl bg-[#18151A] border border-amber-500/30 p-4 space-y-3"
                >
                  <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                    {errorMsg}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        if (inputMode === 'screenshot' && !uploadedImage) {
                          fileInputRef.current?.click();
                        } else {
                          void handleParseWithAI();
                        }
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition-colors"
                    >
                      Spróbuj ponownie
                    </button>
                    {inputMode === 'screenshot' && (
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setInputMode('text');
                        }}
                        className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.10] text-xs font-medium text-zinc-200 transition-colors"
                      >
                        Wpisz ręcznie
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Editable Preview Stage */}
              <div className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="preview-plan-name" className="block text-xs text-zinc-400">
                    Nazwa planu
                  </label>
                  <input
                    id="preview-plan-name"
                    type="text"
                    maxLength={100}
                    value={draftPlanName}
                    onChange={(e) => setDraftPlanName(e.target.value)}
                    className="w-full min-h-[44px] rounded-2xl bg-black/50 border border-white/[0.12] px-3.5 text-sm font-semibold text-white focus:outline-none focus:border-[#A855F7]/70"
                  />
                </div>

                {/* Save Mode Selector (only shown when user already has an active plan) */}
                {existingDaysCount > 0 && (
                  <div className="rounded-2xl bg-black/45 border border-white/[0.08] p-3 space-y-2">
                    <p className="text-xs font-medium text-zinc-300">Sposób zapisu na koncie</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        aria-pressed={saveMode === 'new'}
                        onClick={() => setSaveMode('new')}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-left transition-all ${
                          saveMode === 'new'
                            ? 'bg-white/[0.12] border-white/[0.30] text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <p className="text-xs font-semibold">Zapisz jako nowy plan</p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Doda nowy plan do Twojej listy
                        </p>
                      </button>

                      <button
                        type="button"
                        aria-pressed={saveMode === 'replace'}
                        onClick={() => setSaveMode('replace')}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-left transition-all ${
                          saveMode === 'replace'
                            ? 'bg-white/[0.12] border-white/[0.30] text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <p className="text-xs font-semibold">Zastąp aktywny plan</p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Nadpisze aktualnie wybrany plan
                        </p>
                      </button>

                      <button
                        type="button"
                        aria-pressed={saveMode === 'append'}
                        onClick={() => setSaveMode('append')}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-left transition-all ${
                          saveMode === 'append'
                            ? 'bg-white/[0.12] border-white/[0.30] text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <p className="text-xs font-semibold">Dopisz dni do aktywnego</p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Łącznie: {totalAfterAppend} / {MAX_WORKOUT_DAYS} dni
                        </p>
                      </button>
                    </div>

                    {saveMode === 'append' && appendOverflow > 0 && (
                      <p className="text-[11px] text-[#F59E0B]">
                        Uwaga: limit planu to {MAX_WORKOUT_DAYS} dni — ostatnie {appendOverflow}{' '}
                        {appendOverflow === 1 ? 'dzień nie zostanie dodany' : 'dni nie zostaną dodane'}.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Editable Days List */}
              <div className="space-y-4">
                {draftDays.map((day, dIdx) => (
                  <div
                    key={day.id}
                    className="rounded-2xl bg-black/45 border border-white/[0.10] p-3.5 sm:p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 flex-1 min-w-0">
                        <div className="space-y-1">
                          <label className="block text-[11px] text-zinc-400">
                            Dzień / wariant #{dIdx + 1}
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={day.name}
                            onChange={(e) => updatePreviewDay(day.id, { name: e.target.value })}
                            aria-label={`Nazwa dnia ${dIdx + 1}`}
                            className="w-full min-h-[38px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-2.5 text-xs sm:text-sm font-semibold text-white focus:outline-none focus:border-[#22D3EE]/70"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] text-zinc-400">Priorytet / partie</label>
                          <input
                            type="text"
                            maxLength={80}
                            value={day.focus}
                            onChange={(e) => updatePreviewDay(day.id, { focus: e.target.value })}
                            aria-label={`Priorytet dnia ${dIdx + 1}`}
                            className="w-full min-h-[38px] rounded-xl bg-white/[0.05] border border-white/[0.10] px-2.5 text-xs text-zinc-200 focus:outline-none focus:border-[#22D3EE]/70"
                          />
                        </div>
                      </div>

                      {draftDays.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removePreviewDay(day.id)}
                          aria-label={`Usuń dzień ${day.name}`}
                          className="mt-5 min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.04] hover:bg-[#FF5E3A]/15 text-zinc-400 hover:text-[#FF5E3A] flex items-center justify-center transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* Exercises inside day */}
                    <div className="space-y-2.5">
                      {day.exercises.map((ex, eIdx) => {
                        const classified = classifyExercise(ex.name, ex.muscleGroup);
                        return (
                        <div
                          key={ex.id}
                          className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2.5 space-y-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-zinc-500 w-5 shrink-0">
                              {eIdx + 1}.
                            </span>
                            <input
                              type="text"
                              maxLength={100}
                              value={ex.name}
                              onChange={(e) =>
                                updatePreviewExercise(day.id, ex.id, 'name', e.target.value)
                              }
                              aria-label={`Nazwa ćwiczenia ${eIdx + 1} w ${day.name}`}
                              placeholder="Nazwa ćwiczenia"
                              className="flex-1 min-w-0 min-h-[36px] rounded-lg bg-[#0B0B0E] border border-white/[0.08] px-2.5 text-xs sm:text-sm font-medium text-white focus:outline-none focus:border-white/25"
                            />
                            <button
                              type="button"
                              onClick={() => removePreviewExercise(day.id, ex.id)}
                              aria-label={`Usuń ćwiczenie ${ex.name}`}
                              className="min-h-[36px] min-w-[36px] rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-colors shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* 1-tap manual muscle-group override */}
                          <div className="pl-7 flex flex-wrap items-center gap-2">
                            <label className="text-[10px] text-zinc-400 shrink-0" htmlFor={`imp-mg-${ex.id}`}>
                              Partia:
                            </label>
                            <select
                              id={`imp-mg-${ex.id}`}
                              aria-label={`Partia mięśniowa dla ${ex.name}`}
                              value={classified.primary}
                              onChange={(e) =>
                                updatePreviewExercise(day.id, ex.id, 'muscleGroup', e.target.value)
                              }
                              className="min-h-[32px] rounded-lg bg-[#0B0B0E] border border-white/[0.10] px-2 text-xs text-zinc-200 focus:outline-none focus:border-white/30"
                            >
                              {MUSCLE_GROUP_ORDER.map((g) => (
                                <option key={g} value={g}>
                                  {MUSCLE_GROUP_EMOJIS[g]} {MUSCLE_GROUP_LABELS[g]}
                                </option>
                              ))}
                            </select>
                            {classified.subTag && (
                              <span className="text-[11px] text-zinc-400">
                                · {classified.subTag}
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-4 gap-2 pl-7">
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-0.5">Serie</label>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={ex.sets}
                                onChange={(e) =>
                                  updatePreviewExercise(day.id, ex.id, 'sets', e.target.value)
                                }
                                aria-label={`Serie dla ${ex.name}`}
                                className="w-full min-h-[34px] rounded-lg bg-black/50 border border-white/[0.10] px-2 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#22D3EE]/60"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-0.5">Powt.</label>
                              <input
                                type="text"
                                maxLength={30}
                                value={ex.reps}
                                onChange={(e) =>
                                  updatePreviewExercise(day.id, ex.id, 'reps', e.target.value)
                                }
                                aria-label={`Powtórzenia dla ${ex.name}`}
                                className="w-full min-h-[34px] rounded-lg bg-black/50 border border-white/[0.10] px-2 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#22D3EE]/60"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#A855F7] mb-0.5">kg</label>
                              <input
                                type="number"
                                min={0}
                                max={500}
                                step={0.5}
                                value={ex.weightKg}
                                onChange={(e) =>
                                  updatePreviewExercise(day.id, ex.id, 'weightKg', e.target.value)
                                }
                                aria-label={`Ciężar kg dla ${ex.name}`}
                                className="w-full min-h-[34px] rounded-lg bg-black/50 border border-white/[0.10] px-2 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#A855F7]/60"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#F59E0B] mb-0.5">Przerwa</label>
                              <input
                                type="number"
                                min={15}
                                max={600}
                                step={15}
                                value={ex.restSec}
                                onChange={(e) =>
                                  updatePreviewExercise(day.id, ex.id, 'restSec', e.target.value)
                                }
                                aria-label={`Przerwa s dla ${ex.name}`}
                                className="w-full min-h-[34px] rounded-lg bg-black/50 border border-white/[0.10] px-2 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#F59E0B]/60"
                              />
                            </div>
                          </div>
                        </div>
                        );
                      })}

                      {day.exercises.length < 25 && (
                        <button
                          type="button"
                          onClick={() => addPreviewExercise(day.id)}
                          className="w-full min-h-[36px] rounded-xl border border-dashed border-white/[0.14] hover:border-[#22D3EE]/50 text-xs font-medium text-zinc-400 hover:text-[#67E8F9] flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Dodaj ćwiczenie do tego dnia</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {draftDays.length < MAX_WORKOUT_DAYS && (
                  <button
                    type="button"
                    onClick={addPreviewDay}
                    className="w-full min-h-[42px] rounded-2xl border border-dashed border-white/[0.18] hover:border-[#A855F7]/55 bg-white/[0.02] hover:bg-[#A855F7]/[0.06] text-xs font-semibold text-zinc-300 hover:text-white flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-4 h-4 text-[#A855F7]" aria-hidden="true" />
                    <span>Dodaj kolejny dzień</span>
                  </button>
                )}
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl bg-[#18151A] border border-amber-500/30 p-4 space-y-3"
                >
                  <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                    {errorMsg}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        if (inputMode === 'screenshot' && !uploadedImage) {
                          fileInputRef.current?.click();
                        } else {
                          void handleParseWithAI();
                        }
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition-colors"
                    >
                      Spróbuj ponownie
                    </button>
                    {inputMode === 'screenshot' && (
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setInputMode('text');
                        }}
                        className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.10] text-xs font-medium text-zinc-200 transition-colors"
                      >
                        Wpisz ręcznie
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-[#0B0B0F]/95 backdrop-blur-xl shrink-0">
          {stage === 'input' ? (
            <div className="flex flex-col sm:flex-row gap-2.5">
              {isPhotoScanning && activePlanJob ? (
                <>
                  <div className="flex-1 min-h-[46px] px-4 py-2 rounded-2xl bg-white/[0.05] border border-white/[0.10] text-xs sm:text-sm font-medium text-white flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 text-[#22D3EE] animate-spin shrink-0" aria-hidden="true" />
                    <span>
                      {activePlanJob.status === 'compressing'
                        ? 'Zmniejszam zdjęcie...'
                        : 'Odczytuję plan w tle...'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      minimizeJob(activePlanJob.id, true);
                      onClose();
                    }}
                    className="min-h-[46px] px-4 py-2 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] text-xs sm:text-sm font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Minimize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Tylko w tle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => cancelJob(activePlanJob.id)}
                    className="min-h-[46px] px-4 py-2 rounded-2xl bg-red-500/12 hover:bg-red-500/20 border border-red-500/30 text-xs sm:text-sm font-semibold text-red-200 transition-colors whitespace-nowrap"
                  >
                    Anuluj
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={parsing || uploadingImage}
                    onClick={() => {
                      if (activePlanJob?.status === 'error' && inputMode === 'screenshot') {
                        setErrorMsg(null);
                        retryJob(activePlanJob.id);
                      } else {
                        if (activePlanJob?.status === 'error') dismissJob(activePlanJob.id);
                        void handleParseWithAI();
                      }
                    }}
                    className="pf-primary-btn flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                  >
                    {parsing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Analizuję tekst planu...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {inputMode === 'screenshot'
                            ? 'Rozpoznaj plan ze zdjęcia (w tle)'
                            : 'Analizuj plan przez AI'}
                        </span>
                      </>
                    )}
                  </button>

                  {parsing && (
                    <button
                      type="button"
                      onClick={() => textParseCtrlRef.current?.abort()}
                      className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-red-500/12 hover:bg-red-500/20 border border-red-500/30 text-sm font-semibold text-red-200 transition-colors whitespace-nowrap"
                    >
                      Anuluj
                    </button>
                  )}

                  {inputMode === 'text' && !parsing && (
                    <button
                      type="button"
                      onClick={handleParseLocally}
                      className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-sm font-medium text-white transition-colors whitespace-nowrap"
                    >
                      Szybki podgląd lokalny
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={handleResetAndClose}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.10] text-sm font-medium text-zinc-200 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                Anuluj
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmSave()}
                className="pf-primary-btn flex-1 min-h-[46px] px-5 py-2.5 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Zapisywanie w Firestore...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {saveMode === 'new' || existingDaysCount === 0
                        ? 'Zapisz jako nowy plan'
                        : saveMode === 'append'
                          ? 'Dopisz dni do planu'
                          : 'Zastąp aktywny plan'}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
