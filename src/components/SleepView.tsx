import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, Image as ImageIcon, Loader2, Moon, Sparkles, Trash2, X } from 'lucide-react';
import { analyzeSleepApi, compressImageFile, type CompressedImage } from '../services/aiApi';
import type { AppTab, DailyHydration, SleepLog } from '../types/app';
import { getLateCaffeineSummary } from '../utils/hydration';
import { calculateSleepDurationHours, getRecoveryMeta } from '../utils/sleep';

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
    try {
      const compressed = await compressImageFile(file);
      setScreenshot(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się wczytać zrzutu ekranu.');
    } finally {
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się przeanalizować snu.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Sen i regeneracja
        </h1>
        <p className="text-sm text-zinc-400">
          Zapisz czas snu i samopoczucie lub wgraj zrzut ekranu z Apple Health, Oura, Garmin czy Whoop. AI oceni regenerację (1–10) i przekaże zalecenie do treningu.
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
              Późna kofeina po 16:00 może obniżyć jakość dzisiejszego snu
            </p>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Zapisano dziś{' '}
              <span className="font-mono tabular-nums font-semibold text-[#FCD34D]">
                {lateCaffeine.totalLateMg} mg
              </span>{' '}
              kofeiny po 16:00 (ostatnia dawka o{' '}
              <span className="font-mono tabular-nums font-semibold text-white">
                {lateCaffeine.latestTimeLabel}
              </span>
              ). Kofeina przyjęta późnym popołudniem może wydłużyć zasypianie i spłycić sen głęboki.
            </p>
          </div>
        </aside>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Sleep Logger Form */}
        <form
          onSubmit={handleAnalyzeSleep}
          className="lg:col-span-6 glass-card rounded-3xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Nowy wpis o śnie</h2>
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

          {/* Feeling Presets + Textarea */}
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
              rows={3}
              maxLength={400}
              value={feeling}
              onChange={(e) => setFeeling(e.target.value)}
              placeholder="Opisz jakość snu, przebudzenia w nocy, poziom energii lub obolałość mięśni..."
              className="w-full rounded-2xl bg-black/40 border border-white/[0.10] p-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10B981]/70 resize-none"
            />
          </div>

          {/* Screenshot Upload */}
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
              <ImageIcon className="w-4 h-4 text-[#10B981]" />
              <span>Wgraj zrzut ekranu z aplikacji snu (opcjonalnie)</span>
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

          {error && (
            <div role="alert" className="rounded-2xl bg-[#FF5E3A]/10 border border-[#FF5E3A]/30 px-4 py-3 text-xs text-[#FF8C73]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={analyzing}
            className="pf-primary-btn w-full min-h-[48px] px-5 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Gemini analizuje regenerację...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Analizuj regenerację przez AI</span>
              </>
            )}
          </button>
        </form>

        {/* Right: Latest Recovery Card + History */}
        <div className="lg:col-span-6 space-y-5">
          {latestLog && latestMeta ? (
            <section className="glass-card rounded-3xl border-[#10B981]/25 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-zinc-400">Ostatnia analiza AI · {latestLog.dateKey}</p>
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

              {/* 10-step Recovery Scale */}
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
                <span>Czas snu: {latestLog.durationHours} h</span>
                <span aria-hidden="true">·</span>
                <span>{latestLog.bedTime} – {latestLog.wakeTime}</span>
                <span aria-hidden="true">·</span>
                <span>{latestLog.source === 'screenshot' ? 'Ze zrzutu ekranu' : 'Wpis tekstowy'}</span>
              </div>

              <p className="text-sm text-zinc-300 leading-relaxed">{latestLog.aiSummary}</p>

              <div className="rounded-2xl bg-black/35 border border-[#10B981]/30 p-4 space-y-2">
                <p className="text-xs font-semibold text-[#10B981]">
                  Rekomendacja przekazana do modułu treningowego
                </p>
                <p className="text-sm text-white leading-relaxed">
                  {latestLog.trainingRecommendation}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('workout')}
                  className="pt-1 text-xs font-medium text-[#10B981] hover:text-[#34D399] hover:underline inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>Przejdź do Treningu i dopasuj sesję</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </section>
          ) : (
            <div className="glass-card rounded-3xl p-6 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-200">Brak ocen regeneracji</p>
              <p className="text-xs text-zinc-400">
                Dodaj pierwszy wpis po lewej, aby otrzymać ocenę regeneracji 1–10.
              </p>
            </div>
          )}

          {/* Sleep History */}
          <section className="glass-card rounded-3xl p-5 space-y-4">
            <h2 className="text-base font-bold text-white">Historia snu</h2>
            {sleepLogs.length === 0 ? (
              <p className="text-xs text-zinc-400">Brak zapisanych wpisów.</p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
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
          </section>
        </div>
      </div>
    </div>
  );
};
