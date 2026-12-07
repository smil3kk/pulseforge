import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  History,
  Image as ImageIcon,
  Loader2,
  Moon,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { analyzeSleepApi, compressImageFile, type CompressedImage } from '../services/aiApi';
import type { AppTab, DailyHydration, SleepLog } from '../types/app';
import { getLateCaffeineSummary } from '../utils/hydration';
import { calculateSleepDurationHours, getRecoveryMeta } from '../utils/sleep';
import { CollapsibleSection } from './CollapsibleSection';

interface SleepViewProps {
  todayKey: string;
  sleepHoursGoal: number;
  sleepLogs: SleepLog[];
  todayHydration: DailyHydration;
  onAddSleepLog: (log: Omit<SleepLog, 'id' | 'userId' | 'createdAtMs'>) => Promise<void>;
  onDeleteSleepLog: (id: string) => Promise<void>;
  onNavigate: (tab: AppTab) => void;
}

const FEELING_PRESETS = [
  'Wypoczęty i pełen energii',
  'Dobrze, lekkie zmęczenie mięśni',
  'Przerywany sen, średnia energia',
  'Niewyspany, ciężkie powieki',
];

export const SleepView: React.FC<SleepViewProps> = ({
  todayKey,
  sleepHoursGoal,
  sleepLogs,
  todayHydration,
  onAddSleepLog,
  onDeleteSleepLog,
  onNavigate,
}) => {
  const [bedTime, setBedTime] = useState('23:15');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [durationHours, setDurationHours] = useState<number>(() =>
    calculateSleepDurationHours('23:15', '07:00')
  );
  const [feeling, setFeeling] = useState('');
  const [screenshot, setScreenshot] = useState<CompressedImage | null>(null);
  const [compressingImg, setCompressingImg] = useState(false);
  const [showExtraInputs, setShowExtraInputs] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latestLog = sleepLogs[0] || null;
  const latestMeta = latestLog ? getRecoveryMeta(latestLog.recoveryScore) : null;
  const lateCaffeine = getLateCaffeineSummary(todayHydration.caffeineLogs);

  const handleTimeChange = (nextBed: string, nextWake: string) => {
    setBedTime(nextBed);
    setWakeTime(nextWake);
    setDurationHours(calculateSleepDurationHours(nextBed, nextWake));
  };

  const handleScreenshotSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCompressingImg(true);
    try {
      const compressed = await compressImageFile(file);
      setScreenshot(compressed);
    } catch {
      setError('Nie udało się odczytać zrzutu ekranu. Zrób wyraźniejsze zdjęcie lub wpisz godziny ręcznie.');
    } finally {
      setCompressingImg(false);
      e.target.value = '';
    }
  };

  const handleAnalyzeSleep = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!screenshot && !feeling.trim() && (!durationHours || durationHours <= 0)) {
      setError('Podaj godziny snu, opis samopoczucia lub wgraj zrzut ekranu z aplikacji snu.');
      return;
    }

    setAnalyzing(true);
    try {
      const result = await analyzeSleepApi({
        bedTime,
        wakeTime,
        durationHours,
        feeling: feeling.trim() || undefined,
        imageBase64: screenshot?.base64,
        imageMimeType: screenshot?.mimeType,
      });

      await onAddSleepLog({
        dateKey: todayKey,
        bedTime: result.bedTime,
        wakeTime: result.wakeTime,
        durationHours: result.durationHours,
        feeling: feeling.trim() || (screenshot ? 'Odczyt ze zrzutu ekranu' : 'Wpis manualny'),
        source: screenshot ? 'screenshot' : 'text',
        recoveryScore: result.recoveryScore,
        aiSummary: result.aiSummary,
        trainingRecommendation: result.trainingRecommendation,
      });

      setFeeling('');
      setScreenshot(null);
      setShowExtraInputs(false);
    } catch {
      setError('Nie udało się przeanalizować wpisu o śnie. Spróbuj ponownie za chwilę.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="space-y-0.5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Sen i regeneracja
        </h1>
        <p className="text-xs sm:text-sm text-zinc-400">
          Ocena regeneracji (1–10) i szybki wpis czasu snu.
        </p>
      </div>

      {lateCaffeine.hasLateCaffeine && (
        <aside
          role="status"
          aria-label="Ostrzeżenie o późnej kofeinie"
          data-testid="late-caffeine-sleep-warning"
          className="glass-card rounded-2xl border border-[#F59E0B]/30 bg-[#F59E0B]/[0.06] px-4 py-3.5 flex items-start gap-3"
        >
          <div className="w-8 h-8 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/30 flex items-center justify-center shrink-0 mt-0.5">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-[#FDE68A]">
              Późna kofeina po 16:00 ({lateCaffeine.totalLateMg} mg o {lateCaffeine.latestTimeLabel})
            </p>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Może wydłużyć zasypianie i spłycić dzisiejszy sen głęboki.
            </p>
          </div>
        </aside>
      )}

      {/* 1. Core Essential: Latest Recovery Summary */}
      {latestLog && latestMeta ? (
        <section className="glass-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-zinc-400">Ostatnia noc · {latestLog.dateKey}</p>
              <div className="flex items-baseline gap-2.5 mt-1">
                <span className={`font-mono tabular-nums text-3xl font-bold ${latestMeta.accentClass}`}>
                  {latestLog.recoveryScore}/10
                </span>
                <span className="text-base font-semibold text-white">
                  {latestMeta.label}
                </span>
              </div>
            </div>
            <Moon className="w-5 h-5 text-[#10B981] shrink-0" />
          </div>

          <div className="grid grid-cols-10 gap-1" aria-label={`Ocena regeneracji ${latestLog.recoveryScore} na 10`}>
            {Array.from({ length: 10 }, (_, idx) => (
              <div
                key={idx}
                className={`h-2 rounded-full ${
                  idx < latestLog.recoveryScore ? latestMeta.barClass : 'bg-white/[0.08]'
                }`}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400 font-mono tabular-nums">
            <span className="text-white font-medium">{latestLog.durationHours} h</span>
            <span aria-hidden="true">·</span>
            <span>{latestLog.bedTime} – {latestLog.wakeTime}</span>
            <span aria-hidden="true">·</span>
            <span>Cel {sleepHoursGoal} h</span>
          </div>

          <div className="rounded-2xl bg-[#0E0E12] border border-white/[0.08] p-4 space-y-2">
            <p className="text-xs font-semibold text-[#10B981]">Wskazówka dla treningu</p>
            <p className="text-sm text-zinc-100 leading-relaxed">{latestLog.trainingRecommendation}</p>
            <button
              type="button"
              onClick={() => onNavigate('workout')}
              className="pt-1 text-xs font-medium text-[#10B981] hover:text-[#34D399] hover:underline inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Przejdź do Treningu</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      ) : (
        <div className="glass-card rounded-3xl p-6 text-center space-y-1.5">
          <p className="text-sm font-semibold text-zinc-200">Brak wpisu o śnie</p>
          <p className="text-xs text-zinc-400">
            Zapisz dzisiejszy sen poniżej, aby otrzymać ocenę regeneracji (1–10).
          </p>
        </div>
      )}

      {/* 2. Core Essential: Fast Sleep Logger */}
      <form
        onSubmit={handleAnalyzeSleep}
        className="glass-card rounded-3xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Zapisz dzisiejszy sen</h2>
          <span className="font-mono tabular-nums text-xs text-[#10B981]">
            Cel: {sleepHoursGoal} h
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
          <div className="space-y-1.5 min-w-0">
            <label htmlFor="sleep-bedtime" className="block text-xs text-zinc-400">
              Zaśnięcie
            </label>
            <input
              id="sleep-bedtime"
              type="time"
              value={bedTime}
              onChange={(e) => handleTimeChange(e.target.value, wakeTime)}
              className="w-full min-w-0 min-h-[44px] rounded-xl bg-black/40 border border-white/[0.10] px-3 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#10B981]/70"
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <label htmlFor="sleep-waketime" className="block text-xs text-zinc-400">
              Pobudka
            </label>
            <input
              id="sleep-waketime"
              type="time"
              value={wakeTime}
              onChange={(e) => handleTimeChange(bedTime, e.target.value)}
              className="w-full min-w-0 min-h-[44px] rounded-xl bg-black/40 border border-white/[0.10] px-3 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#10B981]/70"
            />
          </div>

          <div className="space-y-1.5 col-span-2 sm:col-span-1 min-w-0">
            <label htmlFor="sleep-duration" className="block text-xs text-zinc-400">
              Czas (h)
            </label>
            <input
              id="sleep-duration"
              type="number"
              min={0.5}
              max={24}
              step={0.1}
              value={durationHours}
              onChange={(e) => setDurationHours(parseFloat(e.target.value) || 0)}
              className="w-full min-w-0 min-h-[44px] rounded-xl bg-black/40 border border-white/[0.10] px-3 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#10B981]/70"
            />
          </div>
        </div>

        {/* Progressive disclosure for optional feeling & screenshot */}
        <button
          type="button"
          aria-expanded={showExtraInputs}
          onClick={() => setShowExtraInputs((prev) => !prev)}
          className="w-full min-h-[44px] px-4 rounded-2xl bg-[#0E0E12] hover:bg-white/[0.06] border border-white/10 text-xs font-medium text-zinc-300 flex items-center justify-between gap-2 transition-colors"
        >
          <span>Więcej opcji (samopoczucie, zrzut z zegarka)</span>
          <ChevronDown
            className={`w-4 h-4 text-zinc-400 transition-transform ${showExtraInputs ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {showExtraInputs && (
          <div className="space-y-4 pt-1">
            <div className="space-y-2">
              <label htmlFor="sleep-feeling" className="block text-xs font-medium text-zinc-300">
                Samopoczucie po przebudzeniu
              </label>
              <div className="flex flex-wrap gap-1.5">
                {FEELING_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFeeling(preset)}
                    className={`min-h-[36px] px-3 py-1 rounded-xl text-xs transition-colors ${
                      feeling === preset
                        ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/40'
                        : 'bg-black/35 text-zinc-400 hover:text-white border border-white/[0.07]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                id="sleep-feeling"
                rows={2}
                maxLength={400}
                value={feeling}
                onChange={(e) => setFeeling(e.target.value)}
                placeholder="Opisz jakość snu, przebudzenia lub poziom energii..."
                className="w-full rounded-2xl bg-black/40 border border-white/[0.10] p-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10B981]/70 resize-none"
              />
            </div>

            <div className="space-y-2">
              <input
                id="sleep-screenshot-input"
                type="file"
                accept="image/*"
                onChange={handleScreenshotSelect}
                className="sr-only"
                aria-label="Wgraj zrzut ekranu z aplikacji monitorującej sen"
              />
              <label
                htmlFor="sleep-screenshot-input"
                className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.10] border border-[#10B981]/25 text-xs sm:text-sm font-medium text-white flex items-center justify-center gap-2 transition-colors cursor-pointer select-none"
              >
                {compressingImg ? (
                  <>
                    <Loader2 className="w-4 h-4 text-[#10B981] animate-spin" />
                    <span>Zmniejszam zdjęcie...</span>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-4 h-4 text-[#10B981]" />
                    <span>Wgraj zrzut z Apple Health / Garmin / Oura</span>
                  </>
                )}
              </label>

              {screenshot && (
                <div className="relative rounded-2xl overflow-hidden border border-white/[0.10] bg-[#09090B]">
                  <img
                    src={screenshot.previewUrl}
                    alt="Podgląd zrzutu ekranu aplikacji snu"
                    className="w-full max-h-56 object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setScreenshot(null)}
                    aria-label="Usuń zrzut ekranu snu"
                    className="absolute top-2.5 right-2.5 min-h-[38px] min-w-[38px] rounded-full bg-black/75 backdrop-blur-md text-white flex items-center justify-center hover:bg-black"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-2xl bg-[#16141A] border border-amber-500/30 px-4 py-3 text-xs text-zinc-200">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={analyzing || compressingImg}
          className="pf-primary-btn w-full min-h-[48px] px-5 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
        >
          {analyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Analizuję regenerację...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Zapisz i oceń regenerację (AI)</span>
            </>
          )}
        </button>
      </form>

      {/* Progressive Disclosure: Sleep History */}
      <CollapsibleSection
        title="Historia snu i analiza AI"
        subtitle={latestLog ? `Ostatni wpis: ${latestLog.dateKey}` : 'Twoje zapisane noce'}
        badge={sleepLogs.length > 0 ? String(sleepLogs.length) : undefined}
        icon={<History className="w-4 h-4" />}
      >
        {latestLog?.aiSummary && (
          <p className="text-xs text-zinc-300 leading-relaxed pt-2">
            {latestLog.aiSummary}
          </p>
        )}

        {sleepLogs.length === 0 ? (
          <p className="text-xs text-zinc-400 pt-2">Brak zapisanych wpisów.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06] pt-1">
            {sleepLogs.map((log) => {
              const meta = getRecoveryMeta(log.recoveryScore);
              return (
                <li key={log.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className={`font-mono tabular-nums font-bold ${meta.accentClass}`}>
                        {log.recoveryScore}/10
                      </span>
                      <span className="font-mono tabular-nums text-white font-medium">
                        {log.durationHours} h
                      </span>
                      <span className="text-xs text-zinc-400 font-mono tabular-nums">
                        {log.bedTime}–{log.wakeTime} · {log.dateKey}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 line-clamp-2">{log.trainingRecommendation}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteSleepLog(log.id)}
                    aria-label={`Usuń wpis snu z ${log.dateKey}`}
                    className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-500 hover:text-[#FF5E3A] hover:bg-[#FF5E3A]/10 flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </CollapsibleSection>
    </div>
  );
};
