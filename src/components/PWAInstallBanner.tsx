import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { triggerHaptic } from '../utils/haptics';

const DISMISS_STORAGE_KEY = 'pulseforge_pwa_banner_dismissed_v1';

function readDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export const PWAInstallBanner: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => readDismissed());
  const [installing, setInstalling] = useState(false);

  if (isInstalled || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    triggerHaptic(15);
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  const handleInstall = async () => {
    if (installing) return;
    triggerHaptic(15);
    setInstalling(true);
    try {
      await install();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <section
      aria-label="Zainstaluj jako aplikację"
      className="relative overflow-hidden glass-card rounded-3xl p-4 sm:p-5 border"
      style={{
        borderColor: 'var(--pf-accent-border)',
        boxShadow: '0 10px 32px -16px var(--pf-accent-glow)',
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 w-40 h-40 rounded-full opacity-25 blur-2xl"
        style={{ background: 'var(--pf-btn-gradient)' }}
      />

      <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="flex items-start gap-3 min-w-0 pr-8 sm:pr-0">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border"
            style={{
              background: 'var(--pf-accent-soft)',
              borderColor: 'var(--pf-accent-border)',
              color: 'var(--pf-accent)',
            }}
          >
            <Smartphone className="w-5 h-5" aria-hidden="true" />
          </div>

          <div className="min-w-0 space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-white leading-tight">
              Zainstaluj jako aplikację
            </h2>

            {isInstallable ? (
              <p className="text-xs text-zinc-300 leading-relaxed">
                Dodaj PULSEFORGE na ekran główny telefonu — pełny ekran bez paska przeglądarki i szybki start offline.
              </p>
            ) : isIOS ? (
              <p className="text-xs text-zinc-300 leading-relaxed flex items-center gap-1 flex-wrap">
                <span>W Safari stuknij</span>
                <Share className="w-3.5 h-3.5 inline shrink-0" style={{ color: 'var(--pf-accent)' }} aria-hidden="true" />
                <strong className="text-white">Udostępnij</strong>
                <span>→</span>
                <strong className="text-white">Do ekranu początkowego</strong>.
              </p>
            ) : (
              <p className="text-xs text-zinc-300 leading-relaxed">
                Użyj opcji <strong className="text-white">Zainstaluj aplikację</strong> w menu przeglądarki lub{' '}
                <strong className="text-white">Udostępnij → Do ekranu początkowego</strong> w Safari (iOS).
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isInstallable && (
            <button
              type="button"
              disabled={installing}
              onClick={() => void handleInstall()}
              className="pf-primary-btn min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{installing ? 'Instalowanie...' : 'Zainstaluj'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Zamknij baner instalacji aplikacji"
            className="absolute top-0 right-0 sm:static min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
};
