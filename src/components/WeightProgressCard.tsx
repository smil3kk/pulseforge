import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Scale,
  TrendingDown,
  TrendingUp,
  Trophy,
  Minus,
  Loader2,
} from 'lucide-react';
import type { ExerciseStat, PrimaryGoal, WeightLog } from '../types/app';
import {
  build30DayWeightSeries,
  buildExercisePrProgressionSeries,
  calculateRollingWeightStats,
  formatWeightDeltaPolish,
  getExerciseHistoryOptions,
  MAX_WEIGHT_KG,
  MIN_WEIGHT_KG,
} from '../utils/weightProgress';

interface WeightProgressCardProps {
  todayKey: string;
  currentProfileWeightKg: number;
  primaryGoal: PrimaryGoal;
  weightLogs: WeightLog[];
  exerciseStats: Record<string, ExerciseStat>;
  onLogTodayWeight: (weightKg: number) => Promise<void>;
}

type ChartMode = 'weight' | 'pr';

interface SvgLinePoint {
  dateKey: string;
  label: string;
  value: number;
  secondaryValue?: number;
  detailPrimary: string;
  detailSecondary?: string;
}

interface ResponsiveLineChartProps {
  points: SvgLinePoint[];
  accentColor: string;
  secondaryColor?: string;
  gradientId: string;
  unit: string;
  ariaLabel: string;
  selectedIndex: number | null;
  onSelectIndex: (index: number) => void;
}

