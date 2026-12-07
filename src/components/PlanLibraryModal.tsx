import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Dumbbell,
  LayoutGrid,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  instantiateTemplateAsDraft,
  summarizeWorkoutPlan,
  WORKOUT_PLAN_TEMPLATES,
  type WorkoutPlanTemplate,
} from '../data/workoutPlanTemplates';
import {
  generateWorkoutPlanApi,
  type WorkoutPlanEquipmentOption,
  type WorkoutPlanGoalOption,
} from '../services/aiApi';
import { resolveImportedExerciseMuscleGroup } from '../utils/exercises';
import { makeSafeId } from '../utils/workout';
import type { WorkoutPlanEditorDraft } from './WorkoutPlanEditorModal';

interface PlanLibraryModalProps {
  open: boolean;
  onClose: () => void;
  onOpenDraftInEditor: (
    draft: WorkoutPlanEditorDraft,
    meta: { heading: string; subheading: string }
  ) => void;
}

const GOAL_OPTIONS: Array<{ id: WorkoutPlanGoalOption; label: string; hint: string }> = [
  { id: 'masa', label: 'Masa mięśniowa', hint: 'Hipertrofia i objętość' },
  { id: 'redukcja', label: 'Redukcja', hint: 'Utrzymanie mięśni i spalanie' },
  { id: 'sila', label: 'Siła', hint: 'Progresja na bazowych bojach' },
  { id: 'utrzymanie', label: 'Utrzymanie', hint: 'Zdrowie i stabilna forma' },
  { id: 'kondycja', label: 'Kondycja i brzuch', hint: 'Wydolność + core' },
];

const EQUIPMENT_OPTIONS: Array<{ id: WorkoutPlanEquipmentOption; label: string }> = [
  { id: 'silownia', label: 'Pełna siłownia' },
  { id: 'hantle_dom', label: 'Hantle w domu' },
  { id: 'kalistenika', label: 'Kalistenika / bez sprzętu' },
  { id: 'silownia_domowa', label: 'Siłownia domowa' },
];

const DAYS_OPTIONS = [2, 3, 4, 5, 6] as const;

