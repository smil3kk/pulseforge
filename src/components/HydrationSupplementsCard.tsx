import React, { useEffect, useState } from 'react';
import { Check, Coffee, Droplets, Pill, Plus } from 'lucide-react';
import type { DailyHydration, SupplementKey } from '../types/app';
import {
  calculateWaterProgress,
  formatLitersPolish,
  getLateCaffeineSummary,
  getTotalCaffeineMg,
  isLateCaffeineEntry,
} from '../utils/hydration';
import { triggerHaptic } from '../utils/haptics';

interface HydrationSupplementsCardProps {
  hydration: DailyHydration;
  onAddWater: (deltaMl: number) => Promise<void>;
  onAddCaffeine: (mg: number) => Promise<void>;
  onToggleSupplement: (supplement: SupplementKey) => Promise<void>;
}

const WATER_PRESETS = [250, 500] as const;
const CAFFEINE_PRESETS = [100, 200] as const;

export const HydrationSupplementsCard: React.FC<HydrationSupplementsCardProps> = ({
  hydration,
  onAddWater,
  onAddCaffeine,
  onToggleSupplement,
}) => {
  const [mounted, setMounted] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const water = calculateWaterProgress(hydration.waterMl, hydration.waterGoalMl);
  const totalCaffeineMg = getTotalCaffeineMg(hydration.caffeineLogs);
  const lateCaffeine = getLateCaffeineSummary(hydration.caffeineLogs);
  const lastCaffeine =
    hydration.caffeineLogs.length > 0
      ? hydration.caffeineLogs[hydration.caffeineLogs.length - 1]
      : null;

  const takenCount =
    Number(hydration.creatineTaken) +
    Number(hydration.citrullineTaken) +
    Number(hydration.wpcTaken);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    if (busyAction) return;
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  const supplements: Array<{
    key: SupplementKey;
    label: string;
    detail?: string;
    active: boolean;
    activeClass: string;
    iconClass: string;
  }> = [
    {
      key: 'creatine',
      label: 'Kreatyna (5g)',
      active: hydration.creatineTaken,
      activeClass: 'bg-[#10B981]/14 border-[#10B981]/45 text-white',
      iconClass: 'bg-[#10B981] text-[#051410]',
    },
    {
      key: 'citrulline',
      label: 'Cytrulina (przed treningiem)',
      active: hydration.citrullineTaken,
      activeClass: 'bg-[#06B6D4]/14 border-[#06B6D4]/45 text-white',
      iconClass: 'bg-[#06B6D4] text-[#051418]',
    },
    {
      key: 'wpc',
      label: 'Białko WPC (1 miarka)',
      detail: '120 kcal · 24g B',
      active: hydration.wpcTaken,
      activeClass: 'bg-[#A855F7]/16 border-[#A855F7]/50 text-white',
      iconClass: 'bg-[#A855F7] text-white',
    },
  ];

  return (
    <section
      aria-label="Nawodnienie i Suple"
      className="glass-card rounded-3xl p-5 sm:p-6 space-y-5 border border-[#06B6D4]/20"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#06B6D4]/12 border border-[#06B6D4]/30 flex items-center justify-center shrink-0">
            <Droplets className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-white leading-tight">
              Nawodnienie i Suple
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Woda, kofeina i codzienna suplementacja
            </p>
          </div>
        </div>
        <span className="font-mono tabular-nums text-xs text-zinc-400 shrink-0">
          Suple {takenCount}/3
        </span>
      </div>

      {/* Woda + Kofeina compact split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Woda */}
        <div className="lg:col-span-7 rounded-2xl bg-black/35 border border-white/[0.07] p-4 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Droplets className="w-4 h-4 text-[#22D3EE] shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-zinc-300">Woda</span>
            </div>
            <div className="flex items-baseline gap-2 font-mono tabular-nums">
              <span
                data-testid="water-intake-value"
                className="text-base sm:text-lg font-bold text-white"
              >
                {formatLitersPolish(water.waterMl)} / {formatLitersPolish(water.goalMl)} L
              </span>
              <span className="text-xs font-semibold text-[#22D3EE]">{water.pct}%</span>
            </div>
          </div>

          <div
            role="progressbar"
            aria-label="Postęp dziennego nawodnienia"
            aria-valuenow={water.waterMl}
            aria-valuemin={0}
            aria-valuemax={water.goalMl}
            className="h-2.5 w-full rounded-full bg-white/[0.07] overflow-hidden border border-white/[0.05]"
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${mounted ? water.pct : 0}%`,
                background: 'linear-gradient(90deg, #06B6D4 0%, #38BDF8 100%)',
                boxShadow: '0 0 12px rgba(34, 211, 238, 0.45)',
                transition: 'width 550ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] font-mono tabular-nums text-zinc-400">
              {water.remainingMl > 0
                ? `Do celu: ${water.remainingMl} ml`
                : 'Dzienny cel wody osiągnięty!'}
            </span>
            <div className="flex items-center gap-2">
              {WATER_PRESETS.map((ml) => (
                <button
                  key={ml}
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => {
                    triggerHaptic(15);
                    void runAction(`water-${ml}`, () => onAddWater(ml));
                  }}
                  aria-label={`Dodaj ${ml} ml wody`}
                  className="min-h-[42px] px-3 py-1.5 rounded-xl bg-[#06B6D4]/12 hover:bg-[#06B6D4]/22 active:scale-[0.98] border border-[#06B6D4]/30 text-xs font-mono tabular-nums font-semibold text-[#67E8F9] flex items-center gap-1 transition-all disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{ml} ml</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Kofeina */}
        <div className="lg:col-span-5 rounded-2xl bg-black/35 border border-white/[0.07] p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Coffee className="w-4 h-4 text-[#F59E0B] shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-zinc-300">Kofeina</span>
              </div>
              <span
                data-testid="caffeine-total-value"
                className="font-mono tabular-nums text-base sm:text-lg font-bold text-white"
              >
                {totalCaffeineMg} mg
              </span>
            </div>

            {hydration.caffeineLogs.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {hydration.caffeineLogs.slice(-4).map((entry) => {
                  const late = isLateCaffeineEntry(entry);
                  return (
                    <span
                      key={entry.id}
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-mono tabular-nums border ${
                        late
                          ? 'bg-[#F59E0B]/12 border-[#F59E0B]/35 text-[#FCD34D]'
                          : 'bg-white/[0.05] border-white/[0.08] text-zinc-300'
                      }`}
                    >
                      {entry.timeLabel} · +{entry.mg} mg
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] text-zinc-500">
                Brak wpisów dziś · zapisuje godzinę dawki
              </p>
            )}

            {lateCaffeine.hasLateCaffeine && lastCaffeine && (
              <p className="text-[11px] text-[#FCD34D]/90">
                Dawka po 16:00 ({lateCaffeine.latestTimeLabel}) — sprawdź wpływ w zakładce Sen.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            {CAFFEINE_PRESETS.map((mg) => (
              <button
                key={mg}
                type="button"
                disabled={busyAction !== null}
                onClick={() => void runAction(`caf-${mg}`, () => onAddCaffeine(mg))}
                aria-label={`Dodaj ${mg} mg kofeiny`}
                className="min-h-[42px] px-3 py-1.5 rounded-xl bg-[#F59E0B]/10 hover:bg-[#F59E0B]/20 active:scale-[0.98] border border-[#F59E0B]/30 text-xs font-mono tabular-nums font-semibold text-[#FCD34D] flex items-center justify-center gap-1 transition-all disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{mg} mg</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Suplementy (daily toggle chips) */}
      <div className="space-y-2.5 pt-1 border-t border-white/[0.07]">
        <div className="flex items-center justify-between gap-2 pt-2">
          <div className="flex items-center gap-2">
            <Pill className="w-4 h-4 text-[#A855F7]" aria-hidden="true" />
            <span className="text-xs font-semibold text-zinc-300">Suplementy</span>
          </div>
          {hydration.wpcTaken && (
            <span className="text-[11px] text-[#C084FC] font-medium">
              WPC zapisane w dzienniku jedzenia
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {supplements.map((item) => (
            <button
              key={item.key}
              type="button"
              role="switch"
              aria-checked={item.active}
              disabled={busyAction !== null}
              onClick={() =>
                void runAction(`sup-${item.key}`, () => onToggleSupplement(item.key))
              }
              className={`min-h-[46px] px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-2.5 text-left transition-all active:scale-[0.98] disabled:opacity-50 ${
                item.active
                  ? item.activeClass
                  : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.09] text-zinc-300'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs sm:text-[13px] font-semibold leading-snug truncate">
                  {item.label}
                </p>
                {item.detail && (
                  <p className="text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
                    {item.detail}
                  </p>
                )}
              </div>
              <span
                aria-hidden="true"
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                  item.active
                    ? `${item.iconClass} border-transparent`
                    : 'bg-black/40 border-white/[0.14] text-transparent'
                }`}
              >
                <Check className="w-3.5 h-3.5" strokeWidth={2.8} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
