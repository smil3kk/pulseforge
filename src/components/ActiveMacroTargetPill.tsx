import React from 'react';
import { BatteryCharging, Dumbbell } from 'lucide-react';
import type { DayType } from '../types/app';
import { formatActiveTargetPillText } from '../utils/dayType';

interface ActiveMacroTargetPillProps {
  dayType: DayType;
  calories: number;
  className?: string;
}

export const ActiveMacroTargetPill: React.FC<ActiveMacroTargetPillProps> = ({
  dayType,
  calories,
  className = '',
}) => {
  const isRest = dayType === 'rest';
  const label = formatActiveTargetPillText(dayType, calories);

  return (
    <span
      data-testid="active-macro-target-pill"
      className={`inline-flex items-center gap-1.5 max-w-full rounded-full bg-white/[0.05] border border-white/10 px-3 py-1 text-[11px] leading-snug font-medium font-mono tabular-nums text-zinc-200 whitespace-normal transition-colors ${className}`}
    >
      <span
        aria-hidden="true"
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
          isRest ? 'bg-[#10B981]' : 'bg-[var(--pf-accent)]'
        }`}
      />
      {isRest ? (
        <BatteryCharging className="w-3.5 h-3.5 shrink-0 text-[#10B981]" aria-hidden="true" />
      ) : (
        <Dumbbell className="w-3.5 h-3.5 shrink-0 text-[var(--pf-accent)]" aria-hidden="true" />
      )}
      <span className="min-w-0 break-words">{label}</span>
    </span>
  );
};
