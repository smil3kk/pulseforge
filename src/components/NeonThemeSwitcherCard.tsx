import React, { useState } from 'react';
import { Check, Palette } from 'lucide-react';
import type { NeonThemeId } from '../types/app';
import { triggerHaptic } from '../utils/haptics';
import { NEON_THEME_PRESETS } from '../utils/neonTheme';

interface NeonThemeSwitcherCardProps {
  currentTheme: NeonThemeId;
  onSelectTheme: (theme: NeonThemeId) => Promise<void>;
}

export const NeonThemeSwitcherCard: React.FC<NeonThemeSwitcherCardProps> = ({
  currentTheme,
  onSelectTheme,
}) => {
  const [savingTheme, setSavingTheme] = useState<NeonThemeId | null>(null);

  const handleSelect = async (themeId: NeonThemeId) => {
    if (themeId === currentTheme || savingTheme) return;
    triggerHaptic(15);
    setSavingTheme(themeId);
    try {
      await onSelectTheme(themeId);
    } finally {
      setSavingTheme(null);
    }
  };

  return (
    <section
      aria-label="Motyw Neonowy"
      className="glass-card rounded-3xl p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold text-white">Motyw Neonowy</h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Zmień główny akcent świetlny aplikacji. Wybór zapisuje się automatycznie na Twoim urządzeniu i koncie.
          </p>
        </div>
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
          style={{
            background: 'var(--pf-accent-soft)',
            borderColor: 'var(--pf-accent-border)',
            color: 'var(--pf-accent)',
          }}
        >
          <Palette className="w-4 h-4" aria-hidden="true" />
        </div>
      </div>

      <div
        className="grid grid-cols-2 gap-2.5"
        role="radiogroup"
        aria-label="Wybór motywu neonowego"
      >
        {NEON_THEME_PRESETS.map((preset) => {
          const isSelected = currentTheme === preset.id;
          const isBusy = savingTheme === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={savingTheme !== null && !isSelected}
              onClick={() => void handleSelect(preset.id)}
              className={`relative min-h-[78px] p-3 rounded-2xl border text-left transition-all active:scale-[0.98] flex flex-col justify-between gap-2 ${
                isSelected
                  ? 'bg-white/[0.09] text-white'
                  : 'bg-black/40 border-white/[0.08] text-zinc-300 hover:bg-white/[0.06] hover:border-white/[0.16]'
              }`}
              style={
                isSelected
                  ? {
                      borderColor: preset.accentHex,
                      boxShadow: `0 0 22px -6px ${preset.accentHex}88`,
                    }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  aria-hidden="true"
                  className="h-3 w-12 rounded-full shrink-0"
                  style={{
                    background: preset.swatchGradient,
                    boxShadow: `0 0 12px ${preset.accentHex}66`,
                  }}
                />
                {isSelected && (
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: preset.accentHex,
                      color:
                        preset.id === 'cyber-lime' || preset.id === 'ice-cyan'
                          ? '#09090B'
                          : '#FFFFFF',
                    }}
                  >
                    <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <p className="text-xs sm:text-[13px] font-bold text-white leading-snug truncate">
                  {preset.label}
                </p>
                <p className="text-[11px] text-zinc-400 leading-tight truncate mt-0.5">
                  {isBusy ? 'Zapisywanie...' : preset.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
