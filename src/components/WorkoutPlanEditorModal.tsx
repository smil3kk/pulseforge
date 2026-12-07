import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Minus,
  Plus,
  Repeat2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { suggestExerciseAlternativesApi } from '../services/aiApi';
import {
  MUSCLE_GROUP_COLORS,
  MUSCLE_GROUP_EMOJIS,
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUP_ORDER,
  MUSCLE_GROUP_SHORT_LABELS,
  type ExerciseAlternativeOption,
  type ExerciseLibraryItem,
  type MuscleGroup,
  type WorkoutDay,
  type WorkoutExercise,
  type WorkoutPlan,
} from '../types/app';
import {
  classifyExercise,
  createWorkoutExerciseFromLibrary,
  inferExerciseEquipment,
  inferMuscleGroupFromName,
} from '../utils/exercises';
import { normalizeExerciseKey } from '../utils/exerciseStats';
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

/**
 * Smart thumb-friendly stepper for target reps:
 * - Numeric range "8-10" steps by +/- 2 (e.g. 6-8 -> 8-10 -> 10-12)
 * - Single integer "10" steps by +/- 1 (e.g. 9 -> 10 -> 11)
 * - Time/distance formats like "45-60s" or "12/noga" step their leading number(s) cleanly
 */
function stepTargetRepsValue(rawReps: string, delta: -1 | 1): string {
  const trimmed = String(rawReps || '').trim();
  const rangeMatch = trimmed.match(/^(\d+)\s*[-–]\s*(\d+)(.*)$/);
  if (rangeMatch) {
    const low = parseInt(rangeMatch[1], 10);
    const high = parseInt(rangeMatch[2], 10);
    const suffix = rangeMatch[3] || '';
    const isSeconds = /s\b/i.test(suffix);
    const step = isSeconds ? 5 : 2;
    const nextLow = Math.max(1, Math.min(200, low + delta * step));
    const span = Math.max(1, high - low);
    const nextHigh = Math.max(nextLow + 1, Math.min(300, nextLow + span));
    return `${nextLow}-${nextHigh}${suffix}`;
  }

  const singleMatch = trimmed.match(/^(\d+)(.*)$/);
  if (singleMatch) {
    const val = parseInt(singleMatch[1], 10);
    const suffix = singleMatch[2] || '';
    const step = /s\b/i.test(suffix) ? 5 : 1;
    const next = Math.max(1, Math.min(300, val + delta * step));
    return `${next}${suffix}`;
  }

  return delta > 0 ? '10-12' : '6-8';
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
  const [showPlanNotes, setShowPlanNotes] = useState(false);
  const [days, setDays] = useState<WorkoutDay[]>([createEmptyDay(0)]);
  const [activeDayIdx, setActiveDayIdx] = useState(0);
  const [expandedDetailsIds, setExpandedDetailsIds] = useState<Record<string, boolean>>({});
  const [openSubsExId, setOpenSubsExId] = useState<string | null>(null);
  const [backupDrafts, setBackupDrafts] = useState<Record<string, string>>({});
  const [aiSubsByExId, setAiSubsByExId] = useState<Record<string, ExerciseAlternativeOption[]>>({});
  const [aiSubsLoadingId, setAiSubsLoadingId] = useState<string | null>(null);
  const [aiSubsErrorByExId, setAiSubsErrorByExId] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Unified Exercise Picker state (for adding to day OR picking same-muscle backups)
  const [pickerState, setPickerState] = useState<{
    open: boolean;
    mode: 'add' | 'backup';
    targetExId?: string;
    targetExName?: string;
    initialGroup: MuscleGroup | 'all';
  }>({
    open: false,
    mode: 'add',
    initialGroup: 'all',
  });

  useEffect(() => {
    if (!open || !initialDraft) return;
    setPlanName(initialDraft.name || 'Mój plan treningowy');
    setPlanNotes(initialDraft.notes || '');
    setShowPlanNotes(Boolean(initialDraft.notes && initialDraft.notes.trim().length > 0));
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
    setExpandedDetailsIds({});
    setOpenSubsExId(null);
    setBackupDrafts({});
    setAiSubsByExId({});
    setAiSubsLoadingId(null);
    setAiSubsErrorByExId({});
    setPickerState({ open: false, mode: 'add', initialGroup: 'all' });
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
      exercises: [],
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

  const handleOpenAddFromPicker = () => {
    setPickerState({
      open: true,
      mode: 'add',
      initialGroup: 'all',
    });
  };

  const handleOpenBackupPicker = (ex: WorkoutExercise) => {
    const group = classifyExercise(ex.name, ex.muscleGroup).primary;
    setPickerState({
      open: true,
      mode: 'backup',
      targetExId: ex.id,
      targetExName: ex.name,
      initialGroup: group,
    });
  };

  const handleSelectExerciseFromPicker = (item: ExerciseLibraryItem) => {
    if (!activeDay) return;

    if (pickerState.mode === 'backup' && pickerState.targetExId) {
      const targetId = pickerState.targetExId;
      updateDayAt(safeIdx, (d) => ({
        ...d,
        exercises: d.exercises.map((ex) =>
          ex.id === targetId
            ? addBackupExerciseToExercise(ex, {
                name: item.name,
                muscleGroup: item.muscleGroup,
                cue: item.cue,
              })
            : ex
        ),
      }));
      // Keep picker open if user can pick more backups (up to 3), auto-close when full
      const currentTarget = activeDay.exercises.find((e) => e.id === targetId);
      const nextCount = (currentTarget?.backupExercises?.length || 0) + 1;
      if (nextCount >= MAX_BACKUP_EXERCISES) {
        setPickerState((prev) => ({ ...prev, open: false }));
      }
      return;
    }

    if (activeDay.exercises.length >= 25) return;
    const newEx = createWorkoutExerciseFromLibrary(item);
    updateDayAt(safeIdx, (d) => ({
      ...d,
      exercises: [...d.exercises, newEx],
    }));
    setPickerState((prev) => ({ ...prev, open: false }));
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
          const inferred = classifyExercise(name);
          return {
            ...ex,
            name,
            muscleGroup: inferred.matchedRule ? inferred.primary : ex.muscleGroup || inferred.primary,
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

  const handleStepSets = (exId: string, delta: -1 | 1) => {
    updateDayAt(safeIdx, (d) => ({
      ...d,
      exercises: d.exercises.map((ex) =>
        ex.id === exId
          ? { ...ex, sets: Math.max(1, Math.min(20, (Number(ex.sets) || 3) + delta)) }
          : ex
      ),
    }));
  };

  const handleStepReps = (exId: string, delta: -1 | 1) => {
    updateDayAt(safeIdx, (d) => ({
      ...d,
      exercises: d.exercises.map((ex) =>
        ex.id === exId ? { ...ex, reps: stepTargetRepsValue(ex.reps, delta) } : ex
      ),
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
    if (openSubsExId === exId) setOpenSubsExId(null);
  };

  const handleAddBackupDirect = (
    exId: string,
    candidate: { name: string; muscleGroup?: MuscleGroup; cue?: string }
  ) => {
    const clean = candidate.name.trim();
    if (!clean) return;
    updateDayAt(safeIdx, (d) => ({
      ...d,
      exercises: d.exercises.map((ex) =>
        ex.id === exId
          ? addBackupExerciseToExercise(ex, {
              name: clean,
              muscleGroup:
                candidate.muscleGroup || ex.muscleGroup || inferMuscleGroupFromName(clean),
              cue: candidate.cue,
            })
          : ex
      ),
    }));
  };

  const handleAddManualBackup = (exId: string, fallbackGroup: MuscleGroup) => {
    const raw = (backupDrafts[exId] || '').trim();
    if (!raw) return;
    handleAddBackupDirect(exId, {
      name: raw,
      muscleGroup: fallbackGroup,
    });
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

  const handleSuggestAiBackups = async (ex: WorkoutExercise) => {
    if (aiSubsLoadingId === ex.id) return;
    const classified = classifyExercise(ex.name, ex.muscleGroup);
    const fullGroupLabel = classified.subTag
      ? `${MUSCLE_GROUP_LABELS[classified.primary]} (${classified.subTag})`
      : MUSCLE_GROUP_LABELS[classified.primary];
    const excludeNames = [
      ex.name,
      ...(ex.backupExercises || []).map((b) => b.name),
      ...activeDay.exercises.map((item) => item.name),
    ];

    setAiSubsLoadingId(ex.id);
    setAiSubsErrorByExId((prev) => {
      const next = { ...prev };
      delete next[ex.id];
      return next;
    });

    try {
      const res = await suggestExerciseAlternativesApi({
        exerciseName: ex.name,
        muscleGroupLabel: fullGroupLabel,
        currentCue: ex.cue || '',
        excludeNames,
      });
      setAiSubsByExId((prev) => ({
        ...prev,
        [ex.id]: res.alternatives || [],
      }));
    } catch (err) {
      setAiSubsErrorByExId((prev) => ({
        ...prev,
        [ex.id]:
          err instanceof Error
            ? err.message
            : 'Nie udało się pobrać podpowiedzi zamienników od AI.',
      }));
    } finally {
      setAiSubsLoadingId(null);
    }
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
      setErrorMsg('Dodaj przynajmniej jedno ćwiczenie przed zapisaniem planu.');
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

  const pickerTargetExercise =
    pickerState.mode === 'backup' && pickerState.targetExId
      ? activeDay?.exercises.find((e) => e.id === pickerState.targetExId)
      : undefined;
  const pickerExcludeNames = pickerTargetExercise
    ? [
        pickerTargetExercise.name,
        ...(pickerTargetExercise.backupExercises || []).map((b) => b.name),
      ]
    : [];

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-editor-modal-title"
        className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4"
      >
        <div className="w-full sm:max-w-2xl h-[94dvh] sm:h-auto sm:max-h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-[#09090B] border border-white/[0.10] shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden">
          {/* Minimalist Sticky Header */}
          <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0 bg-[#09090B]">
            <div className="min-w-0">
              <h2
                id="plan-editor-modal-title"
                className="text-lg font-bold tracking-tight text-white truncate"
              >
                {heading || (mode === 'edit' ? 'Edytuj plan' : 'Kreator planu')}
              </h2>
              {subheading && (
                <p className="text-xs text-zinc-400 truncate mt-0.5">{subheading}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                if (!saving) onClose();
              }}
              disabled={saving}
              aria-label="Zamknij kreator planu"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.10] text-zinc-300 hover:text-white flex items-center justify-center transition-colors shrink-0 disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
            {/* Compact Plan Name + Optional Notes Toggle */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <label htmlFor="editor-plan-name" className="sr-only">
                  Nazwa planu
                </label>
                <input
                  id="editor-plan-name"
                  type="text"
                  maxLength={100}
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  placeholder="Nazwa planu (np. FBW 3 dni)"
                  className="flex-1 min-w-0 min-h-[46px] rounded-2xl bg-[#121216] border border-white/[0.09] px-4 text-base font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
                <button
                  type="button"
                  onClick={() => setShowPlanNotes((prev) => !prev)}
                  className={`min-h-[46px] px-3 rounded-2xl border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    showPlanNotes
                      ? 'bg-white/[0.10] border-white/[0.20] text-white'
                      : 'bg-[#121216] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Notatka
                </button>
              </div>

              {showPlanNotes && (
                <input
                  id="editor-plan-notes"
                  type="text"
                  maxLength={600}
                  value={planNotes}
                  onChange={(e) => setPlanNotes(e.target.value)}
                  placeholder="Notatka do planu (np. RIR 1–2, progresja podwójna)"
                  className="w-full min-h-[40px] rounded-xl bg-[#121216] border border-white/[0.08] px-3.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
              )}
            </div>

            {/* Horizontal Day Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {days.map((d, idx) => {
                const isSelected = idx === safeIdx;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setActiveDayIdx(idx)}
                    className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-white text-[#09090B] border-white'
                        : 'bg-[#121216] border-white/[0.08] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {d.name.trim() || `Dzień ${idx + 1}`}{' '}
                    <span className="font-mono opacity-70">· {d.exercises.length}</span>
                  </button>
                );
              })}

              {days.length < MAX_WORKOUT_DAYS && (
                <button
                  type="button"
                  onClick={handleAddDay}
                  className="min-h-[38px] px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.10] border border-dashed border-white/[0.16] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Dzień</span>
                </button>
              )}
            </div>

            {/* Active Day Header & Exercises */}
            {activeDay && (
              <div className="space-y-3">
                {/* Compact Day Name + Focus + Remove Day */}
                <div className="flex items-center gap-2">
                  <input
                    id="editor-day-name"
                    type="text"
                    maxLength={80}
                    value={activeDay.name}
                    onChange={(e) =>
                      updateDayAt(safeIdx, (d) => ({ ...d, name: e.target.value }))
                    }
                    aria-label="Nazwa dnia treningowego"
                    placeholder="Nazwa dnia (np. Dzień A)"
                    className="flex-1 min-w-0 min-h-[42px] rounded-xl bg-[#121216] border border-white/[0.08] px-3 text-sm font-semibold text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                  />
                  <input
                    id="editor-day-focus"
                    type="text"
                    maxLength={120}
                    value={activeDay.focus}
                    onChange={(e) =>
                      updateDayAt(safeIdx, (d) => ({ ...d, focus: e.target.value }))
                    }
                    aria-label="Cel dnia treningowego"
                    placeholder="Priorytet (np. Push / Góra)"
                    className="hidden sm:block w-48 min-h-[42px] rounded-xl bg-[#121216] border border-white/[0.08] px-3 text-xs text-zinc-300 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                  />
                  {days.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveDay(safeIdx)}
                      aria-label={`Usuń dzień ${activeDay.name}`}
                      title="Usuń ten dzień"
                      className="min-h-[42px] min-w-[42px] rounded-xl bg-[#121216] hover:bg-red-500/15 border border-white/[0.08] text-zinc-400 hover:text-red-400 flex items-center justify-center transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Minimalist Smart-Workout Exercise Cards */}
                {activeDay.exercises.length === 0 ? (
                  <div className="rounded-2xl bg-[#121216] border border-dashed border-white/[0.12] p-7 text-center space-y-3">
                    <p className="text-sm font-semibold text-white">Ten dzień jest jeszcze pusty</p>
                    <p className="text-xs text-zinc-400">
                      Wybierz ćwiczenia z Bazy Ćwiczeń z podziałem na partie mięśniowe i sprzęt.
                    </p>
                    <button
                      type="button"
                      onClick={handleOpenAddFromPicker}
                      className="pf-primary-btn min-h-[44px] px-5 rounded-2xl text-xs font-bold inline-flex items-center gap-2"
                    >
                      <BookOpen className="w-4 h-4" aria-hidden="true" />
                      <span>Otwórz Bazę Ćwiczeń</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeDay.exercises.map((ex, eIdx) => {
                      const classified = classifyExercise(ex.name, ex.muscleGroup);
                      const equipment = inferExerciseEquipment(ex.name, ex.cue);
                      const groupColor = MUSCLE_GROUP_COLORS[classified.primary];
                      const backups = ex.backupExercises || [];
                      const isSubsOpen = openSubsExId === ex.id;
                      const isDetailsOpen = Boolean(expandedDetailsIds[ex.id]);
                      const aiSuggestions = aiSubsByExId[ex.id] || [];
                      const isLoadingAiSubs = aiSubsLoadingId === ex.id;
                      const aiSubsError = aiSubsErrorByExId[ex.id];
                      const existingBackupKeys = new Set([
                        normalizeExerciseKey(ex.name),
                        ...backups.map((b) => normalizeExerciseKey(b.name)),
                      ]);

                      return (
                        <div
                          key={ex.id}
                          className="rounded-2xl bg-[#121216] border border-white/[0.08] p-3.5 space-y-3"
                        >
                          {/* Row 1: Emoji + High-Contrast Editable Name + Reorder + Trash */}
                          <div className="flex items-start gap-2.5">
                            <div
                              className="w-10 h-10 rounded-2xl bg-[#09090B] border border-white/[0.08] flex items-center justify-center text-lg shrink-0 mt-0.5"
                              aria-hidden="true"
                            >
                              {classified.emoji}
                            </div>

                            <div className="flex-1 min-w-0 space-y-1.5">
                              <input
                                type="text"
                                maxLength={100}
                                value={ex.name}
                                onChange={(e) =>
                                  handleUpdateExerciseField(ex.id, 'name', e.target.value)
                                }
                                aria-label={`Nazwa ćwiczenia ${eIdx + 1}`}
                                placeholder="Nazwa ćwiczenia"
                                className="w-full bg-transparent text-sm sm:text-[15px] font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:bg-[#09090B] focus:px-2.5 focus:py-1 rounded-lg transition-all"
                              />

                              {/* Direct Muscle Group Editor Pill + Sub-Muscle Label + Equipment */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <label className="inline-flex items-center">
                                  <span className="sr-only">
                                    Partia mięśniowa dla {ex.name}
                                  </span>
                                  <select
                                    id={`ed-mg-${ex.id}`}
                                    aria-label={`Partia mięśniowa dla ${ex.name}`}
                                    value={classified.primary}
                                    onChange={(e) =>
                                      handleUpdateExerciseField(
                                        ex.id,
                                        'muscleGroup',
                                        e.target.value
                                      )
                                    }
                                    className="min-h-[28px] rounded-full bg-[#09090B] border border-white/[0.10] hover:border-white/25 px-2.5 py-0.5 text-[11px] font-semibold focus:outline-none focus:border-white/35 cursor-pointer transition-colors"
                                    style={{ color: groupColor }}
                                  >
                                    {MUSCLE_GROUP_ORDER.map((g) => (
                                      <option
                                        key={g}
                                        value={g}
                                        className="bg-[#121216] text-white"
                                      >
                                        {MUSCLE_GROUP_EMOJIS[g]} {MUSCLE_GROUP_SHORT_LABELS[g]}
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                {classified.subTag && (
                                  <span className="text-[11px] font-medium text-zinc-300">
                                    • {classified.subTag}
                                  </span>
                                )}

                                <span className="text-[11px] text-zinc-500">· {equipment}</span>
                              </div>
                            </div>

                            {/* Compact Reorder + Delete Actions */}
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                disabled={eIdx === 0}
                                onClick={() => handleMoveExercise(eIdx, -1)}
                                aria-label={`Przesuń ćwiczenie ${ex.name} wyżej`}
                                className="min-h-[36px] min-w-[34px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.07] flex items-center justify-center transition-colors disabled:opacity-25"
                              >
                                <ArrowUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={eIdx === activeDay.exercises.length - 1}
                                onClick={() => handleMoveExercise(eIdx, 1)}
                                aria-label={`Przesuń ćwiczenie ${ex.name} niżej`}
                                className="min-h-[36px] min-w-[34px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.07] flex items-center justify-center transition-colors disabled:opacity-25"
                              >
                                <ArrowDown className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveExercise(ex.id)}
                                aria-label={`Usuń ćwiczenie ${ex.name}`}
                                className="min-h-[36px] min-w-[34px] rounded-xl text-zinc-500 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Row 2: Fast Thumb-Friendly -/+ Steppers for Sets & Target Reps */}
                          <div className="grid grid-cols-2 gap-2">
                            {/* Sets Stepper */}
                            <div className="rounded-xl bg-[#09090B] border border-white/[0.07] p-1.5 flex items-center justify-between gap-1">
                              <button
                                type="button"
                                onClick={() => handleStepSets(ex.id, -1)}
                                disabled={ex.sets <= 1}
                                aria-label={`Zmniejsz serie dla ${ex.name}`}
                                className="w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-zinc-200 flex items-center justify-center transition-all disabled:opacity-30 shrink-0"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <div className="text-center min-w-0">
                                <span className="block text-[10px] uppercase tracking-wider text-zinc-500 leading-none">
                                  Serie
                                </span>
                                <span className="font-mono tabular-nums text-sm font-bold text-white">
                                  {ex.sets}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleStepSets(ex.id, 1)}
                                disabled={ex.sets >= 20}
                                aria-label={`Zwiększ serie dla ${ex.name}`}
                                className="w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-zinc-200 flex items-center justify-center transition-all disabled:opacity-30 shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Target Reps Stepper (with direct editable text center) */}
                            <div className="rounded-xl bg-[#09090B] border border-white/[0.07] p-1.5 flex items-center justify-between gap-1">
                              <button
                                type="button"
                                onClick={() => handleStepReps(ex.id, -1)}
                                aria-label={`Zmniejsz powtórzenia dla ${ex.name}`}
                                className="w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-zinc-200 flex items-center justify-center transition-all shrink-0"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <div className="text-center min-w-0 flex-1">
                                <span className="block text-[10px] uppercase tracking-wider text-zinc-500 leading-none">
                                  Powt.
                                </span>
                                <input
                                  type="text"
                                  maxLength={30}
                                  value={ex.reps}
                                  onChange={(e) =>
                                    handleUpdateExerciseField(ex.id, 'reps', e.target.value)
                                  }
                                  aria-label={`Powtórzenia dla ${ex.name}`}
                                  className="w-full bg-transparent text-center font-mono tabular-nums text-sm font-bold text-white focus:outline-none"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleStepReps(ex.id, 1)}
                                aria-label={`Zwiększ powtórzenia dla ${ex.name}`}
                                className="w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-zinc-200 flex items-center justify-center transition-all shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Row 3: Action Strip (+ Zastępstwa & Optional Details) */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setOpenSubsExId(isSubsOpen ? null : ex.id)}
                                aria-expanded={isSubsOpen}
                                className={`min-h-[34px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                                  isSubsOpen || backups.length > 0
                                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/20'
                                    : 'bg-white/[0.04] border-white/[0.09] text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                                }`}
                              >
                                <Repeat2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  {backups.length > 0
                                    ? `Zastępstwa (${backups.length}/${MAX_BACKUP_EXERCISES})`
                                    : '+ Zastępstwa'}
                                </span>
                                {isSubsOpen ? (
                                  <ChevronUp className="w-3.5 h-3.5 opacity-70" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                                )}
                              </button>

                              {/* Inline compact preview of assigned backups when collapsed */}
                              {!isSubsOpen &&
                                backups.slice(0, 2).map((b) => (
                                  <span
                                    key={b.id}
                                    className="text-[11px] text-zinc-400 bg-[#09090B] border border-white/[0.06] rounded-lg px-2 py-1 truncate max-w-[150px]"
                                  >
                                    {b.name}
                                  </span>
                                ))}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedDetailsIds((prev) => ({
                                  ...prev,
                                  [ex.id]: !prev[ex.id],
                                }))
                              }
                              aria-expanded={isDetailsOpen}
                              className="min-h-[32px] px-2.5 rounded-xl text-[11px] font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05] inline-flex items-center gap-1 transition-colors"
                            >
                              <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                              <span>
                                {ex.weightKg > 0 ? `${ex.weightKg} kg · ` : ''}
                                {ex.restSec}s
                              </span>
                            </button>
                          </div>

                          {/* Collapsible Optional Details (Weight, Rest, Cue) */}
                          {isDetailsOpen && (
                            <div className="rounded-xl bg-[#09090B] border border-white/[0.07] p-3 space-y-2.5">
                              <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                  <label className="block text-[11px] text-zinc-400 mb-1">
                                    Ciężar startowy (kg)
                                  </label>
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
                                    className="w-full min-h-[38px] rounded-xl bg-[#121216] border border-white/[0.09] px-3 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-white/30"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] text-zinc-400 mb-1">
                                    Przerwa (sekundy)
                                  </label>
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
                                    className="w-full min-h-[38px] rounded-xl bg-[#121216] border border-white/[0.09] px-3 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-white/30"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-[11px] text-zinc-400 mb-1">
                                  Wskazówka techniczna
                                </label>
                                <input
                                  type="text"
                                  maxLength={220}
                                  value={ex.cue || ''}
                                  onChange={(e) =>
                                    handleUpdateExerciseField(ex.id, 'cue', e.target.value)
                                  }
                                  placeholder="np. Pauza 1s na dole, łokcie pod kątem 45°"
                                  aria-label={`Wskazówka techniczna dla ${ex.name}`}
                                  className="w-full min-h-[38px] rounded-xl bg-[#121216] border border-white/[0.09] px-3 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                                />
                              </div>
                            </div>
                          )}

                          {/* Built-in Substitutions Drawer ("Zastępstwa", 1-3 backups + AI Suggestions) */}
                          {isSubsOpen && (
                            <div className="rounded-xl bg-[#09090B] border border-emerald-500/25 p-3 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white">
                                  Zastępstwa ({backups.length}/{MAX_BACKUP_EXERCISES}) ·{' '}
                                  <span className="text-zinc-400 font-normal">
                                    {classified.emoji} {classified.shortLabel}
                                  </span>
                                </span>
                                <span className="text-[11px] text-zinc-500">
                                  Zamiana 1 kliknięciem na siłowni
                                </span>
                              </div>

                              {/* Selected Backups List */}
                              {backups.length > 0 && (
                                <div className="space-y-1.5">
                                  {backups.map((b, bIdx) => (
                                    <div
                                      key={b.id}
                                      className="flex items-center justify-between gap-2 rounded-xl bg-[#141418] border border-white/[0.08] px-3 py-2"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="font-mono text-[11px] font-bold text-emerald-400 shrink-0">
                                          #{bIdx + 1}
                                        </span>
                                        <span className="text-xs font-medium text-white truncate">
                                          {b.name}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveBackup(ex.id, b.id)}
                                        aria-label={`Usuń zastępstwo ${b.name}`}
                                        className="w-7 h-7 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center shrink-0 transition-colors"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {backups.length < MAX_BACKUP_EXERCISES && (
                                <>
                                  {/* 2 Primary 1-Tap Actions: Same-Muscle Picker + AI Suggestions */}
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenBackupPicker(ex)}
                                      className="min-h-[40px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.12] text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
                                    >
                                      <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                      <span>Wybierz z Bazy ({classified.shortLabel})</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={isLoadingAiSubs}
                                      onClick={() => void handleSuggestAiBackups(ex)}
                                      className="min-h-[40px] px-3 rounded-xl bg-[#A855F7]/15 hover:bg-[#A855F7]/25 border border-[#A855F7]/35 text-xs font-semibold text-[#E9D5FF] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                                    >
                                      {isLoadingAiSubs ? (
                                        <>
                                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                          <span>Szukam zamienników...</span>
                                        </>
                                      ) : (
                                        <>
                                          <Sparkles className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                                          <span>Podpowiedz zamienniki AI</span>
                                        </>
                                      )}
                                    </button>
                                  </div>

                                  {/* AI Substitution Suggestions */}
                                  {aiSubsError && (
                                    <p className="text-[11px] text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-2.5 py-1.5">
                                      {aiSubsError}
                                    </p>
                                  )}

                                  {aiSuggestions.length > 0 && (
                                    <div className="space-y-1.5">
                                      <p className="text-[11px] font-medium text-zinc-400">
                                        Propozycje AI (kliknij, aby dodać):
                                      </p>
                                      {aiSuggestions.map((opt, oIdx) => {
                                        const alreadyAdded = existingBackupKeys.has(
                                          normalizeExerciseKey(opt.name)
                                        );
                                        return (
                                          <div
                                            key={`${opt.name}_${oIdx}`}
                                            className="rounded-xl bg-[#141418] border border-white/[0.08] px-3 py-2 flex items-center justify-between gap-2.5"
                                          >
                                            <div className="min-w-0">
                                              <p className="text-xs font-semibold text-white truncate">
                                                {opt.name}
                                              </p>
                                              <p className="text-[11px] text-zinc-400 truncate">
                                                {opt.equipment} · {opt.reason}
                                              </p>
                                            </div>
                                            <button
                                              type="button"
                                              disabled={
                                                alreadyAdded ||
                                                backups.length >= MAX_BACKUP_EXERCISES
                                              }
                                              onClick={() =>
                                                handleAddBackupDirect(ex.id, {
                                                  name: opt.name,
                                                  muscleGroup: classified.primary,
                                                  cue: opt.cue,
                                                })
                                              }
                                              className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold shrink-0 transition-colors ${
                                                alreadyAdded
                                                  ? 'bg-emerald-500/15 text-emerald-300'
                                                  : 'bg-white text-[#09090B] hover:opacity-90'
                                              }`}
                                            >
                                              {alreadyAdded ? 'Dodane' : '+ Dodaj'}
                                            </button>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {/* Quick Manual Backup Input */}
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
                                          handleAddManualBackup(ex.id, classified.primary);
                                        }
                                      }}
                                      placeholder="Lub wpisz własne zastępstwo..."
                                      aria-label={`Wpisz zastępstwo dla ${ex.name}`}
                                      className="flex-1 min-w-0 min-h-[38px] rounded-xl bg-[#121216] border border-white/[0.08] px-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                                    />
                                    <button
                                      type="button"
                                      disabled={!(backupDrafts[ex.id] || '').trim()}
                                      onClick={() =>
                                        handleAddManualBackup(ex.id, classified.primary)
                                      }
                                      className="min-h-[38px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white transition-colors disabled:opacity-40 whitespace-nowrap"
                                    >
                                      Dodaj
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add Exercise Controls */}
                {activeDay.exercises.length < 25 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleOpenAddFromPicker}
                      className="min-h-[46px] px-4 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] text-sm font-bold text-white flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
                    >
                      <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>+ Dodaj z Bazy Ćwiczeń</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleAddManualExercise}
                      className="min-h-[46px] px-4 rounded-2xl border border-dashed border-white/[0.14] hover:border-white/[0.28] bg-transparent hover:bg-white/[0.04] text-xs font-semibold text-zinc-300 flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Dodaj pusty wiersz</span>
                    </button>
                  </div>
                )}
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
          <div className="px-4 sm:px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-[#09090B] flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-sm font-medium text-zinc-300 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              Anuluj
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="pf-primary-btn flex-1 min-h-[48px] px-5 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Zapisywanie...</span>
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
        open={pickerState.open}
        mode={pickerState.mode}
        initialMuscleGroup={pickerState.initialGroup}
        replaceTargetName={pickerState.targetExName}
        activeDayName={activeDay?.name}
        excludeNames={pickerExcludeNames}
        backupCount={pickerTargetExercise?.backupExercises?.length || 0}
        maxBackups={MAX_BACKUP_EXERCISES}
        customExercises={customExercises}
        onClose={() => setPickerState((prev) => ({ ...prev, open: false }))}
        onSelectExercise={handleSelectExerciseFromPicker}
        onAddCustomExercise={onAddCustomExercise}
        onDeleteCustomExercise={onDeleteCustomExercise}
      />
    </>,
    document.body
  );
};
