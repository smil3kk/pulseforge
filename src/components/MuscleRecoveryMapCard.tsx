import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, ChevronDown, ChevronUp, Moon, X } from 'lucide-react';
import type {
  DailyDayType,
  ExerciseLibraryItem,
  ExerciseStat,
  SleepLog,
  WorkoutAdaptation,
  WorkoutPlan,
} from '../types/app';
import { MUSCLE_GROUP_LABELS } from '../types/app';
import { triggerHaptic } from '../utils/haptics';
import {
  calculateUpperBodyMuscleRecovery,
  RECOVERY_STATUS_META,
  UPPER_BODY_MUSCLE_ORDER,
  type MuscleRecoveryState,
  type UpperBodyMuscleGroup,
} from '../utils/muscleRecovery';

interface MuscleRecoveryMapCardProps {
  exerciseStats: Record<string, ExerciseStat>;
  workoutPlan: WorkoutPlan | null;
  customExercises: ExerciseLibraryItem[];
  latestSleep: SleepLog | null;
  dailyDayTypesByDate?: Record<string, DailyDayType>;
  adaptations?: Record<string, WorkoutAdaptation>;
}

const COLLAPSE_STORAGE_KEY = 'pf_muscle_recovery_collapsed';

function readInitialCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

interface MuscleRegionProps {
  muscle: UpperBodyMuscleGroup;
  state: MuscleRecoveryState;
  selected: boolean;
  onSelect: (muscle: UpperBodyMuscleGroup) => void;
  children: React.ReactNode;
}

const MuscleRegionGroup: React.FC<MuscleRegionProps> = ({
  muscle,
  state,
  selected,
  onSelect,
  children,
}) => {
  const handleKeyDown = (e: React.KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(muscle);
    }
  };

  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`${MUSCLE_GROUP_LABELS[muscle]}: ${state.recoveryPct}% (${state.statusLabel}), ostatni trening: ${state.lastTrainedLabel}`}
      aria-pressed={selected}
      onClick={() => onSelect(muscle)}
      onKeyDown={handleKeyDown}
      className="cursor-pointer outline-none focus-visible:opacity-100"
      style={{
        fill: state.color,
        fillOpacity: selected ? 0.72 : 0.36,
        stroke: selected ? '#FFFFFF' : state.color,
        strokeWidth: selected ? 1.8 : 1.15,
        strokeOpacity: selected ? 0.95 : 0.78,
        transition: 'fill-opacity 220ms ease, stroke-width 220ms ease',
      }}
    >
      {children}
    </g>
  );
};

interface UpperBodySilhouetteProps {
  side: 'front' | 'back';
  muscles: Record<UpperBodyMuscleGroup, MuscleRecoveryState>;
  selectedMuscle: UpperBodyMuscleGroup | null;
  onSelect: (muscle: UpperBodyMuscleGroup) => void;
}

