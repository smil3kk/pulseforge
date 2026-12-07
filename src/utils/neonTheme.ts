import type { NeonThemeId } from '../types/app';

export const NEON_THEME_STORAGE_KEY = 'pulseforge_neon_theme_v1';
export const DEFAULT_NEON_THEME: NeonThemeId = 'pulseforge';

export interface NeonThemePreset {
  id: NeonThemeId;
  label: string;
  subtitle: string;
  accentHex: string;
  secondaryHex: string;
  tertiaryHex: string;
  swatchGradient: string;
}

export const NEON_THEME_PRESETS: NeonThemePreset[] = [
  {
    id: 'pulseforge',
    label: 'PulseForge (Domyślny)',
    subtitle: 'Ognisty koral i neonowy fiolet',
    accentHex: '#FF5E3A',
    secondaryHex: '#EC4899',
    tertiaryHex: '#A855F7',
    swatchGradient: 'linear-gradient(135deg, #FF5E3A 0%, #EC4899 55%, #A855F7 100%)',
  },
  {
    id: 'cyber-lime',
    label: 'Cyber Lime',
    subtitle: 'Elektryczna limonka i szmaragd',
    accentHex: '#84CC16',
    secondaryHex: '#4ADE80',
    tertiaryHex: '#22D3EE',
    swatchGradient: 'linear-gradient(135deg, #A3E635 0%, #4ADE80 55%, #22D3EE 100%)',
  },
  {
    id: 'crimson-iron',
    label: 'Crimson Iron',
    subtitle: 'Karmazynowa stal i głęboki rubin',
    accentHex: '#EF4444',
    secondaryHex: '#E11D48',
    tertiaryHex: '#F97316',
    swatchGradient: 'linear-gradient(135deg, #EF4444 0%, #E11D48 55%, #F97316 100%)',
  },
  {
    id: 'ice-cyan',
    label: 'Ice Cyan',
    subtitle: 'Lodowy cyjan i świetlisty kobalt',
    accentHex: '#22D3EE',
    secondaryHex: '#38BDF8',
    tertiaryHex: '#3B82F6',
    swatchGradient: 'linear-gradient(135deg, #22D3EE 0%, #38BDF8 55%, #3B82F6 100%)',
  },
];

const VALID_THEME_IDS = new Set<NeonThemeId>([
  'pulseforge',
  'cyber-lime',
  'crimson-iron',
  'ice-cyan',
]);

export function normalizeNeonTheme(raw: unknown): NeonThemeId {
  if (typeof raw === 'string' && VALID_THEME_IDS.has(raw as NeonThemeId)) {
    return raw as NeonThemeId;
  }
  return DEFAULT_NEON_THEME;
}

export function getNeonThemePreset(theme: NeonThemeId): NeonThemePreset {
  return NEON_THEME_PRESETS.find((preset) => preset.id === theme) ?? NEON_THEME_PRESETS[0];
}

export function getStoredNeonTheme(): NeonThemeId {
  if (typeof window === 'undefined') return DEFAULT_NEON_THEME;
  try {
    const raw = window.localStorage.getItem(NEON_THEME_STORAGE_KEY);
    return normalizeNeonTheme(raw);
  } catch {
    return DEFAULT_NEON_THEME;
  }
}

export function saveStoredNeonTheme(theme: NeonThemeId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NEON_THEME_STORAGE_KEY, normalizeNeonTheme(theme));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function applyNeonThemeToDom(theme: NeonThemeId): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.neonTheme = normalizeNeonTheme(theme);
}
