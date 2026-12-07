import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, Check, Plus, Repeat2, Search, Trash2, X } from 'lucide-react';
import { BUILTIN_EXERCISE_LIBRARY } from '../data/exerciseLibrary';
import {
  EXERCISE_EQUIPMENT_OPTIONS,
  MUSCLE_GROUP_COLORS,
  MUSCLE_GROUP_EMOJIS,
  MUSCLE_GROUP_ORDER,
  MUSCLE_GROUP_SHORT_LABELS,
  type ExerciseEquipment,
  type ExerciseLibraryItem,
  type MuscleGroup,
} from '../types/app';
import { normalizeExerciseKey } from '../utils/exerciseStats';
import {
  classifyExercise,
  filterExercises,
  inferExerciseEquipment,
  type MuscleSubTag,
} from '../utils/exercises';

interface ExerciseLibraryModalProps {
  open: boolean;
  mode: 'browse' | 'add' | 'replace' | 'backup';
  initialMuscleGroup?: MuscleGroup | 'all';
  replaceTargetName?: string;
  activeDayName?: string;
  excludeNames?: string[];
  backupCount?: number;
  maxBackups?: number;
  customExercises: ExerciseLibraryItem[];
  onClose: () => void;
  onSelectExercise: (item: ExerciseLibraryItem) => void;
  onAddCustomExercise: (
    input: Omit<ExerciseLibraryItem, 'id' | 'isCustom' | 'userId'>
  ) => Promise<ExerciseLibraryItem>;
  onDeleteCustomExercise: (exerciseId: string) => Promise<void>;
}

const SHOULDER_SUB_FILTERS: Array<{ id: MuscleSubTag | 'all'; label: string }> = [
  { id: 'all', label: 'Wszystkie' },
  { id: 'Przód barku', label: 'Przód barku' },
  { id: 'Bok barku', label: 'Bok barku' },
  { id: 'Tył barku', label: 'Tył barku' },
];

