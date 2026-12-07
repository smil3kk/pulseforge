import React, { useState } from 'react';
import { BatteryCharging, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { DeloadModeState } from '../types/app';
import { triggerHaptic } from '../utils/haptics';
import {
  formatShortPolishDate,
  getDeloadDaysRemaining,
  isDeloadModeActive,
  type SystemicFatigueReport,
} from '../utils/plateauDeload';

interface DeloadBannerProps {
  todayKey: string;
  deloadMode?: DeloadModeState;
  fatigueReport: SystemicFatigueReport;
  onActivateDeload: () => Promise<void>;
  onDeactivateDeload: () => Promise<void>;
}

export const DeloadBanner: React.FC<DeloadBannerProps> = ({
  todayKey,
  deloadMode,
  fatigueReport,
  onActivateDeload,
  onDeactivateDeload,
}) => {
  const [busy, setBusy] = useState(false);
  const [dismissedToday, setDismissedToday] = useState(false);

  const active = isDeloadModeActive(deloadMode, todayKey);
  const daysRemaining = getDeloadDaysRemaining(deloadMode, todayKey);

  const handleActivate = async () => {
    if (busy) return;
    triggerHaptic(15);
    setBusy(true);
    try {
      await onActivateDeload();
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    if (busy) return;
    triggerHaptic(12);
    setBusy(true);
    try {
      await onDeactivateDeload();
    } finally {
      setBusy(false);
    }
  };

  if (active && deloadMode) {
    const daysLabel = daysRemaining === 1 ? '1 dzień' : `${daysRemaining} dni`;
    return (
      <section
        aria-label="Aktywny Tryb Deload"
        className="glass-card rounded-3xl border border-[#10B981]/35 p-4 sm:p-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#10B981]/18 border border-[#10B981]/45 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-5 h-5 text-[#34D399]" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#34D399]">
                  TRYB DELOAD
                </span>
                <span className="font-mono tabular-nums text-[11px] text-zinc-300">
                  · pozostało {daysLabel} (do {formatShortPolishDate(deloadMode.endsAtDateKey)})
                </span>
              </div>
              <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                Docelowe serie i ciężary są automatycznie obniżone o{' '}
                <strong className="font-mono tabular-nums text-[#6EE7B7]">
                  ~{deloadMode.reductionPct}%
                </strong>{' '}
                dla pełnej regeneracji układu nerwowego. Twój bazowy plan pozostaje nienaruszony.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDeactivate()}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.14] text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <X className="w-4 h-4 text-zinc-300" aria-hidden="true" />
            )}
            <span>Zakończ wcześniej</span>
          </button>
        </div>
      </section>
    );
  }

  if (!fatigueReport.shouldSuggestDeload || dismissedToday) {
    return null;
  }

  return (
    <section
      aria-label="Sugerowany Tydzień Deload"
      className="glass-card rounded-3xl border border-[#F59E0B]/35 p-4 sm:p-5"
    >
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#F59E0B]/16 border border-[#F59E0B]/45 flex items-center justify-center shrink-0 mt-0.5">
              <BatteryCharging className="w-5 h-5 text-[#FBBF24]" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FBBF24]">
                Detektor zmęczenia (AI)
              </p>
              <h2 className="text-base sm:text-lg font-bold text-white leading-tight">
                Sugerowany Tydzień Deload
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                {fatigueReport.reasonPolish} Krótka redukcja objętości i ciężarów o ~28% przez 7 dni przyspieszy superkompensację.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDismissedToday(true)}
            aria-label="Ukryj sugestię Deload na dziś"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-zinc-400 hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-xs text-zinc-300">
            <span>
              Sen 7 dni:{' '}
              <strong className="text-[#FBBF24]">
                {fatigueReport.avgSleepReadinessPct !== null
                  ? `${fatigueReport.avgSleepReadinessPct}%`
                  : 'brak'}
              </strong>
            </span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span>
              Treningi 7 dni:{' '}
              <strong className="text-white">{fatigueReport.workoutsLast7Days}</strong>
            </span>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleActivate()}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#10B981]/20 hover:bg-[#10B981]/30 active:scale-[0.98] border border-[#10B981]/50 text-xs sm:text-sm font-bold text-[#6EE7B7] inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap disabled:opacity-60"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Aktywuję...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                <span>Włącz Tryb Deload (7 dni)</span>
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
};
