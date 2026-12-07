import React, { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Footprints,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { UserProfile } from '../types/app';
import type { ScienceMacroPlan } from '../utils/autopilot';

interface AutopilotToggleCardProps {
  profile: UserProfile;
  scienceMacroPlan: ScienceMacroPlan | null;
  syncing: boolean;
  syncMessage: string | null;
  syncError: string | null;
  onToggleAutopilot: (enabled: boolean) => Promise<void>;
  onRunAutopilotSync: () => Promise<void>;
}

const TRIGGER_LABELS: Record<string, string> = {
  toggle: 'Włączenie Autopilota',
  weight: 'Nowy pomiar wagi',
  goal: 'Zmiana celu / parametrów',
  weekly: 'Tygodniowa korekta',
  ai_sync: 'Synchronizacja Gemini AI',
};

export const AutopilotToggleCard: React.FC<AutopilotToggleCardProps> = ({
  profile,
  scienceMacroPlan,
  syncing,
  syncMessage,
  syncError,
  onToggleAutopilot,
  onRunAutopilotSync,
}) => {
  const [toggling, setToggling] = useState(false);
  const enabled = Boolean(profile.autopilotEnabled);
  const state = profile.autopilotState;

  const handleToggle = async () => {
    if (toggling || syncing) return;
    setToggling(true);
    try {
      await onToggleAutopilot(!enabled);
    } catch {
      // Błąd zapisu jest obsługiwany i wyświetlany jako komunikat toast w App.tsx
    } finally {
      setToggling(false);
    }
  };

  const bmrDisplay = state?.bmrKcal ?? scienceMacroPlan?.bmrKcal ?? null;
  const tdeeDisplay = state?.tdeeKcal ?? scienceMacroPlan?.tdeeKcal ?? null;
  const avgStepsDisplay = state?.avgSteps7d ?? scienceMacroPlan?.avgSteps7d ?? profile.dailyStepsGoal;
  const goalDeltaDisplay = state?.goalDeltaKcal ?? scienceMacroPlan?.goalDeltaKcal ?? 0;
  const proteinPerKgDisplay = scienceMacroPlan?.proteinPerKg ?? 2.0;

  return (
    <section
      aria-label="Tryb Autopilot AI (Auto-przeliczanie)"
      className="glass-card rounded-3xl p-5 sm:p-6 space-y-4 transition-colors"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2">
            <Cpu className={`w-4 h-4 shrink-0 ${enabled ? 'text-emerald-400' : 'text-zinc-400'}`} />
            <span
              className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${
                enabled ? 'text-emerald-400' : 'text-zinc-400'
              }`}
            >
              {enabled ? 'Autopilot AI · Aktywny' : 'Autopilot AI · Wyłączony'}
            </span>
          </div>
          <h2 className="text-lg font-bold text-white leading-snug">
            Tryb Autopilot AI (Auto-przeliczanie)
          </h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Automatycznie przelicza kalorie i makro na Dzień Treningowy oraz Nietreningowy (Mifflin-St Jeor + średnia kroków 7 dni + normy ISSN) i dopasowuje gotowość treningową.
          </p>
        </div>

        {/* Master Switch */}
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Przełącz Tryb Autopilot AI (Auto-przeliczanie)"
          disabled={toggling || syncing}
          onClick={handleToggle}
          className={`relative shrink-0 mt-1 w-14 h-8 rounded-xl border transition-colors duration-200 flex items-center px-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-60 ${
            enabled
              ? 'bg-emerald-500/20 border-emerald-500/50'
              : 'bg-[#0B0B0E] border-white/[0.12]'
          }`}
        >
          <span
            className={`w-6 h-6 rounded-lg flex items-center justify-center transition-transform duration-200 ${
              enabled
                ? 'translate-x-6 bg-emerald-400 text-[#0B0B0E]'
                : 'translate-x-0 bg-zinc-500 text-[#0B0B0E]'
            }`}
          >
            {toggling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          </span>
        </button>
      </div>

      {/* Verified Science Formula Row */}
      {bmrDisplay !== null && tdeeDisplay !== null && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-2xl bg-[#0B0B0E]/75 border border-white/[0.06] px-3 py-2.5">
            <p className="text-[11px] text-zinc-400">BMR (Mifflin-St Jeor)</p>
            <p className="text-sm font-mono font-bold tabular-nums text-white mt-0.5">
              {bmrDisplay} kcal
            </p>
          </div>
          <div className="rounded-2xl bg-[#0B0B0E]/75 border border-white/[0.06] px-3 py-2.5">
            <p className="text-[11px] text-zinc-400">TDEE (z krokami)</p>
            <p className="text-sm font-mono font-bold tabular-nums text-white mt-0.5">
              {tdeeDisplay} kcal
            </p>
          </div>
          <div className="rounded-2xl bg-[#0B0B0E]/75 border border-white/[0.06] px-3 py-2.5">
            <p className="text-[11px] text-zinc-400 flex items-center gap-1">
              <Footprints className="w-3 h-3 text-emerald-400" />
              <span>Śr. kroki (7 dni)</span>
            </p>
            <p className="text-sm font-mono font-bold tabular-nums text-white mt-0.5">
              {avgStepsDisplay.toLocaleString('pl-PL')}
            </p>
          </div>
          <div className="rounded-2xl bg-[#0B0B0E]/75 border border-white/[0.06] px-3 py-2.5">
            <p className="text-[11px] text-zinc-400">ISSN / Bilans celu</p>
            <p className="text-sm font-mono font-bold tabular-nums text-zinc-200 mt-0.5">
              {proteinPerKgDisplay.toFixed(1).replace('.', ',')} g/kg ·{' '}
              {goalDeltaDisplay > 0 ? `+${goalDeltaDisplay}` : goalDeltaDisplay} kcal
            </p>
          </div>
        </div>
      )}

      {/* Last Autopilot Log Note */}
      {state?.lastNote && (
        <div className="rounded-2xl bg-[#0B0B0E]/75 border border-white/[0.08] px-3.5 py-2.5 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-zinc-200">
              {TRIGGER_LABELS[state.lastTrigger] || 'Ostatnia aktualizacja'}
            </span>
            <span className="font-mono text-zinc-500">{state.lastRecalcDateKey}</span>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">{state.lastNote}</p>
        </div>
      )}

      {/* Feedback & Manual Override Reassurance + One-Click AI Full Sync */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Pełna kontrola: w każdej chwili możesz wyłączyć Autopilota lub ręcznie nadpisać makro poniżej.</span>
        </p>

        <button
          type="button"
          onClick={onRunAutopilotSync}
          disabled={syncing || toggling}
          className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.10] border border-white/[0.10] text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          {syncing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-zinc-300" />
              <span>Synchronizuję (AI)…</span>
            </>
          ) : (
            <>
              <RefreshCw className="w-4 h-4 text-zinc-300" />
              <span>Przelicz wszystko teraz (AI)</span>
            </>
          )}
        </button>
      </div>

      {syncMessage && (
        <div className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/30 px-3.5 py-2.5 text-xs text-[#6EE7B7] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{syncMessage}</span>
        </div>
      )}

      {syncError && (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-200">
          {syncError}
        </div>
      )}
    </section>
  );
};