export const ExerciseLibraryModal: React.FC<ExerciseLibraryModalProps> = ({
  open,
  mode,
  initialMuscleGroup = 'all',
  replaceTargetName,
  activeDayName,
  excludeNames = [],
  backupCount = 0,
  maxBackups = 3,
  customExercises,
  onClose,
  onSelectExercise,
  onAddCustomExercise,
  onDeleteCustomExercise,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<MuscleGroup | 'all'>(initialMuscleGroup);
  const [shoulderSubTag, setShoulderSubTag] = useState<MuscleSubTag | 'all'>('all');
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Custom exercise form state
  const [newName, setNewName] = useState('');
  const [newGroup, setNewGroup] = useState<MuscleGroup>(
    initialMuscleGroup !== 'all' ? initialMuscleGroup : 'klatka'
  );
  const [newEquipment, setNewEquipment] = useState<ExerciseEquipment>('Hantle');
  const [newReps, setNewReps] = useState('8-12');
  const [newSets, setNewSets] = useState(3);
  const [newCue, setNewCue] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedGroup(initialMuscleGroup);
    setShoulderSubTag('all');
    setSearchQuery('');
    setShowCreateForm(false);
    setCreateError(null);
    if (initialMuscleGroup !== 'all') {
      setNewGroup(initialMuscleGroup);
    }
  }, [open, initialMuscleGroup, mode]);

  const allExercises = useMemo(() => {
    const merged = [...customExercises, ...BUILTIN_EXERCISE_LIBRARY];
    const orderIdx = new Map<MuscleGroup, number>(
      MUSCLE_GROUP_ORDER.map((group, idx) => [group, idx])
    );
    return merged.sort((a, b) => {
      if (Boolean(a.isCustom) !== Boolean(b.isCustom)) {
        return a.isCustom ? -1 : 1;
      }
      const gA = orderIdx.get(a.muscleGroup) ?? 99;
      const gB = orderIdx.get(b.muscleGroup) ?? 99;
      if (gA !== gB) return gA - gB;
      return a.name.localeCompare(b.name, 'pl');
    });
  }, [customExercises]);

  const countsByGroup = useMemo(() => {
    const map: Record<MuscleGroup, number> = {
      klatka: 0,
      plecy: 0,
      barki: 0,
      biceps: 0,
      triceps: 0,
      kaptury: 0,
      przedramie: 0,
      brzuch: 0,
      nogi: 0,
      kardio: 0,
    };
    for (const ex of allExercises) {
      map[ex.muscleGroup] = (map[ex.muscleGroup] || 0) + 1;
    }
    return map;
  }, [allExercises]);

  const excludedKeys = useMemo(
    () => new Set(excludeNames.map((name) => normalizeExerciseKey(name))),
    [excludeNames]
  );

  const filteredExercises = useMemo(
    () =>
      filterExercises(allExercises, {
        query: searchQuery,
        muscleGroup: selectedGroup,
        subTag: selectedGroup === 'barki' ? shoulderSubTag : 'all',
      }),
    [allExercises, searchQuery, selectedGroup, shoulderSubTag]
  );

  if (!open || typeof document === 'undefined') return null;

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
        equipment: newEquipment,
        cue: newCue.trim() || 'Kontroluj fazę opuszczania i utrzymuj pełny zakres ruchu.',
        defaultReps: newReps.trim() || '8-12',
        defaultSets: Math.max(1, Math.min(20, Number(newSets) || 3)),
        defaultRestSec: 90,
      });
      setNewName('');
      setNewCue('');
      setNewReps('8-12');
      setNewSets(3);
      setShowCreateForm(false);
      setSelectedGroup(created.muscleGroup);
      setShoulderSubTag('all');
      setSearchQuery('');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Nie udało się zapisać ćwiczenia.');
    } finally {
      setCreating(false);
    }
  };

  const modalTitle =
    mode === 'replace'
      ? 'Zamień ćwiczenie'
      : mode === 'backup'
        ? 'Wybierz zastępstwo'
        : mode === 'add'
          ? 'Baza Ćwiczeń'
          : 'Baza Ćwiczeń';

  const modalSubtitle =
    mode === 'replace' && replaceTargetName
      ? `Podmiana za: ${replaceTargetName}`
      : mode === 'backup' && replaceTargetName
        ? `Dla: ${replaceTargetName} (${backupCount}/${maxBackups})`
        : mode === 'add' && activeDayName
          ? `Dodaj do: ${activeDayName}`
          : `${allExercises.length} ćwiczeń · filtruj po partii lub sprzęcie`;

  const backupsFull = mode === 'backup' && backupCount >= maxBackups;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-library-title"
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-2xl h-[92dvh] sm:h-auto sm:max-h-[88dvh] rounded-t-3xl sm:rounded-3xl bg-[#0B0B0E] border border-white/[0.10] shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden">
        {/* Sticky Minimalist Header */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-white/[0.08] space-y-3 shrink-0 bg-[#0B0B0E]">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="exercise-library-title"
                className="text-lg font-bold tracking-tight text-white truncate"
              >
                {modalTitle}
              </h2>
              <p className="text-xs text-zinc-400 truncate mt-0.5">{modalSubtitle}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm((prev) => !prev);
                  setCreateError(null);
                }}
                className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  showCreateForm
                    ? 'bg-white text-[#09090B] border-white'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.10] text-white'
                }`}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Dodaj własne ćwiczenie</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Zamknij Bazę Ćwiczeń"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.10] text-zinc-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Fast Search Input */}
          <div className="relative">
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
              placeholder="Szukaj ćwiczenia, partii lub sprzętu (np. Tył barku, Hantle)..."
              className="w-full min-h-[44px] rounded-2xl bg-[#141418] border border-white/[0.09] pl-10 pr-10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Wyczyść wyszukiwanie"
                className="w-8 h-8 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Horizontal Scrollable Emoji Filter Pills */}
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1 no-scrollbar"
            role="tablist"
            aria-label="Kategorie mięśniowe"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedGroup === 'all'}
              onClick={() => {
                setSelectedGroup('all');
                setShoulderSubTag('all');
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                selectedGroup === 'all'
                  ? 'bg-white text-[#09090B] border-white'
                  : 'bg-[#141418] border-white/[0.08] text-zinc-300 hover:text-white hover:border-white/20'
              }`}
            >
              Wszystkie · {allExercises.length}
            </button>

            {MUSCLE_GROUP_ORDER.map((group) => {
              const active = selectedGroup === group;
              const accent = MUSCLE_GROUP_COLORS[group];
              const count = countsByGroup[group] || 0;
              return (
                <button
                  key={group}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedGroup(group);
                    if (group !== 'barki') setShoulderSubTag('all');
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'text-white'
                      : 'bg-[#141418] border-white/[0.08] text-zinc-300 hover:text-white hover:border-white/20'
                  }`}
                  style={
                    active
                      ? {
                          backgroundColor: `${accent}26`,
                          borderColor: `${accent}90`,
                        }
                      : undefined
                  }
                >
                  <span aria-hidden="true">{MUSCLE_GROUP_EMOJIS[group]}</span>
                  <span>{MUSCLE_GROUP_SHORT_LABELS[group]}</span>
                  <span className="font-mono text-[10px] opacity-65">{count}</span>
                </button>
              );
            })}
          </div>

          {/* Sub-Muscle Filter Row for 🥥 Barki (Przód / Bok / Tył barku) */}
          {selectedGroup === 'barki' && (
            <div className="flex items-center gap-1.5 overflow-x-auto pt-0.5">
              {SHOULDER_SUB_FILTERS.map((sub) => {
                const active = shoulderSubTag === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setShoulderSubTag(sub.id)}
                    className={`min-h-[32px] px-3 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                      active
                        ? 'bg-[#A78BFA]/20 border-[#A78BFA]/60 text-white'
                        : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3">
          {/* Minimalist Inline Form: + Dodaj własne ćwiczenie */}
          {showCreateForm && (
            <form
              onSubmit={handleCreateSubmit}
              className="rounded-2xl bg-[#141418] border border-white/[0.14] p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">Nowe własne ćwiczenie</h3>
                <span className="text-[11px] text-emerald-400 font-medium">Zapis do bazy</span>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="custom-ex-name" className="block text-xs font-medium text-zinc-300">
                  Nazwa ćwiczenia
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
                    setNewEquipment(inferExerciseEquipment(val));
                  }}
                  placeholder="np. Wyciskanie hantli na skosie"
                  className="w-full min-h-[44px] rounded-xl bg-[#0B0B0E] border border-white/[0.10] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>

              {/* Emoji Category Picker */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-300">Kategoria mięśniowa</span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {MUSCLE_GROUP_ORDER.map((group) => {
                    const active = newGroup === group;
                    const accent = MUSCLE_GROUP_COLORS[group];
                    return (
                      <button
                        key={group}
                        type="button"
                        onClick={() => setNewGroup(group)}
                        className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                          active
                            ? 'text-white'
                            : 'bg-[#0B0B0E] border-white/[0.08] text-zinc-400 hover:text-white'
                        }`}
                        style={
                          active
                            ? {
                                backgroundColor: `${accent}26`,
                                borderColor: `${accent}88`,
                              }
                            : undefined
                        }
                      >
                        <span aria-hidden="true">{MUSCLE_GROUP_EMOJIS[group]}</span>
                        <span className="truncate">{MUSCLE_GROUP_SHORT_LABELS[group]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Equipment Pills */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-300">Sprzęt</span>
                <div className="flex flex-wrap gap-1.5">
                  {EXERCISE_EQUIPMENT_OPTIONS.map((eq) => {
                    const active = newEquipment === eq;
                    return (
                      <button
                        key={eq}
                        type="button"
                        onClick={() => setNewEquipment(eq)}
                        className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-white text-[#09090B] border-white'
                            : 'bg-[#0B0B0E] border-white/[0.08] text-zinc-300 hover:text-white'
                        }`}
                      >
                        {eq}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact Default Sets / Reps + Optional Cue */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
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
                    className="w-full min-h-[40px] rounded-xl bg-[#0B0B0E] border border-white/[0.10] px-3 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-white/30"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="custom-ex-reps" className="block text-[11px] text-zinc-400">
                    Domyślne powt.
                  </label>
                  <input
                    id="custom-ex-reps"
                    type="text"
                    maxLength={30}
                    value={newReps}
                    onChange={(e) => setNewReps(e.target.value)}
                    placeholder="8-12"
                    className="w-full min-h-[40px] rounded-xl bg-[#0B0B0E] border border-white/[0.10] px-3 font-mono tabular-nums text-xs text-white focus:outline-none focus:border-white/30"
                  />
                </div>
                <div className="space-y-1 col-span-2 sm:col-span-1">
                  <label htmlFor="custom-ex-cue" className="block text-[11px] text-zinc-400">
                    Wskazówka (opcjonalnie)
                  </label>
                  <input
                    id="custom-ex-cue"
                    type="text"
                    maxLength={220}
                    value={newCue}
                    onChange={(e) => setNewCue(e.target.value)}
                    placeholder="np. Pełne rozciągnięcie"
                    className="w-full min-h-[40px] rounded-xl bg-[#0B0B0E] border border-white/[0.10] px-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                </div>
              </div>

              {createError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-500/12 border border-red-500/35 px-3 py-2 text-xs text-red-200"
                >
                  {createError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] text-xs font-medium text-zinc-300 transition-colors"
                >
                  Anuluj
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="pf-primary-btn min-h-[40px] px-4 rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  {creating ? 'Zapisywanie...' : 'Zapisz w bazie'}
                </button>
              </div>
            </form>
          )}

          {/* Exercise List */}
          {filteredExercises.length === 0 ? (
            <div className="rounded-2xl bg-[#141418] border border-white/[0.08] p-6 text-center space-y-3">
              <p className="text-sm font-semibold text-white">Brak pasujących ćwiczeń</p>
              <p className="text-xs text-zinc-400">
                Zmień filtr lub dodaj własne ćwiczenie z wybraną partią i sprzętem.
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm(true);
                  if (searchQuery.trim()) {
                    setNewName(searchQuery.trim());
                  }
                }}
                className="min-h-[40px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Dodaj własne ćwiczenie</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredExercises.map((item) => {
                const classified = classifyExercise(item.name, item.muscleGroup);
                const equipment = inferExerciseEquipment(item.name, item.cue, item.equipment);
                const emoji = MUSCLE_GROUP_EMOJIS[item.muscleGroup];
                const groupLabel = MUSCLE_GROUP_SHORT_LABELS[item.muscleGroup];
                const exactTargetLabel = classified.subTag
                  ? `${groupLabel} • ${classified.subTag}`
                  : groupLabel;
                const isExcluded = excludedKeys.has(normalizeExerciseKey(item.name));
                const disableSelect = isExcluded || backupsFull;

                return (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-[#141418] border border-white/[0.07] hover:border-white/[0.15] px-3.5 py-3 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className="w-10 h-10 rounded-2xl bg-[#0B0B0E] border border-white/[0.08] flex items-center justify-center text-lg shrink-0"
                        aria-hidden="true"
                      >
                        {emoji}
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h3 className="text-sm font-semibold text-white truncate">{item.name}</h3>
                          {item.isCustom && (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300 shrink-0">
                              Własne
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-400">
                          <span className="text-zinc-300 font-medium">{exactTargetLabel}</span>
                          <span aria-hidden="true" className="text-zinc-600">·</span>
                          <span>{equipment}</span>
                          <span aria-hidden="true" className="text-zinc-600 hidden sm:inline">·</span>
                          <span className="font-mono tabular-nums text-[11px] text-zinc-500 hidden sm:inline">
                            {item.defaultSets}×{item.defaultReps}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.isCustom && (
                        <button
                          type="button"
                          onClick={() => void onDeleteCustomExercise(item.id)}
                          aria-label={`Usuń własne ćwiczenie ${item.name}`}
                          className="min-h-[40px] min-w-[38px] rounded-xl bg-white/[0.03] hover:bg-red-500/15 text-zinc-500 hover:text-red-400 flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={disableSelect}
                        onClick={() => onSelectExercise(item)}
                        aria-label={
                          mode === 'replace'
                            ? `Zamień na ${item.name}`
                            : mode === 'backup'
                              ? `Dodaj ${item.name} jako zastępstwo`
                              : `Dodaj ${item.name}`
                        }
                        className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap ${
                          isExcluded
                            ? 'bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 cursor-default'
                            : backupsFull
                              ? 'bg-white/[0.04] border border-white/[0.07] text-zinc-500 cursor-not-allowed'
                              : mode === 'replace' || mode === 'backup'
                                ? 'pf-primary-btn'
                                : 'bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] text-white'
                        }`}
                      >
                        {isExcluded ? (
                          <>
                            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Dodane</span>
                          </>
                        ) : mode === 'replace' ? (
                          <>
                            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Zamień</span>
                          </>
                        ) : mode === 'backup' ? (
                          <>
                            <Repeat2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Dodaj</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Dodaj</span>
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

        {/* Bottom Safe Bar in Backup Multi-Pick Mode */}
        {mode === 'backup' && (
          <div className="px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-[#0B0B0E] flex items-center justify-between gap-3 shrink-0">
            <span className="text-xs text-zinc-400">
              Wybrane zastępstwa:{' '}
              <strong className="font-mono text-white">
                {backupCount}/{maxBackups}
              </strong>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-xl bg-white text-[#09090B] text-xs font-bold transition-opacity hover:opacity-90"
            >
              Gotowe
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
