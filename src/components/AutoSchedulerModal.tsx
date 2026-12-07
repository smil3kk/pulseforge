import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  Loader2,
  Plus,
  Repeat2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AutoScheduleConfig,
  AutoScheduleMode,
  CalendarPlanTarget,
  RotationFrequency,
  WorkoutPlan,
} from '../types/app';
import {
  POLISH_WEEKDAY_FULL,
  ROTATION_FREQUENCY_LABELS,
} from '../utils/trainingCalendar';

interface AutoSchedulerModalProps {
  open: boolean;
  todayKey: string;
  plans: WorkoutPlan[];
  initialConfig: AutoScheduleConfig;
  onClose: () => void;
  onSave: (config: AutoScheduleConfig) => Promise<void>;
}

interface PlanDayOption {
  key: string;
  planId: string;
  dayIndex: number;
  label: string;
  shortLabel: string;
}

const ROTATION_FREQUENCIES: RotationFrequency[] = [
  'every_2_days',
  '3x_week',
  '4x_week',
  '5x_week',
];

export const AutoSchedulerModal: React.FC<AutoSchedulerModalProps> = ({
  open,
  todayKey,
  plans,
  initialConfig,
  onClose,
  onSave,
}) => {
  const [mode, setMode] = useState<AutoScheduleMode>(initialConfig.mode);
  const [fixedWeekdays, setFixedWeekdays] = useState<Record<string, CalendarPlanTarget>>(
    initialConfig.fixedWeekdays || {}
  );
  const [rotationSequence, setRotationSequence] = useState<CalendarPlanTarget[]>(
    initialConfig.rotationSequence || []
  );
  const [rotationFrequency, setRotationFrequency] = useState<RotationFrequency>(
    initialConfig.rotationFrequency || '3x_week'
  );
  const [selectedAddKey, setSelectedAddKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const planDayOptions = useMemo<PlanDayOption[]>(() => {
    const out: PlanDayOption[] = [];
    for (const plan of plans) {
      plan.days.forEach((day, dayIndex) => {
        const shortLabel = day.name.trim() || `Dzień ${dayIndex + 1}`;
        out.push({
          key: `${plan.id}::${dayIndex}`,
          planId: plan.id,
          dayIndex,
          shortLabel,
          label: plans.length > 1 ? `${plan.name} · ${shortLabel}` : shortLabel,
        });
      });
    }
    return out;
  }, [plans]);

  useEffect(() => {
    if (!open) return;
    setMode(initialConfig.mode || 'off');
    setFixedWeekdays({ ...(initialConfig.fixedWeekdays || {}) });
    const existingSeq = initialConfig.rotationSequence || [];
    if (existingSeq.length > 0) {
      setRotationSequence(existingSeq.map((item) => ({ ...item })));
    } else if (plans[0]?.days?.length) {
      // Pre-fill smart rotation with the first plan's days for 1-tap convenience
      setRotationSequence(
        plans[0].days.map((d, idx) => ({
          planId: plans[0].id,
          dayIndex: idx,
          label: d.name,
        }))
      );
    } else {
      setRotationSequence([]);
    }
    setRotationFrequency(initialConfig.rotationFrequency || '3x_week');
    setSelectedAddKey(planDayOptions[0]?.key || '');
    setErrorMsg(null);
    setSaving(false);
  }, [open, initialConfig, plans, planDayOptions]);

  if (!open || typeof document === 'undefined') return null;

  const optionByKey = new Map(planDayOptions.map((opt) => [opt.key, opt]));

  const handleSetWeekday = (weekdayIso: string, rawKey: string) => {
    setFixedWeekdays((prev) => {
      const next = { ...prev };
      if (!rawKey) {
        delete next[weekdayIso];
        return next;
      }
      const opt = optionByKey.get(rawKey);
      if (!opt) return prev;
      next[weekdayIso] = {
        planId: opt.planId,
        dayIndex: opt.dayIndex,
        label: opt.shortLabel,
      };
      return next;
    });
  };

  const handleAddToSequence = () => {
    const opt = optionByKey.get(selectedAddKey) || planDayOptions[0];
    if (!opt || rotationSequence.length >= 14) return;
    setRotationSequence((prev) => [
      ...prev,
      { planId: opt.planId, dayIndex: opt.dayIndex, label: opt.shortLabel },
    ]);
  };

  const handleMoveSequenceItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= rotationSequence.length) return;
    setRotationSequence((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleRemoveSequenceItem = (idx: number) => {
    setRotationSequence((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (mode === 'fixed_weekdays' && Object.keys(fixedWeekdays).length === 0) {
      setErrorMsg('Przypisz przynajmniej jeden dzień tygodnia lub wyłącz automatyczny grafik.');
      return;
    }
    if (mode === 'smart_rotation' && rotationSequence.length === 0) {
      setErrorMsg('Dodaj przynajmniej jeden trening do kolejki rotacji.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        mode,
        fixedWeekdays,
        rotationSequence,
        rotationFrequency,
        startDateKey: initialConfig.startDateKey || todayKey,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Nie udało się zapisać automatycznego grafiku w bazie danych.'
      );
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auto-scheduler-title"
      className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-xl h-[92dvh] sm:h-auto sm:max-h-[88dvh] rounded-t-3xl sm:rounded-3xl bg-[#09090B] border border-white/[0.10] shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.10] flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="auto-scheduler-title"
                className="text-base sm:text-lg font-bold text-white truncate"
              >
                Automatyczny grafik
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                Wypełnia kalendarz i synchronizuje cele Dzień Treningowy / Wolny
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Zamknij konfigurację automatycznego grafiku"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.10] text-zinc-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {planDayOptions.length === 0 ? (
            <div className="rounded-2xl bg-[#121216] border border-white/[0.08] p-5 text-center space-y-2">
              <p className="text-sm font-semibold text-white">Brak zapisanych planów</p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Najpierw utwórz lub dodaj plan treningowy w zakładce „Plany”, aby móc ustawić automatyczny grafik.
              </p>
            </div>
          ) : (
            <>
              {/* Mode Selector */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-zinc-300">Wybierz tryb planowania</p>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('fixed_weekdays')}
                    className={`rounded-2xl border p-3.5 text-left transition-colors ${
                      mode === 'fixed_weekdays'
                        ? 'bg-emerald-500/12 border-emerald-500/45 text-white'
                        : 'bg-[#121216] border-white/[0.08] text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white">
                        Tryb A — Stałe dni tygodnia
                      </span>
                      {mode === 'fixed_weekdays' && (
                        <span className="text-[11px] font-semibold text-emerald-400">Aktywny</span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">
                      Np. Pn: Góra A, Śr: Dół, Pt: Góra B — automatycznie wypełnia kolejne tygodnie.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('smart_rotation')}
                    className={`rounded-2xl border p-3.5 text-left transition-colors ${
                      mode === 'smart_rotation'
                        ? 'bg-emerald-500/12 border-emerald-500/45 text-white'
                        : 'bg-[#121216] border-white/[0.08] text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white flex items-center gap-1.5">
                        <Repeat2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                        <span>Tryb B — Inteligentna rotacja</span>
                      </span>
                      {mode === 'smart_rotation' && (
                        <span className="text-[11px] font-semibold text-emerald-400">Aktywny</span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">
                      Ustawiasz kolejność sesji i rytm (np. co 2 dni lub 3× w tyg.). Pominięty trening przesuwa kolejkę do przodu bez utraty kolejności.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('off')}
                    className={`rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${
                      mode === 'off'
                        ? 'bg-white/[0.09] border-white/[0.24] text-white'
                        : 'bg-[#121216] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span className="text-xs font-semibold">Wyłącz automatyczny grafik (tylko ręczne wpisy)</span>
                  </button>
                </div>
              </div>

              {/* Mode A Configuration */}
              {mode === 'fixed_weekdays' && (
                <div className="rounded-2xl bg-[#121216] border border-white/[0.08] p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-zinc-200">
                    Przypisz treningi do dni tygodnia
                  </p>
                  <div className="space-y-2">
                    {POLISH_WEEKDAY_FULL.map((dayLabel, idx) => {
                      const isoKey = String(idx + 1);
                      const current = fixedWeekdays[isoKey];
                      const currentValue = current
                        ? `${current.planId}::${current.dayIndex}`
                        : '';
                      return (
                        <div
                          key={isoKey}
                          className="flex items-center justify-between gap-2.5 rounded-xl bg-[#09090B] border border-white/[0.07] px-3 py-2"
                        >
                          <span className="text-xs font-semibold text-zinc-200 w-24 shrink-0">
                            {dayLabel}
                          </span>
                          <select
                            aria-label={`Trening na ${dayLabel}`}
                            value={currentValue}
                            onChange={(e) => handleSetWeekday(isoKey, e.target.value)}
                            className="flex-1 min-w-0 min-h-[36px] rounded-lg bg-[#141418] border border-white/[0.10] px-2.5 text-xs text-white focus:outline-none focus:border-white/30"
                          >
                            <option value="">Dzień wolny (Regeneracja)</option>
                            {planDayOptions.map((opt) => (
                              <option key={opt.key} value={opt.key}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Mode B Configuration */}
              {mode === 'smart_rotation' && (
                <div className="rounded-2xl bg-[#121216] border border-white/[0.08] p-3.5 space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-zinc-200">Częstotliwość treningów</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ROTATION_FREQUENCIES.map((freq) => {
                        const active = rotationFrequency === freq;
                        return (
                          <button
                            key={freq}
                            type="button"
                            onClick={() => setRotationFrequency(freq)}
                            className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold text-left transition-colors ${
                              active
                                ? 'bg-white text-[#09090B] border-white'
                                : 'bg-[#09090B] border-white/[0.08] text-zinc-300 hover:border-white/20'
                            }`}
                          >
                            {ROTATION_FREQUENCY_LABELS[freq]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-zinc-200">
                      Kolejność sesji w rotacji ({rotationSequence.length})
                    </p>

                    {rotationSequence.length > 0 && (
                      <div className="space-y-1.5">
                        {rotationSequence.map((item, idx) => {
                          const opt = optionByKey.get(`${item.planId}::${item.dayIndex}`);
                          return (
                            <div
                              key={`${item.planId}_${item.dayIndex}_${idx}`}
                              className="flex items-center justify-between gap-2 rounded-xl bg-[#09090B] border border-white/[0.07] px-3 py-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono text-xs font-bold text-emerald-400 w-5 shrink-0">
                                  {idx + 1}.
                                </span>
                                <span className="text-xs font-medium text-white truncate">
                                  {opt?.label || item.label || `Dzień ${item.dayIndex + 1}`}
                                </span>
                              </div>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveSequenceItem(idx, -1)}
                                  aria-label="Przesuń wyżej"
                                  className="w-8 h-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center disabled:opacity-25"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === rotationSequence.length - 1}
                                  onClick={() => handleMoveSequenceItem(idx, 1)}
                                  aria-label="Przesuń niżej"
                                  className="w-8 h-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center disabled:opacity-25"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSequenceItem(idx)}
                                  aria-label="Usuń z rotacji"
                                  className="w-8 h-8 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Add to Rotation Row */}
                    <div className="flex items-center gap-2 pt-1">
                      <select
                        aria-label="Wybierz trening do dodania do kolejki"
                        value={selectedAddKey}
                        onChange={(e) => setSelectedAddKey(e.target.value)}
                        className="flex-1 min-w-0 min-h-[40px] rounded-xl bg-[#09090B] border border-white/[0.10] px-3 text-xs text-white focus:outline-none focus:border-white/30"
                      >
                        {planDayOptions.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleAddToSequence}
                        className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-1 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Dodaj</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl bg-red-500/12 border border-red-500/35 px-3.5 py-2.5 text-xs text-red-200"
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
            className="min-h-[46px] px-4 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-sm font-medium text-zinc-300"
          >
            Anuluj
          </button>
          <button
            type="button"
            disabled={saving || planDayOptions.length === 0}
            onClick={() => void handleSubmit()}
            className="pf-primary-btn flex-1 min-h-[46px] px-5 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Zapisywanie...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Zapisz grafik</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