export const PlanLibraryModal: React.FC<PlanLibraryModalProps> = ({
  open,
  onClose,
  onOpenDraftInEditor,
}) => {
  const [activeTab, setActiveTab] = useState<'templates' | 'ai'>('templates');

  // AI Plan Generator state
  const [goal, setGoal] = useState<WorkoutPlanGoalOption>('masa');
  const [daysPerWeek, setDaysPerWeek] = useState<number>(3);
  const [equipment, setEquipment] = useState<WorkoutPlanEquipmentOption>('silownia');
  const [focusNotes, setFocusNotes] = useState('');
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open || typeof document === 'undefined') return null;

  const handleChooseTemplate = (template: WorkoutPlanTemplate) => {
    const draft = instantiateTemplateAsDraft(template);
    onClose();
    onOpenDraftInEditor(draft, {
      heading: `Dostosuj szablon: ${template.title}`,
      subheading:
        'Możesz dowolnie zmienić nazwę, dni, ćwiczenia, serie, ciężary i partie mięśniowe, a następnie kliknąć „Zapisz plan”.',
    });
  };

  const handleGenerateWithAI = async () => {
    if (generating) return;
    setErrorMsg(null);
    setGenerating(true);
    try {
      const result = await generateWorkoutPlanApi({
        goal,
        daysPerWeek,
        equipment,
        focusNotes: focusNotes.trim() || undefined,
      });

      const draft: WorkoutPlanEditorDraft = {
        name: result.name,
        notes: result.notes,
        days: result.days.map((d, dIdx) => ({
          id: makeSafeId(`ai_day_${dIdx}`),
          name: d.name,
          focus: d.focus,
          exercises: d.exercises.map((ex, eIdx) => ({
            id: makeSafeId(`ai_ex_${dIdx}_${eIdx}`),
            name: ex.name,
            muscleGroup: resolveImportedExerciseMuscleGroup(ex.name, ex.muscleGroup),
            cue: ex.cue,
            sets: ex.sets,
            reps: ex.reps,
            weightKg: ex.weightKg,
            restSec: ex.restSec,
          })),
        })),
      };

      onClose();
      onOpenDraftInEditor(draft, {
        heading: 'Twój plan wygenerowany przez AI',
        subheading:
          'Sprawdź ćwiczenia, popraw dowolne serie, ciężary lub partie mięśniowe i kliknij „Zapisz plan”, aby dodać go do Moich planów.',
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Nie udało się wygenerować planu przez AI. Spróbuj ponownie.'
      );
    } finally {
      setGenerating(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-library-modal-title"
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/82 backdrop-blur-md p-0 sm:p-4"
    >
      <div className="glass-card w-full sm:max-w-3xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] rounded-t-3xl sm:rounded-3xl border-white/[0.12] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="plan-library-modal-title"
              className="text-base sm:text-lg font-bold text-white"
            >
              Biblioteka gotowych planów
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Wybierz gotowy szablon lub wygeneruj własny przez AI — każdy plan otworzy się w edytorze przed zapisem.
            </p>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={onClose}
            aria-label="Zamknij bibliotekę planów"
            className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="px-4 sm:px-6 pt-3.5 pb-2 shrink-0">
          <div
            role="tablist"
            aria-label="Tryb biblioteki planów"
            className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#0B0B0E] border border-white/[0.08]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'templates'}
              onClick={() => {
                setActiveTab('templates');
                setErrorMsg(null);
              }}
              className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                activeTab === 'templates'
                  ? 'bg-white/[0.12] border border-white/[0.16] text-white'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Gotowe plany ({WORKOUT_PLAN_TEMPLATES.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ai'}
              onClick={() => {
                setActiveTab('ai');
                setErrorMsg(null);
              }}
              className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                activeTab === 'ai'
                  ? 'bg-white/[0.12] border border-white/[0.16] text-white'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Wygeneruj plan przez AI</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-3 space-y-3.5">
          {activeTab === 'templates' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-2">
              {WORKOUT_PLAN_TEMPLATES.map((tpl) => {
                const summary = summarizeWorkoutPlan(tpl);
                return (
                  <article
                    key={tpl.id}
                    className="rounded-2xl bg-[#0B0B0E]/85 border border-white/[0.08] hover:border-white/[0.18] p-4 flex flex-col justify-between gap-3.5 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-zinc-400">
                            {tpl.categoryLabel} · {tpl.equipmentLabel}
                          </p>
                          <h3 className="text-sm sm:text-base font-bold text-white mt-0.5 leading-snug">
                            {tpl.title}
                          </h3>
                        </div>
                        <Dumbbell className="w-4 h-4 text-zinc-500 shrink-0 mt-1" aria-hidden="true" />
                      </div>

                      <p className="text-xs text-zinc-400 leading-relaxed">
                        {tpl.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-300 pt-0.5">
                        <span className="font-mono tabular-nums">
                          {summary.daysCount} {summary.daysCount === 1 ? 'dzień' : 'dni'}
                        </span>
                        <span aria-hidden="true" className="text-zinc-600">·</span>
                        <span className="font-mono tabular-nums">
                          {summary.totalExercises} ćwiczeń
                        </span>
                        <span aria-hidden="true" className="text-zinc-600">·</span>
                        <span
                          aria-label="Zaangażowane partie mięśniowe"
                          className="tracking-wide"
                        >
                          {summary.muscleEmojis.join(' ')}
                        </span>
                      </div>

                      <ul className="pt-1 space-y-0.5 text-[11px] text-zinc-400">
                        {tpl.days.map((d) => (
                          <li key={d.id} className="truncate">
                            • {d.name}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleChooseTemplate(tpl)}
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>Wybierz i dostosuj</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4 pb-2">
              {/* Goal */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-zinc-200">1. Twój główny cel</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {GOAL_OPTIONS.map((opt) => {
                    const active = goal === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setGoal(opt.id)}
                        className={`min-h-[52px] px-3.5 py-2.5 rounded-2xl border text-left transition-colors ${
                          active
                            ? 'bg-white/[0.10] border-white/[0.28] text-white'
                            : 'bg-[#0B0B0E] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <p className="text-xs sm:text-sm font-semibold">{opt.label}</p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">{opt.hint}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Days per week */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-zinc-200">2. Liczba dni treningowych w tygodniu</p>
                <div className="grid grid-cols-5 gap-2">
                  {DAYS_OPTIONS.map((num) => {
                    const active = daysPerWeek === num;
                    return (
                      <button
                        key={num}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDaysPerWeek(num)}
                        className={`min-h-[46px] rounded-2xl border font-mono tabular-nums text-sm font-bold transition-colors ${
                          active
                            ? 'bg-white/[0.12] border-white/[0.30] text-white'
                            : 'bg-[#0B0B0E] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {num} dni
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Equipment */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-zinc-200">3. Dostępny sprzęt</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {EQUIPMENT_OPTIONS.map((opt) => {
                    const active = equipment === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setEquipment(opt.id)}
                        className={`min-h-[46px] px-3.5 py-2.5 rounded-2xl border text-left text-xs sm:text-sm font-semibold transition-colors ${
                          active
                            ? 'bg-white/[0.10] border-white/[0.28] text-white'
                            : 'bg-[#0B0B0E] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Notes */}
              <div className="space-y-1.5">
                <label htmlFor="ai-plan-focus-notes" className="block text-xs font-semibold text-zinc-200">
                  4. Dodatkowe preferencje lub priorytety (opcjonalnie)
                </label>
                <input
                  id="ai-plan-focus-notes"
                  type="text"
                  maxLength={260}
                  value={focusNotes}
                  onChange={(e) => setFocusNotes(e.target.value)}
                  placeholder="np. Priorytet barki i plecy, unikaj przysiadów ze sztangą, sesje maks. 50 min"
                  className="w-full min-h-[46px] rounded-2xl bg-[#0B0B0E] border border-white/[0.10] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl bg-red-500/12 border border-red-500/35 px-4 py-3 text-xs text-red-200"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerateWithAI()}
                className="pf-primary-btn w-full min-h-[48px] px-5 py-3 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-55"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Gemini układa Twój spersonalizowany plan...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>Wygeneruj plan przez AI i otwórz w edytorze</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-[#0B0B0E]/95 shrink-0 flex items-center justify-end">
          <button
            type="button"
            disabled={generating}
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-xs sm:text-sm font-medium text-zinc-200 transition-colors"
          >
            Zamknij
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
