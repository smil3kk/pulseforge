import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronUp,
  FileImage,
  Loader2,
  Minimize2,
  RefreshCw,
  ScanLine,
  Utensils,
  X,
} from 'lucide-react';
import {
  useBackgroundScan,
  type BackgroundScanJob,
  type BackgroundScanKind,
} from '../context/BackgroundScanContext';
import { SCAN_FAILED_FALLBACK_PL } from '../services/aiApi';
import type { AppTab } from '../types/app';

interface BackgroundScanBannerProps {
  onNavigate: (tab: AppTab) => void;
}

const RUNNING_LABELS: Record<BackgroundScanKind, string> = {
  nutrition_label: 'Skanuję etykietę w tle...',
  meal_photo: 'Analizuję zdjęcie posiłku w tle...',
  plan_photo: 'Odczytuję plan ze zdjęcia w tle...',
};

const SUCCESS_LABELS: Record<BackgroundScanKind, string> = {
  nutrition_label: 'Etykieta odczytana — gotowa do zapisu',
  meal_photo: 'Posiłek rozpoznany — gotowy do zapisu',
  plan_photo: 'Plan treningowy odczytany — gotowy do podglądu',
};

const KIND_ICONS: Record<BackgroundScanKind, React.ReactNode> = {
  nutrition_label: <ScanLine className="w-4 h-4 text-[#22D3EE]" aria-hidden="true" />,
  meal_photo: <Utensils className="w-4 h-4 text-[#FF5E3A]" aria-hidden="true" />,
  plan_photo: <FileImage className="w-4 h-4 text-[#A855F7]" aria-hidden="true" />,
};

function targetTabForKind(kind: BackgroundScanKind): AppTab {
  return kind === 'plan_photo' ? 'workout' : 'food';
}

export const BackgroundScanBanner: React.FC<BackgroundScanBannerProps> = ({ onNavigate }) => {
  const { jobs, cancelJob, retryJob, minimizeJob, dismissJob, triggerIntent } = useBackgroundScan();

  if (jobs.length === 0) return null;

  const handleOpenResult = (job: BackgroundScanJob) => {
    triggerIntent({ kind: job.kind, action: 'open_result', jobId: job.id });
    onNavigate(targetTabForKind(job.kind));
  };

  const handleManualFallback = (job: BackgroundScanJob) => {
    dismissJob(job.id);
    triggerIntent({ kind: job.kind, action: 'manual' });
    onNavigate(targetTabForKind(job.kind));
  };

  return (
    <div
      aria-live="polite"
      aria-label="Status skanowania w tle"
      className="fixed left-3 right-3 sm:left-auto sm:right-6 top-[calc(3.75rem+env(safe-area-inset-top,0px))] lg:top-5 z-50 sm:w-[380px] space-y-2 pointer-events-none"
    >
      {jobs.map((job) => {
        const isRunning = job.status === 'compressing' || job.status === 'scanning';

        if (isRunning && job.minimized) {
          return (
            <div
              key={job.id}
              className="pointer-events-auto ml-auto w-fit max-w-full rounded-full bg-[#121216]/95 backdrop-blur-2xl border border-white/10 shadow-xl px-3.5 py-1.5 flex items-center gap-2 text-xs text-zinc-100"
            >
              <Loader2 className="w-3.5 h-3.5 text-[#22D3EE] animate-spin shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[180px] font-medium">
                {job.status === 'compressing' ? 'Zmniejszam zdjęcie...' : 'Skanowanie w tle...'}
              </span>
              <button
                type="button"
                onClick={() => minimizeJob(job.id, false)}
                aria-label="Rozwiń status skanowania"
                className="w-6 h-6 rounded-full hover:bg-white/[0.10] flex items-center justify-center text-zinc-300 shrink-0"
              >
                <ChevronUp className="w-3.5 h-3.5 rotate-180" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => cancelJob(job.id)}
                aria-label="Anuluj skanowanie w tle"
                className="w-6 h-6 rounded-full hover:bg-red-500/20 flex items-center justify-center text-zinc-400 hover:text-red-300 shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        }

        if (isRunning) {
          return (
            <div
              key={job.id}
              role="status"
              className="pointer-events-auto rounded-2xl bg-[#121216]/95 backdrop-blur-2xl border border-white/10 shadow-2xl p-4 space-y-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                {job.previewUrl ? (
                  <img
                    src={job.previewUrl}
                    alt="Podgląd skanowanego zdjęcia"
                    className="w-10 h-10 rounded-xl object-cover border border-white/[0.10] shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                    {KIND_ICONS[job.kind]}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-white">
                    <Loader2 className="w-3.5 h-3.5 text-[#22D3EE] animate-spin shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {job.status === 'compressing'
                        ? 'Zmniejszam zdjęcie...'
                        : RUNNING_LABELS[job.kind]}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                    Możesz swobodnie korzystać z aplikacji w trakcie skanowania.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => minimizeJob(job.id, true)}
                  className="min-h-[34px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Minimize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Tylko w tle</span>
                </button>
                <button
                  type="button"
                  onClick={() => cancelJob(job.id)}
                  className="min-h-[34px] px-3 rounded-xl bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.08] hover:border-red-500/35 text-xs font-medium text-zinc-300 hover:text-red-200 inline-flex items-center gap-1 transition-colors"
                >
                  <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Anuluj</span>
                </button>
              </div>
            </div>
          );
        }

        if (job.status === 'success') {
          return (
            <div
              key={job.id}
              role="status"
              className="pointer-events-auto rounded-2xl bg-[#121216]/95 backdrop-blur-2xl border border-[#10B981]/35 shadow-2xl p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-white truncate">
                      {SUCCESS_LABELS[job.kind]}
                    </p>
                    <p className="text-[11px] text-emerald-200/80 truncate mt-0.5">
                      {job.labelResult?.productName ||
                        job.mealResult?.title ||
                        job.planResult?.name ||
                        'Sprawdź dane i zapisz'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissJob(job.id)}
                  aria-label="Zamknij powiadomienie"
                  className="w-7 h-7 rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenResult(job)}
                  className="pf-primary-btn min-h-[36px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all"
                >
                  <span>Otwórz i zapisz</span>
                </button>
              </div>
            </div>
          );
        }

        return (
          <div
            key={job.id}
            role="alert"
            className="pointer-events-auto rounded-2xl bg-[#121216]/95 backdrop-blur-2xl border border-amber-500/35 shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-xs text-zinc-100 leading-relaxed">
                  {job.errorMessage || SCAN_FAILED_FALLBACK_PL}
                </p>
              </div>
              <button
                type="button"
                onClick={() => dismissJob(job.id)}
                aria-label="Zamknij komunikat błędu skanowania"
                className="w-7 h-7 rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {job.compressed && (
                <button
                  type="button"
                  onClick={() => retryJob(job.id)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/[0.09] hover:bg-white/[0.15] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Spróbuj ponownie</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleManualFallback(job)}
                className="min-h-[36px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.10] text-xs font-medium text-zinc-200 transition-colors"
              >
                Wpisz ręcznie
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