const UpperBodySilhouetteSvg: React.FC<UpperBodySilhouetteProps> = ({
  side,
  muscles,
  selectedMuscle,
  onSelect,
}) => {
  const isFront = side === 'front';

  return (
    <div className="flex flex-col items-center min-w-0">
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-1.5">
        {isFront ? 'Przód' : 'Tył'}
      </span>
      <svg
        viewBox="0 0 220 248"
        className="w-full max-w-[175px] sm:max-w-[195px] h-auto select-none overflow-visible"
        role="img"
        aria-label={isFront ? 'Sylwetka górnej części ciała — przód' : 'Sylwetka górnej części ciała — tył'}
      >
        {/* Minimalist dark anatomical upper-body frame (symmetrical around x = 110) */}
        <g
          fill="#14141A"
          stroke="rgba(255, 255, 255, 0.14)"
          strokeWidth="1.25"
          strokeLinejoin="round"
        >
          {/* Head */}
          <ellipse cx="110" cy="24" rx="14.5" ry="17.5" />
          {/* Neck & Torso & Arms continuous athletic upper-body silhouette */}
          <path d="M 101 40 L 100 50 C 90 54 78 58 66 61 C 52 65 45 76 44 92 L 39 144 L 29 203 C 28 210 30 218 33 224 C 36 227 40 226 42 221 L 48 205 L 59 152 L 64 114 L 70 116 L 74 166 L 78 214 L 142 214 L 146 166 L 150 116 L 156 114 L 161 152 L 172 205 L 178 221 C 180 226 184 227 187 224 C 190 218 192 210 191 203 L 181 144 L 176 92 C 175 76 168 65 154 61 C 142 58 130 54 120 50 L 119 40 Z" />
        </g>

        {/* Subtle anatomical centerline guide */}
        <line
          x1="110"
          y1="56"
          x2="110"
          y2="208"
          stroke="rgba(255,255,255,0.05)"
          strokeWidth="1"
          strokeDasharray="3 4"
        />

        {isFront ? (
          <>
            {/* Kaptury (Front upper traps) */}
            <MuscleRegionGroup
              muscle="kaptury"
              state={muscles.kaptury}
              selected={selectedMuscle === 'kaptury'}
              onSelect={onSelect}
            >
              <path d="M 100 49 C 92 55 83 59 74 62 C 82 67 93 66 102 62 Z" />
              <path d="M 120 49 C 128 55 137 59 146 62 C 138 67 127 66 118 62 Z" />
            </MuscleRegionGroup>

            {/* Barki (Front deltoids) */}
            <MuscleRegionGroup
              muscle="barki"
              state={muscles.barki}
              selected={selectedMuscle === 'barki'}
              onSelect={onSelect}
            >
              <path d="M 73 63 C 58 65 48 75 48 91 C 54 96 63 93 68 85 C 71 78 73 70 73 63 Z" />
              <path d="M 147 63 C 162 65 172 75 172 91 C 166 96 157 93 152 85 C 149 78 147 70 147 63 Z" />
            </MuscleRegionGroup>

            {/* Klatka (Pectorals) */}
            <MuscleRegionGroup
              muscle="klatka"
              state={muscles.klatka}
              selected={selectedMuscle === 'klatka'}
              onSelect={onSelect}
            >
              <path d="M 107 70 C 95 68 81 70 73 79 C 70 90 73 105 84 109 C 94 112 103 109 107 102 Z" />
              <path d="M 113 70 C 125 68 139 70 147 79 C 150 90 147 105 136 109 C 126 112 117 109 113 102 Z" />
            </MuscleRegionGroup>

            {/* Biceps (Front upper arms) */}
            <MuscleRegionGroup
              muscle="biceps"
              state={muscles.biceps}
              selected={selectedMuscle === 'biceps'}
              onSelect={onSelect}
            >
              <path d="M 52 96 C 45 106 43 124 45 141 C 50 146 57 145 61 138 C 64 123 63 106 59 96 Z" />
              <path d="M 168 96 C 175 106 177 124 175 141 C 170 146 163 145 159 138 C 156 123 157 106 161 96 Z" />
            </MuscleRegionGroup>

            {/* Przedramię (Front forearms) */}
            <MuscleRegionGroup
              muscle="przedramie"
              state={muscles.przedramie}
              selected={selectedMuscle === 'przedramie'}
              onSelect={onSelect}
            >
              <path d="M 45 148 C 39 162 35 182 33 202 C 37 205 42 204 45 200 C 50 183 54 165 56 150 Z" />
              <path d="M 175 148 C 181 162 185 182 187 202 C 183 205 178 204 175 200 C 170 183 166 165 164 150 Z" />
            </MuscleRegionGroup>

            {/* Brzuch (Rectus abdominis 6-pack + lower core) */}
            <MuscleRegionGroup
              muscle="brzuch"
              state={muscles.brzuch}
              selected={selectedMuscle === 'brzuch'}
              onSelect={onSelect}
            >
              {/* Transparent hit-target rect covering the entire core */}
              <rect x="86" y="114" width="48" height="92" rx="10" fill="transparent" stroke="none" />
              {/* Upper abs */}
              <rect x="93" y="117" width="14.5" height="17" rx="4.5" />
              <rect x="112.5" y="117" width="14.5" height="17" rx="4.5" />
              {/* Mid abs */}
              <rect x="93.5" y="138" width="14" height="17.5" rx="4.5" />
              <rect x="112.5" y="138" width="14" height="17.5" rx="4.5" />
              {/* Lower abs */}
              <rect x="94.5" y="159.5" width="13" height="17.5" rx="4.5" />
              <rect x="112.5" y="159.5" width="13" height="17.5" rx="4.5" />
              {/* Lower V-core */}
              <path d="M 95.5 181 L 107.5 181 L 107.5 202 C 101 200 97 193 95.5 181 Z" />
              <path d="M 124.5 181 L 112.5 181 L 112.5 202 C 119 200 123 193 124.5 181 Z" />
            </MuscleRegionGroup>
          </>
        ) : (
          <>
            {/* Kaptury (Back upper + mid trapezius kite) */}
            <MuscleRegionGroup
              muscle="kaptury"
              state={muscles.kaptury}
              selected={selectedMuscle === 'kaptury'}
              onSelect={onSelect}
            >
              <path d="M 102 47 C 93 54 83 58 75 62 C 82 72 95 88 110 112 C 125 88 138 72 145 62 C 137 58 127 54 118 47 Z" />
            </MuscleRegionGroup>

            {/* Barki (Rear deltoids) */}
            <MuscleRegionGroup
              muscle="barki"
              state={muscles.barki}
              selected={selectedMuscle === 'barki'}
              onSelect={onSelect}
            >
              <path d="M 74 63 C 58 65 48 75 48 91 C 55 96 64 93 70 85 C 73 78 75 70 74 63 Z" />
              <path d="M 146 63 C 162 65 172 75 172 91 C 165 96 156 93 150 85 C 147 78 145 70 146 63 Z" />
            </MuscleRegionGroup>

            {/* Plecy (Lats + Rhomboids + Lower back erectors) */}
            <MuscleRegionGroup
              muscle="plecy"
              state={muscles.plecy}
              selected={selectedMuscle === 'plecy'}
              onSelect={onSelect}
            >
              {/* Left lat wing & mid-back */}
              <path d="M 72 88 C 68 112 73 142 84 169 C 92 173 102 173 106 167 L 106 116 C 95 104 83 94 72 88 Z" />
              {/* Right lat wing & mid-back */}
              <path d="M 148 88 C 152 112 147 142 136 169 C 128 173 118 173 114 167 L 114 116 C 125 104 137 94 148 88 Z" />
              {/* Lower back erectors */}
              <path d="M 92 176 L 107 176 L 107 204 C 98 203 93 194 92 176 Z" />
              <path d="M 128 176 L 113 176 L 113 204 C 122 203 127 194 128 176 Z" />
            </MuscleRegionGroup>

            {/* Triceps (Rear upper arms) */}
            <MuscleRegionGroup
              muscle="triceps"
              state={muscles.triceps}
              selected={selectedMuscle === 'triceps'}
              onSelect={onSelect}
            >
              <path d="M 51 96 C 44 106 42 124 44 141 C 49 146 57 145 61 138 C 64 123 63 106 58 96 Z" />
              <path d="M 169 96 C 176 106 178 124 176 141 C 171 146 163 145 159 138 C 156 123 157 106 162 96 Z" />
            </MuscleRegionGroup>

            {/* Przedramię (Rear forearms) */}
            <MuscleRegionGroup
              muscle="przedramie"
              state={muscles.przedramie}
              selected={selectedMuscle === 'przedramie'}
              onSelect={onSelect}
            >
              <path d="M 45 148 C 39 162 35 182 33 202 C 37 205 42 204 45 200 C 50 183 54 165 56 150 Z" />
              <path d="M 175 148 C 181 162 185 182 187 202 C 183 205 178 204 175 200 C 170 183 166 165 164 150 Z" />
            </MuscleRegionGroup>
          </>
        )}
      </svg>
    </div>
  );
};

