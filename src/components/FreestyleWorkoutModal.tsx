import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  Clock,
  Dumbbell,
  Loader2,
  Minus,
  Plus,
  Trash2,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type {
  ExerciseLibraryItem,
  ExerciseStat,
  MuscleGroup,
  WorkoutDay,
  WorkoutPlan,
} from '../types/app';
import {
  classifyExercise,
  inferExerciseEquipment,
} from '../utils/exercises';
import {
  formatRestTimer,
  formatWeightKg,
  normalizeExerciseKey,
  parseDefaultRepsNumber,
  sanitizeReps,
  sanitizeWeightKg,
} from '../utils/exerciseStats';
import { triggerHaptic, triggerPrHaptic } from '../utils/haptics';
import { makeSafeId } from '../utils/workout';
import { ExerciseLibraryModal } from './ExerciseLibraryModal';

interface FreestyleLoggedSet {
  weightKg: number;
  reps: number;
  isPr: boolean;
}

interface FreestyleExerciseItem {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  cue?: string;
  targetSets: number;
  targetReps: string;
  restSec: number;
  weightInput: string;
  repsInput: string;
  loggedSets: FreestyleLoggedSet[];
}

interface FreestyleWorkoutModalProps {
  open: boolean;
  initialDay?: WorkoutDay | null;
  exerciseStats: Record<string, ExerciseStat>;
  customExercises: ExerciseLibraryItem[];
  onClose: () => void;
  onLogExerciseSet: (input: {
    exerciseName: string;
    weightKg: number;
    reps: number;
  }) => Promise<{ stat: ExerciseStat; isNewPr: boolean }>;
  onMarkFreestyleCompleted: (sessionName: string) => Promise<void>;
  onSaveAsNewPlan: (plan: Pick<WorkoutPlan, 'name' | 'notes' | 'days'>) => Promise<WorkoutPlan>;
  onAddCustomExercise: (
    input: Omit<ExerciseLibraryItem, 'id' | 'isCustom' | 'userId'>
  ) => Promise<ExerciseLibraryItem>;
  onDeleteCustomExercise: (exerciseId: string) => Promise<void>;
}