const ResponsiveLineChart: React.FC<ResponsiveLineChartProps> = ({
  points,
  accentColor,
  secondaryColor,
  gradientId,
  unit,
  ariaLabel,
  selectedIndex,
  onSelectIndex,
}) => {
  const width = 720;
  const height = 210;
  const padLeft = 52;
  const padRight = 22;
  const padTop = 28;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = points.flatMap((p) =>
    p.secondaryValue !== undefined ? [p.value, p.secondaryValue] : [p.value]
  );
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(0.8, rawMax - rawMin);
  const minY = Math.max(0, Math.floor((rawMin - span * 0.22) * 10) / 10);
  const maxY = Math.ceil((rawMax + span * 0.22) * 10) / 10;
  const yRange = Math.max(0.5, maxY - minY);

  const getX = (idx: number) => {
    if (points.length <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (points.length - 1)) * plotW;
  };

  const getY = (val: number) => {
    const ratio = (val - minY) / yRange;
    return padTop + plotH - ratio * plotH;
  };

  const yTicks = [0, 0.33, 0.66, 1].map((t) => {
    const val = minY + yRange * t;
    return {
      val: Math.round(val * 10) / 10,
      y: getY(val),
    };
  });

  const mainPath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(pt.value).toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 1
      ? `${mainPath} L ${getX(points.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const hasSecondary = Boolean(secondaryColor && points.some((p) => p.secondaryValue !== undefined));
  const secondaryPath = hasSecondary
    ? points
        .map(
          (pt, idx) =>
            `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(pt.secondaryValue ?? pt.value).toFixed(1)}`
        )
        .join(' ')
    : '';

  const maxXLabels = 6;
  const step = points.length <= maxXLabels ? 1 : Math.ceil((points.length - 1) / (maxXLabels - 1));
  const xTickIndices = new Set<number>();
  for (let i = 0; i < points.length; i += step) {
    xTickIndices.add(i);
  }
  if (points.length > 0) {
    xTickIndices.add(points.length - 1);
  }

  const activeIdx =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < points.length
      ? selectedIndex
      : points.length - 1;
  const activePoint = points[activeIdx];

  return (
    <div className="space-y-2.5">
      {/* Interactive Selected Point Summary Bar */}
      {activePoint && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/45 border border-white/[0.08] px-3.5 py-2 text-xs">
          <span className="font-mono tabular-nums text-zinc-400">
            Data: <strong className="text-zinc-100">{activePoint.dateKey}</strong>
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
            <span className="font-semibold" style={{ color: accentColor }}>
              {activePoint.detailPrimary}
            </span>
            {activePoint.detailSecondary && (
              <span className="text-zinc-300">{activePoint.detailSecondary}</span>
            )}
          </div>
        </div>
      )}

      {/* Responsive SVG Line Chart */}
      <div className="w-full overflow-hidden rounded-2xl bg-black/35 border border-white/[0.07] p-2 sm:p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={ariaLabel}
          className="w-full h-auto block select-none"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y Labels */}
          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={width - padRight}
                y2={tick.y}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="3 4"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                fill="#A1A1AA"
                fontSize="11"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {tick.val.toFixed(1)}
              </text>
            </g>
          ))}

          {/* Unit label */}
          <text
            x={padLeft - 8}
            y={12}
            textAnchor="end"
            fill="#71717A"
            fontSize="10"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            ({unit})
          </text>

          {/* Gradient Area Fill */}
          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

          {/* Optional Secondary 7-Day Moving Average Line */}
          {hasSecondary && secondaryPath && secondaryColor && points.length > 1 && (
            <path
              d={secondaryPath}
              fill="none"
              stroke={secondaryColor}
              strokeWidth="2"
              strokeDasharray="5 4"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.85"
            />
          )}

          {/* Main Neon Line */}
          {points.length > 1 && (
            <path
              d={mainPath}
              fill="none"
              stroke={accentColor}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Active vertical guide */}
          {activePoint && (
            <line
              x1={getX(activeIdx)}
              y1={padTop}
              x2={getX(activeIdx)}
              y2={padTop + plotH}
              stroke={accentColor}
              strokeOpacity="0.32"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          )}

          {/* Interactive Data Points */}
          {points.map((pt, idx) => {
            const cx = getX(idx);
            const cy = getY(pt.value);
            const isSelected = idx === activeIdx;
            return (
              <g
                key={pt.dateKey}
                className="cursor-pointer"
                onClick={() => onSelectIndex(idx)}
                onMouseEnter={() => onSelectIndex(idx)}
              >
                {/* Invisible generous hit target for touch/mouse */}
                <circle cx={cx} cy={cy} r="14" fill="transparent" />
                {isSelected && (
                  <circle cx={cx} cy={cy} r="8" fill={accentColor} fillOpacity="0.22" />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? '5' : '3.6'}
                  fill={isSelected ? accentColor : '#09090B'}
                  stroke={accentColor}
                  strokeWidth="2.2"
                />
              </g>
            );
          })}

          {/* X-Axis Date Labels */}
          {Array.from(xTickIndices).map((idx) => {
            const pt = points[idx];
            if (!pt) return null;
            return (
              <text
                key={pt.dateKey}
                x={getX(idx)}
                y={height - 10}
                textAnchor="middle"
                fill="#A1A1AA"
                fontSize="11"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {pt.label}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

export const WeightProgressCard: React.FC<WeightProgressCardProps> = ({
  todayKey,
  currentProfileWeightKg,
  primaryGoal,
  weightLogs,
  exerciseStats,
  onLogTodayWeight,
}) => {
  const todayEntry = useMemo(
    () => weightLogs.find((entry) => entry.dateKey === todayKey) ?? null,
    [todayKey, weightLogs]
  );

  const rollingStats = useMemo(
    () => calculateRollingWeightStats(weightLogs, todayKey),
    [todayKey, weightLogs]
  );

  const weightSeries = useMemo(
    () => build30DayWeightSeries(weightLogs, todayKey),
    [todayKey, weightLogs]
  );

  const exerciseOptions = useMemo(
    () => getExerciseHistoryOptions(exerciseStats),
    [exerciseStats]
  );

  const [chartMode, setChartMode] = useState<ChartMode>('weight');
  const [selectedExerciseKey, setSelectedExerciseKey] = useState<string>(
    () => exerciseOptions[0]?.exerciseKey ?? ''
  );
  const [selectedWeightPointIdx, setSelectedWeightPointIdx] = useState<number | null>(null);
  const [selectedPrPointIdx, setSelectedPrPointIdx] = useState<number | null>(null);

  const [weightInput, setWeightInput] = useState<string>(() =>
    String(todayEntry?.weightKg ?? rollingStats.latestEntry?.weightKg ?? currentProfileWeightKg)
  );
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightSavedMsg, setWeightSavedMsg] = useState<string | null>(null);
  const [weightError, setWeightError] = useState<string | null>(null);

  useEffect(() => {
    if (todayEntry) {
      setWeightInput(String(todayEntry.weightKg));
    }
  }, [todayEntry]);

  useEffect(() => {
    if (
      exerciseOptions.length > 0 &&
      !exerciseOptions.some((opt) => opt.exerciseKey === selectedExerciseKey)
    ) {
      setSelectedExerciseKey(exerciseOptions[0].exerciseKey);
    }
  }, [exerciseOptions, selectedExerciseKey]);

  // Reset selected index to latest point when series changes
  useEffect(() => {
    setSelectedWeightPointIdx(weightSeries.length > 0 ? weightSeries.length - 1 : null);
  }, [weightSeries.length]);

  const selectedExerciseStat = selectedExerciseKey ? exerciseStats[selectedExerciseKey] : null;
  const prSeries = useMemo(
    () => buildExercisePrProgressionSeries(selectedExerciseStat),
    [selectedExerciseStat]
  );

  useEffect(() => {
    setSelectedPrPointIdx(prSeries.length > 0 ? prSeries.length - 1 : null);
  }, [prSeries.length, selectedExerciseKey]);

  const handleSaveMorningWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    setWeightError(null);
    setWeightSavedMsg(null);

    const normalized = weightInput.replace(',', '.').trim();
    const parsed = Number(normalized);
    if (!normalized || !Number.isFinite(parsed) || parsed < MIN_WEIGHT_KG || parsed > MAX_WEIGHT_KG) {
      setWeightError(`Wpisz prawidłową wagę w zakresie ${MIN_WEIGHT_KG}–${MAX_WEIGHT_KG} kg.`);
      return;
    }

    const rounded = Math.round(parsed * 10) / 10;
    setSavingWeight(true);
    try {
      await onLogTodayWeight(rounded);
      setWeightInput(String(rounded));
      setWeightSavedMsg(`Zapisano poranną wagę ${rounded.toFixed(1)} kg (${todayKey}).`);
    } catch (err) {
      setWeightError(
        err instanceof Error ? err.message : 'Nie udało się zapisać dzisiejszej wagi.'
      );
    } finally {
      setSavingWeight(false);
    }
  };

  const weightChartPoints: SvgLinePoint[] = useMemo(
    () =>
      weightSeries.map((item) => ({
        dateKey: item.dateKey,
        label: item.label,
        value: item.weightKg,
        secondaryValue: item.rollingAvg7d,
        detailPrimary: `Waga: ${item.weightKg.toFixed(1)} kg`,
        detailSecondary: `Śr. 7 dni: ${item.rollingAvg7d.toFixed(1)} kg`,
      })),
    [weightSeries]
  );

  const prChartPoints: SvgLinePoint[] = useMemo(
    () =>
      prSeries.map((item) => ({
        dateKey: item.dateKey,
        label: item.label,
        value: item.prWeightKg,
        detailPrimary: `Rekord PR: ${item.prWeightKg} kg`,
        detailSecondary: `Seria: ${item.sessionMaxWeightKg} kg × ${item.reps}`,
      })),
    [prSeries]
  );

  const prDeltaKg = useMemo(() => {
    if (prSeries.length < 2) return null;
    const first = prSeries[0].prWeightKg;
    const last = prSeries[prSeries.length - 1].prWeightKg;
    return Math.round((last - first) * 10) / 10;
  }, [prSeries]);

  const deltaColorClass = useMemo(() => {
    const d = rollingStats.deltaKg;
    if (d === null || d === 0) return 'text-zinc-200';
    if (primaryGoal === 'redukcja') {
      return d < 0 ? 'text-[#10B981]' : 'text-[#F59E0B]';
    }
    if (primaryGoal === 'masa') {
      return d > 0 ? 'text-[#10B981]' : 'text-[#F59E0B]';
    }
    return Math.abs(d) <= 0.3 ? 'text-[#22D3EE]' : 'text-[#F59E0B]';
  }, [primaryGoal, rollingStats.deltaKg]);

  return (
    <section
      aria-label="Dziennik Wagi i Progres"
      className="glass-card rounded-3xl p-5 sm:p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#22D3EE]/15 border border-[#22D3EE]/35 flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Dziennik Wagi i Progres</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Poranna waga z zapisem dziennym, średnia krocząca 7 dni oraz wykresy progresu.
            </p>
          </div>
        </div>
        <span className="font-mono tabular-nums text-xs text-zinc-400 bg-black/35 border border-white/[0.08] rounded-xl px-2.5 py-1.5">
          Dziś: {todayKey}
        </span>
      </div>

      {/* Quick Morning Weight Input + Rolling 7-Day Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Morning Weight Quick Form */}
        <form
          onSubmit={handleSaveMorningWeight}
          className="lg:col-span-5 rounded-2xl bg-black/35 border border-white/[0.08] p-4 flex flex-col justify-between gap-3"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="morning-weight-input"
                className="text-xs font-semibold text-zinc-200 whitespace-nowrap"
              >
                Poranna waga (kg)
              </label>
              {todayEntry ? (
                <span className="text-[11px] font-mono text-[#10B981] whitespace-nowrap">
                  Dziś: {todayEntry.weightKg.toFixed(1)} kg
                </span>
              ) : (
                <span className="text-[11px] text-zinc-400 whitespace-nowrap">Brak wpisu dziś</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                id="morning-weight-input"
                type="number"
                inputMode="decimal"
                min={MIN_WEIGHT_KG}
                max={MAX_WEIGHT_KG}
                step={0.1}
                placeholder="np. 79.4"
                value={weightInput}
                onChange={(e) => {
                  setWeightInput(e.target.value);
                  setWeightError(null);
                  setWeightSavedMsg(null);
                }}
                className="flex-1 min-w-0 min-h-[44px] rounded-2xl bg-black/50 border border-white/[0.12] px-3.5 font-mono tabular-nums text-base font-bold text-white focus:outline-none focus:border-[#22D3EE]/70"
              />
              <button
                type="submit"
                disabled={savingWeight}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#22D3EE]/20 hover:bg-[#22D3EE]/30 border border-[#22D3EE]/50 text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-1.5 transition-all whitespace-nowrap disabled:opacity-50"
              >
                {savingWeight ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#22D3EE]" />
                ) : null}
                <span>{todayEntry ? 'Zaktualizuj' : 'Zapisz wagę'}</span>
              </button>
            </div>
          </div>

          {weightError && (
            <p role="alert" className="text-xs text-[#FF8C73]">
              {weightError}
            </p>
          )}
          {weightSavedMsg && (
            <p role="status" className="text-xs text-[#34D399] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{weightSavedMsg}</span>
            </p>
          )}
          {!weightError && !weightSavedMsg && (
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Zapisuje pomiar pod dzisiejszą datą ({todayKey}) i aktualizuje Twoją wagę w profilu.
            </p>
          )}
        </form>

        {/* 7-Day Rolling Average & Delta KPIs */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* 7-Day Average */}
          <div className="rounded-2xl bg-black/35 border border-white/[0.08] p-4 flex flex-col justify-between gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Średnia 7 dni
            </span>
            <p className="text-2xl font-bold font-mono tabular-nums text-white">
              {rollingStats.current7DayAvg !== null
                ? `${rollingStats.current7DayAvg.toFixed(1)} kg`
                : '—'}
            </p>
            <span className="text-[11px] text-zinc-400">
              {rollingStats.current7DayCount > 0
                ? `${rollingStats.current7DayCount} pom. w ost. 7 dniach`
                : 'Dodaj poranny pomiar'}
            </span>
          </div>

          {/* Delta vs Previous 7-Day Average */}
          <div className="rounded-2xl bg-black/35 border border-white/[0.08] p-4 flex flex-col justify-between gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Zmiana (vs poprz. 7 dni)
            </span>
            <div className={`text-2xl font-bold font-mono tabular-nums flex items-center gap-1.5 ${deltaColorClass}`}>
              {rollingStats.deltaKg !== null && rollingStats.deltaKg < 0 && (
                <TrendingDown className="w-5 h-5 shrink-0" aria-hidden="true" />
              )}
              {rollingStats.deltaKg !== null && rollingStats.deltaKg > 0 && (
                <TrendingUp className="w-5 h-5 shrink-0" aria-hidden="true" />
              )}
              {rollingStats.deltaKg === 0 && (
                <Minus className="w-5 h-5 shrink-0" aria-hidden="true" />
              )}
              <span>{formatWeightDeltaPolish(rollingStats.deltaKg)}</span>
            </div>
            <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
              {rollingStats.previous7DayAvg !== null
                ? `Poprz. 7 dni: ${rollingStats.previous7DayAvg.toFixed(1)} kg`
                : 'Potrzebne dane z poprz. tyg.'}
            </span>
          </div>

          {/* Latest Logged Weight */}
          <div className="rounded-2xl bg-black/35 border border-white/[0.08] p-4 flex flex-col justify-between gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Ostatni pomiar
            </span>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#22D3EE]">
              {rollingStats.latestEntry !== null
                ? `${rollingStats.latestEntry.weightKg.toFixed(1)} kg`
                : `${currentProfileWeightKg.toFixed(1)} kg`}
            </p>
            <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
              {rollingStats.latestEntry
                ? rollingStats.latestEntry.dateKey === todayKey
                  ? 'Zapisano dzisiaj'
                  : `Data: ${rollingStats.latestEntry.dateKey}`
                : 'Z profilu początkowego'}
            </span>
          </div>
        </div>
      </div>

      {/* Chart Mode Switcher */}
      <div className="pt-1 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Wybór wykresu progresu"
            className="inline-grid grid-cols-2 p-1 rounded-2xl bg-black/45 border border-white/[0.09] w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={chartMode === 'weight'}
              onClick={() => setChartMode('weight')}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                chartMode === 'weight'
                  ? 'bg-[#22D3EE]/20 text-white border border-[#22D3EE]/45 shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <Scale className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
              <span>Waga (30 dni)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={chartMode === 'pr'}
              onClick={() => setChartMode('pr')}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                chartMode === 'pr'
                  ? 'bg-[#F59E0B]/20 text-[#FDE68A] border border-[#F59E0B]/45 shadow-[0_0_16px_rgba(245,158,11,0.18)]'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
              <span>Progres PR ćwiczeń</span>
            </button>
          </div>

          {chartMode === 'weight' && (
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#22D3EE] rounded-full inline-block" />
                <span>Pomiar dzienny</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#A855F7] rounded-full inline-block opacity-85" />
                <span>Średnia 7 dni</span>
              </span>
            </div>
          )}
        </div>

        {/* Chart 1: 30-Day Weight History */}
        {chartMode === 'weight' && (
          <div>
            {weightChartPoints.length === 0 ? (
              <div className="rounded-2xl bg-black/35 border border-white/[0.08] py-10 px-4 text-center space-y-1.5">
                <p className="text-sm font-semibold text-zinc-200">
                  Brak zapisanych pomiarów z ostatnich 30 dni
                </p>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                  Wpisz dzisiejszą poranną wagę powyżej, aby rozpocząć śledzenie trendu i średniej kroczącej 7 dni.
                </p>
              </div>
            ) : (
              <ResponsiveLineChart
                points={weightChartPoints}
                accentColor="#22D3EE"
                secondaryColor="#A855F7"
                gradientId="pf-weight-area-grad"
                unit="kg"
                ariaLabel="Wykres historii masy ciała z ostatnich 30 dni"
                selectedIndex={selectedWeightPointIdx}
                onSelectIndex={setSelectedWeightPointIdx}
              />
            )}
          </div>
        )}

        {/* Chart 2: Exercise PR Progression */}
        {chartMode === 'pr' && (
          <div className="space-y-3">
            {exerciseOptions.length === 0 ? (
              <div className="rounded-2xl bg-black/35 border border-white/[0.08] py-10 px-4 text-center space-y-1.5">
                <p className="text-sm font-semibold text-zinc-200">
                  Brak historii serii i rekordów PR
                </p>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                  Zalicz swoje pierwsze serie w zakładce Trening, aby zobaczyć wykres progresu ciężaru rekordowego (PR).
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="pr-exercise-select"
                      className="block text-[11px] font-medium text-zinc-400 mb-1"
                    >
                      Wybierz ćwiczenie z historii treningów
                    </label>
                    <select
                      id="pr-exercise-select"
                      value={selectedExerciseKey}
                      onChange={(e) => setSelectedExerciseKey(e.target.value)}
                      className="w-full min-h-[42px] rounded-2xl bg-black/50 border border-white/[0.12] px-3.5 text-sm text-white focus:outline-none focus:border-[#F59E0B]/70"
                    >
                      {exerciseOptions.map((opt) => (
                        <option key={opt.exerciseKey} value={opt.exerciseKey} className="bg-[#111116] text-white">
                          {opt.exerciseName} (PR: {opt.prWeightKg} kg × {opt.prReps})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedExerciseStat && (
                    <div className="rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 px-3.5 py-2 flex items-center gap-3 shrink-0">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-[#FDE68A]/80">
                          Rekord życiowy (PR)
                        </p>
                        <p className="text-sm font-bold font-mono tabular-nums text-[#F59E0B]">
                          {selectedExerciseStat.prWeightKg} kg × {selectedExerciseStat.prReps}
                        </p>
                      </div>
                      {prDeltaKg !== null && (
                        <div className="pl-3 border-l border-[#F59E0B]/25">
                          <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                            Progres
                          </p>
                          <p className="text-sm font-bold font-mono tabular-nums text-[#10B981]">
                            {prDeltaKg >= 0 ? `+${prDeltaKg.toFixed(1)}` : prDeltaKg.toFixed(1)} kg
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {prChartPoints.length > 0 && (
                  <ResponsiveLineChart
                    points={prChartPoints}
                    accentColor="#F59E0B"
                    gradientId="pf-pr-area-grad"
                    unit="kg"
                    ariaLabel={`Wykres progresu ciężaru PR dla ćwiczenia ${selectedExerciseStat?.exerciseName || ''}`}
                    selectedIndex={selectedPrPointIdx}
                    onSelectIndex={setSelectedPrPointIdx}
                  />
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
