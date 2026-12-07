/**
 * Single unified anatomical exercise-to-muscle classification engine for PULSEFORGE.
 * Shared across frontend (Exercise Database, Workout View, AI Importer preview,
 * SVG Muscle Recovery Map, Analytics) and backend (Gemini Plan Importer & Substitutions).
 */

export type UnifiedMuscleGroup =
  | 'klatka'
  | 'plecy'
  | 'barki'
  | 'biceps'
  | 'triceps'
  | 'kaptury'
  | 'przedramie'
  | 'brzuch'
  | 'nogi'
  | 'kardio';

export type MuscleSubTag = 'Przód barku' | 'Bok barku' | 'Tył barku';

export type UnifiedExerciseEquipment =
  | 'Sztanga'
  | 'Hantle'
  | 'Maszyna'
  | 'Wyciąg'
  | 'Masa ciała';

const VALID_EQUIPMENT_SET = new Set<UnifiedExerciseEquipment>([
  'Sztanga',
  'Hantle',
  'Maszyna',
  'Wyciąg',
  'Masa ciała',
]);

const EQUIPMENT_CUE_PREFIX_RE = /^\[Sprzęt:\s*(Sztanga|Hantle|Maszyna|Wyciąg|Masa ciała)\]\s*/i;

/**
 * Extracts an optional persisted equipment prefix from a custom exercise's Firestore cue.
 */
export function extractEquipmentFromCue(cue?: string): {
  equipment?: UnifiedExerciseEquipment;
  cleanCue: string;
} {
  const raw = String(cue || '').trim();
  const match = raw.match(EQUIPMENT_CUE_PREFIX_RE);
  if (!match) {
    return { cleanCue: raw };
  }
  const matchedLabel = match[1].toLowerCase();
  const resolved = Array.from(VALID_EQUIPMENT_SET).find(
    (opt) => opt.toLowerCase() === matchedLabel
  );
  return {
    equipment: resolved,
    cleanCue: raw.replace(EQUIPMENT_CUE_PREFIX_RE, '').trim(),
  };
}

/**
 * Encodes chosen equipment cleanly into the Firestore cue field (preserving exact Firestore schema keys).
 */
export function encodeEquipmentInCue(cue: string, equipment?: UnifiedExerciseEquipment): string {
  const { cleanCue } = extractEquipmentFromCue(cue);
  const safeCue = cleanCue || 'Kontroluj fazę opuszczania i utrzymuj pełny zakres ruchu.';
  if (!equipment || !VALID_EQUIPMENT_SET.has(equipment)) {
    return safeCue.slice(0, 300);
  }
  return `[Sprzęt: ${equipment}] ${safeCue}`.slice(0, 300);
}

/**
 * Infers Polish equipment category (Sztanga / Hantle / Maszyna / Wyciąg / Masa ciała)
 * from explicit metadata, cue tag, or exercise name.
 */
export function inferExerciseEquipment(
  name: string,
  cue?: string,
  explicit?: UnifiedExerciseEquipment
): UnifiedExerciseEquipment {
  if (explicit && VALID_EQUIPMENT_SET.has(explicit)) return explicit;
  const fromCue = extractEquipmentFromCue(cue).equipment;
  if (fromCue) return fromCue;

  const n = normalizePolishExerciseText(name);
  if (!n) return 'Masa ciała';

  if (
    /(wyciag|link[aiey]|lin[aeyą]|face\s*pull|allah|allach|narciarz|pallof|bram[aey]|sciaganie|cable|pushdown|lat\s*pulldown)/.test(
      n
    )
  ) {
    return 'Wyciąg';
  }
  if (
    /(maszyn|butterfly|pec?k\s*deck|hammer\s*strength|suwnic|leg\s*press|smith|biezni|rower|airbike|orbitrek|eliptyk|schod|stairmaster|modlitewnik|hack\s*squat)/.test(
      n
    )
  ) {
    return 'Maszyna';
  }
  if (/(hantl|mlotk|spacer\s*farmera|farmer|arnold|dumbbell)/.test(n)) {
    return 'Hantle';
  }
  if (
    /(sztang|trap\s*bar|barbell|\brdl\b|rumunsk|martwy\s*ciag|deadlift|francusk|zolniers|\bohp\b|pendlay|t\s*bar|bench\s*press)/.test(
      n
    )
  ) {
    return 'Sztanga';
  }
  if (
    /(drazk|podciag|pompk|dip|porecz|zwis|deska|plank|kolko|ab\s*wheel|skakank|brzuszk|unoszenie\s*nog|wspiecia|burpee|kalistenik)/.test(
      n
    )
  ) {
    return 'Masa ciała';
  }
  return 'Hantle';
}