export const FreestyleWorkoutModal: React.FC<FreestyleWorkoutModalProps> = ({
  open,
  initialDay = null,
  exerciseStats,
  customExercises,
  onClose,
  onLogExerciseSet,
  onMarkFreestyleCompleted,
  onSaveAsNewPlan,
  onAddCustomExercise,
  onDeleteCustomExercise,
}) => {
  const [sessionName, setSessionName] = useState('Trening bez planu');
  const [items, setItems] = useState<FreestyleExerciseItem[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);
  const [finished, setFinished] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [savingAsPlan, setSavingAsPlan] = useState(false);
  const [savedPlanName, setSavedPlanName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFinished(false);
    setFinishing(false);
    setSavingAsPlan(false);
    setSavedPlanName(null);
    setRestSecondsLeft(0);
    setErrorMsg(null);

    if (initialDay && initialDay.exercises.length > 0) {
      setSessionName(initialDay.name || 'Powtórzony trening');
      setItems(
        initialDay.exercises.map((ex, idx) => {
          const stat = exerciseStats[normalizeExerciseKey(ex.name)];
          const startWeight = ex.weightKg > 0 ? ex.weightKg : stat?.lastWeightKg ?? 0;
          const startReps = parseDefaultRepsNumber(ex.reps || String(stat?.lastReps ?? 8));
          return {
            id: ex.id || makeSafeId(`fs_${idx}`),
            name: ex.name,
            muscleGroup: classifyExercise(ex.name, ex.muscleGroup).primary,
            cue: ex.cue,
            targetSets: ex.sets || 3,
            targetReps: ex.reps || String(startReps),
            restSec: ex.restSec || 90,
            weightInput: formatWeightKg(startWeight),
            repsInput: String(startReps),
            loggedSets: [],
          };
        })
      );
    } else {
      setSessionName('Trening bez planu');
      setItems([]);
    }
  }, [open, initialDay]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || restSecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setRestSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, restSecondsLeft]);

  if (!open || typeof document === 'undefined') return null;

  const handlePickExercise = (libItem: ExerciseLibraryItem) => {
    const stat = exerciseStats[normalizeExerciseKey(libItem.name)];
    const startWeight = stat ? stat.lastWeightKg : 0;
    const startReps = stat ? stat.lastReps : parseDefaultRepsNumber(libItem.defaultReps);

    setItems((prev) => [
      ...prev,
      {
        id: makeSafeId('fs_ex'),
        name: libItem.name,
        muscleGroup: libItem.muscleGroup,
        cue: libItem.cue,
        targetSets: libItem.defaultSets || 3,
        targetReps: libItem.defaultReps || '8-12',
        restSec: libItem.defaultRestSec || 90,
        weightInput: formatWeightKg(startWeight),
        repsInput: String(startReps),
        loggedSets: [],
      },
    ]);
    setPickerOpen(false);
  };

  const handleStepWeight = (id: string, delta: number) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const curr = parseFloat(item.weightInput.replace(',', '.'));
        const next = sanitizeWeightKg(Math.max(0, (Number.isFinite(curr) ? curr : 0) + delta));
        return { ...item, weightInput: formatWeightKg(next) };
      })
    );
  };

  const handleStepReps = (id: string, delta: number) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const curr = parseInt(item.repsInput, 10);
        const next = sanitizeReps((Number.isFinite(curr) ? curr : 8) + delta);
        return { ...item, repsInput: String(next) };
      })
    );
  };

  const handleLogSet = async (item: FreestyleExerciseItem) => {
    if (loggingId) return;
    const weightKg = sanitizeWeightKg(parseFloat(item.weightInput.replace(',', '.')) || 0);
    const reps = sanitizeReps(parseInt(item.repsInput, 10) || 8);

    setLoggingId(item.id);
    setErrorMsg(null);
    triggerHaptic(12);
    try {
      const result = await onLogExerciseSet({
        exerciseName: item.name,
        weightKg,
        reps,
      });
      if (result.isNewPr) {
        triggerPrHaptic();
      }
      setItems((prev) =>
        prev.map((ex) =>
          ex.id === item.id
            ? {
                ...ex,
                weightInput: formatWeightKg(weightKg),
                repsInput: String(reps),
                loggedSets: [...ex.loggedSets, { weightKg, reps, isPr: result.isNewPr }],
              }
            : ex
        )
      );
      setRestSecondsLeft(Math.max(30, Math.min(300, item.restSec || 90)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się zapisać serii.');
    } finally {
      setLoggingId(null);
    }
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const totalSetsLogged = items.reduce((acc, item) => acc + item.loggedSets.length, 0);
  const totalPrs = items.reduce(
    (acc, item) => acc + item.loggedSets.filter((s) => s.isPr).length,
    0
  );
  const totalVolumeKg = Math.round(
    items.reduce(
      (acc, item) =>
        acc + item.loggedSets.reduce((sAcc, s) => sAcc + s.weightKg * s.reps, 0),
      0
    )
  );

  const handleFinishSession = async () => {
    if (finishing) return;
    if (items.length === 0) {
      setErrorMsg('Dodaj przynajmniej jedno ćwiczenie przed zakończeniem treningu.');
      return;
    }
    setFinishing(true);
    setErrorMsg(null);
    try {
      await onMarkFreestyleCompleted(sessionName.trim() || 'Trening bez planu');
      setRestSecondsLeft(0);
      setFinished(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Nie udało się zapisać zakończenia treningu.'
      );
    } finally {
      setFinishing(false);
    }
  };

  const handleSaveSessionAsNewPlan = async () => {
    if (savingAsPlan || savedPlanName || items.length === 0) return;
    setSavingAsPlan(true);
    setErrorMsg(null);
    const cleanPlanName = sessionName.trim().slice(0, 80) || 'Mój własny plan';
    try {
      const exercises = items.map((item, idx) => {
        const bestWeight =
          item.loggedSets.length > 0
            ? Math.max(...item.loggedSets.map((s) => s.weightKg))
            : sanitizeWeightKg(parseFloat(item.weightInput.replace(',', '.')) || 0);
        const typicalReps =
          item.loggedSets.length > 0
            ? String(item.loggedSets[item.loggedSets.length - 1].reps)
            : item.targetReps || '8-12';
        return {
          id: makeSafeId(`fp_ex_${idx}`),
          name: item.name,
          muscleGroup: item.muscleGroup,
          ...(item.cue ? { cue: item.cue } : {}),
          sets: Math.max(1, Math.min(20, item.loggedSets.length || item.targetSets || 3)),
          reps: typicalReps,
          weightKg: bestWeight,
          restSec: item.restSec || 90,
        };
      });

      const created = await onSaveAsNewPlan({
        name: cleanPlanName,
        notes: 'Zapisano automatycznie z szybkiego treningu bez planu.',
        days: [
          {
            id: makeSafeId('fp_day'),
            name: cleanPlanName,
            focus: 'Trening własny',
            exercises,
          },
        ],
      });
      setSavedPlanName(created.name);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Nie udało się zapisać treningu jako nowego planu.'
      );
    } finally {
      setSavingAsPlan(false);
    }
  };

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="freestyle-modal-title"
        className="fixed inset-0 z-[82] flex items-end sm:items-center justify-center bg-black/88 backdrop-blur-md p-0 sm:p-4"
      >
        <div className="w-full sm:max-w-2xl h-[94dvh] sm:h-auto sm:max-h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-[#09090B] border border-white/[0.10] shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4 text-amber-400" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id="freestyle-modal-title"
                  className="text-base sm:text-lg font-bold text-white truncate"
                >
                  {finished ? 'Trening ukończony!' : 'Szybki trening bez planu'}
                </h2>
                <p className="text-xs text-zinc-400 truncate">
                  {finished
                    ? `${items.length} ćw. · ${totalSetsLogged} serii · zapisano w kalendarzu`
                    : 'Dobieraj ćwiczenia w locie z Bazy Ćwiczeń i zapisuj serie'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {restSecondsLeft > 0 && !finished && (
                <button
                  type="button"
                  onClick={() => setRestSecondsLeft(0)}
                  title="Kliknij, aby pominąć przerwę"
                  className="min-h-[36px] px-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 font-mono tabular-nums text-xs font-bold text-emerald-300 inline-flex items-center gap-1.5"
                >
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{formatRestTimer(restSecondsLeft)}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Zamknij szybki trening"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.10] text-zinc-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
            {finished ? (
              <div className="space-y-4">
                <div className="rounded-3xl bg-emerald-500/[0.08] border border-emerald-500/35 p-5 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6 text-emerald-400" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-lg font-extrabold text-white">{sessionName}</h3>
                    <p className="text-xs text-emerald-200">
                      Twój trening został zapisany na dzisiejszej dacie w Kalendarzu Treningowym.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2">
                    <div className="rounded-2xl bg-[#09090B]/80 border border-white/[0.08] p-2.5">
                      <p className="text-[10px] text-zinc-400 uppercase">Serie</p>
                      <p className="font-mono tabular-nums text-base font-bold text-white mt-0.5">
                        {totalSetsLogged}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#09090B]/80 border border-white/[0.08] p-2.5">
                      <p className="text-[10px] text-zinc-400 uppercase">Tonaż</p>
                      <p className="font-mono tabular-nums text-base font-bold text-white mt-0.5">
                        {totalVolumeKg.toLocaleString('pl-PL')} kg
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#09090B]/80 border border-white/[0.08] p-2.5">
                      <p className="text-[10px] text-zinc-400 uppercase">Nowe PR</p>
                      <p className="font-mono tabular-nums text-base font-bold text-amber-400 mt-0.5">
                        {totalPrs}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 1-Tap Save as New Plan CTA */}
                {savedPlanName ? (
                  <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span>
                      Zapisano jako nowy plan:{' '}
                      <strong className="text-white">{savedPlanName}</strong>
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={savingAsPlan}
                    onClick={() => void handleSaveSessionAsNewPlan()}
                    className="pf-primary-btn w-full min-h-[48px] px-5 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                  >
                    {savingAsPlan ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Zapisywanie planu...</span>
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Zapisz ten trening jako nowy plan</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-[44px] rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-sm font-semibold text-white transition-colors"
                >
                  Wróć do zakładki Trening
                </button>
              </div>
            ) : (
              <>
                {/* Session Name */}
                <div className="space-y-1">
                  <label htmlFor="freestyle-session-name" className="sr-only">
                    Nazwa szybkiego treningu
                  </label>
                  <input
                    id="freestyle-session-name"
                    type="text"
                    maxLength={80}
                    value={sessionName}
                    onChange={(e) => setSessionName(e.target.value)}
                    placeholder="Nazwa treningu (np. Szybka Góra)"
                    className="w-full min-h-[44px] rounded-2xl bg-[#121216] border border-white/[0.09] px-4 text-sm font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                </div>

                {/* Exercise List */}
                {items.length === 0 ? (
                  <div className="rounded-3xl bg-[#121216] border border-dashed border-white/[0.14] p-7 text-center space-y-3">
                    <Dumbbell className="w-7 h-7 text-zinc-400 mx-auto" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white">Czysty trening bez planu</p>
                      <p className="text-xs text-zinc-400">
                        Dodawaj ćwiczenia w trakcie sesji z Bazy Ćwiczeń i zapisuj serie na żywo.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      className="pf-primary-btn min-h-[44px] px-5 rounded-2xl text-xs font-bold inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>Dodaj pierwsze ćwiczenie</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {items.map((item) => {
                      const classified = classifyExercise(item.name, item.muscleGroup);
                      const equipment = inferExerciseEquipment(item.name, item.cue);
                      const isLogging = loggingId === item.id;

                      return (
                        <div
                          key={item.id}
                          className="rounded-2xl bg-[#121216] border border-white/[0.08] p-3.5 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="w-9 h-9 rounded-xl bg-[#09090B] border border-white/[0.08] flex items-center justify-center text-base shrink-0"
                                aria-hidden="true"
                              >
                                {classified.emoji}
                              </span>
                              <div className="min-w-0">
                                <h3 className="text-sm font-bold text-white truncate">
                                  {item.name}
                                </h3>
                                <p className="text-[11px] text-zinc-400 truncate">
                                  {classified.shortLabel}
                                  {classified.subTag ? ` • ${classified.subTag}` : ''} · {equipment}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item.id)}
                              aria-label={`Usuń ćwiczenie ${item.name}`}
                              className="w-8 h-8 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Logged Sets Chips */}
                          {item.loggedSets.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.loggedSets.map((s, sIdx) => (
                                <span
                                  key={sIdx}
                                  className={`px-2 py-1 rounded-lg border font-mono tabular-nums text-[11px] font-semibold inline-flex items-center gap-1 ${
                                    s.isPr
                                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                      : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-200'
                                  }`}
                                >
                                  <span>#{sIdx + 1}</span>
                                  <span>
                                    {formatWeightKg(s.weightKg)}kg×{s.reps}
                                  </span>
                                  {s.isPr && <Trophy className="w-3 h-3 text-amber-300" />}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Fast Weight & Reps Steppers + Log Set Button */}
                          <div className="grid grid-cols-2 gap-2">
                            <div className="rounded-xl bg-[#09090B] border border-white/[0.07] p-1 flex items-center justify-between gap-1">
                              <button
                                type="button"
                                onClick={() => handleStepWeight(item.id, -2.5)}
                                aria-label="Odejmij 2.5 kg"
                                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center shrink-0"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <div className="text-center min-w-0 flex-1">
                                <span className="block text-[9px] uppercase text-zinc-500 leading-none">
                                  kg
                                </span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={item.weightInput}
                                  onChange={(e) =>
                                    setItems((prev) =>
                                      prev.map((ex) =>
                                        ex.id === item.id
                                          ? { ...ex, weightInput: e.target.value }
                                          : ex
                                      )
                                    )
                                  }
                                  aria-label={`Ciężar kg dla ${item.name}`}
                                  className="w-full bg-transparent text-center font-mono tabular-nums text-xs font-bold text-white focus:outline-none"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleStepWeight(item.id, 2.5)}
                                aria-label="Dodaj 2.5 kg"
                                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="rounded-xl bg-[#09090B] border border-white/[0.07] p-1 flex items-center justify-between gap-1">
                              <button
                                type="button"
                                onClick={() => handleStepReps(item.id, -1)}
                                aria-label="Odejmij powtórzenie"
                                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center shrink-0"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <div className="text-center min-w-0 flex-1">
                                <span className="block text-[9px] uppercase text-zinc-500 leading-none">
                                  Powt.
                                </span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={item.repsInput}
                                  onChange={(e) =>
                                    setItems((prev) =>
                                      prev.map((ex) =>
                                        ex.id === item.id ? { ...ex, repsInput: e.target.value } : ex
                                      )
                                    )
                                  }
                                  aria-label={`Powtórzenia dla ${item.name}`}
                                  className="w-full bg-transparent text-center font-mono tabular-nums text-xs font-bold text-white focus:outline-none"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleStepReps(item.id, 1)}
                                aria-label="Dodaj powtórzenie"
                                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isLogging}
                            onClick={() => void handleLogSet(item)}
                            className="w-full min-h-[40px] rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            {isLogging ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Zapisywanie...</span>
                              </>
                            ) : (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Zapisz serię ({item.loggedSets.length + 1})</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      className="w-full min-h-[46px] rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-dashed border-white/[0.18] text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 transition-colors"
                    >
                      <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Dodaj kolejne ćwiczenie z Bazy</span>
                    </button>
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-2xl bg-red-500/12 border border-red-500/35 px-3.5 py-2.5 text-xs text-red-200"
                  >
                    {errorMsg}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Sticky Footer during active freestyle session */}
          {!finished && (
            <div className="px-4 sm:px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-[#09090B] flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="min-h-[46px] px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Ćwiczenie</span>
              </button>
              <button
                type="button"
                disabled={finishing || items.length === 0}
                onClick={() => void handleFinishSession()}
                className="pf-primary-btn flex-1 min-h-[46px] px-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {finishing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Zapisywanie...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Zakończ trening</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      <ExerciseLibraryModal
        open={pickerOpen}
        mode="add"
        initialMuscleGroup="all"
        activeDayName={sessionName || 'Trening bez planu'}
        customExercises={customExercises}
        onClose={() => setPickerOpen(false)}
        onSelectExercise={handlePickExercise}
        onAddCustomExercise={onAddCustomExercise}
        onDeleteCustomExercise={onDeleteCustomExercise}
      />
    </>,
    document.body
  );
};
