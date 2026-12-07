import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, BookOpen, Plus, Search, Trash2, X } from 'lucide-react';
import { BUILTIN_EXERCISE_LIBRARY } from '../data/exerciseLibrary';
import {
  MUSCLE_GROUP_COLORS,
  MUSCLE_GROUP_EMOJIS,
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUP_ORDER,
  MUSCLE_GROUP_SHORT_LABELS,
  type ExerciseLibraryItem,
  type MuscleGroup,
} from '../types/app';
import { classifyExercise, filterExercises } from '../utils/exercises';

interface ExerciseLibraryModalProps {
  open: boolean;
  mode: 'browse' | 'add' | 'replace' | 'backup';
  initialMuscleGroup?: MuscleGroup | 'all';
  replaceTargetName?: string;
  activeDayName?: string;
  customExercises: ExerciseLibraryItem[];
  onClose: () => void;
  onSelectExercise: (item: ExerciseLibraryItem) => void;
  onAddCustomExercise: (
    input: Omit<ExerciseLibraryItem, 'id' | 'isCustom' | 'userId'>
  ) => Promise<ExerciseLibraryItem>;
  onDeleteCustomExercise: (exerciseId: string) => Promise<void>;
}

export const ExerciseLibraryModal: React.FC<ExerciseLibraryModalProps> = ({
  open,
  mode,
  initialMuscleGroup = 'all',
  replaceTargetName,
  activeDayName,
  customExercises,
  onClose,
  onSelectExercise,
  onAddCustomExercise,
  onDeleteCustomExercise,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<MuscleGroup | 'all'>(initialMuscleGroup);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // New custom exercise form state
  const [newName, setNewName] = useState('');
  const [newGroup, setNewGroup] = useState<MuscleGroup>(
    initialMuscleGroup !== 'all' ? initialMuscleGroup : 'klatka'
  );
  const [newReps, setNewReps] = useState('8-12');
  const [newSets, setNewSets] = useState(3);
  const [newRestSec, setNewRestSec] = useState(90);
  const [newCue, setNewCue] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedGroup(initialMuscleGroup);
    setSearchQuery('');
    setShowCreateForm(false);
    setCreateError(null);
    if (initialMuscleGroup !== 'all') {
      setNewGroup(initialMuscleGroup);
    }
  }, [open, initialMuscleGroup, mode]);

  const allExercises = useMemo(
    () => [...customExercises, ...BUILTIN_EXERCISE_LIBRARY],
    [customExercises]
  );

  const filteredExercises = useMemo(
    () => filterExercises(allExercises, { query: searchQuery, muscleGroup: selectedGroup }),
    [allExercises, searchQuery, selectedGroup]
  );

  if (!open) return null;

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const trimmedName = newName.trim();
    if (!trimmedName) {
      setCreateError('Podaj nazwę nowego ćwiczenia.');
      return;
    }

    setCreating(true);
    try {
      const created = await onAddCustomExercise({
        name: trimmedName,
        muscleGroup: newGroup,
        cue: newCue.trim() || 'Kontroluj fazę opuszczania i utrzymuj pełny zakres ruchu.',
        defaultReps: newReps.trim() || '8-12',
        defaultSets: Math.max(1, Math.min(20, Number(newSets) || 3)),
        defaultRestSec: Math.max(15, Math.min(600, Number(newRestSec) || 90)),
      });
      setNewName('');
      setNewCue('');
      setNewReps('8-12');
      setNewSets(3);
      setNewRestSec(90);
      setShowCreateForm(false);
      setSelectedGroup(created.muscleGroup);
      setSearchQuery('');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Nie udało się zapisać ćwiczenia.');
    } finally {
      setCreating(false);
    }
  };

  const modalTitle =
    mode === 'replace'
      ? `Zamień ćwiczenie z bazy`
      : mode === 'backup'
        ? `Wybierz ćwiczenie zapasowe`
        : mode === 'add'
          ? `Dodaj ćwiczenie do: ${activeDayName || 'planu'}`
          : 'Baza ćwiczeń PULSEFORGE';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-library-title"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/82 backdrop-blur-md p-0 sm:p-4"
    >
      <div className="glass-card w-full sm:max-w-2xl h-[90dvh] sm:h-auto sm:max-h-[86dvh] rounded-t-3xl sm:rounded-3xl border-white/[0.12] flex flex-col overflow-hidden pb-safe">
        {/* Sticky Header */}
        <div className="p-4 sm:p-5 border-b border-white/[0.08] space-y-3.5 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {mode === 'replace' || mode === 'backup' ? (
                  <ArrowLeftRight className="w-4 h-4 text-[#22D3EE] shrink-0" aria-hidden="true" />
                ) : (
                  <BookOpen className="w-4 h-4 text-[#FF5E3A] shrink-0" aria-hidden="true" />
                )}
                <h2 id="exercise-library-title" className="text-base sm:text-lg font-bold text-white truncate">
                  {modalTitle}
                </h2>
              </div>
              {mode === 'replace' && replaceTargetName ? (
                <p className="text-xs text-zinc-400 mt-1 truncate">
                  Podmiana 1 kliknięciem za: <span className="text-zinc-200 font-medium">{replaceTargetName}</span>
                </p>
              ) : mode === 'backup' && replaceTargetName ? (
                <p className="text-xs text-zinc-400 mt-1 truncate">
                  Ćwiczenie zapasowe dla: <span className="text-[#84CC16] font-medium">{replaceTargetName}</span>
                </p>
              ) : (
                <p className="text-xs text-zinc-400 mt-1">
                  {allExercises.length} ćwiczeń · filtruj po partii lub dodaj własne do bazy.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij bazę ćwiczeń"
              className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Search & Add Custom CTA */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="exercise-library-search" className="sr-only">
                Szukaj ćwiczenia w bazie
              </label>
              <input
                id="exercise-library-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Szukaj po nazwie lub wskazówce..."
                className="w-full min-h-[44px] rounded-2xl bg-black/45 border border-white/[0.10] pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#22D3EE]/70"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setShowCreateForm((prev) => !prev);
                setCreateError(null);
              }}
              className={`min-h-[44px] px-4 py-2 rounded-2xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                showCreateForm
                  ? 'bg-white/[0.12] border-white/[0.20] text-white'
                  : 'bg-[#22D3EE]/12 hover:bg-[#22D3EE]/20 border-[#22D3EE]/35 text-[#67E8F9]'
              }`}
            >
              <Plus className="w-4 h-4 text-[#84CC16] shrink-0" aria-hidden="true" />
              <span>Dodaj własne ćwiczenie do bazy</span>
            </button>
          </div>

          {/* Muscle Group Filter Row */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Filtruj partię mięśniową">
            <button
              type="button"
              role="tab"
              aria-selected={selectedGroup === 'all'}
              onClick={() => setSelectedGroup('all')}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                selectedGroup === 'all'
                  ? 'bg-white text-[#09090B] font-semibold'
                  : 'bg-black/40 border border-white/[0.08] text-zinc-400 hover:text-white'
              }`}
            >
              Wszystkie ({allExercises.length})
            </button>
            {MUSCLE_GROUP_ORDER.map((group) => {
              const active = selectedGroup === group;
              const accent = MUSCLE_GROUP_COLORS[group];
              return (
                <button
                  key={group}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedGroup(group)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-all ${
                    active
                      ? 'text-white font-semibold'
                      : 'bg-black/40 border-white/[0.08] text-zinc-400 hover:text-white'
                  }`}
                  style={
                    active
                      ? {
                          backgroundColor: `${accent}24`,
                          borderColor: `${accent}88`,
                          color: '#FFFFFF',
                        }
                      : undefined
                  }
                >
                  {MUSCLE_GROUP_EMOJIS[group]} {MUSCLE_GROUP_SHORT_LABELS[group]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Inline Create Custom Exercise Form */}
          {showCreateForm && (
            <form
              onSubmit={handleCreateSubmit}
              className="rounded-2xl bg-black/50 border border-[#22D3EE]/30 p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">Nowe ćwiczenie w Twojej bazie</h3>
                <span className="text-[11px] text-[#84CC16]">Zapisywane na koncie</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="custom-ex-name" className="block text-xs text-zinc-300">
                    Nazwa ćwiczenia (PL)
                  </label>
                  <input
                    id="custom-ex-name"
                    type="text"
                    required
                    maxLength={100}
                    value={newName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewName(val);
                      const inferred = classifyExercise(val);
                      if (inferred.matchedRule) {
                        setNewGroup(inferred.primary);
                      }
                    }}
                    placeholder="np. Wyciskanie hantli chwytem neutralnym"
                    className="w-full min-h-[42px] rounded-xl bg-[#0B0B0E] border border-white/[0.10] px-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="custom-ex-group" className="block text-xs text-zinc-300">
                    Główna partia mięśniowa
                  </label>
                  <select
                    id="custom-ex-group"
                    value={newGroup}
                    onChange={(e) => setNewGroup(e.target.value as MuscleGroup)}
                    className="w-full min-h-[42px] rounded-xl bg-[#0B0B0E] border border-white/[0.10] px-3 text-sm text-white focus:outline-none focus:border-white/30"
                  >
                    {MUSCLE_GROUP_ORDER.map((group) => (
                      <option key={group} value={group}>
                        {MUSCLE_GROUP_EMOJIS[group]} {MUSCLE_GROUP_LABELS[group]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="custom-ex-sets" className="block text-[11px] text-zinc-400">
                    Domyślne serie
                  </label>
                  <input
                    id="custom-ex-sets"
                    type="number"
                    min={1}
                    max={20}
                    value={newSets}
                    onChange={(e) => setNewSets(Number(e.target.value) || 3)}
                    className="w-full min-h-[40px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#22D3EE]/70"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="custom-ex-reps" className="block text-[11px] text-zinc-400">
                    Zakres powt.
                  </label>
                  <input
                    id="custom-ex-reps"
                    type="text"
                    maxLength={30}
                    value={newReps}
                    onChange={(e) => setNewReps(e.target.value)}
                    placeholder="8-12"
                    className="w-full min-h-[40px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#22D3EE]/70"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="custom-ex-rest" className="block text-[11px] text-zinc-400">
                    Przerwa (s)
                  </label>
                  <input
                    id="custom-ex-rest"
                    type="number"
                    min={15}
                    max={600}
                    step={15}
                    value={newRestSec}
                    onChange={(e) => setNewRestSec(Number(e.target.value) || 90)}
                    className="w-full min-h-[40px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-[#22D3EE]/70"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="custom-ex-cue" className="block text-xs text-zinc-300">
                  Krótki opis techniki / wskazówka
                </label>
                <input
                  id="custom-ex-cue"
                  type="text"
                  maxLength={300}
                  value={newCue}
                  onChange={(e) => setNewCue(e.target.value)}
                  placeholder="np. Łokcie blisko tułowia, 2 sekundy kontrolowanego zejścia..."
                  className="w-full min-h-[42px] rounded-xl bg-black/50 border border-white/[0.12] px-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#22D3EE]/70"
                />
              </div>

              {createError && (
                <div role="alert" className="rounded-xl bg-[#FF5E3A]/10 border border-[#FF5E3A]/30 px-3 py-2 text-xs text-[#FF8C73]">
                  {createError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.06] text-xs font-medium text-zinc-300 hover:text-white"
                >
                  Anuluj
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="pf-primary-btn min-h-[40px] px-4 rounded-xl text-xs font-semibold disabled:opacity-50"
                >
                  {creating ? 'Zapisywanie...' : 'Zapisz w bazie'}
                </button>
              </div>
            </form>
          )}

          {/* Exercise List */}
          {filteredExercises.length === 0 ? (
            <div className="rounded-2xl bg-black/35 border border-white/[0.07] p-6 text-center space-y-2">
              <p className="text-sm font-medium text-white">Brak ćwiczeń pasujących do filtru</p>
              <p className="text-xs text-zinc-400">
                Zmień frazę wyszukiwania, wybierz inną partię lub dodaj własne ćwiczenie do bazy.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredExercises.map((item) => {
                const color = MUSCLE_GROUP_COLORS[item.muscleGroup];
                const classified = classifyExercise(item.name, item.muscleGroup);
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-[#141418] border border-white/[0.08] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-white/[0.14] transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="text-sm font-semibold text-white">{item.name}</h3>
                        <span
                          className="text-[11px] font-medium"
                          style={{ color }}
                        >
                          · {MUSCLE_GROUP_EMOJIS[item.muscleGroup]} {MUSCLE_GROUP_SHORT_LABELS[item.muscleGroup]}
                          {classified.subTag ? ` (${classified.subTag})` : ''}
                        </span>
                        {item.isCustom && (
                          <span className="text-[11px] font-medium text-emerald-400">· Własne</span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 leading-relaxed">{item.cue}</p>
                      <p className="font-mono tabular-nums text-[11px] text-zinc-500">
                        Domyślnie: {item.defaultSets} × {item.defaultReps} · przerwa {item.defaultRestSec}s
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.isCustom && (
                        <button
                          type="button"
                          onClick={() => void onDeleteCustomExercise(item.id)}
                          aria-label={`Usuń własne ćwiczenie ${item.name} z bazy`}
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.04] hover:bg-[#FF5E3A]/15 text-zinc-500 hover:text-[#FF5E3A] flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectExercise(item)}
                        aria-label={
                          mode === 'replace'
                            ? `Zamień na ${item.name}`
                            : mode === 'backup'
                              ? `Dodaj ${item.name} jako ćwiczenie zapasowe`
                              : `Dodaj ${item.name} do dnia`
                        }
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap flex-1 sm:flex-initial justify-center ${
                          mode === 'replace' || mode === 'backup'
                            ? 'pf-primary-btn'
                            : 'bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-white'
                        }`}
                      >
                        {mode === 'replace' ? (
                          <>
                            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Zamień</span>
                          </>
                        ) : mode === 'backup' ? (
                          <>
                            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Dodaj zapasowe</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5 text-[#FF5E3A] shrink-0" aria-hidden="true" />
                            <span>Dodaj do dnia</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
