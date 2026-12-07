import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Dumbbell,
  Loader2,
  Minus,
  Plus,
  Repeat2,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  MUSCLE_GROUP_COLORS,
  MUSCLE_GROUP_EMOJIS,
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUP_SHORT_LABELS,
  type ExerciseAlternativeOption,
  type ExerciseStat,
  type SessionExerciseSwap,
  type WorkoutDay,
  type WorkoutExercise,
} from '../types/app';
import {
  formatRestTimer,
  formatWeightKg,
  normalizeExerciseKey,
  parseDefaultRepsNumber,
  sanitizeReps,
  sanitizeWeightKg,
} from '../utils/exerciseStats';
import { classifyExercise } from '../utils/exercises';
import { useVoiceRecognition } from '../hooks/useVoiceRecognition';
import { triggerHaptic, triggerPrHaptic } from '../utils/haptics';
import { parsePolishWorkoutSetTranscript } from '../utils/voiceQuickLog';
import {
  resolveCopyPreviousSetTarget,
  resolveLastSessionSetHint,
} from '../utils/convenience';
import { AiSwapAlternativesPanel } from './AiSwapAlternativesPanel';
import { ExerciseTechNoteField } from './ExerciseTechNoteField';
import { PlateCalculatorSheet } from './PlateCalculatorSheet';
import {
  VoiceErrorNotice,
  VoiceListeningIndicator,
  VoiceMicButton,
} from './VoiceMicButton';

interface GymHudModeProps {
  open: boolean;
  todayKey?: string;
  day: WorkoutDay;
  initialExerciseIndex: number;
  exerciseStats: Record<string, ExerciseStat>;
  exerciseNotes: Record<string, string>;
  sessionSetsDone: Record<string, number>;
  lastLoggedSetByExId?: Record<string, { weightKg: number; reps: number }>;
  sessionSwaps: Record<string, SessionExerciseSwap>;
  aiSuggestions: Record<string, string>;
  loadingSuggestionKey: string | null;
  suggestionErrorKey: string | null;
  suggestionErrorMsg: string | null;
  aiSwapOpenExId: string | null;
  aiSwapOptions: Record<string, ExerciseAlternativeOption[]>;
  aiSwapLoadingExId: string | null;
  aiSwapErrorExId: string | null;
  aiSwapErrorMsg: string | null;
  deloadModeActive?: boolean;
  deloadDaysRemaining?: number;
  deloadReductionPct?: number;
  onClose: () => void;
  onFinishWorkout?: () => Promise<void> | void;
  onLogSet: (exercise: WorkoutExercise, weightKg: number, reps: number) => Promise<{ isNewPr: boolean }>;
  onRequestAiSuggestion: (exercise: WorkoutExercise) => Promise<void>;
  onSaveExerciseNote: (exerciseName: string, note: string) => Promise<void>;
  onRequestAiAlternatives: (exercise: WorkoutExercise, forceRefresh?: boolean) => Promise<void>;
  onCloseAiAlternatives: () => void;
  onApplySessionSwap: (exercise: WorkoutExercise, option: ExerciseAlternativeOption) => void;
  onCycleBackupSwap: (exercise: WorkoutExercise) => void;
  onRevertSessionSwap: (exerciseId: string) => void;
}

/**
 * Plays a gentle dual-tone completion chime using Web Audio API.
 * Gracefully degrades if Safari blocks audio outside a direct gesture.
 */
function playTimerFinishChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.3);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

