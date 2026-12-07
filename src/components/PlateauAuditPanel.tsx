import React from 'react';
import { AlertTriangle, RefreshCw, Sparkles, X } from 'lucide-react';
import type { PlateauAuditResponse } from '../types/app';
import { formatWeightKg } from '../utils/exerciseStats';
import { formatShortPolishDate, type ExercisePlateauInfo } from '../utils/plateauDeload';

interface PlateauAuditPanelProps {
  plateau: ExercisePlateauInfo;
  audit: PlateauAuditResponse | undefined;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
}

export const PlateauAuditPanel: React.FC<PlateauAuditPanelProps> = ({
  plateau,
  audit,
  loading,
  error,
  onRetry,
  onClose,
}) => {
  return (
    <div
      role="region"
      aria-label={`Mini-audyt zastoju AI dla ${plateau.exerciseName}`}
      className="rounded-2xl bg-[#18130B]/92 border border-[#F59E0B]/35 p-3.5 space-y-3"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#FBBF24]">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Mini-audyt zastoju (AI)</span>
          </div>
          <p className="text-xs text-zinc-300 leading-snug">{plateau.summaryPolish}</p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Zamknij audyt zastoju"
          className="min-h-[32px] min-w-[32px] rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-zinc-400 hover:text-white flex items-center justify-center transition-colors shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Last stagnant sessions timeline */}
      <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums text-[11px]">
        {plateau.recentSessions.slice(-3).map((s, idx) => (
          <span
            key={`${s.dateKey}_${idx}`}
            className="px-2 py-0.5 rounded-lg bg-black/40 border border-white/[0.07] text-zinc-300"
          >
            {formatShortPolishDate(s.dateKey)}:{' '}
            <strong className="text-white">
              {s.weightKg > 0 ? `${formatWeightKg(s.weightKg)} kg` : 'MC'} × {s.reps}
            </strong>
          </span>
        ))}
      </div>

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-2 py-1" aria-busy="true">
          <div className="flex items-center gap-2 text-xs text-[#FCD34D]">
            <Sparkles className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
            <span>Gemini analizuje historię serii i dobiera 2 sposoby przełamania...</span>
          </div>
          <div className="h-14 rounded-xl pf-skeleton" />
          <div className="h-14 rounded-xl pf-skeleton" />
        </div>
      )}

      {/* Error state */}
      {!loading && error && (
        <div className="rounded-xl bg-[#FF5E3A]/12 border border-[#FF5E3A]/35 p-2.5 flex items-center justify-between gap-2 text-xs text-[#FF9E88]">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white font-semibold inline-flex items-center gap-1 shrink-0"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            <span>Ponów</span>
          </button>
        </div>
      )}

      {/* Gemini 2-strategy output */}
      {!loading && !error && audit && (
        <div className="space-y-2.5">
          <p className="text-xs text-zinc-200 leading-relaxed bg-black/30 border border-white/[0.06] rounded-xl px-3 py-2">
            {audit.diagnosis}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {audit.suggestions.map((opt, idx) => (
              <div
                key={`${opt.title}_${idx}`}
                className="rounded-xl bg-white/[0.04] border border-[#F59E0B]/25 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
                    Opcja {idx + 1}
                  </span>
                </div>
                <p className="text-xs font-bold text-white leading-snug">{opt.title}</p>
                {opt.actionSummary && (
                  <p className="text-[11px] font-mono tabular-nums font-semibold text-[#67E8F9]">
                    {opt.actionSummary}
                  </p>
                )}
                <p className="text-xs text-zinc-300 leading-relaxed">{opt.details}</p>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1 transition-colors"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              <span>Odśwież audyt</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
