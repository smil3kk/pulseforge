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
      className={`inline-flex items-center gap-1.5 max-w-full rounded-2xl sm:rounded-full border px-2.5 py-1 text-[11px] leading-snug font-semibold font-mono tabular-nums whitespace-normal transition-colors ${
        isRest
          ? 'bg-[#22D3EE]/14 border-[#22D3EE]/50 text-[#67E8F9] shadow-[0_0_16px_-4px_rgba(34,211,238,0.5)]'
          : 'bg-[#FF5E3A]/15 border-[#FF5E3A]/55 text-[#FF9B82] shadow-[0_0_16px_-4px_rgba(255,94,58,0.5)]'
      } ${className}`}
    >
      {isRest ? (
        <BatteryCharging className="w-3.5 h-3.5 shrink-0 text-[#22D3EE]" aria-hidden="true" />
      ) : (
        <Dumbbell className="w-3.5 h-3.5 shrink-0 text-[#FF5E3A]" aria-hidden="true" />
      )}
      <span className="min-w-0 break-words">{label}</span>
    </span>
  );
};
