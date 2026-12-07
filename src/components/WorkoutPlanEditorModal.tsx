import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  MUSCLE_GROUP_EMOJIS,
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUP_ORDER,
  type ExerciseLibraryItem,
  type MuscleGroup,
  type WorkoutDay,
  type WorkoutExercise,
  type WorkoutPlan,
} from '../types/app';
import {
  classifyExercise,
  createWorkoutExerciseFromLibrary,
  inferMuscleGroupFromName,
} from '../utils/exercises';
import { createEmptyDay, createEmptyExercise, makeSafeId } from '../utils/workout';
import {
  addBackupExerciseToExercise,
  MAX_BACKUP_EXERCISES,
  MAX_WORKOUT_DAYS,
  removeBackupExerciseFromExercise,
} from '../utils/workoutBackups';
import { ExerciseLibraryModal } from './ExerciseLibraryModal';

export interface WorkoutPlanEditorDraft {
  name: string;
  notes: string;
  days: WorkoutDay[];
}

interface WorkoutPlanEditorModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  heading?: string;
  subheading?: string;
  initialDraft: WorkoutPlanEditorDraft | null;
  customExercises: ExerciseLibraryItem[];
  onAddCustomExercise: (
    input: Omit<ExerciseLibraryItem, 'id' | 'isCustom' | 'userId'>
  ) => Promise<ExerciseLibraryItem>;
  onDeleteCustomExercise: (exerciseId: string) => Promise<void>;
  onClose: () => void;
  onSave: (plan: Pick<WorkoutPlan, 'name' | 'notes' | 'days'>) => Promise<void>;
}