export const MuscleRecoveryMapCard: React.FC<MuscleRecoveryMapCardProps> = ({
  exerciseStats,
  workoutPlan,
  customExercises,
  latestSleep,
  dailyDayTypesByDate,
  adaptations,
}) => {
  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
  const [selectedMuscle, setSelectedMuscle] = useState<UpperBodyMuscleGroup | null>(null);

  const summary = useMemo(
    () =>
      calculateUpperBodyMuscleRecovery({
        exerciseStats,
        workoutPlan,
        customExercises,
        latestSleep,
        dailyDayTypesByDate,
        adaptations,
      }),
    [exerciseStats, workoutPlan, customExercises, latestSleep, dailyDayTypesByDate, adaptations]
  );

  const handleToggleCollapse = () => {
    triggerHaptic(10);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors in private browsing
      }
      return next;
    });
  };

  const handleSelectMuscle = (muscle: UpperBodyMuscleGroup) => {
    triggerHaptic(12);
    setSelectedMuscle((prev) => (prev === muscle ? null : muscle));
  };

  const selectedState = selectedMuscle ? summary.muscles[selectedMuscle] : null;
  const selectedMeta = selectedState ? RECOVERY_STATUS_META[selectedState.status] : null;

  return (
    <section
      aria-label="Mapa Regeneracji mięśni górnej części ciała"
      className="glass-card rounded-3xl overflow-hidden border border-white/[0.08]"
    >
      {/* Collapsible Header Bar */}
      <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleToggleCollapse}
          aria-expanded={!collapsed}
          className="flex-1 min-w-0 flex items-center gap-3 text-left min-h-[44px] focus-visible:outline-none group"
        >
          <div className="w-10 h-10 rounded-2xl bg-[#10B981]/12 border border-[#10B981]/30 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5 text-[#10B981]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-base sm:text-lg font-bold text-white leading-tight">
                Mapa Regeneracji
              </h2>
              <span className="font-mono tabular-nums text-xs font-semibold text-[#10B981]">
                {summary.averageRecoveryPct}% śr.
              </span>
            </div>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              Gotowe:{' '}
              <span className="font-mono tabular-nums text-zinc-200">{summary.readyCount}/8</span>
              {summary.fatiguedCount > 0 && (
                <>
                  {' · '}
                  <span className="text-[#FF5E3A] font-mono tabular-nums">
                    {summary.fatiguedCount} zmęcz.
                  </span>
                </>
              )}
              {summary.recoveringCount > 0 && (
                <>
                  {' · '}
                  <span className="text-[#F59E0B] font-mono tabular-nums">
                    {summary.recoveringCount} regen.
                  </span>
                </>
              )}
              {summary.sleepScore !== null && (
                <>
                  {' · '}
                  <span>Sen {summary.sleepScore}/10</span>
                </>
              )}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={handleToggleCollapse}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Rozwiń Mapę Regeneracji' : 'Zwiń Mapę Regeneracji'}
          className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-300 flex items-center justify-center gap-1.5 transition-colors shrink-0"
        >
          <span className="hidden sm:inline">{collapsed ? 'Rozwiń' : 'Zwiń'}</span>
          {collapsed ? (
            <ChevronDown className="w-4 h-4 text-zinc-300" />
          ) : (
            <ChevronUp className="w-4 h-4 text-zinc-300" />
          )}
        </button>
      </div>

      {/* Collapsible Content */}
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            key="recovery-map-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="px-4 sm:px-5 pb-5 pt-1 space-y-4 border-t border-white/[0.06]">
              {/* Legend & Sleep weighting note */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 text-[11px] text-zinc-400">
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#FF5E3A]" aria-hidden="true" />
                    <span>&lt;24h Zmęczona</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]" aria-hidden="true" />
                    <span>24–48h Regeneruje</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" aria-hidden="true" />
                    <span>&gt;48h Gotowa</span>
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-zinc-400">
                  <Moon className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                  <span>
                    {summary.sleepScore !== null
                      ? `Waga snu: ${summary.sleepScore}/10 (${Math.round(summary.sleepMultiplier * 100)}%)`
                      : 'Brak wpisu o śnie (waga 100%)'}
                  </span>
                </span>
              </div>

              {/* Minimalist Dark-Mode SVG Canvas (Front & Back Side-by-Side) */}
              <div className="relative rounded-2xl bg-[#0B0B0E] border border-white/[0.06] px-3 sm:px-5 py-4">
                <div className="grid grid-cols-2 gap-3 sm:gap-6 items-center justify-items-center">
                  <UpperBodySilhouetteSvg
                    side="front"
                    muscles={summary.muscles}
                    selectedMuscle={selectedMuscle}
                    onSelect={handleSelectMuscle}
                  />
                  <UpperBodySilhouetteSvg
                    side="back"
                    muscles={summary.muscles}
                    selectedMuscle={selectedMuscle}
                    onSelect={handleSelectMuscle}
                  />
                </div>

                {/* Interactive Compact Tooltip on Tap */}
                <AnimatePresence mode="wait">
                  {selectedState && selectedMeta ? (
                    <motion.div
                      key={selectedState.muscle}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16 }}
                      role="status"
                      className="mt-3.5 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 border backdrop-blur-md"
                      style={{
                        backgroundColor: selectedMeta.bgTint,
                        borderColor: selectedMeta.borderTint,
                      }}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-bold text-white">
                            {MUSCLE_GROUP_LABELS[selectedState.muscle]}
                          </span>
                          <span
                            className="font-mono tabular-nums text-sm font-extrabold"
                            style={{ color: selectedState.color }}
                          >
                            {selectedState.recoveryPct}%
                          </span>
                          <span
                            className="text-[11px] font-semibold"
                            style={{ color: selectedState.color }}
                          >
                            · {selectedState.statusLabel}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-300 truncate">
                          Ostatni trening:{' '}
                          <span className="font-mono tabular-nums text-white font-medium">
                            {selectedState.lastTrainedLabel}
                          </span>
                          {selectedState.lastExerciseName && (
                            <span className="text-zinc-400">
                              {' '}
                              ({selectedState.lastExerciseName}
                              {selectedState.isSecondaryOnly ? ' · pomocniczo' : ''})
                            </span>
                          )}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedMuscle(null)}
                        aria-label="Zamknij podgląd partii"
                        className="min-h-[36px] min-w-[36px] rounded-xl bg-black/30 hover:bg-black/50 text-zinc-300 hover:text-white flex items-center justify-center shrink-0 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </motion.div>
                  ) : (
                    <motion.p
                      key="recovery-hint"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="mt-3 text-center text-[11px] text-zinc-500"
                    >
                      Dotknij partię na sylwetce lub poniżej, aby sprawdzić % regeneracji i czas od ostatniego treningu.
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>

              {/* Accessible Touch-Friendly 8-Muscle Breakdown Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {UPPER_BODY_MUSCLE_ORDER.map((muscleKey) => {
                  const item = summary.muscles[muscleKey];
                  const isSelected = selectedMuscle === muscleKey;
                  return (
                    <button
                      key={muscleKey}
                      type="button"
                      onClick={() => handleSelectMuscle(muscleKey)}
                      aria-pressed={isSelected}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-white/[0.10] border-white/30'
                          : 'bg-white/[0.025] hover:bg-white/[0.06] border-white/[0.07]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: item.color,
                          }}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-medium text-zinc-200 truncate">
                          {item.label}
                        </span>
                      </span>
                      <span
                        className="font-mono tabular-nums text-xs font-bold shrink-0"
                        style={{ color: item.color }}
                      >
                        {item.recoveryPct}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