export interface MuscleGroupMeta {
  id: UnifiedMuscleGroup;
  label: string;
  shortLabel: string;
  emoji: string;
  color: string;
}

export interface ExerciseClassification {
  primary: UnifiedMuscleGroup;
  secondary: UnifiedMuscleGroup[];
  subTag?: MuscleSubTag;
  label: string;
  shortLabel: string;
  emoji: string;
  displayLabel: string;
  matchedRule: boolean;
}

export const UNIFIED_MUSCLE_GROUP_ORDER: UnifiedMuscleGroup[] = [
  'klatka',
  'plecy',
  'barki',
  'biceps',
  'triceps',
  'kaptury',
  'przedramie',
  'brzuch',
  'nogi',
  'kardio',
];

export const UNIFIED_MUSCLE_META: Record<UnifiedMuscleGroup, MuscleGroupMeta> = {
  klatka: {
    id: 'klatka',
    label: 'Klatka piersiowa',
    shortLabel: 'Klatka',
    emoji: '🏋️',
    color: '#F97316',
  },
  plecy: {
    id: 'plecy',
    label: 'Plecy',
    shortLabel: 'Plecy',
    emoji: '🦍',
    color: '#38BDF8',
  },
  barki: {
    id: 'barki',
    label: 'Barki',
    shortLabel: 'Barki',
    emoji: '🥥',
    color: '#A78BFA',
  },
  biceps: {
    id: 'biceps',
    label: 'Biceps',
    shortLabel: 'Biceps',
    emoji: '💪',
    color: '#F472B6',
  },
  triceps: {
    id: 'triceps',
    label: 'Triceps',
    shortLabel: 'Triceps',
    emoji: '🔱',
    color: '#F59E0B',
  },
  kaptury: {
    id: 'kaptury',
    label: 'Kaptury',
    shortLabel: 'Kaptury',
    emoji: '🏔️',
    color: '#2DD4BF',
  },
  przedramie: {
    id: 'przedramie',
    label: 'Przedramię',
    shortLabel: 'Przedramię',
    emoji: '🦾',
    color: '#84CC16',
  },
  brzuch: {
    id: 'brzuch',
    label: 'Brzuch',
    shortLabel: 'Brzuch',
    emoji: '🧱',
    color: '#10B981',
  },
  nogi: {
    id: 'nogi',
    label: 'Nogi',
    shortLabel: 'Nogi',
    emoji: '🦵',
    color: '#94A3B8',
  },
  kardio: {
    id: 'kardio',
    label: 'Kardio',
    shortLabel: 'Kardio',
    emoji: '🏃',
    color: '#22C55E',
  },
};

export const VALID_UNIFIED_MUSCLE_GROUPS = new Set<UnifiedMuscleGroup>(UNIFIED_MUSCLE_GROUP_ORDER);

export function normalizePolishExerciseText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9\s/-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isValidMuscleGroup(value: unknown): value is UnifiedMuscleGroup {
  return typeof value === 'string' && VALID_UNIFIED_MUSCLE_GROUPS.has(value as UnifiedMuscleGroup);
}

/**
 * Normalizes a raw muscle group key or Polish/English alias returned by AI into a valid UnifiedMuscleGroup.
 */
