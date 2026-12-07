import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  CheckCircle2,
  Dumbbell,
  Footprints,
  Loader2,
  LogOut,
  Palette,
  Save,
  Scale,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  ACTIVITY_LEVEL_LABELS,
  GENDER_LABELS,
  PRIMARY_GOAL_LABELS,
  type ActivityLevel,
  type ExerciseStat,
  type MacroTargets,
  type NeonThemeId,
  type PrimaryGoal,
  type UserGender,
  type UserProfile,
  type WeightLog,
} from '../types/app';
import { calculateMacrosApi } from '../services/aiApi';
import {
  deriveDefaultRestMacros,
  resolveProfileDualMacros,
  sanitizeMacroTargets,
} from '../utils/dayType';
import type { ScienceMacroPlan } from '../utils/autopilot';
import { normalizeNeonTheme } from '../utils/neonTheme';
import { AutopilotToggleCard } from './AutopilotToggleCard';
import { CollapsibleSection } from './CollapsibleSection';
import { NeonThemeSwitcherCard } from './NeonThemeSwitcherCard';
import { PWAInstallBanner } from './PWAInstallBanner';
import { PWAInstallButton } from './PWAInstallButton';
import { WeightProgressCard } from './WeightProgressCard';

interface ProfileViewProps {
  todayKey: string;
  profile: UserProfile;
  isDemoMode: boolean;
  weightLogs: WeightLog[];
  exerciseStats: Record<string, ExerciseStat>;
  scienceMacroPlan: ScienceMacroPlan | null;
  autopilotSyncing: boolean;
  autopilotSyncMessage: string | null;
  autopilotSyncError: string | null;
  onToggleAutopilot: (enabled: boolean) => Promise<void>;
  onRunAutopilotSync: () => Promise<void>;
  onLogTodayWeight: (weightKg: number) => Promise<void>;
  onUpdateGoals: (
    updates: Partial<
      Pick<
        UserProfile,
        | 'displayName'
        | 'dailyCaloriesGoal'
        | 'proteinGoal'
        | 'carbsGoal'
        | 'fatGoal'
        | 'trainingMacros'
        | 'restMacros'
        | 'sleepHoursGoal'
        | 'restDayCalorieAdjustment'
        | 'gender'
        | 'age'
        | 'heightCm'
        | 'weightKg'
        | 'activityLevel'
        | 'primaryGoal'
        | 'dailyStepsGoal'
        | 'includeStepsInCalorieBudget'
        | 'neonTheme'
      >
    >
  ) => Promise<void>;
  onUpdateNeonTheme: (theme: NeonThemeId) => Promise<void>;
  onLogout: () => Promise<void>;
}

const GENDER_OPTIONS: UserGender[] = ['mezczyzna', 'kobieta'];
const ACTIVITY_OPTIONS: ActivityLevel[] = ['niska', 'srednia', 'wysoka', 'bardzo_wysoka'];
const GOAL_OPTIONS: PrimaryGoal[] = ['redukcja', 'utrzymanie', 'masa'];

