import { sanitizeReps, sanitizeWeightKg } from './exerciseStats';

export const SPEECH_UNSUPPORTED_MESSAGE_PL =
  'Twoja przeglądarka nie obsługuje rozpoznawania mowy (Web Speech API). Użyj Chrome, Edge lub Safari albo wpisz dane ręcznie.';

export interface ParsedVoiceSetResult {
  weightKg: number | null;
  reps: number | null;
  rawTranscript: string;
  matchedAny: boolean;
}

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function mapSpeechRecognitionErrorPolish(errorCode: string): string {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Brak zgody na dostęp do mikrofonu. Zezwól na mikrofon w ustawieniach przeglądarki i spróbuj ponownie.';
    case 'no-speech':
      return 'Nie wykryto mowy. Kliknij mikrofon i powiedz głośniej oraz wyraźniej.';
    case 'audio-capture':
      return 'Nie wykryto mikrofonu w urządzeniu. Sprawdź podłączenie lub ustawienia audio.';
    case 'network':
      return 'Błąd połączenia z usługą rozpoznawania mowy. Sprawdź internet i spróbuj ponownie.';
    case 'language-not-supported':
      return 'Rozpoznawanie języka polskiego (pl-PL) nie jest obsługiwane przez tę przeglądarkę.';
    case 'aborted':
      return '';
    default:
      return 'Nie udało się rozpoznać głosu. Spróbuj ponownie lub wpisz wartości ręcznie.';
  }
}

const POLISH_UNITS: Record<string, number> = {
  zero: 0,
  jeden: 1,
  jedna: 1,
  jedno: 1,
  raz: 1,
  dwa: 2,
  dwie: 2,
  trzy: 3,
  cztery: 4,
  piec: 5,
  szesc: 6,
  siedem: 7,
  osiem: 8,
  dziewiec: 9,
  dziesiec: 10,
  jedenascie: 11,
  dwanascie: 12,
  trzynascie: 13,
  czternascie: 14,
  pietnascie: 15,
  szesnascie: 16,
  siedemnascie: 17,
  osiemnascie: 18,
  dziewietnascie: 19,
};

const POLISH_TENS: Record<string, number> = {
  dwadziescia: 20,
  trzydziesci: 30,
  czterdziesci: 40,
  piecdziesiat: 50,
  szescdziesiat: 60,
  siedemdziesiat: 70,
  osiemdziesiat: 80,
  dziewiecdziesiat: 90,
};

const POLISH_HUNDREDS: Record<string, number> = {
  sto: 100,
  dwiescie: 200,
  trzysta: 300,
  czterysta: 400,
};

function stripPolishDiacritics(text: string): string {
  return text
    .toLowerCase()
    .replace(/ą/g, 'a')
    .replace(/ć/g, 'c')
    .replace(/ę/g, 'e')
    .replace(/ł/g, 'l')
    .replace(/ń/g, 'n')
    .replace(/ó/g, 'o')
    .replace(/ś/g, 's')
    .replace(/ź|ż/g, 'z');
}

/**
 * Converts Polish spoken number phrases (e.g. "osiemdziesiąt dwa i pół", "sto pięć", "osiem")
 * into digits so downstream pattern extraction works uniformly for both numeric and spoken transcripts.
 */
export function normalizePolishSpokenNumbers(input: string): string {
  const normalized = stripPolishDiacritics(input)
    .replace(/(\d+)\s*,\s*(\d+)/g, '$1.$2')
    .replace(/\bpoltora\b/g, '1.5')
    .replace(/\bpoltorej\b/g, '1.5');

  const tokens = normalized.split(/(\s+|[,;!?])/).filter((t) => t.length > 0);
  const out: string[] = [];

  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];
    const isNumberWord =
      token in POLISH_HUNDREDS || token in POLISH_TENS || token in POLISH_UNITS;

    if (!isNumberWord) {
      out.push(token);
      i += 1;
      continue;
    }

    let value = 0;
    let consumedAny = false;
    let j = i;

    if (j < tokens.length && tokens[j] in POLISH_HUNDREDS) {
      value += POLISH_HUNDREDS[tokens[j]];
      consumedAny = true;
      j += 1;
      while (j < tokens.length && /^\s+$/.test(tokens[j])) j += 1;
    }
    if (j < tokens.length && tokens[j] in POLISH_TENS) {
      value += POLISH_TENS[tokens[j]];
      consumedAny = true;
      j += 1;
      while (j < tokens.length && /^\s+$/.test(tokens[j])) j += 1;
    }
    if (j < tokens.length && tokens[j] in POLISH_UNITS && (value === 0 || value % 10 === 0)) {
      const unitVal = POLISH_UNITS[tokens[j]];
      if (value === 0 || unitVal < 10 || value >= 100) {
        value += unitVal;
        consumedAny = true;
        j += 1;
      }
    }

    if (!consumedAny) {
      out.push(token);
      i += 1;
      continue;
    }

    // Check trailing "i pol" / "z polowa" (e.g., "dwadziescia dwa i pol" -> 22.5)
    let k = j;
    while (k < tokens.length && /^\s+$/.test(tokens[k])) k += 1;
    if (k < tokens.length && tokens[k] === 'i') {
      let m = k + 1;
      while (m < tokens.length && /^\s+$/.test(tokens[m])) m += 1;
      if (m < tokens.length && (tokens[m] === 'pol' || tokens[m] === 'polowa')) {
        value += 0.5;
        j = m + 1;
      }
    }

    // Backtrack any trailing whitespace not consumed by the number phrase
    while (j > i && /^\s+$/.test(tokens[j - 1])) {
      j -= 1;
    }

    out.push(String(value));
    i = j;
  }

  return out
    .join('')
    // Handle numeric "82 i pol" -> "82.5"
    .replace(/(\d+)\s+i\s+pol\b/g, (_, whole: string) => `${whole}.5`)
    // Handle "82 przecinek 5" or "82 kropka 5" -> "82.5"
    .replace(/(\d+)\s+(?:przecinek|kropka)\s+(\d+)/g, '$1.$2');
}