export function normalizeMuscleGroupAlias(raw: unknown): UnifiedMuscleGroup | null {
  if (isValidMuscleGroup(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const n = normalizePolishExerciseText(raw);
  if (!n) return null;

  if (/(kardio|cardio|aerob|biez|rower|orbitrek|interwal)/.test(n)) return 'kardio';
  if (/(tyl bark|rear delt|bark|naramien|shoulder|delt)/.test(n)) return 'barki';
  if (/(klatk|piersiow|chest|pec)/.test(n)) return 'klatka';
  if (/(plec|grzbiet|najszersz|back|lat)/.test(n)) return 'plecy';
  if (/(kaptur|czworobocz|trap)/.test(n)) return 'kaptury';
  if (/(przedrami|nadgarst|chwyt|forearm|wrist)/.test(n)) return 'przedramie';
  if (/(biceps|dwuglow.*ramien)/.test(n)) return 'biceps';
  if (/(triceps|trojglow)/.test(n)) return 'triceps';
  if (/(brzuch|core|abs|skozn)/.test(n)) return 'brzuch';
  if (/(nog|ud|poslad|lydk|czworoglow|dwuglow.*ud|leg|quad|hamstring|glute|calf)/.test(n)) return 'nogi';
  return null;
}

function buildResult(
  primary: UnifiedMuscleGroup,
  secondary: UnifiedMuscleGroup[],
  matchedRule: boolean,
  subTag?: MuscleSubTag
): ExerciseClassification {
  const meta = UNIFIED_MUSCLE_META[primary];
  const uniqueSecondary = Array.from(new Set(secondary.filter((g) => g !== primary)));
  const displayLabel = subTag
    ? `${meta.emoji} ${meta.shortLabel} • ${subTag}`
    : `${meta.emoji} ${meta.shortLabel}`;
  return {
    primary,
    secondary: uniqueSecondary,
    ...(subTag ? { subTag } : {}),
    label: meta.label,
    shortLabel: meta.shortLabel,
    emoji: meta.emoji,
    displayLabel,
    matchedRule,
  };
}

export function inferShoulderSubTag(nameOrNormalized: string): MuscleSubTag {
  const n = normalizePolishExerciseText(nameOrNormalized);
  if (isRearDeltExerciseName(n)) return 'Tył barku';
  if (
    /(bok\b|bokiem|boczny|boczn|lateral\s*raise|side\s*raise|podciaganie\s*sztangi\s*wzdluz\s*tulowia|upright\s*row)/.test(
      n
    )
  ) {
    return 'Bok barku';
  }
  return 'Przód barku';
}

/**
 * Strict anatomical patterns for rear deltoids.
 * Checked FIRST so "Odwrotne rozpiętki", "Reverse Peck Deck", "Maszyna na tył barku",
 * "Face Pull", or "Unoszenie hantli w opadzie" NEVER fall into Klatka!
 */
export function isRearDeltExerciseName(nameOrNormalized: string): boolean {
  const normalized = normalizePolishExerciseText(nameOrNormalized);
  if (!normalized) return false;
  if (
    /(tyl\s*bark|tyln[a-z]*\s*(akton|bark|naramien)|rear\s*delt|reverse\s*peck?\s*deck|odwrotn[a-z]*\s*(rozpietk|peck?\s*deck|butterfly|maszyn)|rozpietk[a-z]*\s*odwrotn|reverse\s*fl[yi]|face\s*pull|przyciaganie\s*liny\s*do\s*twarz)/.test(
      normalized
    )
  ) {
    return true;
  }
  // Bent-over raises / rear-delt flyes (explicitly exclude barbell/dumbbell rows -> Plecy)
  if (
    /w\s*opadzie/.test(normalized) &&
    /(unoszenie|wznosy|odwodzenie|rozpietk)/.test(normalized) &&
    !/(wioslow|szrugs)/.test(normalized)
  ) {
    return true;
  }
  if (/bent\s*over\s*(lateral|rear|fly|raise)/.test(normalized)) {
    return true;
  }
  return false;
}

/**
 * Infers primary muscle, secondary synergists, and optional anatomical sub-tag strictly from exercise name.
 */
export function classifyExerciseByName(name: string): ExerciseClassification {
  const n = normalizePolishExerciseText(name);
  if (!n) {
    return buildResult('klatka', [], false);
  }

  // 1. KARDIO — check early so "rower", "bieżnia", "orbitrek", "schody", "skakanka" never misclassify
  if (
    /(biezni|bieg\b|jogging|treadmill|sprint|marsz\b|incline\s*walk|rower|airbike|assault\s*bike|spinning|orbitrek|eliptyk|elliptical|schod[yia]|stairmaster|stepmill|skakank|jump\s*rope|ergometr|wioslarz|concept\s*2|kardio|cardio|\bhiit\b|interwal|burpee)/.test(
      n
    )
  ) {
    return buildResult('kardio', [], true);
  }

  // 2. REAR DELTS (TYŁ BARKU) — STRICT HIGHEST PRIORITY OVER KLATKA / ROZPIĘTKI / PECK DECK!
  if (isRearDeltExerciseName(n)) {
    return buildResult('barki', ['kaptury'], true, 'Tył barku');
  }

  // 3. BRZUCH / CORE — check before "zwis" (forearms) and "nog" (legs) for "unoszenie nóg w zwisie"
  if (
    /(allah|allach|plank|desk[ai]|ab\s*wheel|kolko\s*do\s*brzuch|pallof|russian\s*twist|dead\s*bug|hollow\s*body|scyzoryk|brzuszk|spiecia\s*brzuch|crunch|sit\s*up|brzuch|core|skozn)/.test(
      n
    ) ||
    /((unoszenie|wznosy|przyciaganie)\s*(nog|kolan)|leg\s*raise|knee\s*raise|toes\s*to\s*bar)/.test(n)
  ) {
    return buildResult('brzuch', [], true);
  }

  // 4. PRZEDRAMIĘ — wrist curls, farmer's walk, dead hang (checked before "uginanie" -> Biceps & "drążek" -> Plecy)
  if (
    /(nadgarst|wrist\s*(curl|roller)|zwijanie\s*linki|walk[aou]\s*na\s*przedrami|przedrami|spacer\s*farmera|farmer\s*s?\s*walk|sciskacz|trening\s*chwytu|\bchwyt\b|dead\s*hang|zwis\s*(aktywn|pasywn|na\s*drazk|na\s*czas)?)/.test(
      n
    )
  ) {
    const secondary: UnifiedMuscleGroup[] = /spacer\s*farmera|farmer/.test(n) ? ['kaptury'] : [];
    return buildResult('przedramie', secondary, true);
  }

  // 5. KAPTURY — shrugs
  if (/(szrugs|shrug|kaptur|czworobocz|unoszenie\s*barkow)/.test(n)) {
    return buildResult('kaptury', ['przedramie'], true);
  }

  // 6. NOGI — squats, leg press, leg extensions, leg curls, RDL, deadlift, calves (checked before "uginanie" -> Biceps & "wyprosty" -> Triceps)
  if (
    /(przysiad|squat|suwnic|leg\s*press|wyprost[ya]?\s*nog|leg\s*extension|uginani[ae]\s*nog|leg\s*curl|\brdl\b|rumunsk|martwy\s*ciag|deadlift|lydk|wspiecia\s*na\s*palc|calf|wykrok|zakrok|bulgarsk|lunge|hip\s*thrust|glute\s*bridge|posladk|czworoglow|dwuglow.*ud|przywodz|odwodz.*nog|hack\s*squat|sissy|nog[ai]\b|ud[ao]\b)/.test(
      n
    )
  ) {
    return buildResult('nogi', [], true);
  }

  // 7. TRICEPS — checked BEFORE Klatka so "pompki wąsko", "wyciskanie francuskie", "dipy pod triceps" never misclassify as Klatka!
  if (
    /(triceps|francusk|francuz|skull\s*crusher|jm\s*press|prostowanie\s*(ramion|na\s*wyciag|z\s*lin|z\s*drazk|jednoracz)|pushdown|kickback|wyprosty\s*(z\s*lin|nad\s*glow|ramion|na\s*wyciag)|pompki\s*(wask|w\s*podporze\s*tylem|odwrotn|diamentow)|wyciskanie\s*wask|waski\s*chwyt|dipy?\s*.*triceps|porecz[a-z]*\s*.*triceps)/.test(
      n
    )
  ) {
    return buildResult('triceps', [], true);
  }

  // 8. BICEPS — hammer curls (Primary: Biceps, Secondary: Przedramię), curls, preacher curl
  if (/(mlotk|hammer\s*curl|ramienno\s*promien)/.test(n)) {
    return buildResult('biceps', ['przedramie'], true);
  }
  if (
    /(biceps|modlitewnik|preacher|uginanie\s*(ramion|hantl|sztang|z\s*link|na\s*wyciag|z\s*supinacj|podchwytem|nachwytem|skos|siedzac|stojac)|spider\s*curl|bayesian|concentration\s*curl|\bcurl\b)/.test(
      n
    )
  ) {
    const secondary: UnifiedMuscleGroup[] = /(nachwytem|modlitewnik|sztang)/.test(n)
      ? ['przedramie']
      : [];
    return buildResult('biceps', secondary, true);
  }

  // 9. BARKI (PRZÓD / BOK) — OHP, military press, seated shoulder press, lateral/front raises (checked before generic "wyciskanie" -> Klatka)
  if (
    /(\bohp\b|zolniers|overhead\s*press|military\s*press|arnoldk|shoulder\s*press|wyciskanie\s*(nad\s*glow|bark|hantli\s*siedz|sztangi\s*stojac|sztangi\s*siedz|na\s*barki)|wznosy\s*(bok|przod|hantl|link|talerz)|unoszenie\s*(bok|przod|ramion\s*bok|ramion\s*przod|hantli\s*bok|hantli\s*przod)|lateral\s*raise|front\s*raise|podciaganie\s*sztangi\s*wzdluz\s*tulowia|upright\s*row|bark[iow])/.test(
      n
    )
  ) {
    const secondary: UnifiedMuscleGroup[] = /(wycisk|\bohp\b|zolniers|arnold|press)/.test(n)
      ? ['triceps']
      : [];
    return buildResult('barki', secondary, true, inferShoulderSubTag(n));
  }

  // 10. PLECY — pull-ups, lat pulldown, barbell/dumbbell/machine rows, straight-arm pulldown ("Narciarz")
  if (
    /(podciag|pull\s*up|chin\s*up|sciaganie\s*(drazk|wyciag|uchwyt|prostych\s*rak|gorneg)|lat\s*pulldown|wioslow|pendlay|t\s*bar|seal\s*row|meadows|\brow\b|narciarz|pullover|najszersz|plec|grzbiet|lawka\s*rzymska|hyperextension)/.test(
      n
    )
  ) {
    const isLatIsolation = /(narciarz|prostych\s*rak|pullover|grzbiet|rzymska|hyperextension)/.test(n);
    return buildResult('plecy', isLatIsolation ? [] : ['biceps', 'przedramie'], true);
  }

  // 11. KLATKA — bench press, incline/decline press, classic flyes, butterfly, pec deck, cable crossovers, chest dips
  if (
    /(rozpietk|butterfly|pec?k\s*deck|bram[aey]|krzyzowanie\s*linek|cable\s*fly|chest\s*fly|wyciskanie\s*(lezac|sztang|hantl|skos|na\s*lawce|na\s*maszyn|hammer|klatk)|bench\s*press|incline\s*press|chest\s*press|hammer\s*strength|pompki|dipy|porecz|klatk|piersiow)/.test(
      n
    )
  ) {
    const isCompound = /(wycisk|bench|press|hammer|pompk|dipy|porecz)/.test(n);
    return buildResult('klatka', isCompound ? ['triceps', 'barki'] : [], true);
  }

  // Fallback when completely unrecognized
  return buildResult('klatka', [], false);
}

/**
 * Resolves the authoritative classification for an exercise:
 * - If user explicitly overrode muscleGroup (manual override saved in Firestore), respect it
 *   while preserving helpful sub-tags and secondary synergists.
 * - Otherwise derive strictly from the exercise name.
 */
export function classifyExercise(
  name: string,
  explicitGroup?: UnifiedMuscleGroup | null
): ExerciseClassification {
  const inferred = classifyExerciseByName(name);
  if (explicitGroup && isValidMuscleGroup(explicitGroup)) {
    // Strict anatomical safeguard: rear-delt exercises can NEVER be misclassified as 'klatka'
    if (explicitGroup === 'klatka' && isRearDeltExerciseName(name)) {
      return inferred;
    }
    if (explicitGroup === inferred.primary) {
      return inferred;
    }
    // User manually chose a specific muscle group -> honor it!
    const subTag: MuscleSubTag | undefined =
      explicitGroup === 'barki' ? inferShoulderSubTag(name) : undefined;
    return buildResult(explicitGroup, [], true, subTag);
  }
  return inferred;
}

/**
 * Sanitizes an exercise classification produced by Gemini (e.g., AI Plan Importer):
 * - Deterministic anatomical rules ALWAYS override common AI misclassifications
 *   (e.g., Rear Delts / Reverse Peck Deck / Face Pull can NEVER become Klatka).
 * - If the name doesn't match a deterministic pattern, falls back to Gemini's normalized muscleGroup.
 */
export function resolveImportedExerciseMuscleGroup(
  exerciseName: string,
  aiSuggestedGroup?: unknown
): UnifiedMuscleGroup {
  const inferred = classifyExerciseByName(exerciseName);
  if (inferred.matchedRule) {
    return inferred.primary;
  }
  const normalizedAi = normalizeMuscleGroupAlias(aiSuggestedGroup);
  return normalizedAi || inferred.primary;
}

/**
 * Shared strict anatomical classification instructions injected into Gemini prompts
 * (Plan Importer, Exercise Substitutions, Plateau Audit).
 */
export const STRICT_ANATOMICAL_GEMINI_RULES = [
  'ŚCISŁA KLASYFIKACJA ANATOMICZNA PARTII MIĘŚNIOWYCH (ZAKAZ BŁĘDÓW):',
  '- "Tył barku", "Odwrotne rozpiętki", "Maszyna na tył barku", "Reverse Peck Deck", "Face Pull", "Unoszenie hantli w opadzie" => ZAWSZE muscleGroup: "barki" (Tył barku). NIGDY nie klasyfikuj ich jako "klatka"!',
  '- "Rozpiętki" (klasyczne / maszyna butterfly / brama), "Wyciskanie leżąc", "Wyciskanie skos", "Pompki na poręczach (dipy pod klatkę)" => muscleGroup: "klatka".',
  '- "Wyciskanie żołnierskie / OHP", "Wznosy bokiem", "Wznosy przodem", "Wyciskanie hantli siedząc" => muscleGroup: "barki" (Przód / Bok).',
  '- "Podciąganie", "Ściąganie drążka", "Wiosłowanie sztangą/hantlem/maszyną", "Narciarz" => muscleGroup: "plecy".',
  '- "Szrugsy" => muscleGroup: "kaptury".',
  '- "Uginanie ramion", "Modlitewnik", "Uginanie młotkowe / młotki" => muscleGroup: "biceps" (dla młotków pomocniczo przedramię).',
  '- "Prostowanie na wyciągu", "Wyciskanie francuskie", "Pompki wąsko", "Dipy pod triceps" => muscleGroup: "triceps".',
  '- "Uginanie nadgarstków", "Spacer farmera", "Zwis na drążku" => muscleGroup: "przedramie".',
  '- "Allahy", "Plank", "Unoszenie nóg", "Brzuszki", "Kółko do brzucha" => muscleGroup: "brzuch".',
  '- "Przysiad", "Suwnica", "Wyprosty / Uginanie nóg", "RDL", "Martwy ciąg", "Łydki" => muscleGroup: "nogi".',
  '- "Bieżnia", "Rower", "Orbitrek", "Schody", "Skakanka" => muscleGroup: "kardio".',
  '- Dozwolone wartości klucza muscleGroup to wyłącznie: klatka, plecy, barki, biceps, triceps, kaptury, przedramie, brzuch, nogi, kardio.',
].join('\n');