function validateMacroTargets(targets: MacroTargets, label: string): string | null {
  if (!Number.isFinite(targets.calories) || targets.calories < 800 || targets.calories > 10000) {
    return `${label}: kalorie muszą mieścić się w przedziale 800–10000 kcal.`;
  }
  if (!Number.isFinite(targets.protein) || targets.protein < 20 || targets.protein > 600) {
    return `${label}: białko musi mieścić się w przedziale 20–600 g.`;
  }
  if (!Number.isFinite(targets.carbs) || targets.carbs < 0 || targets.carbs > 1200) {
    return `${label}: węglowodany muszą mieścić się w przedziale 0–1200 g.`;
  }
  if (!Number.isFinite(targets.fat) || targets.fat < 10 || targets.fat > 400) {
    return `${label}: tłuszcze muszą mieścić się w przedziale 10–400 g.`;
  }
  return null;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  todayKey,
  profile,
  isDemoMode,
  weightLogs,
  exerciseStats,
  scienceMacroPlan,
  autopilotSyncing,
  autopilotSyncMessage,
  autopilotSyncError,
  onToggleAutopilot,
  onRunAutopilotSync,
  onLogTodayWeight,
  onUpdateGoals,
  onUpdateNeonTheme,
  onLogout,
}) => {
  const initialDual = resolveProfileDualMacros(profile);

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [gender, setGender] = useState<UserGender>(profile.gender);
  const [age, setAge] = useState(profile.age);
  const [heightCm, setHeightCm] = useState(profile.heightCm);
  const [weightKg, setWeightKg] = useState(profile.weightKg);
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(profile.activityLevel);
  const [primaryGoal, setPrimaryGoal] = useState<PrimaryGoal>(profile.primaryGoal);
  const [dailyStepsGoal, setDailyStepsGoal] = useState(profile.dailyStepsGoal);
  const [sleepHoursGoal, setSleepHoursGoal] = useState(profile.sleepHoursGoal);

  const [trainingMacros, setTrainingMacros] = useState<MacroTargets>(initialDual.trainingMacros);
  const [restMacros, setRestMacros] = useState<MacroTargets>(initialDual.restMacros);

  const [calculatingAi, setCalculatingAi] = useState(false);
  const [aiRationale, setAiRationale] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dual = resolveProfileDualMacros(profile);
    setDisplayName(profile.displayName);
    setGender(profile.gender);
    setAge(profile.age);
    setHeightCm(profile.heightCm);
    setWeightKg(profile.weightKg);
    setActivityLevel(profile.activityLevel);
    setPrimaryGoal(profile.primaryGoal);
    setDailyStepsGoal(profile.dailyStepsGoal);
    setSleepHoursGoal(profile.sleepHoursGoal);
    setTrainingMacros(dual.trainingMacros);
    setRestMacros(dual.restMacros);
  }, [profile]);

  const trainingMacroKcalSum = Math.round(
    trainingMacros.protein * 4 + trainingMacros.carbs * 4 + trainingMacros.fat * 9
  );
  const restMacroKcalSum = Math.round(
    restMacros.protein * 4 + restMacros.carbs * 4 + restMacros.fat * 9
  );
  const restVsTrainingDeltaKcal = Math.round(restMacros.calories - trainingMacros.calories);

  const updateTrainingField = (field: keyof MacroTargets, value: number) => {
    setTrainingMacros((prev) => ({ ...prev, [field]: value }));
    setSaved(false);
  };

  const updateRestField = (field: keyof MacroTargets, value: number) => {
    setRestMacros((prev) => ({ ...prev, [field]: value }));
    setSaved(false);
  };

  const handleCalculateMacrosAi = async () => {
    setError(null);
    setSaved(false);

    if (age < 14 || age > 100) {
      setError('Podaj prawidłowy wiek w przedziale 14–100 lat.');
      return;
    }
    if (heightCm < 120 || heightCm > 240) {
      setError('Podaj prawidłowy wzrost w przedziale 120–240 cm.');
      return;
    }
    if (weightKg < 35 || weightKg > 250) {
      setError('Podaj prawidłową wagę w przedziale 35–250 kg.');
      return;
    }

    setCalculatingAi(true);
    try {
      const result = await calculateMacrosApi({
        gender,
        age,
        heightCm,
        weightKg,
        activityLevel,
        primaryGoal,
        dailyStepsGoal: Math.max(1000, Math.min(50000, dailyStepsGoal || 10000)),
      });
      const nextTraining = sanitizeMacroTargets(
        result.trainingDay ?? {
          calories: result.dailyCaloriesGoal,
          protein: result.proteinGoal,
          carbs: result.carbsGoal,
          fat: result.fatGoal,
        },
        trainingMacros
      );
      const nextRest = sanitizeMacroTargets(
        result.restDay,
        deriveDefaultRestMacros(nextTraining)
      );
      setTrainingMacros(nextTraining);
      setRestMacros(nextRest);
      setAiRationale(result.rationale);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się wyliczyć makro przez AI.');
    } finally {
      setCalculatingAi(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);

    if (age < 14 || age > 100) {
      setError('Wiek musi mieścić się w przedziale 14–100 lat.');
      return;
    }
    if (heightCm < 120 || heightCm > 240) {
      setError('Wzrost musi mieścić się w przedziale 120–240 cm.');
      return;
    }
    if (weightKg < 35 || weightKg > 250) {
      setError('Waga musi mieścić się w przedziale 35–250 kg.');
      return;
    }
    if (dailyStepsGoal < 1000 || dailyStepsGoal > 50000) {
      setError('Dzienny cel kroków musi mieścić się w przedziale 1 000–50 000.');
      return;
    }
    const trainingErr = validateMacroTargets(trainingMacros, 'Dzień Treningowy');
    if (trainingErr) {
      setError(trainingErr);
      return;
    }
    const restErr = validateMacroTargets(restMacros, 'Dzień Nietreningowy');
    if (restErr) {
      setError(restErr);
      return;
    }

    const cleanTraining = sanitizeMacroTargets(trainingMacros);
    const cleanRest = sanitizeMacroTargets(restMacros);

    setSaving(true);
    try {
      await onUpdateGoals({
        displayName,
        gender,
        age,
        heightCm,
        weightKg,
        activityLevel,
        primaryGoal,
        dailyStepsGoal,
        dailyCaloriesGoal: cleanTraining.calories,
        proteinGoal: cleanTraining.protein,
        carbsGoal: cleanTraining.carbs,
        fatGoal: cleanTraining.fat,
        trainingMacros: cleanTraining,
        restMacros: cleanRest,
        sleepHoursGoal,
        restDayCalorieAdjustment: cleanRest.calories - cleanTraining.calories,
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się zapisać celów.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="space-y-0.5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Profil i cele
        </h1>
        <p className="text-xs sm:text-sm text-zinc-400">
          Podsumowanie celów, Autopilot AI i ustawienia konta.
        </p>
      </div>

      {/* 1. Core Essential: Calm Account & Daily Targets Overview */}
      <section className="glass-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-lg sm:text-xl font-bold text-white truncate">{profile.displayName}</h2>
          <p className="text-xs text-zinc-400">
            {PRIMARY_GOAL_LABELS[profile.primaryGoal]} · {profile.weightKg} kg · {profile.heightCm} cm
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="rounded-2xl bg-[#0E0E12] border border-white/[0.08] p-4 space-y-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-zinc-400">Dzień Treningowy</p>
              <span className="w-2 h-2 rounded-full bg-[var(--pf-accent)] shrink-0" aria-hidden="true" />
            </div>
            <p className="font-mono tabular-nums text-lg font-bold text-white whitespace-nowrap">
              {trainingMacros.calories} kcal
            </p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono tabular-nums text-xs text-zinc-400">
              <span className="whitespace-nowrap">B {trainingMacros.protein}g</span>
              <span className="whitespace-nowrap">W {trainingMacros.carbs}g</span>
              <span className="whitespace-nowrap">T {trainingMacros.fat}g</span>
            </div>
          </div>
          <div className="rounded-2xl bg-[#0E0E12] border border-white/[0.08] p-4 space-y-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-zinc-400">Dzień Nietreningowy</p>
              <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" aria-hidden="true" />
            </div>
            <p className="font-mono tabular-nums text-lg font-bold text-white whitespace-nowrap">
              {restMacros.calories} kcal
            </p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono tabular-nums text-xs text-zinc-400">
              <span className="whitespace-nowrap">B {restMacros.protein}g</span>
              <span className="whitespace-nowrap">W {restMacros.carbs}g</span>
              <span className="whitespace-nowrap">T {restMacros.fat}g</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Core Essential: Master Switch Card: Tryb Autopilot AI */}
      <AutopilotToggleCard
        profile={profile}
        scienceMacroPlan={scienceMacroPlan}
        syncing={autopilotSyncing}
        syncMessage={autopilotSyncMessage}
        syncError={autopilotSyncError}
        onToggleAutopilot={onToggleAutopilot}
        onRunAutopilotSync={onRunAutopilotSync}
      />

      {/* Progressive Disclosure 1: Weight Log & PR Progress */}
      <CollapsibleSection
        title="Waga poranna i progres PR"
        subtitle="Wykres wagi 30 dni, średnia 7-dniowa i rekordy siłowe"
        icon={<Scale className="w-4 h-4" />}
        contentClassName="pt-3"
      >
        <WeightProgressCard
          todayKey={todayKey}
          currentProfileWeightKg={profile.weightKg}
          primaryGoal={profile.primaryGoal}
          weightLogs={weightLogs}
          exerciseStats={exerciseStats}
          onLogTodayWeight={onLogTodayWeight}
        />
      </CollapsibleSection>

      {/* Progressive Disclosure 2: Physical Parameters, AI Calculator & Dual Macro Targets */}
      <CollapsibleSection
        title="Parametry fizyczne i cele makro"
        subtitle="Wiek, waga, kroki, sen, kalkulator Gemini i ręczna edycja makro"
        icon={<SlidersHorizontal className="w-4 h-4" />}
        contentClassName="pt-3"
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-white">Twoje parametry i cele</h3>
            <p className="text-xs text-zinc-400">
              Dane zapisują się na Twoim koncie i służą do personalizacji kalorii oraz kroków.
            </p>
          </div>

          {/* Display Name */}
          <div className="space-y-1.5">
            <label htmlFor="profile-name" className="block text-xs font-medium text-zinc-300">
              Imię / nazwa profilu
            </label>
            <input
              id="profile-name"
              type="text"
              maxLength={80}
              required
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setSaved(false);
              }}
              className="w-full min-h-[44px] rounded-2xl bg-black/40 border border-white/[0.10] px-3.5 text-sm text-white focus:outline-none focus:border-[#FF5E3A]/70"
            />
          </div>

          {/* Gender Toggle */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-300">Płeć</span>
            <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Wybór płci">
              {GENDER_OPTIONS.map((opt) => {
                const active = gender === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setGender(opt);
                      setSaved(false);
                    }}
                    className={`min-h-[44px] rounded-2xl border text-sm font-medium transition-colors ${
                      active
                        ? 'bg-white/[0.10] border-white/[0.24] text-white'
                        : 'bg-[#0E0E12] border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    {GENDER_LABELS[opt]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Age, Height, Weight */}
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="param-age" className="block text-xs font-medium text-zinc-300">
                Wiek (lata)
              </label>
              <input
                id="param-age"
                type="number"
                inputMode="numeric"
                min={14}
                max={100}
                value={age}
                onChange={(e) => {
                  setAge(Number(e.target.value) || 0);
                  setSaved(false);
                }}
                className="w-full min-h-[44px] rounded-2xl bg-black/40 border border-white/[0.10] px-3 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#22D3EE]/70"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="param-height" className="block text-xs font-medium text-zinc-300">
                Wzrost (cm)
              </label>
              <input
                id="param-height"
                type="number"
                inputMode="numeric"
                min={120}
                max={240}
                value={heightCm}
                onChange={(e) => {
                  setHeightCm(Number(e.target.value) || 0);
                  setSaved(false);
                }}
                className="w-full min-h-[44px] rounded-2xl bg-black/40 border border-white/[0.10] px-3 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#22D3EE]/70"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="param-weight" className="block text-xs font-medium text-zinc-300">
                Waga (kg)
              </label>
              <input
                id="param-weight"
                type="number"
                inputMode="decimal"
                min={35}
                max={250}
                step={0.5}
                value={weightKg}
                onChange={(e) => {
                  setWeightKg(Number(e.target.value) || 0);
                  setSaved(false);
                }}
                className="w-full min-h-[44px] rounded-2xl bg-black/40 border border-white/[0.10] px-3 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#22D3EE]/70"
              />
            </div>
          </div>

          {/* Activity Level */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-300">Poziom aktywności</span>
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-2"
              role="group"
              aria-label="Poziom aktywności"
            >
              {ACTIVITY_OPTIONS.map((level) => {
                const active = activityLevel === level;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setActivityLevel(level);
                      setSaved(false);
                    }}
                    className={`min-h-[44px] px-2.5 rounded-2xl border text-xs sm:text-sm font-medium transition-colors ${
                      active
                        ? 'bg-white/[0.10] border-white/[0.24] text-white'
                        : 'bg-[#0E0E12] border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    {ACTIVITY_LEVEL_LABELS[level]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Goal Buttons */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-300">Cel główny</span>
            <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="Cel główny">
              {GOAL_OPTIONS.map((goal) => {
                const active = primaryGoal === goal;
                return (
                  <button
                    key={goal}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setPrimaryGoal(goal);
                      setSaved(false);
                    }}
                    className={`min-h-[46px] px-3 rounded-2xl border text-xs sm:text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--pf-accent)]/14 border-[var(--pf-accent)]/55 text-white'
                        : 'bg-[#0E0E12] border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    {PRIMARY_GOAL_LABELS[goal]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Daily Steps Goal & Sleep Goal */}
          <div className="grid grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="goal-steps"
                className="flex items-center gap-1.5 text-xs font-medium text-[#22D3EE]"
              >
                <Footprints className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Dzienny cel kroków</span>
              </label>
              <input
                id="goal-steps"
                type="number"
                inputMode="numeric"
                min={1000}
                max={50000}
                step={500}
                value={dailyStepsGoal}
                onChange={(e) => {
                  setDailyStepsGoal(Number(e.target.value) || 0);
                  setSaved(false);
                }}
                className="w-full min-h-[44px] rounded-2xl bg-black/40 border border-white/[0.10] px-3.5 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#22D3EE]/70"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="goal-sleep" className="block text-xs font-medium text-[#10B981]">
                Cel snu (godziny)
              </label>
              <input
                id="goal-sleep"
                type="number"
                inputMode="decimal"
                min={4}
                max={14}
                step={0.5}
                value={sleepHoursGoal}
                onChange={(e) => {
                  setSleepHoursGoal(Number(e.target.value) || 0);
                  setSaved(false);
                }}
                className="w-full min-h-[44px] rounded-2xl bg-black/40 border border-white/[0.10] px-3.5 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#10B981]/70"
              />
            </div>
          </div>

          {/* Neon AI Macro Calculator CTA */}
          <div className="pt-1 space-y-3">
            <button
              type="button"
              disabled={calculatingAi}
              onClick={() => void handleCalculateMacrosAi()}
              className="pf-primary-btn w-full min-h-[48px] px-5 py-3 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60"
            >
              {calculatingAi ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  <span>Gemini wylicza oba profile makro...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Wylicz moje makro przez AI (Gemini)</span>
                </>
              )}
            </button>

            {aiRationale && (
              <div
                aria-live="polite"
                className="rounded-2xl bg-[#22D3EE]/10 border border-[#22D3EE]/30 px-4 py-3 text-xs text-zinc-100 leading-relaxed flex items-start gap-2.5"
              >
                <Sparkles className="w-4 h-4 text-[#84CC16] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p>{aiRationale}</p>
                  <p className="text-[11px] text-[#67E8F9]">
                    Uzupełniono oba profile poniżej — sprawdź wartości i kliknij „Zapisz cele”.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Dual Macro Targets: Dzień Treningowy & Dzień Nietreningowy */}
          <div className="pt-4 border-t border-white/[0.08] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">Podwójne cele makro</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Osobne cele dla dnia z treningiem i dnia regeneracji — przełączane na żywo w całej aplikacji.
                </p>
              </div>
              <span className="inline-flex items-center rounded-full bg-white/[0.05] border border-white/[0.10] px-2.5 py-1 font-mono tabular-nums text-[11px] text-zinc-300">
                Różnica DNT:{' '}
                <strong className="ml-1 text-[#22D3EE]">
                  {restVsTrainingDeltaKcal > 0
                    ? `+${restVsTrainingDeltaKcal} kcal`
                    : `${restVsTrainingDeltaKcal} kcal`}
                </strong>
              </span>
            </div>

            {/* Card 1: Dzień Treningowy */}
            <section
              aria-label="Cele makro — Dzień Treningowy"
              className="rounded-2xl bg-[#101014] border border-white/[0.08] p-4 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                    <Dumbbell className="w-4 h-4 text-[var(--pf-accent)]" aria-hidden="true" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Dzień Treningowy</h4>
                    <p className="text-[11px] text-zinc-400">
                      Wyższe kalorie i węglowodany pod energię na trening
                    </p>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-xs font-semibold text-[#FF8C73]">
                  {trainingMacros.calories} kcal
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="training-goal-kcal"
                    className="block text-[11px] font-medium text-[#FF5E3A]"
                  >
                    Kalorie (kcal)
                  </label>
                  <input
                    id="training-goal-kcal"
                    type="number"
                    inputMode="numeric"
                    min={800}
                    max={10000}
                    step={10}
                    value={trainingMacros.calories}
                    onChange={(e) => updateTrainingField('calories', Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#FF5E3A]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="training-goal-protein"
                    className="block text-[11px] font-medium text-[#A855F7]"
                  >
                    Białko (g)
                  </label>
                  <input
                    id="training-goal-protein"
                    type="number"
                    inputMode="numeric"
                    min={20}
                    max={600}
                    value={trainingMacros.protein}
                    onChange={(e) => updateTrainingField('protein', Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#A855F7]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="training-goal-carbs"
                    className="block text-[11px] font-medium text-[#06B6D4]"
                  >
                    Węglowodany (g)
                  </label>
                  <input
                    id="training-goal-carbs"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1200}
                    value={trainingMacros.carbs}
                    onChange={(e) => updateTrainingField('carbs', Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#06B6D4]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="training-goal-fat"
                    className="block text-[11px] font-medium text-[#F59E0B]"
                  >
                    Tłuszcze (g)
                  </label>
                  <input
                    id="training-goal-fat"
                    type="number"
                    inputMode="numeric"
                    min={10}
                    max={400}
                    value={trainingMacros.fat}
                    onChange={(e) => updateTrainingField('fat', Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#F59E0B]"
                  />
                </div>
              </div>

              <p className="text-[11px] text-zinc-400 font-mono tabular-nums">
                Suma kaloryczna z makro (4/4/9):{' '}
                <span className="text-zinc-200">{trainingMacroKcalSum} kcal</span>
              </p>
            </section>

            {/* Card 2: Dzień Nietreningowy */}
            <section
              aria-label="Cele makro — Dzień Nietreningowy"
              className="rounded-2xl bg-[#101014] border border-white/[0.08] p-4 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                    <BatteryCharging className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Dzień Nietreningowy</h4>
                    <p className="text-[11px] text-zinc-400">
                      Niższe kalorie i węglowodany, stałe białko na regenerację
                    </p>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-xs font-semibold text-[#67E8F9]">
                  {restMacros.calories} kcal
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="rest-goal-kcal"
                    className="block text-[11px] font-medium text-[#22D3EE]"
                  >
                    Kalorie (kcal)
                  </label>
                  <input
                    id="rest-goal-kcal"
                    type="number"
                    inputMode="numeric"
                    min={800}
                    max={10000}
                    step={10}
                    value={restMacros.calories}
                    onChange={(e) => updateRestField('calories', Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#22D3EE]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="rest-goal-protein"
                    className="block text-[11px] font-medium text-[#A855F7]"
                  >
                    Białko (g)
                  </label>
                  <input
                    id="rest-goal-protein"
                    type="number"
                    inputMode="numeric"
                    min={20}
                    max={600}
                    value={restMacros.protein}
                    onChange={(e) => updateRestField('protein', Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#A855F7]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="rest-goal-carbs"
                    className="block text-[11px] font-medium text-[#06B6D4]"
                  >
                    Węglowodany (g)
                  </label>
                  <input
                    id="rest-goal-carbs"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1200}
                    value={restMacros.carbs}
                    onChange={(e) => updateRestField('carbs', Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#06B6D4]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="rest-goal-fat"
                    className="block text-[11px] font-medium text-[#F59E0B]"
                  >
                    Tłuszcze (g)
                  </label>
                  <input
                    id="rest-goal-fat"
                    type="number"
                    inputMode="numeric"
                    min={10}
                    max={400}
                    value={restMacros.fat}
                    onChange={(e) => updateRestField('fat', Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] rounded-xl bg-black/50 border border-white/[0.12] px-3 font-mono tabular-nums text-sm font-semibold text-white focus:outline-none focus:border-[#F59E0B]"
                  />
                </div>
              </div>

              <p className="text-[11px] text-zinc-400 font-mono tabular-nums">
                Suma kaloryczna z makro (4/4/9):{' '}
                <span className="text-zinc-200">{restMacroKcalSum} kcal</span>
              </p>
            </section>
          </div>

          {error && (
            <div role="alert" className="rounded-2xl bg-[#FF5E3A]/10 border border-[#FF5E3A]/30 px-4 py-3 text-xs text-[#FF8C73]">
              {error}
            </div>
          )}

          {saved && (
            <div className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/30 px-4 py-3 text-xs text-[#34D399] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Oba profile makro (Treningowy i Nietreningowy) zostały zapisane i są aktywne w całej aplikacji.</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="pf-primary-btn w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Zapisywanie...' : 'Zapisz cele'}</span>
          </button>
        </form>
      </CollapsibleSection>

      {/* Progressive Disclosure 3: Theme & PWA */}
      <CollapsibleSection
        title="Wygląd i aplikacja na telefon (PWA)"
        subtitle="Motyw kolorystyczny i instalacja na ekranie głównym"
        icon={<Palette className="w-4 h-4" />}
        contentClassName="space-y-4 pt-3"
      >
        <NeonThemeSwitcherCard
          currentTheme={normalizeNeonTheme(profile.neonTheme)}
          onSelectTheme={onUpdateNeonTheme}
        />

        <PWAInstallBanner />

        <div className="rounded-2xl bg-[#0E0E12] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">Aplikacja PWA (Android i iOS)</h3>
              <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                Dodaj PULSEFORGE do ekranu głównego w Chrome lub Safari.
              </p>
            </div>
            <Smartphone className="w-5 h-5 shrink-0" style={{ color: 'var(--pf-accent)' }} />
          </div>
          <PWAInstallButton alwaysShowGuide />
        </div>
      </CollapsibleSection>

      {/* Progressive Disclosure 4: Account, Privacy & Logout */}
      <CollapsibleSection
        title="Konto i prywatność"
        subtitle={profile.email}
        icon={<Shield className="w-4 h-4" />}
        contentClassName="space-y-4 pt-3"
      >
        <dl className="space-y-2.5 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-zinc-400">Adres e-mail</dt>
            <dd className="text-white font-medium truncate">{profile.email}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-zinc-400">Tryb zapisu</dt>
            <dd className="text-white font-medium">
              {isDemoMode ? 'Podgląd lokalny (przeglądarka)' : 'Firebase Firestore (chmura)'}
            </dd>
          </div>
        </dl>

        <div className="pt-3 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[44px] px-4 py-2 rounded-2xl bg-[#FF5E3A]/10 hover:bg-[#FF5E3A]/20 border border-[#FF5E3A]/25 text-sm font-medium text-[#FF8C73] flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{isDemoMode ? 'Wyjdź z podglądu i zaloguj się' : 'Wyloguj się'}</span>
          </button>
        </div>

        <footer className="rounded-2xl bg-[#0E0E12] border border-white/[0.08] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/ikonka_fe120dd4.jpg"
              alt="Logo PULSEFORGE"
              className="w-8 h-8 rounded-xl object-cover border border-white/[0.10] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-[0.16em] text-white uppercase">
                PULSEFORGE
              </p>
              <p className="text-[11px] text-zinc-500">by smil3k</p>
            </div>
          </div>
          <span className="font-mono text-[11px] text-zinc-500 whitespace-nowrap">
            Aplikacja PWA
          </span>
        </footer>
      </CollapsibleSection>
    </div>
  );
};