export const WorkoutPlanEditorModal: React.FC<WorkoutPlanEditorModalProps> = ({
  open,
  mode,
  heading,
  subheading,
  initialDraft,
  customExercises,
  onAddCustomExercise,
  onDeleteCustomExercise,
  onClose,
  onSave,
}) => {
  const [planName, setPlanName] = useState('Mój plan treningowy');
  const [planNotes, setPlanNotes] = useState('');
  const [days, setDays] = useState<WorkoutDay[]>([createEmptyDay(0)]);
  const [activeDayIdx, setActiveDayIdx] = useState(0);
  const [backupDrafts, setBackupDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [libraryOpen, setLibraryOpen] = useState(false);

  useEffect(() => {
    if (!open || !initialDraft) return;
    setPlanName(initialDraft.name || 'Mój plan treningowy');
    setPlanNotes(initialDraft.notes || '');
    const clonedDays: WorkoutDay[] =
      initialDraft.days && initialDraft.days.length > 0
        ? initialDraft.days.map((d, dIdx) => ({
            id: d.id || makeSafeId(`ed_day_${dIdx}`),
            name: d.name || `Dzień ${dIdx + 1}`,
            focus: d.focus || 'Trening siłowy',
            exercises: (d.exercises || []).map((ex, eIdx) => ({
              ...ex,
              id: ex.id || makeSafeId(`ed_ex_${dIdx}_${eIdx}`),
              muscleGroup: classifyExercise(ex.name, ex.muscleGroup).primary,
              backupExercises: ex.backupExercises ? ex.backupExercises.map((b) => ({ ...b })) : [],
            })),
          }))
        : [createEmptyDay(0)];
    setDays(clonedDays);
    setActiveDayIdx(0);
    setBackupDrafts({});
    setErrorMsg(null);
    setSaving(false);
  }, [open, initialDraft]);

  if (!open || typeof document === 'undefined') return null;

  const safeIdx = Math.max(0, Math.min(days.length - 1, activeDayIdx));
  const activeDay = days[safeIdx] || days[0];

  const updateDayAt = (idx: number, updater: (day: WorkoutDay) => WorkoutDay) => {
    setDays((prev) => prev.map((d, i) => (i === idx ? updater(d) : d)));
  };

  const handleAddDay = () => {
    if (days.length >= MAX_WORKOUT_DAYS) return;
    const nextIdx = days.length;
    const newDay: WorkoutDay = {
      id: makeSafeId('ed_day'),
      name: `Dzień ${nextIdx + 1}`,
      focus: 'Trening siłowy',
      exercises: [createEmptyExercise('Nowe ćwiczenie')],
    };
    setDays((prev) => [...prev, newDay]);
    setActiveDayIdx(nextIdx);
    setErrorMsg(null);
  };

  const handleRemoveDay = (idx: number) => {
    if (days.length <= 1) return;
    const nextDays = days.filter((_, i) => i !== idx);
    setDays(nextDays);
    setActiveDayIdx(Math.max(0, Math.min(nextDays.length - 1, idx === safeIdx ? idx - 1 : safeIdx)));
  };

  const handleAddManualExercise = () => {
    if (!activeDay || activeDay.exercises.length >= 25) return;
    updateDayAt(safeIdx, (d) => ({
      ...d,
      exercises: [...d.exercises, createEmptyExercise('Nowe ćwiczenie')],
    }));
  };

  const handleSelectExerciseFromLibrary = (item: ExerciseLibraryItem) => {
    if (!activeDay || activeDay.exercises.length >= 25) return;
    const newEx = createWorkoutExerciseFromLibrary(item);
    updateDayAt(safeIdx, (d) => ({
      ...d,
      exercises: [...d.exercises, newEx],
    }));
    setLibraryOpen(false);
  };

  const handleUpdateExerciseField = (
    exId: string,
    field: keyof Pick<
      WorkoutExercise,
      'name' | 'muscleGroup' | 'cue' | 'sets' | 'reps' | 'weightKg' | 'restSec'
    >,
    rawValue: string
  ) => {
    updateDayAt(safeIdx, (d) => ({
      ...d,
      exercises: d.exercises.map((ex) => {
        if (ex.id !== exId) return ex;
        if (field === 'name') {
          const name = rawValue.slice(0, 100);
          return {
            ...ex,
            name,
            muscleGroup: inferMuscleGroupFromName(name),
          };
        }
        if (field === 'muscleGroup') {
          return { ...ex, muscleGroup: rawValue as MuscleGroup };
        }
        if (field === 'cue') {
          return { ...ex, cue: rawValue.slice(0, 220) };
        }
        if (field === 'reps') {
          return { ...ex, reps: rawValue.slice(0, 30) };
        }
        const parsed = parseFloat(rawValue.replace(',', '.'));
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
    }));
  };

  const handleMoveExercise = (eIdx: number, direction: -1 | 1) => {
    updateDayAt(safeIdx, (d) => {
      const target = eIdx + direction;
      if (target < 0 || target >= d.exercises.length) return d;
      const next = [...d.exercises];
      const [moved] = next.splice(eIdx, 1);
      next.splice(target, 0, moved);
      return { ...d, exercises: next };
    });
  };

  const handleRemoveExercise = (exId: string) => {
    updateDayAt(safeIdx, (d) => ({
      ...d,
      exercises: d.exercises.filter((ex) => ex.id !== exId),
    }));
  };

  const handleAddBackup = (exId: string) => {
    const raw = (backupDrafts[exId] || '').trim();
    if (!raw) return;
    updateDayAt(safeIdx, (d) => ({
      ...d,
      exercises: d.exercises.map((ex) =>
        ex.id === exId
          ? addBackupExerciseToExercise(ex, {
              name: raw,
              muscleGroup: inferMuscleGroupFromName(raw),
            })
          : ex
      ),
    }));
    setBackupDrafts((prev) => ({ ...prev, [exId]: '' }));
  };

  const handleRemoveBackup = (exId: string, backupId: string) => {
    updateDayAt(safeIdx, (d) => ({
      ...d,
      exercises: d.exercises.map((ex) =>
        ex.id === exId ? removeBackupExerciseFromExercise(ex, backupId) : ex
      ),
    }));
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    const cleanName = planName.trim().slice(0, 100);
    if (!cleanName) {
      setErrorMsg('Podaj nazwę planu treningowego przed zapisem.');
      return;
    }

    const cleanedDays: WorkoutDay[] = days
      .map((d, idx) => ({
        id: d.id || makeSafeId(`day_${idx}`),
        name: d.name.trim().slice(0, 80) || `Dzień ${idx + 1}`,
        focus: d.focus.trim().slice(0, 120) || 'Trening siłowy',
        exercises: d.exercises
          .map((ex, eIdx) => {
            const cleanExName = ex.name.trim().slice(0, 100);
            const cleanBackups = (ex.backupExercises || [])
              .filter((b) => b.name.trim().length > 0)
              .slice(0, MAX_BACKUP_EXERCISES);
            return {
              id: ex.id || makeSafeId(`ex_${idx}_${eIdx}`),
              name: cleanExName,
              muscleGroup: ex.muscleGroup || inferMuscleGroupFromName(cleanExName),
              ...(ex.cue && ex.cue.trim() ? { cue: ex.cue.trim().slice(0, 220) } : {}),
              sets: Math.max(1, Math.min(20, Math.round(Number(ex.sets) || 3))),
              reps: ex.reps.trim().slice(0, 30) || '8-12',
              weightKg: Math.max(0, Math.min(500, Math.round((Number(ex.weightKg) || 0) * 2) / 2)),
              restSec: Math.max(15, Math.min(600, Math.round(Number(ex.restSec) || 90))),
              ...(cleanBackups.length > 0 ? { backupExercises: cleanBackups } : {}),
            };
          })
          .filter((ex) => ex.name.length > 0),
      }))
      .filter((d) => d.exercises.length > 0);

    if (cleanedDays.length === 0) {
      setErrorMsg('Dodaj przynajmniej jedno ćwiczenie z nazwą przed zapisaniem planu.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        name: cleanName,
        notes: planNotes.trim().slice(0, 600),
        days: cleanedDays,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Nie udało się zapisać planu treningowego. Spróbuj ponownie.'
      );
    } finally {
      setSaving(false);
    }
  };

  const totalExercisesCount = days.reduce((acc, d) => acc + d.exercises.length, 0);

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-editor-modal-title"
        className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/82 backdrop-blur-md p-0 sm:p-4"
      >
        <div className="glass-card w-full sm:max-w-3xl h-[94dvh] sm:h-auto sm:max-h-[92dvh] rounded-t-3xl sm:rounded-3xl border-white/[0.12] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h2
                id="plan-editor-modal-title"
                className="text-base sm:text-lg font-bold text-white truncate"
              >
                {heading || (mode === 'edit' ? 'Edytuj plan treningowy' : 'Kreator planu treningowego')}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {subheading ||
                  'Dostosuj nazwę, dni, ćwiczenia, serie, powtórzenia, partie mięśniowe i zamienniki przed zapisaniem.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!saving) onClose();
              }}
              disabled={saving}
              aria-label="Zamknij edytor planu"
              className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors shrink-0 disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
            {/* Plan Meta */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="editor-plan-name" className="block text-xs font-medium text-zinc-300">
                  Nazwa planu
                </label>
                <input
                  id="editor-plan-name"
                  type="text"
                  maxLength={100}
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  placeholder="np. Mój plan FBW 3 dni"
                  className="w-full min-h-[44px] rounded-2xl bg-[#0B0B0E] border border-white/[0.10] px-3.5 text-sm font-semibold text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="editor-plan-notes" className="block text-xs font-medium text-zinc-300">
                  Notatki do planu (opcjonalnie)
                </label>
                <input
                  id="editor-plan-notes"
                  type="text"
                  maxLength={600}
                  value={planNotes}
                  onChange={(e) => setPlanNotes(e.target.value)}
                  placeholder="np. Progresja podwójna, RIR 1–2"
                  className="w-full min-h-[44px] rounded-2xl bg-[#0B0B0E] border border-white/[0.10] px-3.5 text-sm text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>
            </div>

            {/* Day Tabs Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-zinc-300">
                  Dni treningowe ({days.length} / {MAX_WORKOUT_DAYS}) ·{' '}
                  <span className="font-mono tabular-nums text-zinc-400">
                    {totalExercisesCount} ćw. łącznie
                  </span>
                </p>
                {days.length < MAX_WORKOUT_DAYS && (
                  <button
                    type="button"
                    onClick={handleAddDay}
                    className="min-h-[34px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Dodaj dzień</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {days.map((d, idx) => {
                  const isSelected = idx === safeIdx;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setActiveDayIdx(idx)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-white/[0.12] border-white/[0.24] text-white'
                          : 'bg-[#0B0B0E] border-white/[0.07] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {d.name.trim() || `Dzień ${idx + 1}`}{' '}
                      <span className="font-mono text-[11px] opacity-70">({d.exercises.length})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Day Editor */}
            {activeDay && (
              <div className="rounded-2xl bg-[#0B0B0E]/80 border border-white/[0.08] p-3.5 sm:p-4 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1 min-w-0">
                    <div className="space-y-1">
                      <label htmlFor="editor-day-name" className="block text-[11px] text-zinc-400">
                        Nazwa dnia / wariantu
                      </label>
                      <input
                        id="editor-day-name"
                        type="text"
                        maxLength={80}
                        value={activeDay.name}
                        onChange={(e) =>
                          updateDayAt(safeIdx, (d) => ({ ...d, name: e.target.value }))
                        }
                        className="w-full min-h-[40px] rounded-xl bg-[#141418] border border-white/[0.10] px-3 text-sm font-semibold text-white focus:outline-none focus:border-white/30"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="editor-day-focus" className="block text-[11px] text-zinc-400">
                        Priorytet / cel dnia
                      </label>
                      <input
                        id="editor-day-focus"
                        type="text"
                        maxLength={120}
                        value={activeDay.focus}
                        onChange={(e) =>
                          updateDayAt(safeIdx, (d) => ({ ...d, focus: e.target.value }))
                        }
                        className="w-full min-h-[40px] rounded-xl bg-[#141418] border border-white/[0.10] px-3 text-xs sm:text-sm text-zinc-200 focus:outline-none focus:border-white/30"
                      />
                    </div>
                  </div>

                  {days.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveDay(safeIdx)}
                      aria-label={`Usuń dzień ${activeDay.name}`}
                      title="Usuń ten dzień"
                      className="mt-5 min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.08] text-zinc-400 hover:text-red-400 flex items-center justify-center transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Exercises in active day */}
                <div className="space-y-3">
                  {activeDay.exercises.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/[0.12] p-5 text-center space-y-2">
                      <p className="text-xs text-zinc-400">Ten dzień nie ma jeszcze żadnych ćwiczeń.</p>
                    </div>
                  ) : (
                    activeDay.exercises.map((ex, eIdx) => {
                      const classified = classifyExercise(ex.name, ex.muscleGroup);
                      const backups = ex.backupExercises || [];
                      return (
                        <div
                          key={ex.id}
                          className="rounded-2xl bg-[#141418] border border-white/[0.08] p-3 space-y-2.5"
                        >
                          {/* Top Row: Index + Name + Reorder + Delete */}
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-zinc-500 w-5 shrink-0">
                              {eIdx + 1}.
                            </span>
                            <input
                              type="text"
                              maxLength={100}
                              value={ex.name}
                              onChange={(e) =>
                                handleUpdateExerciseField(ex.id, 'name', e.target.value)
                              }
                              aria-label={`Nazwa ćwiczenia ${eIdx + 1}`}
                              placeholder="Nazwa ćwiczenia"
                              className="flex-1 min-w-0 min-h-[38px] rounded-xl bg-[#0B0B0E] border border-white/[0.09] px-3 text-sm font-medium text-white focus:outline-none focus:border-white/30"
                            />
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={eIdx === 0}
                                onClick={() => handleMoveExercise(eIdx, -1)}
                                aria-label={`Przesuń ćwiczenie ${ex.name} wyżej`}
                                className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors disabled:opacity-30"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={eIdx === activeDay.exercises.length - 1}
                                onClick={() => handleMoveExercise(eIdx, 1)}
                                aria-label={`Przesuń ćwiczenie ${ex.name} niżej`}
                                className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors disabled:opacity-30"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveExercise(ex.id)}
                                aria-label={`Usuń ćwiczenie ${ex.name}`}
                                className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* 1-tap Muscle Group Dropdown */}
                          <div className="pl-7 flex flex-wrap items-center gap-2">
                            <label htmlFor={`ed-mg-${ex.id}`} className="text-[11px] text-zinc-400">
                              Partia:
                            </label>
                            <select
                              id={`ed-mg-${ex.id}`}
                              aria-label={`Partia mięśniowa dla ${ex.name}`}
                              value={classified.primary}
                              onChange={(e) =>
                                handleUpdateExerciseField(ex.id, 'muscleGroup', e.target.value)
                              }
                              className="min-h-[34px] rounded-xl bg-[#0B0B0E] border border-white/[0.10] px-2.5 text-xs text-zinc-200 focus:outline-none focus:border-white/30"
                            >
                              {MUSCLE_GROUP_ORDER.map((g) => (
                                <option key={g} value={g}>
                                  {MUSCLE_GROUP_EMOJIS[g]} {MUSCLE_GROUP_LABELS[g]}
                                </option>
                              ))}
                            </select>
                            {classified.subTag && (
                              <span className="text-[11px] text-zinc-400">· {classified.subTag}</span>
                            )}
                          </div>

                          {/* Sets / Reps / Weight / Rest */}
                          <div className="grid grid-cols-4 gap-2 pl-7">
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-0.5">Serie</label>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={ex.sets}
                                onChange={(e) =>
                                  handleUpdateExerciseField(ex.id, 'sets', e.target.value)
                                }
                                aria-label={`Serie dla ${ex.name}`}
                                className="w-full min-h-[36px] rounded-xl bg-[#0B0B0E] border border-white/[0.09] px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-white/30"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-0.5">Powt.</label>
                              <input
                                type="text"
                                maxLength={30}
                                value={ex.reps}
                                onChange={(e) =>
                                  handleUpdateExerciseField(ex.id, 'reps', e.target.value)
                                }
                                aria-label={`Powtórzenia dla ${ex.name}`}
                                className="w-full min-h-[36px] rounded-xl bg-[#0B0B0E] border border-white/[0.09] px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-white/30"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-0.5">Ciężar (kg)</label>
                              <input
                                type="number"
                                min={0}
                                max={500}
                                step={0.5}
                                value={ex.weightKg}
                                onChange={(e) =>
                                  handleUpdateExerciseField(ex.id, 'weightKg', e.target.value)
                                }
                                aria-label={`Ciężar kg dla ${ex.name}`}
                                className="w-full min-h-[36px] rounded-xl bg-[#0B0B0E] border border-white/[0.09] px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-white/30"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-0.5">Przerwa (s)</label>
                              <input
                                type="number"
                                min={15}
                                max={600}
                                step={15}
                                value={ex.restSec}
                                onChange={(e) =>
                                  handleUpdateExerciseField(ex.id, 'restSec', e.target.value)
                                }
                                aria-label={`Przerwa s dla ${ex.name}`}
                                className="w-full min-h-[36px] rounded-xl bg-[#0B0B0E] border border-white/[0.09] px-2.5 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-white/30"
                              />
                            </div>
                          </div>

                          {/* Technical Cue */}
                          <div className="pl-7">
                            <input
                              type="text"
                              maxLength={220}
                              value={ex.cue || ''}
                              onChange={(e) =>
                                handleUpdateExerciseField(ex.id, 'cue', e.target.value)
                              }
                              placeholder="Wskazówka techniczna (opcjonalnie)"
                              aria-label={`Wskazówka techniczna dla ${ex.name}`}
                              className="w-full min-h-[34px] rounded-xl bg-[#0B0B0E] border border-white/[0.07] px-2.5 text-xs text-zinc-300 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                            />
                          </div>

                          {/* Backup Exercises */}
                          <div className="pl-7 pt-1 border-t border-white/[0.05] space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-zinc-500">
                                Zamienniki ({backups.length}/{MAX_BACKUP_EXERCISES}):
                              </span>
                              {backups.map((b) => (
                                <span
                                  key={b.id}
                                  className="inline-flex items-center gap-1 text-[11px] text-zinc-300 bg-white/[0.05] border border-white/[0.08] rounded-lg px-2 py-0.5"
                                >
                                  <span>{b.name}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveBackup(ex.id, b.id)}
                                    aria-label={`Usuń zamiennik ${b.name}`}
                                    className="text-zinc-500 hover:text-red-400"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              ))}
                            </div>

                            {backups.length < MAX_BACKUP_EXERCISES && (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  maxLength={80}
                                  value={backupDrafts[ex.id] || ''}
                                  onChange={(e) =>
                                    setBackupDrafts((prev) => ({
                                      ...prev,
                                      [ex.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleAddBackup(ex.id);
                                    }
                                  }}
                                  placeholder="Dodaj zamiennik (np. Maszyna Chest Press)"
                                  className="flex-1 min-w-0 min-h-[32px] rounded-lg bg-[#0B0B0E] border border-white/[0.07] px-2.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleAddBackup(ex.id)}
                                  className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap"
                                >
                                  Dodaj
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}

                  {/* Add Exercise Row */}
                  {activeDay.exercises.length < 25 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleAddManualExercise}
                        className="min-h-[42px] px-3.5 rounded-xl border border-dashed border-white/[0.14] hover:border-white/[0.28] bg-white/[0.02] hover:bg-white/[0.05] text-xs font-semibold text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        <span>Dodaj własne ćwiczenie</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLibraryOpen(true)}
                        className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-xs font-semibold text-zinc-100 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <BookOpen className="w-4 h-4 text-zinc-300" aria-hidden="true" />
                        <span>Wybierz z bazy ćwiczeń</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl bg-red-500/12 border border-red-500/35 px-4 py-3 text-xs text-red-200"
              >
                {errorMsg}
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="px-4 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-[#0B0B0E]/95 backdrop-blur-xl flex flex-col-reverse sm:flex-row gap-2.5 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-sm font-medium text-zinc-200 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              Anuluj
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="pf-primary-btn flex-1 min-h-[46px] px-5 py-2.5 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Zapisywanie planu...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>{mode === 'edit' ? 'Zapisz zmiany' : 'Zapisz plan'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <ExerciseLibraryModal
        open={libraryOpen}
        mode="add"
        initialMuscleGroup="all"
        customExercises={customExercises}
        onClose={() => setLibraryOpen(false)}
        onSelectExercise={handleSelectExerciseFromLibrary}
        onAddCustomExercise={onAddCustomExercise}
        onDeleteCustomExercise={onDeleteCustomExercise}
      />
    </>,
    document.body
  );
};