/**
 * Parses a Polish voice transcript for a workout set into weight (kg) and reps.
 * Examples:
 * - "80 kilo, 8 powtórzeń" -> { weightKg: 80, reps: 8 }
 * - "82,5 kg 6 razy" -> { weightKg: 82.5, reps: 6 }
 * - "60 na 12" -> { weightKg: 60, reps: 12 }
 * - "masa ciała 10 powtórzeń" -> { weightKg: 0, reps: 10 }
 */
export function parsePolishWorkoutSetTranscript(rawTranscript: string): ParsedVoiceSetResult {
  const trimmed = String(rawTranscript || '').trim();
  if (!trimmed) {
    return { weightKg: null, reps: null, rawTranscript: '', matchedAny: false };
  }

  const text = normalizePolishSpokenNumbers(trimmed);

  let weightKg: number | null = null;
  let reps: number | null = null;

  // 1. Explicit bodyweight phrasing ("masa ciała", "bez ciężaru", "własny ciężar")
  if (/\b(?:masa\s+ciala|masa\s+wlasna|wlasna\s+masa|wlasny\s+ciezar|bez\s+ciezaru|bez\s+obciazenia)\b/.test(text)) {
    weightKg = 0;
  }

  // 2. Explicit weight unit match: "80 kg", "82.5 kilo", "100 kilogramow"
  const weightUnitRegex =
    /(\d+(?:\.\d+)?)\s*(?:kg|kilo|kilogram(?:a|y|ow|em)?|kilos(?:y|ow)?)\b/i;
  const weightMatch = text.match(weightUnitRegex);
  if (weightMatch) {
    const parsed = parseFloat(weightMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 0) {
      weightKg = sanitizeWeightKg(parsed);
    }
  }

  // 3. Explicit reps unit match: "8 powtorzen", "10 razy", "12 powt", "6 repow"
  const repsUnitRegex =
    /(\d+)\s*(?:powtorzen(?:ia|ie)?|powt\.?|razy|raz\b|rep(?:s|y|ow)?)\b/i;
  const repsMatch = text.match(repsUnitRegex);
  if (repsMatch) {
    const parsed = parseInt(repsMatch[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      reps = sanitizeReps(parsed);
    }
  }

  // 4. Compact shorthand patterns: "80 na 8", "80 x 8", "80 po 8", "80 razy 8"
  if (weightKg === null || reps === null) {
    const pairMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:na|x|×|po|razy)\s*(\d+)\b/i);
    if (pairMatch) {
      const first = parseFloat(pairMatch[1]);
      const second = parseInt(pairMatch[2], 10);
      if (weightKg === null && Number.isFinite(first) && first >= 0) {
        weightKg = sanitizeWeightKg(first);
      }
      if (reps === null && Number.isFinite(second) && second > 0) {
        reps = sanitizeReps(second);
      }
    }
  }

  // 5. Fallback: two bare numbers in order ("80, 8" or "82.5 6") when at least one is still missing
  if (weightKg === null || reps === null) {
    const allNums = Array.from(text.matchAll(/\d+(?:\.\d+)?/g)).map((m) => m[0]);
    if (allNums.length >= 2) {
      if (weightKg === null) {
        const w = parseFloat(allNums[0]);
        if (Number.isFinite(w) && w >= 0) weightKg = sanitizeWeightKg(w);
      }
      if (reps === null) {
        // Pick the last integer number distinct from weight match when possible
        const candidate = allNums[1];
        const r = Math.round(parseFloat(candidate));
        if (Number.isFinite(r) && r > 0) reps = sanitizeReps(r);
      }
    } else if (allNums.length === 1 && weightKg === null && reps === null) {
      // Single number without unit: if mentions "ciezar", treat as weight; otherwise treat as weight if decimal or >= 20, else reps
      const single = parseFloat(allNums[0]);
      if (Number.isFinite(single)) {
        if (/\bciezar/.test(text) || allNums[0].includes('.') || single >= 25) {
          weightKg = sanitizeWeightKg(single);
        } else if (single >= 1) {
          reps = sanitizeReps(Math.round(single));
        }
      }
    }
  }

  return {
    weightKg,
    reps,
    rawTranscript: trimmed,
    matchedAny: weightKg !== null || reps !== null,
  };
}
