import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface PWAInstallButtonProps {
  compact?: boolean;
  alwaysShowGuide?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  alwaysShowGuide = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled && !alwaysShowGuide) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  if (!isInstallable && !isIOS && !alwaysShowGuide) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'min-h-[40px] px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-xs font-medium text-white flex items-center gap-2 transition-colors whitespace-nowrap shrink-0'
            : 'pf-primary-btn w-full min-h-[46px] px-4 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] whitespace-nowrap'
        }
      >
        {isInstallable ? <Download className="w-4 h-4 shrink-0" /> : <Smartphone className="w-4 h-4 shrink-0" />}
        <span>{isInstallable ? 'Zainstaluj aplikację' : 'Dodaj do ekranu iPhone'}</span>
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-ios-guide-title"
            className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
          >
            <div className="w-full max-w-md glass-card rounded-3xl p-6 space-y-5 max-h-[88dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="pwa-ios-guide-title" className="text-lg font-bold text-white">
                  Instalacja PULSEFORGE na iPhone
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Aplikacja uruchomi się pełnoekranowo jak natywna aplikacja iOS.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Zamknij instrukcję instalacji"
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-zinc-300">
              <li className="flex gap-3">
                <span className="font-mono tabular-nums text-[#FF5E3A] font-semibold">01.</span>
                <span>
                  Otwórz PULSEFORGE w przeglądarce <strong className="text-white">Safari</strong> na iPhone.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono tabular-nums text-[#A855F7] font-semibold">02.</span>
                <span className="flex items-center gap-1.5 flex-wrap">
                  Stuknij ikonę <Share className="w-4 h-4 text-[#06B6D4] inline" />
                  <strong className="text-white">Udostępnij</strong> na dolnym pasku Safari.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono tabular-nums text-[#10B981] font-semibold">03.</span>
                <span>
                  Przewiń w dół i wybierz <strong className="text-white">Do ekranu początkowego</strong>, a następnie stuknij <strong className="text-white">Dodaj</strong>.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] text-sm font-medium text-white transition-colors"
            >
              Rozumiem
            </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-[calc(3.75rem+env(safe-area-inset-top,0px))] left-4 right-4 sm:left-auto sm:right-6 z-50 max-w-sm rounded-2xl glass-card border-[#F59E0B]/40 px-4 py-2.5 text-xs font-medium text-[#F59E0B] flex items-center gap-2.5 shadow-lg"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Tryb offline — funkcje AI wymagają połączenia z internetem.</span>
    </div>
  );
};
