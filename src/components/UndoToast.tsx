import React from 'react';
import { CheckCircle2, Loader2, RotateCcw, X } from 'lucide-react';
import { useUndo } from '../context/UndoContext';
import { triggerHaptic } from '../utils/haptics';

export const UndoToast: React.FC = () => {
  const { currentUndo, undoing, feedbackMessage, executeUndo, dismissUndo } = useUndo();

  if (!currentUndo && !feedbackMessage) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed z-[80] left-3 right-[4.5rem] sm:left-1/2 sm:right-auto sm:-translate-x-1/2 bottom-[calc(4.85rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 sm:max-w-md pointer-events-none"
    >
      {currentUndo ? (
        <div className="pointer-events-auto rounded-2xl bg-[#121216]/95 backdrop-blur-2xl border border-white/15 shadow-[0_14px_40px_rgba(0,0,0,0.75)] px-3.5 py-2.5 flex items-center justify-between gap-2.5">
          <span className="text-xs text-zinc-200 truncate min-w-0 flex-1">
            {currentUndo.label}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={undoing}
              onClick={() => {
                triggerHaptic(10);
                void executeUndo();
              }}
              className="min-h-[34px] px-2.5 rounded-xl bg-white/[0.11] hover:bg-white/[0.18] border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
            >
              {undoing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5 text-[var(--pf-accent)] shrink-0" aria-hidden="true" />
              )}
              <span>Cofnij ostatni wpis</span>
            </button>

            <button
              type="button"
              onClick={dismissUndo}
              aria-label="Zamknij powiadomienie cofania"
              className="w-7 h-7 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : feedbackMessage ? (
        <div className="pointer-events-auto w-fit max-w-full mx-auto rounded-full bg-[#121216]/95 backdrop-blur-2xl border border-[#10B981]/35 shadow-xl px-3.5 py-2 flex items-center gap-2 text-xs text-zinc-100">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
          <span className="truncate">{feedbackMessage}</span>
        </div>
      ) : null}
    </div>
  );
};
