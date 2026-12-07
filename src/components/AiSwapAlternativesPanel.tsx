import React from 'react';
import { ArrowRightLeft, Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import type { ExerciseAlternativeOption } from '../types/app';

interface AiSwapAlternativesPanelProps {
  exerciseName: string;
  muscleGroupLabel: string;
  alternatives: ExerciseAlternativeOption[] | undefined;
  loading: boolean;
  error: string | null;
  onSelect: (option: ExerciseAlternativeOption) => void;
  onRetry: () => void;
  onClose: () => void;
}

export const AiSwapAlternativesPanel: React.FC<AiSwapAlternativesPanelProps> = ({
  exerciseName,
  muscleGroupLabel,
  alternatives,
  loading,
  error,
  onSelect,
  onRetry,
  onClose,
}) => {
  return (
    <div
      role="region"
      aria-label={`Zamienniki AI dla ${exerciseName}`}
      className="rounded-2xl bg-[#101014] border border-white/[0.10] p-3.5 space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#67E8F9]">
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Zamień (AI) · {muscleGroupLabel}</span>
          </div>
          <p className="text-[11px] text-zinc-400">
            Zmiana dotyczy tylko dzisiejszej sesji — zapisany plan pozostaje bez zmian.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Zamknij propozycje zamienników AI"
          className="min-h-[30px] min-w-[30px] rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {loading && (
        <div className="flex items-center gap-2.5 py-2 text-xs text-zinc-300">
          <Loader2 className="w-4 h-4 animate-spin text-[#22D3EE] shrink-0" aria-hidden="true" />
          <span>Gemini dobiera 2 zamienniki sprzętowe dla partii: {muscleGroupLabel}...</span>
        </div>
      )}

      {!loading && error && (
        <div className="space-y-2">
          <p role="alert" className="text-xs text-[#FF8C73]">
            {error}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[34px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
            <span>Spróbuj ponownie</span>
          </button>
        </div>
      )}

      {!loading && !error && alternatives && alternatives.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {alternatives.map((alt, idx) => (
            <div
              key={`${alt.name}_${idx}`}
              className="rounded-xl bg-white/[0.04] border border-white/[0.09] p-3 flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-xs sm:text-sm font-bold text-white leading-snug">
                    {alt.name}
                  </h4>
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-md bg-[#22D3EE]/12 border border-[#22D3EE]/30 text-[#67E8F9] whitespace-nowrap">
                    {alt.equipment}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300 leading-relaxed">{alt.reason}</p>
                <p className="text-[11px] text-zinc-400 leading-snug">
                  <span className="text-zinc-500">Technika:</span> {alt.cue}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                <span className="font-mono tabular-nums text-[11px] text-zinc-400">
                  Zakres: <strong className="text-zinc-200">{alt.defaultReps}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onSelect(alt)}
                  className="min-h-[34px] px-3 rounded-xl bg-[#22D3EE]/18 hover:bg-[#22D3EE]/28 border border-[#22D3EE]/45 text-xs font-bold text-[#A5F3FC] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Zamień na dziś</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
