export function calculateSleepDurationHours(bedTime: string, wakeTime: string): number {
  const bedMatch = bedTime.match(/^(\d{1,2}):(\d{2})$/);
  const wakeMatch = wakeTime.match(/^(\d{1,2}):(\d{2})$/);
  if (!bedMatch || !wakeMatch) return 7;

  const bedMinutes = parseInt(bedMatch[1], 10) * 60 + parseInt(bedMatch[2], 10);
  const wakeMinutes = parseInt(wakeMatch[1], 10) * 60 + parseInt(wakeMatch[2], 10);

  let diff = wakeMinutes - bedMinutes;
  if (diff <= 0) {
    diff += 24 * 60;
  }
  return Math.round((diff / 60) * 10) / 10;
}

export interface RecoveryMeta {
  label: string;
  shortAction: string;
  accentClass: string;
  barClass: string;
}

export function getRecoveryMeta(score: number): RecoveryMeta {
  if (score >= 8) {
    return {
      label: 'Wysoka gotowość',
      shortAction: 'Możesz utrzymać pełną intensywność lub lekko progresować ciężar.',
      accentClass: 'text-[#10B981]',
      barClass: 'bg-[#10B981]',
    };
  }
  if (score >= 6) {
    return {
      label: 'Dobra regeneracja',
      shortAction: 'Zrealizuj plan bazowy ze stabilną techniką i przerwami.',
      accentClass: 'text-[#06B6D4]',
      barClass: 'bg-[#06B6D4]',
    };
  }
  if (score >= 4) {
    return {
      label: 'Umiarkowane zmęczenie',
      shortAction: 'Rozważ redukcję objętości o 1 serię i wydłużenie przerw.',
      accentClass: 'text-[#F59E0B]',
      barClass: 'bg-[#F59E0B]',
    };
  }
  return {
    label: 'Niska regeneracja',
    shortAction: 'Priorytetem jest lekki trening techniczny lub dzień regeneracyjny.',
    accentClass: 'text-[#FF5E3A]',
    barClass: 'bg-[#FF5E3A]',
  };
}