export const GymHudMode: React.FC<GymHudModeProps> = ({
  open,
  todayKey = '',
  day,
  initialExerciseIndex,
  exerciseStats,
  exerciseNotes,
  sessionSetsDone,
  lastLoggedSetByExId = {},
  sessionSwaps,
  aiSuggestions,
  loadingSuggestionKey,
  suggestionErrorKey,
  suggestionErrorMsg,
  aiSwapOpenExId,
  aiSwapOptions,
  aiSwapLoadingExId,
  aiSwapErrorExId,
  aiSwapErrorMsg,
  deloadModeActive = false,
  deloadDaysRemaining = 0,
  deloadReductionPct = 28,
  onClose,
  onFinishWorkout,
  onLogSet,
  onRequestAiSuggestion,
  onSaveExerciseNote,
  onRequestAiAlternatives,
  onCloseAiAlternatives,
  onApplySessionSwap,
  onCycleBackupSwap,
  onRevertSessionSwap,
}) => {
  const [currentIdx, setCurrentIdx] = useState(initialExerciseIndex);
  const [weightInput, setWeightInput] = useState<string>('0');
  const [repsInput, setRepsInput] = useState<string>('8');
  const [loggingSet, setLoggingSet] = useState(false);
  const [plateCalcOpen, setPlateCalcOpen] = useState(false);
  const [voiceSetPrompt, setVoiceSetPrompt] = useState<{
    transcript: string;
    weightKg: number | null;
    reps: number | null;
    unmatched: boolean;
  } | null>(null);

  const hudVoice = useVoiceRecognition({
    lang: 'pl-PL',
    onFinalTranscript: (transcript) => {
      const parsed = parsePolishWorkoutSetTranscript(transcript);
      if (parsed.matchedAny) {
        if (parsed.weightKg !== null) {
          setWeightInput(formatWeightKg(parsed.weightKg));
        }
        if (parsed.reps !== null) {
          setRepsInput(String(parsed.reps));
        }
        setVoiceSetPrompt({
          transcript: parsed.rawTranscript,
          weightKg: parsed.weightKg,
          reps: parsed.reps,
          unmatched: false,
        });
      } else {
        setVoiceSetPrompt({
          transcript: parsed.rawTranscript,
          weightKg: null,
          reps: null,
          unmatched: true,
        });
      }
    },
  });

  // Celebratory PR banner state
  const [prCelebration, setPrCelebration] = useState<{
    exerciseKey: string;
    weightKg: number;
    reps: number;
  } | null>(null);

  // Rest timer state
  const [restActive, setRestActive] = useState(false);
  const [restRemainingSec, setRestRemainingSec] = useState(0);
  const [restTotalSec, setRestTotalSec] = useState(90);
  const [restFinished, setRestFinished] = useState(false);
  const chimePlayedRef = useRef(false);

  const exercises = day.exercises;
  const safeIdx = Math.min(Math.max(0, currentIdx), Math.max(0, exercises.length - 1));
  const currentExercise: WorkoutExercise | undefined = exercises[safeIdx];
  const exerciseKey = currentExercise ? normalizeExerciseKey(currentExercise.name) : '';
  const stat = exerciseKey ? exerciseStats[exerciseKey] : undefined;

  // Sync starting index when HUD opens
  useEffect(() => {
    if (open) {
      setCurrentIdx(Math.min(Math.max(0, initialExerciseIndex), Math.max(0, exercises.length - 1)));
      setRestActive(false);
      setRestFinished(false);
      setPrCelebration(null);
      setPlateCalcOpen(false);
      setVoiceSetPrompt(null);
      hudVoice.clearError();
    } else if (hudVoice.listening) {
      hudVoice.stopListening();
    }
  }, [open, initialExerciseIndex, exercises.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pre-fill weight & reps whenever active exercise or deload mode changes
  useEffect(() => {
    if (!currentExercise) return;
    const key = normalizeExerciseKey(currentExercise.name);
    const exStat = exerciseStats[key];
    const swap = sessionSwaps[currentExercise.id];
    const defaultWeight = deloadModeActive
      ? currentExercise.weightKg
      : exStat
        ? exStat.lastWeightKg
        : currentExercise.weightKg;
    const defaultReps =
      swap?.source === 'backup'
        ? parseDefaultRepsNumber(currentExercise.reps)
        : exStat
          ? exStat.lastReps
          : parseDefaultRepsNumber(currentExercise.reps);
    setWeightInput(formatWeightKg(defaultWeight));
    setRepsInput(String(defaultReps));
    setVoiceSetPrompt(null);
    if (hudVoice.listening) {
      hudVoice.stopListening();
    }
  }, [currentExercise?.id, currentExercise?.name, deloadModeActive]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lock background page scroll while HUD is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Countdown tick
  useEffect(() => {
    if (!open || !restActive || restRemainingSec <= 0) return;
    const timerId = window.setInterval(() => {
      setRestRemainingSec((prev) => {
        if (prev <= 1) {
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [open, restActive, restRemainingSec]);

  // Trigger chime + vibration when timer hits 0
  useEffect(() => {
    if (restActive && restRemainingSec === 0 && !chimePlayedRef.current) {
      chimePlayedRef.current = true;
      setRestFinished(true);
      playTimerFinishChime();
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([120, 60, 120]);
        }
      } catch {
        // Ignore vibration unsupported errors
      }
    }
  }, [restActive, restRemainingSec]);

  const adjustWeight = useCallback((delta: number) => {
    setWeightInput((prev) => {
      const current = parseFloat(prev.replace(',', '.'));
      const base = Number.isFinite(current) ? current : 0;
      const next = sanitizeWeightKg(Math.max(0, base + delta));
      return formatWeightKg(next);
    });
  }, []);

  const adjustReps = useCallback((delta: number) => {
    setRepsInput((prev) => {
      const current = parseInt(prev, 10);
      const base = Number.isFinite(current) ? current : 8;
      return String(sanitizeReps(base + delta));
    });
  }, []);

  const adjustRestTimer = useCallback((deltaSec: number) => {
    setRestRemainingSec((prev) => {
      const next = Math.max(0, Math.min(900, prev + deltaSec));
      if (next > 0) {
        setRestFinished(false);
        chimePlayedRef.current = false;
      }
      setRestTotalSec((t) => Math.max(t, next));
      return next;
    });
  }, []);

  const handleSkipRest = useCallback(() => {
    setRestActive(false);
    setRestFinished(false);
    setRestRemainingSec(0);
    chimePlayedRef.current = false;
  }, []);

  const handleCompleteSet = async () => {
    if (!currentExercise || loggingSet) return;
    if (hudVoice.listening) {
      hudVoice.stopListening();
    }
    setVoiceSetPrompt(null);
    const parsedWeight = sanitizeWeightKg(parseFloat(weightInput.replace(',', '.')) || 0);
    const parsedReps = sanitizeReps(parseInt(repsInput, 10) || parseDefaultRepsNumber(currentExercise.reps));

    setWeightInput(formatWeightKg(parsedWeight));
    setRepsInput(String(parsedReps));
    setLoggingSet(true);
    triggerHaptic(15);

    try {
      const result = await onLogSet(currentExercise, parsedWeight, parsedReps);
      if (result.isNewPr) {
        triggerPrHaptic();
        setPrCelebration({
          exerciseKey,
          weightKg: parsedWeight,
          reps: parsedReps,
        });
      } else {
        setPrCelebration(null);
      }

      // Automatically launch rest countdown
      const targetRest = Math.max(15, Math.min(600, Math.round(currentExercise.restSec || 90)));
      chimePlayedRef.current = false;
      setRestFinished(false);
      setRestTotalSec(targetRest);
      setRestRemainingSec(targetRest);
      setRestActive(true);
    } finally {
      setLoggingSet(false);
    }
  };

  const handleNavigateExercise = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= exercises.length) return;
    setCurrentIdx(nextIdx);
    setRestActive(false);
    setRestFinished(false);
    setPrCelebration(null);
    chimePlayedRef.current = false;
  };

  if (!open || !currentExercise) return null;

  const classification = classifyExercise(currentExercise.name, currentExercise.muscleGroup);
  const group = classification.primary;
  const groupColor = MUSCLE_GROUP_COLORS[group];
  const setsCompleted = sessionSetsDone[currentExercise.id] || 0;
  const activeSetNumber = Math.min(currentExercise.sets, setsCompleted + 1);
  const allSetsDoneForExercise = setsCompleted >= currentExercise.sets;
  const lastSessionHint = resolveLastSessionSetHint(stat, todayKey);
  const copyPrevTarget = resolveCopyPreviousSetTarget(
    lastLoggedSetByExId[currentExercise.id],
    stat
  );

  const suggestion = aiSuggestions[exerciseKey];
  const isLoadingSuggestion = loadingSuggestionKey === exerciseKey;
  const hasSuggestionError = suggestionErrorKey === exerciseKey && Boolean(suggestionErrorMsg);
  const showPrBanner = prCelebration && prCelebration.exerciseKey === exerciseKey;

  const savedTechNote = exerciseKey ? exerciseNotes[exerciseKey] || '' : '';
  const activeSwap = sessionSwaps[currentExercise.id];
  const swapCacheKey = `${currentExercise.id}::${exerciseKey}`;
  const isAiSwapOpen = aiSwapOpenExId === currentExercise.id;
  const isAiSwapLoading = aiSwapLoadingExId === currentExercise.id;
  const aiSwapErr = aiSwapErrorExId === currentExercise.id ? aiSwapErrorMsg : null;

  const progressRatio = restTotalSec > 0 ? Math.max(0, Math.min(1, restRemainingSec / restTotalSec)) : 0;
  const ringRadius = 86;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressRatio);

  const hudContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tryb Siłownia HUD"
      className="fixed inset-0 z-[65] h-[100dvh] w-full bg-[#09090B] text-white flex flex-col overflow-hidden select-none"
    >
      {/* Ambient top glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-56 opacity-45"
        style={{
          background: 'var(--pf-hud-glow)',
        }}
      />

      {/* Top HUD Bar */}
      <header className="relative z-10 shrink-0 flex items-center justify-between gap-3 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 border-b border-white/10 bg-[#09090B]/85 backdrop-blur-2xl">
        <div className="min-w-0 flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
            style={{
              background: 'var(--pf-accent-soft)',
              borderColor: 'var(--pf-accent-border)',
              color: 'var(--pf-accent)',
            }}
          >
            <Dumbbell className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.14em] truncate"
                style={{ color: 'var(--pf-accent)' }}
              >
                Tryb Siłownia
              </p>
              {deloadModeActive && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#10B981]/18 border border-[#10B981]/45 text-[10px] font-extrabold uppercase tracking-wider text-[#6EE7B7] shrink-0">
                  <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>TRYB DELOAD</span>
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400 truncate">
              {day.name} ·{' '}
              <span className="font-mono tabular-nums text-white font-semibold">
                {safeIdx + 1}/{exercises.length}
              </span>
              {deloadModeActive && (
                <span className="font-mono tabular-nums text-[#6EE7B7]">
                  {' '}
                  · -{deloadReductionPct}%{deloadDaysRemaining > 0 ? ` (${deloadDaysRemaining}d)` : ''}
                </span>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Wyjdź z Trybu Siłownia"
          className="min-h-[42px] px-3.5 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-semibold text-zinc-100 flex items-center gap-1.5 transition-colors shrink-0"
        >
          <X className="w-4 h-4 text-zinc-300" aria-hidden="true" />
          <span>Wyjdź</span>
        </button>
      </header>

      {/* Main Scrollable Center Stage */}
      <div className="relative z-10 flex-1 overflow-y-auto px-4 py-3 pb-5 flex flex-col justify-between gap-3 max-w-lg w-full mx-auto">
        {/* Exercise Heading + History + PR + AI Suggestion */}
        <section className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-xs font-semibold tracking-wide inline-flex items-center gap-1"
                style={{ color: groupColor }}
              >
                <span aria-hidden="true">{MUSCLE_GROUP_EMOJIS[group]}</span>
                <span>{MUSCLE_GROUP_SHORT_LABELS[group]}</span>
                {classification.subTag && (
                  <span className="text-zinc-300 font-medium">• {classification.subTag}</span>
                )}
              </span>
              <span className="font-mono tabular-nums text-xs text-zinc-300">
                Cel:{' '}
                <span className="text-white font-semibold">
                  {currentExercise.sets} × {currentExercise.reps}
                </span>{' '}
                · {currentExercise.restSec}s
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight">
                {currentExercise.name}
              </h2>
              {(currentExercise.backupExercises?.length || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => onCycleBackupSwap(currentExercise)}
                  title={
                    activeSwap?.source === 'backup'
                      ? `Przełącz zastępstwo (${(activeSwap.backupIndex ?? 0) + 1}/${activeSwap.backupTotal ?? 1})`
                      : `Zamień na zastępstwo: ${currentExercise.backupExercises?.[0]?.name || ''}`
                  }
                  aria-label={
                    activeSwap?.source === 'backup'
                      ? `Przełącz kolejne zastępstwo dla ${activeSwap.original.name}`
                      : `Zamień 1 kliknięciem na zastępstwo dla ${currentExercise.name}`
                  }
                  className={`min-h-[38px] px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-bold transition-all active:scale-95 shrink-0 ${
                    activeSwap?.source === 'backup'
                      ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-200'
                      : 'bg-emerald-500/12 hover:bg-emerald-500/22 border-emerald-500/40 text-emerald-300'
                  }`}
                >
                  <Repeat2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {activeSwap?.source === 'backup'
                      ? `Zastępstwo ${(activeSwap.backupIndex ?? 0) + 1}/${activeSwap.backupTotal ?? 1}`
                      : 'Zastępstwo'}
                  </span>
                </button>
              )}
              {activeSwap && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold ${
                    activeSwap.source === 'backup'
                      ? 'bg-[#84CC16]/14 border-[#84CC16]/40 text-[#BEF264]'
                      : 'bg-[#22D3EE]/14 border-[#22D3EE]/40 text-[#67E8F9]'
                  }`}
                >
                  <span>
                    {activeSwap.source === 'backup'
                      ? `Zapasowe ${(activeSwap.backupIndex ?? 0) + 1}/${activeSwap.backupTotal ?? 1} · dziś`
                      : 'Zamienione na dziś'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRevertSessionSwap(currentExercise.id)}
                    className="underline decoration-current/60 hover:text-white transition-colors"
                    aria-label={`Przywróć oryginalne ćwiczenie ${activeSwap.original.name}`}
                  >
                    Przywróć
                  </button>
                </span>
              )}
            </div>
          </div>

          {/* Set Progress Segments */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-200">
                {allSetsDoneForExercise
                  ? `Ukończono ${setsCompleted} z ${currentExercise.sets} serii`
                  : `Seria ${activeSetNumber} z ${currentExercise.sets}`}
              </span>
              {setsCompleted > 0 && (
                <span className="font-mono tabular-nums text-[#10B981] font-medium">
                  Zaliczone: {setsCompleted}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {Array.from({ length: Math.max(1, currentExercise.sets) }).map((_, sIdx) => {
                const done = sIdx < setsCompleted;
                const current = sIdx === setsCompleted;
                return (
                  <div
                    key={sIdx}
                    className={`h-2 flex-1 rounded-full transition-all ${
                      done
                        ? 'bg-[#10B981]'
                        : current
                          ? 'bg-[#FF5E3A]'
                          : 'bg-white/[0.12]'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Ostatnio + PR + Sugestia AI Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-xs">
              <span className="px-2.5 py-1 rounded-xl bg-white/[0.06] border border-white/[0.10] text-zinc-200">
                Ostatnio:{' '}
                {stat ? (
                  <strong className="text-white">
                    {formatWeightKg(stat.lastWeightKg)} kg × {stat.lastReps}
                  </strong>
                ) : (
                  <span className="text-zinc-400">brak</span>
                )}
              </span>

              <span className="px-2.5 py-1 rounded-xl bg-[#F59E0B]/12 border border-[#F59E0B]/35 text-[#F59E0B] inline-flex items-center gap-1 font-semibold">
                <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  PR:{' '}
                  {stat
                    ? `${formatWeightKg(stat.prWeightKg)} kg × ${stat.prReps}`
                    : 'brak'}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                disabled={isLoadingSuggestion}
                onClick={() => void onRequestAiSuggestion(currentExercise)}
                aria-label={`Sugestia AI dla ${currentExercise.name}`}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#A855F7]/15 hover:bg-[#A855F7]/25 border border-[#A855F7]/40 text-xs font-semibold text-[#D8B4FE] inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {isLoadingSuggestion ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Analizuję...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
                    <span>Sugestia AI</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isAiSwapLoading}
                onClick={() => void onRequestAiAlternatives(currentExercise)}
                aria-expanded={isAiSwapOpen}
                aria-label={`Zamień (AI): ${currentExercise.name}`}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap ${
                  isAiSwapOpen
                    ? 'bg-[#22D3EE]/24 border-[#22D3EE]/60 text-[#A5F3FC]'
                    : 'bg-[#22D3EE]/12 hover:bg-[#22D3EE]/22 border-[#22D3EE]/40 text-[#67E8F9]'
                }`}
              >
                {isAiSwapLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Szukam...</span>
                  </>
                ) : (
                  <>
                    <ArrowLeftRight className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
                    <span>Zamień (AI)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Animated NOWY REKORD! Celebration Banner */}
          <AnimatePresence>
            {showPrBanner && (
              <motion.div
                key={`pr_${prCelebration.weightKg}_${prCelebration.reps}`}
                initial={{ opacity: 0, scale: 0.92, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                role="status"
                className="rounded-2xl bg-[#F59E0B]/15 border border-[#F59E0B]/55 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-[0_0_24px_-4px_rgba(245,158,11,0.45)]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy className="w-5 h-5 text-[#F59E0B] shrink-0" aria-hidden="true" />
                  <span className="text-xs sm:text-sm font-extrabold tracking-wide text-[#FBBF24]">
                    NOWY REKORD!
                  </span>
                </div>
                <span className="font-mono tabular-nums text-xs sm:text-sm font-bold text-white shrink-0">
                  {formatWeightKg(prCelebration.weightKg)} kg × {prCelebration.reps}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* AI Swap Alternatives Inline Panel (today's session only) */}
          {isAiSwapOpen && (
            <AiSwapAlternativesPanel
              exerciseName={currentExercise.name}
              muscleGroupLabel={MUSCLE_GROUP_LABELS[group]}
              alternatives={aiSwapOptions[swapCacheKey]}
              loading={isAiSwapLoading}
              error={aiSwapErr}
              onSelect={(option) => onApplySessionSwap(currentExercise, option)}
              onRetry={() => void onRequestAiAlternatives(currentExercise, true)}
              onClose={onCloseAiAlternatives}
            />
          )}

          {/* AI Suggestion Result */}
          {suggestion && (
            <div className="rounded-2xl bg-[#A855F7]/10 border border-[#A855F7]/30 px-3.5 py-2.5 text-xs text-zinc-100 leading-relaxed flex items-start gap-2">
              <Sparkles className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" aria-hidden="true" />
              <p>{suggestion}</p>
            </div>
          )}

          {hasSuggestionError && (
            <div role="alert" className="rounded-2xl bg-[#FF5E3A]/12 border border-[#FF5E3A]/35 px-3.5 py-2 text-xs text-[#FF8C73]">
              {suggestionErrorMsg}
            </div>
          )}

          {/* Persistent Technical Note (saved per exercise in Firestore) */}
          <ExerciseTechNoteField
            exerciseName={currentExercise.name}
            savedNote={savedTechNote}
            onSave={(noteText) => onSaveExerciseNote(currentExercise.name, noteText)}
            variant="hud"
          />
        </section>

        {/* Center Interactive Zone: Active Rest Timer OR One-Handed Set Logger */}
        {restActive ? (
          <section
            aria-label="Stoper przerwy między seriami"
            className="glass-card rounded-3xl border-[#22D3EE]/35 p-5 flex flex-col items-center justify-center gap-4 my-auto"
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#22D3EE]">
              <Clock className="w-4 h-4" aria-hidden="true" />
              <span>{restFinished ? 'Przerwa zakończona' : 'Czas przerwy'}</span>
            </div>

            {/* Large Countdown Ring */}
            <div className="relative w-48 h-48 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 196 196" aria-hidden="true">
                <circle
                  cx="98"
                  cy="98"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="10"
                />
                <circle
                  cx="98"
                  cy="98"
                  r={ringRadius}
                  fill="none"
                  stroke={restFinished ? '#10B981' : '#22D3EE'}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-500 ease-linear"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span
                  data-testid="hud-rest-countdown"
                  className={`text-[42px] leading-none font-mono font-extrabold tabular-nums tracking-tight ${
                    restFinished ? 'text-[#10B981]' : 'text-white'
                  }`}
                >
                  {formatRestTimer(restRemainingSec)}
                </span>
                <span className="text-[11px] text-zinc-400 mt-1.5">
                  {restFinished ? 'Kolejna seria!' : `Po serii ${setsCompleted}`}
                </span>
              </div>
            </div>

            {/* Thumb-friendly -15s / +15s / Pomiń controls */}
            <div className="grid grid-cols-3 gap-2.5 w-full">
              <button
                type="button"
                onClick={() => adjustRestTimer(-15)}
                className="min-h-[52px] rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] active:scale-[0.98] border border-white/[0.12] font-mono tabular-nums text-sm font-bold text-white transition-all"
              >
                -15s
              </button>
              <button
                type="button"
                onClick={() => adjustRestTimer(15)}
                className="min-h-[52px] rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] active:scale-[0.98] border border-white/[0.12] font-mono tabular-nums text-sm font-bold text-[#22D3EE] transition-all"
              >
                +15s
              </button>
              <button
                type="button"
                onClick={handleSkipRest}
                className="min-h-[52px] rounded-2xl bg-[#FF5E3A]/18 hover:bg-[#FF5E3A]/28 active:scale-[0.98] border border-[#FF5E3A]/45 text-sm font-bold text-[#FF8C73] flex items-center justify-center gap-1.5 transition-all"
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
                <span>Pomiń</span>
              </button>
            </div>

            {restFinished && (
              <button
                type="button"
                onClick={handleSkipRest}
                className="pf-primary-btn w-full min-h-[52px] rounded-2xl text-sm font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-[0_8px_28px_-6px_rgba(255,94,58,0.6)]"
              >
                <Check className="w-5 h-5" aria-hidden="true" />
                <span>Gotowy — kolejna seria</span>
              </button>
            )}
          </section>
        ) : (
          <section aria-label="Wprowadzanie serii" className="space-y-3.5 my-auto">
            {/* Voice Quick-Log Live Listening & Confirmation */}
            <VoiceListeningIndicator
              listening={hudVoice.listening}
              interimTranscript={hudVoice.interimTranscript}
              hintPolish='Powiedz np. „80 kilo, 8 powtórzeń”'
              onStop={hudVoice.stopListening}
              onCancel={hudVoice.cancelListening}
            />

            <VoiceErrorNotice
              message={hudVoice.error}
              onDismiss={hudVoice.clearError}
            />

            {voiceSetPrompt && (
              voiceSetPrompt.unmatched ? (
                <div
                  role="status"
                  className="rounded-2xl bg-[#F59E0B]/12 border border-[#F59E0B]/35 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-[#FDE68A]"
                >
                  <span>
                    Nie rozpoznałem wartości w „{voiceSetPrompt.transcript}”. Powiedz np. „80 kilo, 8 powtórzeń”.
                  </span>
                  <button
                    type="button"
                    onClick={() => setVoiceSetPrompt(null)}
                    aria-label="Zamknij komunikat głosowy"
                    className="text-zinc-400 hover:text-white shrink-0"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div
                  role="status"
                  className="rounded-2xl bg-[#10B981]/14 border border-[#10B981]/45 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <span className="text-zinc-100">
                    Wypełniono głosem:{' '}
                    <strong className="font-mono tabular-nums text-[#6EE7B7]">
                      {weightInput} kg × {repsInput} powt.
                    </strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={loggingSet}
                      onClick={() => {
                        setVoiceSetPrompt(null);
                        void handleCompleteSet();
                      }}
                      className="min-h-[34px] px-3 rounded-xl bg-[#10B981]/25 hover:bg-[#10B981]/35 border border-[#10B981]/55 text-xs font-bold text-[#6EE7B7] inline-flex items-center gap-1 transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Potwierdź i zalicz</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVoiceSetPrompt(null)}
                      aria-label="Zamknij podgląd głosu"
                      className="min-h-[34px] min-w-[34px] rounded-xl text-zinc-400 hover:text-white flex items-center justify-center"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )
            )}

            {/* Quiet Last-Session Hint + 1-Tap Copy Previous Set */}
            {(lastSessionHint || copyPrevTarget) && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                {lastSessionHint ? (
                  <span className="font-mono tabular-nums text-zinc-500">
                    {lastSessionHint.isFromToday ? 'Poprz. seria:' : 'Poprz. sesja:'}{' '}
                    <span className="text-zinc-300">
                      {formatWeightKg(lastSessionHint.weightKg)} kg × {lastSessionHint.reps}
                    </span>
                  </span>
                ) : (
                  <span />
                )}

                {copyPrevTarget && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setWeightInput(formatWeightKg(copyPrevTarget.weightKg));
                      setRepsInput(String(copyPrevTarget.reps));
                    }}
                    className="min-h-[34px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-medium text-zinc-200 hover:text-white inline-flex items-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                    <span>Kopiuj z poprzedniej serii</span>
                  </button>
                )}
              </div>
            )}

            {/* Weight Stepper Card */}
            <div className="glass-card rounded-3xl p-4 space-y-2 border-white/[0.12]">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="hud-weight-input"
                  className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A855F7]"
                >
                  Ciężar (kg)
                </label>
                <div className="flex items-center gap-1.5">
                  <VoiceMicButton
                    listening={hudVoice.listening}
                    supported={hudVoice.supported}
                    size="hud"
                    label="Głos"
                    listeningLabel="Słucham..."
                    ariaLabel="Szybki wpis głosowy ciężaru i powtórzeń"
                    title='Powiedz np. „80 kilo, 8 powtórzeń”'
                    onClick={() => {
                      setVoiceSetPrompt(null);
                      hudVoice.toggleListening();
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      setPlateCalcOpen(true);
                    }}
                    title="Kalkulator talerzy"
                    aria-label="Kalkulator talerzy"
                    className="min-h-[36px] px-2.5 rounded-xl bg-[#A855F7]/15 hover:bg-[#A855F7]/26 active:scale-95 border border-[#A855F7]/40 text-xs font-semibold text-[#E9D5FF] inline-flex items-center gap-1.5 transition-all shrink-0"
                  >
                    <Calculator className="w-3.5 h-3.5 text-[#C084FC]" aria-hidden="true" />
                    <span>Talerze</span>
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => adjustWeight(-2.5)}
                  aria-label="Zmniejsz ciężar o 2.5 kg"
                  className="min-h-[56px] min-w-[64px] rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.12] flex flex-col items-center justify-center text-white transition-all shrink-0"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                  <span className="text-[11px] font-mono text-zinc-300">-2.5</span>
                </button>
                <input
                  id="hud-weight-input"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min={0}
                  max={500}
                  placeholder={lastSessionHint ? formatWeightKg(lastSessionHint.weightKg) : undefined}
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="w-full min-h-[56px] rounded-2xl bg-black/55 border border-white/[0.14] text-center font-mono tabular-nums text-3xl font-extrabold text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#A855F7]"
                />
                <button
                  type="button"
                  onClick={() => adjustWeight(2.5)}
                  aria-label="Zwiększ ciężar o 2.5 kg"
                  className="min-h-[56px] min-w-[64px] rounded-2xl bg-[#A855F7]/20 hover:bg-[#A855F7]/30 active:scale-95 border border-[#A855F7]/45 flex flex-col items-center justify-center text-white transition-all shrink-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span className="text-[11px] font-mono text-[#E9D5FF]">+2.5</span>
                </button>
              </div>
            </div>

            {/* Reps Stepper Card */}
            <div className="glass-card rounded-3xl p-4 space-y-2 border-white/[0.12]">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="hud-reps-input"
                  className="text-xs font-semibold uppercase tracking-[0.14em] text-[#22D3EE]"
                >
                  Powtórzenia
                </label>
                <span className="text-[11px] text-zinc-500 font-mono">
                  zakres: {currentExercise.reps}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => adjustReps(-1)}
                  aria-label="Zmniejsz powtórzenia o 1"
                  className="min-h-[56px] min-w-[64px] rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.12] flex flex-col items-center justify-center text-white transition-all shrink-0"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                  <span className="text-[11px] font-mono text-zinc-300">-1</span>
                </button>
                <input
                  id="hud-reps-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={200}
                  placeholder={lastSessionHint ? String(lastSessionHint.reps) : undefined}
                  value={repsInput}
                  onChange={(e) => setRepsInput(e.target.value)}
                  className="w-full min-h-[56px] rounded-2xl bg-black/55 border border-white/[0.14] text-center font-mono tabular-nums text-3xl font-extrabold text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#22D3EE]"
                />
                <button
                  type="button"
                  onClick={() => adjustReps(1)}
                  aria-label="Zwiększ powtórzenia o 1"
                  className="min-h-[56px] min-w-[64px] rounded-2xl bg-[#22D3EE]/18 hover:bg-[#22D3EE]/28 active:scale-95 border border-[#22D3EE]/45 flex flex-col items-center justify-center text-white transition-all shrink-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span className="text-[11px] font-mono text-[#A5F3FC]">+1</span>
                </button>
              </div>
            </div>

            {/* Huge Neon ZALICZ SERIĘ CTA */}
            <button
              type="button"
              disabled={loggingSet}
              onClick={() => void handleCompleteSet()}
              className="pf-primary-btn w-full min-h-[64px] rounded-3xl text-base sm:text-lg font-extrabold tracking-wider uppercase flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all disabled:opacity-60"
            >
              {loggingSet ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  <span>Zapisuję serię...</span>
                </>
              ) : (
                <>
                  <Check className="w-6 h-6 stroke-[2.75]" aria-hidden="true" />
                  <span>ZALICZ SERIĘ</span>
                </>
              )}
            </button>
          </section>
        )}

        {/* Technical Cue Footer Hint */}
        {currentExercise.cue && (
          <p className="text-xs text-zinc-400 text-center leading-relaxed px-2">
            {currentExercise.cue}
          </p>
        )}
      </div>

      {/* Bottom One-Handed Exercise Navigation Bar */}
      <footer className="relative z-10 shrink-0 border-t border-white/[0.08] bg-[#0B0B0F]/95 backdrop-blur-xl px-3.5 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))]">
        <div className="max-w-lg mx-auto grid grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] gap-2.5">
          <button
            type="button"
            disabled={safeIdx <= 0}
            onClick={() => handleNavigateExercise(safeIdx - 1)}
            className="min-h-[50px] px-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-[13px] sm:text-sm font-semibold text-white flex items-center justify-center gap-1 transition-colors disabled:opacity-35 whitespace-nowrap"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Poprzednie</span>
          </button>

          {safeIdx < exercises.length - 1 ? (
            <button
              type="button"
              onClick={() => handleNavigateExercise(safeIdx + 1)}
              className="min-h-[50px] px-2.5 rounded-2xl bg-white/[0.09] hover:bg-white/[0.15] border border-white/[0.14] text-[13px] sm:text-sm font-semibold text-white flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
            >
              <span>Następne ćwiczenie</span>
              <ChevronRight className="w-4 h-4 shrink-0 text-[#FF5E3A]" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (onFinishWorkout) {
                  void onFinishWorkout();
                } else {
                  onClose();
                }
              }}
              className="min-h-[50px] px-2.5 rounded-2xl bg-[#10B981]/20 hover:bg-[#10B981]/30 border border-[#10B981]/45 text-[13px] sm:text-sm font-bold text-[#34D399] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Zakończ trening</span>
            </button>
          )}
        </div>
      </footer>

      {/* Plate Calculator & Warmup Bottom Sheet */}
      <PlateCalculatorSheet
        open={plateCalcOpen}
        exerciseName={currentExercise.name}
        initialWeightKg={parseFloat(weightInput.replace(',', '.')) || 0}
        onClose={() => setPlateCalcOpen(false)}
        onApplyWeight={(nextWeightKg) => {
          setWeightInput(formatWeightKg(nextWeightKg));
        }}
      />
    </div>
  );

  if (typeof document === 'undefined') return hudContent;
  return createPortal(hudContent, document.body);
};
