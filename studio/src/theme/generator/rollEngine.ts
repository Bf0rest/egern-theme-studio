import {
  Hct,
  TemperatureCache,
} from '@material/material-color-utilities';
import { contrastRatio } from '../../lib/color';
import type {
  BackgroundModes,
  CategoryKey,
  Mode,
  ModeColor,
  ThemeLocks,
  ThemeState,
  ThemeSyncs,
} from '../model';
import {
  ALL_KEYS,
  CATEGORY_KEYS,
  createPresetTheme,
  DEFAULT_BACKGROUND,
  normalizeHex,
} from '../model';
import { PALETTE_POLICY } from '../policy';
import type {
  AdoptableSemanticKey,
  LightCompositionStyle,
  LightSurfaceArchetype,
  PaletteIntensity,
  PaletteStrategy,
  RollScope,
  RollThemeResult,
  SlotAnchors,
  SurfaceContext,
  SurfaceStyle,
  ThemeRecipeSnapshot,
} from './types';
import {
  ANALOGOUS_ARC_POSITIONS,
  ANALOGOUS_TONE_SLOTS,
  BLUEPRINT_OFFSET_SLOTS,
  CHROMATIC_MONO_CHROMA_MULT,
  CHROMATIC_MONO_HUE_SLOTS,
  COMPLEMENTARY_LEG_ORDER,
  COMPLEMENTARY_SPREADS,
  DUO_ACCENT_MASK,
  DUO_ACCENT_SPREADS,
  FOCAL_ANCHOR_OFFSETS,
  FOCAL_POP_OFFSETS,
  FOCAL_POP_SLOTS,
  INDUSTRIAL_CHROMA_MULT,
  INDUSTRIAL_TONE_SLOTS,
  MULTI_CLUSTER_OFFSETS,
  MULTI_HUE_CONTRAST_STEPS,
  SEMANTIC_BANDS,
  SLOT_CHROMA_SCALES,
  SPLIT_COMP_LEG_ORDER,
  SPLIT_COMP_SPREADS,
  TETRADIC_ANGLES,
  TETRADIC_LEG_ORDER,
  TETRADIC_SPREADS,
  TOOLS_WHITE_ICON_KEYS,
  TRIADIC_LEG_ORDER,
  TRIADIC_SPREADS,
  WARM_COOL_MASK,
  WARM_COOL_OFFSETS,
} from './paletteSpecs';
import {
  CARD_MIN_RATIO_DARK,
  chamferLab,
  clamp,
  deflectHueBand,
  enforcePaletteDistinctness,
  formatCategoryHexForHierarchy,
  formatHctHex,
  formatSurfaceHctHex,
  hexToLab,
  hueDistance,
  ICON_MIN_RATIO,
  labDist,
  normalizeHue,
  pickToneSubWindow,
  randomRange,
  remapTone,
  safeArgb,
  safeDarker,
  samplePolineAnchors,
  solveDarkAccentHex,
  solveLightAccentHex,
  surfaceFingerprint,
} from './colorMath';
import {
  buildLightSurfacesForArchetype,
  ensureDarkSecondarySafe,
  solveGlassHex,
} from './surfaces';
import {
  CHARACTER_TIERS,
  LIGHT_PROFILE_BY_MOOD,
  MOOD_ATMOSPHERE_WORDS,
  ROLL_MOODS,
  ROLL_TIER_POOL,
  type CharacterTierConfig,
  type RollCharacterTier,
  type RollMoodProfile,
  type RollSurfaceMode,
  type RollVisualFamily,
} from './moods';

let moodBag: RollMoodProfile[] = [];
let lastMoodId: string | null = null;
const recentVisualFamilies: RollVisualFamily[] = [];
const recentSurfaceModes: RollSurfaceMode[] = [];
const recentSeedHues: number[] = [];
const recentRollNames: string[] = [];

// 12 个 HCT 色相区间的英文色彩词（名如其色，零与氛围词重名）
const HUE_COLOR_WORDS: ReadonlyArray<{ maxHue: number; words: readonly string[] }> = [
  { maxHue: 18, words: ['Crimson', 'Ruby', 'Garnet', 'Scarlet', 'Carmine'] },
  { maxHue: 38, words: ['Vermilion', 'Coral', 'Cinnabar', 'Terracotta', 'Ember'] },
  { maxHue: 62, words: ['Amber', 'Ochre', 'Copper', 'Saffron', 'Marigold'] },
  { maxHue: 92, words: ['Gold', 'Honey', 'Citrine', 'Sandstone', 'Brass'] },
  { maxHue: 125, words: ['Moss', 'Olive', 'Lichen', 'Bamboo', 'Sage'] },
  { maxHue: 160, words: ['Emerald', 'Jade', 'Pine', 'Fern', 'Viridian'] },
  { maxHue: 195, words: ['Teal', 'Celadon', 'Lagoon', 'Malachite', 'Beryl'] },
  { maxHue: 225, words: ['Cerulean', 'Glacier', 'Azure', 'Arctic', 'Marine'] },
  { maxHue: 258, words: ['Cobalt', 'Sapphire', 'Ocean', 'Slate', 'Steel'] },
  { maxHue: 288, words: ['Indigo', 'Iris', 'Periwinkle', 'Ultramarine', 'Midnight'] },
  { maxHue: 322, words: ['Violet', 'Amethyst', 'Orchid', 'Plum', 'Mulberry'] },
  { maxHue: 360, words: ['Rose', 'Berry', 'Peony', 'Blush', 'Hibiscus'] },
];


function generateRollThemeName(hue: number, moodId: string): string {
  const safeHue = normalizeHue(hue);
  const colorBucket =
    HUE_COLOR_WORDS.find((b) => safeHue < b.maxHue) ??
    HUE_COLOR_WORDS[HUE_COLOR_WORDS.length - 1];
  const moodWords = MOOD_ATMOSPHERE_WORDS[moodId] ?? ['Studio', 'Theme', 'Palette'];

  let picked = `${colorBucket.words[0]} ${moodWords[0]}`;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const colorWord =
      colorBucket.words[Math.floor(Math.random() * colorBucket.words.length)];
    const moodWord = moodWords[Math.floor(Math.random() * moodWords.length)];
    if (colorWord.toLowerCase() === moodWord.toLowerCase()) continue;
    const candidate = `${colorWord} ${moodWord}`;
    picked = candidate;
    if (!recentRollNames.includes(candidate)) break;
  }

  recentRollNames.push(picked);
  if (recentRollNames.length > 16) recentRollNames.shift();
  return picked;
}

/**
 * 固定色组（curated）的整体旋转量，范围 ±28°。
 */
function fixedGroupRotation(): number {
  return randomRange(
    -PALETTE_POLICY.roll.fixedGroupRotation,
    PALETTE_POLICY.roll.fixedGroupRotation,
  );
}

function recordCooldownMood(picked: RollMoodProfile): void {
  lastMoodId = picked.id;
  recentVisualFamilies.push(picked.visualFamily);
  if (recentVisualFamilies.length > 3) recentVisualFamilies.shift();
  recentSurfaceModes.push(picked.surfaceMode);
  if (recentSurfaceModes.length > 2) recentSurfaceModes.shift();
}

interface RollVisualFingerprint {
  darkPage: [number, number, number];
  darkCard: [number, number, number];
  darkAccent: [number, number, number];
  darkCats: ReadonlyArray<[number, number, number]>;
  lightPage: [number, number, number];
  lightCard: [number, number, number];
  lightAccent: [number, number, number];
  lightCats: ReadonlyArray<[number, number, number]>;
}

const recentRollFingerprints: RollVisualFingerprint[] = [];


function fingerprintModeDistance(
  a: RollVisualFingerprint,
  b: RollVisualFingerprint,
  mode: Mode,
): number {
  if (mode === 'dark') {
    const surf = (labDist(a.darkPage, b.darkPage) + labDist(a.darkCard, b.darkCard)) / 2;
    const acc = labDist(a.darkAccent, b.darkAccent);
    return 0.55 * chamferLab(a.darkCats, b.darkCats) + 0.3 * surf + 0.15 * acc;
  }
  const surf = (labDist(a.lightPage, b.lightPage) + labDist(a.lightCard, b.lightCard)) / 2;
  const acc = labDist(a.lightAccent, b.lightAccent);
  return 0.55 * chamferLab(a.lightCats, b.lightCats) + 0.3 * surf + 0.15 * acc;
}

function scoreFingerprintAgainstHistory(
  fp: RollVisualFingerprint,
  rollScope: RollScope,
): number {
  const n = recentRollFingerprints.length;
  if (n === 0) return Infinity;
  let minDark = Infinity;
  let minLight = Infinity;
  for (let i = 0; i < n; i += 1) {
    const prev = recentRollFingerprints[i];
    // 近 8 轮权重略高，避免刚看过的配色很快回来
    const recencyWeight = n - i <= 8 ? 0.85 : 1.0;
    const dDark = fingerprintModeDistance(fp, prev, 'dark') * recencyWeight;
    const dLight = fingerprintModeDistance(fp, prev, 'light') * recencyWeight;
    if (dDark < minDark) minDark = dDark;
    if (dLight < minLight) minLight = dLight;
  }
  if (rollScope === 'dark') return minDark;
  if (rollScope === 'light') return minLight;
  return Math.min(minDark, minLight * 1.15) * 0.7 + ((minDark + minLight) / 2) * 0.3;
}

function scoreFingerprintAgainstRecent(
  fp: RollVisualFingerprint,
  rollScope: RollScope,
  windowSize: number,
): { recentMin: number; lastDist: number } {
  const n = recentRollFingerprints.length;
  if (n === 0) return { recentMin: Infinity, lastDist: Infinity };
  const start = Math.max(0, n - windowSize);
  let minDark = Infinity;
  let minLight = Infinity;
  let lastDark = Infinity;
  let lastLight = Infinity;
  for (let i = start; i < n; i += 1) {
    const prev = recentRollFingerprints[i];
    const dDark = fingerprintModeDistance(fp, prev, 'dark');
    const dLight = fingerprintModeDistance(fp, prev, 'light');
    if (dDark < minDark) minDark = dDark;
    if (dLight < minLight) minLight = dLight;
    if (i === n - 1) {
      lastDark = dDark;
      lastLight = dLight;
    }
  }
  const combine = (d: number, l: number) =>
    rollScope === 'dark'
      ? d
      : rollScope === 'light'
        ? l
        : Math.min(d, l * 1.15) * 0.7 + ((d + l) / 2) * 0.3;
  return {
    recentMin: combine(minDark, minLight),
    lastDist: combine(lastDark, lastLight),
  };
}

function recordRollFingerprint(fp: RollVisualFingerprint): void {
  recentRollFingerprints.push(fp);
  if (recentRollFingerprints.length > PALETTE_POLICY.roll.fpsHistorySize) {
    recentRollFingerprints.shift();
  }
}

function themeToRollFingerprint(colors: ThemeState['colors']): RollVisualFingerprint {
  return {
    darkPage: hexToLab(String(colors.groupedBackground.dark ?? '#000000')),
    darkCard: hexToLab(String(colors.secondaryGroupedBackground.dark ?? '#1C1C1E')),
    darkAccent: hexToLab(String(colors.accent.dark ?? '#5956EB')),
    darkCats: CATEGORY_KEYS.map((k) => hexToLab(String(colors[k].dark ?? '#5956EB'))),
    lightPage: hexToLab(String(colors.groupedBackground.light ?? '#F2F2F7')),
    lightCard: hexToLab(String(colors.secondaryGroupedBackground.light ?? '#FFFFFF')),
    lightAccent: hexToLab(String(colors.accent.light ?? '#5956EB')),
    lightCats: CATEGORY_KEYS.map((k) => hexToLab(String(colors[k].light ?? '#5956EB'))),
  };
}

function recordSeedHue(hue: number): number {
  const normalized = normalizeHue(hue);
  recentSeedHues.push(normalized);
  if (recentSeedHues.length > 6) recentSeedHues.shift();
  return normalized;
}

function ensureMoodBag(): void {
  if (moodBag.length > 0) return;
  moodBag = [...ROLL_MOODS];
  for (let i = moodBag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = moodBag[i];
    moodBag[i] = moodBag[j];
    moodBag[j] = tmp;
  }
}

function getEligibleMoodIndices(): number[] {
  ensureMoodBag();
  const lastTwoFamilies = recentVisualFamilies.slice(-2);
  const strict: number[] = [];
  const relaxedFamily: number[] = [];
  const relaxedId: number[] = [];
  for (let i = 0; i < moodBag.length; i += 1) {
    const m = moodBag[i];
    if (!recentVisualFamilies.includes(m.visualFamily) && !recentSurfaceModes.includes(m.surfaceMode)) {
      strict.push(i);
    }
    if (!lastTwoFamilies.includes(m.visualFamily)) {
      relaxedFamily.push(i);
    }
    if (!lastMoodId || m.id !== lastMoodId) {
      relaxedId.push(i);
    }
  }
  if (strict.length >= 4) return strict;
  if (strict.length > 0 && relaxedFamily.length <= strict.length) return strict;
  if (relaxedFamily.length > 0) return relaxedFamily;
  if (relaxedId.length > 0) return relaxedId;
  return moodBag.map((_, i) => i);
}

function sampleCandidateSeedHue(mood: RollMoodProfile, warmCoolWarmFg: boolean): number {
  if (mood.heroHues && mood.heroHues.length > 0) {
    const picked = mood.heroHues[Math.floor(Math.random() * mood.heroHues.length)] ?? mood.heroHues[0];
    const jitter = mood.curatedGroupRotation ?? 16;
    return normalizeHue(picked + randomRange(-jitter, jitter));
  }
  const range =
    mood.categoryStrategy === 'warmCool'
      ? ((warmCoolWarmFg ? [20, 66] : [196, 256]) as readonly [number, number])
      : mood.seedHueRange;
  const candidate = range ? normalizeHue(randomRange(range[0], range[1])) : Math.random() * 360;
  if (mood.surfaceMode === 'vividGlass' || mood.categoryStrategy === 'chromaticMono') {
    return deflectHueBand(candidate, 86, 122, 62, 144);
  }
  return candidate;
}

function buildLightCategoryCandidate(
  slot: number,
  composition: LightCompositionStyle,
  seedHue: number,
  lightSurfaceHue: number,
  darkCand: RawCategoryCandidate,
  mood: RollMoodProfile,
  duoPoleGap: number,
  focalPopHue: number,
): { lightTargetHue: number; lightCatChroma: number; lightBaseTone: number } {
  if (composition === 'inkPaper') {
    const isFocal = FOCAL_POP_SLOTS.has(slot);
    if (isFocal) {
      const focalAnchor = mood.categoryStrategy === 'focalPop' ? focalPopHue : seedHue;
      const offset = FOCAL_POP_OFFSETS[slot] ?? 0;
      return {
        lightTargetHue: deflectHueBand(
          normalizeHue(focalAnchor + offset + randomRange(-5, 5)),
          78,
          112,
          56,
          134,
        ),
        lightCatChroma: clamp(randomRange(58, 84) * SLOT_CHROMA_SCALES[slot], 52, 88),
        lightBaseTone: randomRange(44, 55),
      };
    }
    const baseInkHue =
      mood.categoryStrategy === 'industrial' || mood.categoryStrategy === 'blueprint'
        ? seedHue
        : lightSurfaceHue;
    return {
      lightTargetHue: normalizeHue(baseInkHue + (slot - 4) * 7 + randomRange(-4, 4)),
      lightCatChroma: clamp(randomRange(10, 22) * SLOT_CHROMA_SCALES[slot], 8, 24),
      lightBaseTone: randomRange(41, 51) - INDUSTRIAL_TONE_SLOTS[slot] * 0.35,
    };
  }

  if (composition === 'risoDuoInk') {
    const isSecondInk = DUO_ACCENT_MASK[slot] === 1;
    const inkPole = isSecondInk ? normalizeHue(seedHue + duoPoleGap) : seedHue;
    return {
      lightTargetHue: deflectHueBand(
        normalizeHue(inkPole + (DUO_ACCENT_SPREADS[slot] ?? 0) * 0.55 + randomRange(-4, 4)),
        80,
        110,
        58,
        134,
      ),
      lightCatChroma: clamp(randomRange(44, 72) * SLOT_CHROMA_SCALES[slot], 36, 78),
      lightBaseTone: randomRange(41, 53) - ANALOGOUS_TONE_SLOTS[slot] * 0.35,
    };
  }

  if (composition === 'gouacheEditorial') {
    const isCuratedNeutral =
      Boolean(mood.curatedNeutralChroma) &&
      darkCand.catChroma <= mood.curatedNeutralChroma![1] + 4;
    return {
      lightTargetHue: deflectHueBand(darkCand.targetHue, 64, 116, 42, 138),
      lightCatChroma: isCuratedNeutral
        ? clamp(
            darkCand.catChroma,
            mood.curatedNeutralChroma![0],
            mood.curatedNeutralChroma![1] + 2,
          )
        : clamp(
            darkCand.catChroma * 0.72 + randomRange(-2, 4),
            36,
            60,
          ),
      lightBaseTone: isCuratedNeutral
        ? randomRange(42, 54) - INDUSTRIAL_TONE_SLOTS[slot] * 0.45
        : randomRange(47, 57) - ANALOGOUS_TONE_SLOTS[slot] * 0.3,
    };
  }

  // daylightJewel: T48–60 峰值清透原彩
  const isCuratedNeutral =
    Boolean(mood.curatedNeutralChroma) &&
    darkCand.catChroma <= mood.curatedNeutralChroma![1] + 4;
  return {
    lightTargetHue: deflectHueBand(darkCand.targetHue, 78, 112, 56, 134),
    lightCatChroma: isCuratedNeutral
      ? clamp(
          darkCand.catChroma,
          mood.curatedNeutralChroma![0],
          mood.curatedNeutralChroma![1] + 2,
        )
      : clamp(Math.max(darkCand.catChroma, 44), 42, 84),
    lightBaseTone: isCuratedNeutral
      ? randomRange(42, 54) - INDUSTRIAL_TONE_SLOTS[slot] * 0.45
      : randomRange(48, 58) - ANALOGOUS_TONE_SLOTS[slot] * 0.3,
  };
}

interface RawCategoryCandidate {
  targetHue: number;
  catChroma: number;
  darkBaseTone: number;
  lightTargetHue: number;
  lightCatChroma: number;
  lightBaseTone: number;
}

/**
 * 从当前已生成的 9 个分类色候选中挑选出 `accent` 的目标色相与彩度：
 * 让全部 30 套风格的控件色都作为分类色板中的一员，共享同一彩度包络与色相家族，避免跨度太跳脱。
 */
function pickAccentFromCandidates(
  mood: RollMoodProfile,
  seedHue: number,
  seedChroma: number,
  baseStyleChroma: number,
  rawCandidates: Partial<Record<CategoryKey, RawCategoryCandidate>>,
  adoptedKeys: ReadonlySet<AdoptableSemanticKey>,
): { hue: number; chroma: number } {
  if (mood.categoryStrategy === 'industrial') {
    const safeHue = deflectHueBand(seedHue, 88, 114, 68, 134);
    return {
      hue: safeHue,
      chroma: clamp(seedChroma, 68, 94),
    };
  }

  const minChroma = 28;
  const maxChroma = 92;

  const available = CATEGORY_KEYS
    .map((key, idx) => {
      const cand = rawCandidates[key];
      return cand ? ([key, cand, idx] as const) : null;
    })
    .filter(
      (entry): entry is readonly [CategoryKey, RawCategoryCandidate, number] => entry !== null,
    );

  if (available.length === 0) {
    return {
      hue: seedHue,
      chroma: clamp(baseStyleChroma, minChroma, 90),
    };
  }

  const isMuddyYellowGreen = (h: number) => h >= 89 && h <= 112;
  let preferred = available.filter(([k, c, idx]) => {
    if (mood.categoryStrategy === 'focalPop' && !FOCAL_POP_SLOTS.has(idx)) return false;
    if (
      mood.categoryStrategy === 'curated' &&
      mood.curatedGroupRotation === undefined &&
      (k === 'red' || k === 'yellow')
    ) {
      return false;
    }
    if (
      mood.curatedFocalHues &&
      mood.curatedFocalHues.length > 0 &&
      !mood.curatedFocalHues.some((fh) => hueDistance(normalizeHue(c.targetHue), fh) <= 16)
    ) {
      return false;
    }
    if (adoptedKeys.has('red') && k === 'red') return false;
    return !isMuddyYellowGreen(normalizeHue(c.targetHue));
  });
  if (preferred.length === 0) {
    preferred = available.filter(([, c]) => !isMuddyYellowGreen(normalizeHue(c.targetHue)));
  }
  if (preferred.length === 0) preferred = available;

  let picked = preferred[0][1];
  if (
    mood.categoryStrategy === 'chromaticMono' ||
    mood.categoryStrategy === 'focalPop'
  ) {
    let bestChroma = -Infinity;
    for (const [, cand] of preferred) {
      if (cand.catChroma > bestChroma) {
        bestChroma = cand.catChroma;
        picked = cand;
      }
    }
  } else {
    let bestDist = Infinity;
    for (const [, cand] of preferred) {
      const dist = hueDistance(normalizeHue(cand.targetHue), seedHue);
      if (dist < bestDist) {
        bestDist = dist;
        picked = cand;
      }
    }
  }

  return {
    hue: normalizeHue(picked.targetHue),
    chroma: clamp(Math.max(picked.catChroma, seedChroma * 0.75), minChroma, maxChroma),
  };
}

function moodToRecipeSnapshot(
  mood: RollMoodProfile,
  seedHue: number,
  colors?: ThemeState['colors'],
  tierKey?: RollCharacterTier,
  rollScope: RollScope = 'both',
  lightArchetype?: LightSurfaceArchetype,
  lightComposition?: LightCompositionStyle,
): ThemeRecipeSnapshot {
  let surfaceStyle: SurfaceStyle = 'standard';
  if (rollScope === 'light' && lightArchetype) {
    if (lightArchetype === 'nativeWhite') surfaceStyle = 'keep';
    else if (lightArchetype === 'crispPrint') surfaceStyle = 'highContrast';
    else if (lightArchetype === 'tintedCanvas') surfaceStyle = 'deepTinted';
    else if (lightArchetype === 'editorialPaper') surfaceStyle = 'softMist';
    else if (lightArchetype === 'frostedGlass') surfaceStyle = 'vividGlass';
    else surfaceStyle = 'standard';
  } else if (mood.surfaceMode === 'vividGlass') {
    surfaceStyle = 'vividGlass';
  } else if (
    mood.surfaceMode === 'oledBlack' ||
    mood.surfaceMode === 'whitePageInverted'
  ) {
    surfaceStyle = 'highContrast';
  } else if (mood.surfaceMode === 'softNeutral') {
    surfaceStyle = 'softMist';
  } else if (
    mood.surfaceMode === 'deepTinted' ||
    mood.surfaceMode === 'deepRecessed'
  ) {
    surfaceStyle = 'deepTinted';
  }

  let paletteStrategy: PaletteStrategy = 'multiCluster';
  if (rollScope === 'light' && lightComposition) {
    if (lightComposition === 'inkPaper') {
      paletteStrategy = 'focalPop';
    } else if (lightComposition === 'risoDuoInk') {
      paletteStrategy = 'duoAccent';
    } else if (lightComposition === 'gouacheEditorial') {
      paletteStrategy = 'analogous';
    }
  }
  if (rollScope !== 'light' || lightComposition === 'daylightJewel') {
    switch (mood.categoryStrategy) {
      case 'duoAccent':
      case 'complementary':
        paletteStrategy = 'duoAccent';
        break;
      case 'focalPop':
        paletteStrategy = 'focalPop';
        break;
      case 'analogous':
      case 'analogousArc':
        paletteStrategy = 'analogous';
        break;
      case 'chromaticMono':
      case 'blueprint':
        paletteStrategy = 'chromaticMono';
        break;
      case 'triadic':
        paletteStrategy = 'triadic';
        break;
      case 'splitComplementary':
        paletteStrategy = 'splitComplementary';
        break;
      case 'warmCool':
        paletteStrategy = 'warmCool';
        break;
      case 'poline':
        paletteStrategy = 'poline';
        break;
      case 'industrial':
        paletteStrategy = 'industrial';
        break;
      case 'multiCluster':
      case 'curated':
      case 'tetradic':
      default:
        paletteStrategy = mood.recipeStrategyOverride ?? 'multiCluster';
        break;
    }
  }

  const avgChroma = (mood.categoryChroma[0] + mood.categoryChroma[1]) / 2;
  const intensity: PaletteIntensity =
    rollScope === 'light' && lightComposition === 'gouacheEditorial'
      ? 'soft'
      : tierKey === 'mutedMorandi'
        ? 'soft'
        : tierKey === 'vividPop'
          ? 'vivid'
          : avgChroma <= 44
            ? 'soft'
            : avgChroma >= 64
              ? 'vivid'
              : 'balanced';

  const recipeSeedHex = formatHctHex(seedHue, 68, 55);
  const slotAnchors: SlotAnchors | undefined = colors
    ? {
        paletteStrategy,
        intensity,
        seedHex: recipeSeedHex,
        surfacesHash: surfaceFingerprint(colors),
        dark: Object.fromEntries(
          CATEGORY_KEYS.map((key) => {
            const hct = Hct.fromInt(safeArgb(String(colors[key].dark)));
            return [key, { h: hct.hue, c: hct.chroma, t: hct.tone }];
          }),
        ),
        light: Object.fromEntries(
          CATEGORY_KEYS.map((key) => {
            const hct = Hct.fromInt(safeArgb(String(colors[key].light)));
            return [key, { h: hct.hue, c: hct.chroma, t: hct.tone }];
          }),
        ),
      }
    : undefined;

  return {
    seedSource: 'custom',
    seedHex: recipeSeedHex,
    surfaceStyle,
    paletteStrategy,
    intensity,
    lockRedSemantic: false,
    lockGreenSemantic: false,
    slotAnchors,
  };
}

interface RollBlueprint {
  mood: RollMoodProfile;
  tier: CharacterTierConfig;
  lightSurfaceArchetype: LightSurfaceArchetype;
  lightComposition: LightCompositionStyle;
  seedHue: number;
  seedChroma: number;
  baseStyleChroma: number;
  darkPageHex: string;
  darkCardHex: string;
  lightPageHex: string;
  lightCardHex: string;
  darkSurfaces: SurfaceContext;
  lightSurfaces: SurfaceContext;
  nextColors: ThemeState['colors'];
  darkWorking: Record<CategoryKey, string>;
  lightWorking: Record<CategoryKey, string>;
  lockedKeys: Set<CategoryKey>;
  rawCandidates: Partial<Record<CategoryKey, RawCategoryCandidate>>;
  accentHue: number;
  accentChroma: number;
  lightAccentChroma: number;
  darkAccentTargetTone: number;
  lightAccentTone: number;
  darkSubWindow: { lo: number; hi: number } | null;
  lightSubWindow: { lo: number; hi: number } | null;
  fingerprint: RollVisualFingerprint;
}

function buildRollBlueprint(
  mood: RollMoodProfile,
  theme: ThemeState,
  locks: ThemeLocks,
  backgroundModes: BackgroundModes,
): RollBlueprint {
  const warmCoolWarmFg = mood.categoryStrategy === 'warmCool' ? Math.random() < 0.5 : false;
  const seedHue = sampleCandidateSeedHue(mood, warmCoolWarmFg);
  const tierKey: RollCharacterTier =
    mood.allowedTiers && mood.allowedTiers.length > 0
      ? mood.allowedTiers[Math.floor(Math.random() * mood.allowedTiers.length)]
      : mood.categoryStrategy === 'industrial' || mood.categoryStrategy === 'blueprint'
        ? 'balanced'
        : mood.categoryStrategy === 'curated'
          ? (['inkDeep', 'balanced', 'vividPop'] as const)[Math.floor(Math.random() * 3)]
          : ROLL_TIER_POOL[Math.floor(Math.random() * ROLL_TIER_POOL.length)];
  const tier = CHARACTER_TIERS[tierKey];

  const seedChroma = randomRange(mood.accentChroma[0], mood.accentChroma[1]);
  const sourceHct = Hct.from(seedHue, seedChroma, 55);

  const warmCoolSurfaceHue = warmCoolWarmFg ? randomRange(208, 254) : randomRange(30, 68);
  const neutralTintHues = [225, 42, 200, 265, 150, 25] as const;
  const pickRelationHue = (range?: readonly [number, number]): number => {
    if (mood.categoryStrategy === 'warmCool') return warmCoolSurfaceHue;
    if (range) return randomRange(range[0], range[1]);
    if (mood.surfaceHueRelation === 'neutral') {
      return neutralTintHues[Math.floor(Math.random() * neutralTintHues.length)] ?? 225;
    }
    if (mood.surfaceHueRelation === 'contrast') {
      return normalizeHue(seedHue + randomRange(150, 210));
    }
    return seedHue;
  };
  const darkSurfaceHue = pickRelationHue(mood.darkSurfaceHueRange);
  const lightSurfaceHue = pickRelationHue(mood.lightSurfaceHueRange);
  const darkSurfaceChroma = randomRange(
    mood.darkSurfaceChroma[0],
    mood.darkSurfaceChroma[1],
  );
  const lightSurfaceChroma = randomRange(
    mood.lightSurfaceChroma[0],
    mood.lightSurfaceChroma[1],
  );

  const lightProfile = LIGHT_PROFILE_BY_MOOD[mood.id] ?? {
    surface: 'recessedTinted' as const,
    composition: 'daylightJewel' as const,
  };
  let darkGroupedTone: number;
  let darkCardTone: number;
  let darkCustomBgTone: number;
  let lightGroupedTone: number;
  let lightCardTone: number;
  let lightCustomBgTone: number;
  let darkPageHex: string;
  let darkCardHex: string;
  let darkTertHex: string;
  let lightPageHex: string;
  let lightCardHex: string;
  let lightTertHex: string;

  if (mood.surfaceMode === 'vividGlass') {
    darkGroupedTone = Math.round(
      randomRange(mood.darkGroupedTone[0], mood.darkGroupedTone[1]),
    );
    darkPageHex = ensureDarkSecondarySafe(
      formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkGroupedTone),
      darkSurfaceHue,
      darkSurfaceChroma,
      darkGroupedTone,
    );
    darkCardHex = solveGlassHex(darkPageHex, '#000000', randomRange(9, 13));
    darkTertHex = solveGlassHex(darkPageHex, '#000000', randomRange(4, 6));

    darkGroupedTone = Hct.fromInt(safeArgb(darkPageHex)).tone;
    darkCardTone = Hct.fromInt(safeArgb(darkCardHex)).tone;
    darkCustomBgTone = clamp(darkCardTone, 6, 14);
  } else if (mood.surfaceMode === 'deepRecessed') {
    darkGroupedTone = Math.round(
      randomRange(mood.darkGroupedTone[0], mood.darkGroupedTone[1]),
    );
    darkPageHex = ensureDarkSecondarySafe(
      formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkGroupedTone),
      darkSurfaceHue,
      darkSurfaceChroma,
      darkGroupedTone,
    );
    const actualDarkPageTone = Hct.fromInt(safeArgb(darkPageHex)).tone;
    const targetRecessedCardTone = Math.min(
      randomRange(9.5, 12.5),
      Math.max(7.5, actualDarkPageTone - 4.5),
    );
    darkCardHex = solveGlassHex(darkPageHex, '#000000', targetRecessedCardTone);
    darkTertHex = solveGlassHex(darkPageHex, '#000000', randomRange(4.0, 5.5));
    darkGroupedTone = Hct.fromInt(safeArgb(darkPageHex)).tone;
    darkCardTone = Hct.fromInt(safeArgb(darkCardHex)).tone;
    darkCustomBgTone = clamp(darkCardTone, 8, 14);
  } else {
    darkGroupedTone = Math.round(
      randomRange(mood.darkGroupedTone[0], mood.darkGroupedTone[1]),
    );
    darkCardTone = clamp(
      darkGroupedTone + Math.round(randomRange(mood.darkCardGap[0], mood.darkCardGap[1])),
      8,
      PALETTE_POLICY.surface.darkTintedPage.cardMaxTone,
    );
    const darkTertiaryTone = clamp(
      darkCardTone + Math.round(randomRange(5, 6)),
      14,
      23,
    );
    darkCustomBgTone = clamp(darkCardTone - 1, 2, 16);

    darkPageHex = ensureDarkSecondarySafe(
      formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkGroupedTone),
      darkSurfaceHue,
      darkSurfaceChroma,
      darkGroupedTone,
    );
    darkCardHex = ensureDarkSecondarySafe(
      formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma * 0.88, darkCardTone),
      darkSurfaceHue,
      darkSurfaceChroma * 0.88,
      darkCardTone,
    );
    darkTertHex = formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma * 0.82, darkTertiaryTone);
    darkGroupedTone = Hct.fromInt(safeArgb(darkPageHex)).tone;
    darkCardTone = Hct.fromInt(safeArgb(darkCardHex)).tone;
    let guardPageTone = darkGroupedTone;
    while (
      darkCardTone - darkGroupedTone < PALETTE_POLICY.surface.pageCardToneGapMin.dark &&
      guardPageTone > 4
    ) {
      guardPageTone -= 0.5;
      darkPageHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, guardPageTone),
        darkSurfaceHue,
        darkSurfaceChroma,
        guardPageTone,
      );
      darkGroupedTone = Hct.fromInt(safeArgb(darkPageHex)).tone;
    }
  }

  // 黑字界面浅色表面独立派生（不再从深色彩度机械乘以 0.38）
  const lightSurfaceBuilt = buildLightSurfacesForArchetype(lightProfile.surface, lightSurfaceHue);
  lightPageHex = lightSurfaceBuilt.lightPageHex;
  lightCardHex = lightSurfaceBuilt.lightCardHex;
  lightTertHex = lightSurfaceBuilt.lightTertHex;
  lightGroupedTone = lightSurfaceBuilt.lightGroupedTone;
  lightCardTone = lightSurfaceBuilt.lightCardTone;
  lightCustomBgTone = lightSurfaceBuilt.lightCustomBgTone;

  const groupedBackground: ModeColor = { light: lightPageHex, dark: darkPageHex };
  const secondaryGroupedBackground: ModeColor = { light: lightCardHex, dark: darkCardHex };
  const tertiaryGroupedBackground: ModeColor = { light: lightTertHex, dark: darkTertHex };

  const resolveBg = (
    mode: Mode,
    surfaceMode: BackgroundModes[Mode],
    fallbackTone: number,
    hue: number,
    chroma: number,
  ): { hex: string; tone: number } => {
    if (surfaceMode === 'default') {
      const hex = DEFAULT_BACKGROUND[mode];
      return { hex, tone: Hct.fromInt(safeArgb(hex)).tone };
    }
    if (surfaceMode === 'groupedBackground') {
      return {
        hex: groupedBackground[mode] ?? DEFAULT_BACKGROUND[mode],
        tone: mode === 'dark' ? darkGroupedTone : lightGroupedTone,
      };
    }
    if (surfaceMode === 'secondaryGroupedBackground') {
      return {
        hex: secondaryGroupedBackground[mode] ?? DEFAULT_BACKGROUND[mode],
        tone: mode === 'dark' ? darkCardTone : lightCardTone,
      };
    }
    return {
      hex: formatSurfaceHctHex(hue, chroma, fallbackTone),
      tone: fallbackTone,
    };
  };

  const darkBg = resolveBg(
    'dark',
    backgroundModes.dark,
    darkCustomBgTone,
    darkSurfaceHue,
    darkSurfaceChroma,
  );
  const lightBg = resolveBg(
    'light',
    backgroundModes.light,
    lightCustomBgTone,
    lightSurfaceHue,
    lightSurfaceChroma,
  );

  const darkSurfaces: SurfaceContext = {
    cardHex: darkCardHex,
    rootBgHex: darkBg.hex,
    tertiaryHex: darkTertHex,
  };
  const lightSurfaces: SurfaceContext = {
    cardHex: lightCardHex,
    rootBgHex: lightBg.hex,
    tertiaryHex: lightTertHex,
  };

  const nextColors: ThemeState['colors'] = {
    ...theme.colors,
    tabBarBackground: { light: null, dark: null },
    groupedBackground,
    secondaryGroupedBackground,
    tertiaryGroupedBackground,
    background: {
      light: lightBg.hex,
      dark: darkBg.hex,
    },
  };

  const baseStyleChroma = randomRange(mood.categoryChroma[0], mood.categoryChroma[1]);
  const tierChromaScale =
    mood.categoryStrategy === 'industrial' ||
    mood.categoryStrategy === 'blueprint' ||
    mood.categoryStrategy === 'focalPop'
      ? 1
      : randomRange(tier.chromaMult[0], tier.chromaMult[1]);

  const rollAnalogousSet =
    mood.categoryStrategy === 'analogous'
      ? new TemperatureCache(
          Hct.from(seedHue, clamp(baseStyleChroma, 44, 78), 55),
        ).analogous(9, 12)
      : [];
  const polinePoints =
    mood.categoryStrategy === 'poline'
      ? samplePolineAnchors(
          seedHue,
          baseStyleChroma,
          Math.floor(Math.random() * 10_000),
        )
      : [];

  const duoPoleGap = randomRange(135, 205);
  const focalPopHue = normalizeHue(seedHue + randomRange(140, 220));
  const arcSpan = randomRange(95, 135);
  const arcDirection = Math.random() < 0.5 ? 1 : -1;
  const clusterDirection = Math.random() < 0.5 ? 1 : -1;
  const groupRotation =
    mood.curatedGroupRotation !== undefined
      ? randomRange(-mood.curatedGroupRotation, mood.curatedGroupRotation)
      : fixedGroupRotation();
  const activeCuratedHues =
    mood.curatedVariants && mood.curatedVariants.length > 0
      ? mood.curatedVariants[Math.floor(Math.random() * mood.curatedVariants.length)]
      : mood.curatedHues;
  const blueprintRotation = randomRange(-24, 24);
  const rollChromaScale =
    PALETTE_POLICY.roll.semanticChromaEnvelope[0] +
    Math.random() *
      (PALETTE_POLICY.roll.semanticChromaEnvelope[1] -
        PALETTE_POLICY.roll.semanticChromaEnvelope[0]);

  const darkWorking = {} as Record<CategoryKey, string>;
  const lightWorking = {} as Record<CategoryKey, string>;
  const lockedKeys = new Set<CategoryKey>();
  const rawCandidates: Partial<Record<CategoryKey, RawCategoryCandidate>> = {};

  const applyTierChroma = (raw: number, fallbackFloor: number, fallbackCeil: number): number => {
    if (
      mood.categoryStrategy === 'industrial' ||
      mood.categoryStrategy === 'blueprint' ||
      mood.categoryStrategy === 'focalPop'
    ) {
      return clamp(raw, fallbackFloor, fallbackCeil);
    }
    const scaled = raw * tierChromaScale;
    return clamp(scaled, Math.max(fallbackFloor * 0.75, tier.chromaFloor), Math.min(fallbackCeil, tier.chromaCeil));
  };

  for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
    const key = CATEGORY_KEYS[slot];
    if (locks[key]) {
      lockedKeys.add(key);
      darkWorking[key] = normalizeHex(theme.colors[key].dark ?? '') ?? '#5956EB';
      lightWorking[key] = normalizeHex(theme.colors[key].light ?? '') ?? '#5956EB';
      continue;
    }

    const band = SEMANTIC_BANDS[key];
    let targetHue: number;
    let catChroma: number;
    let darkBaseTone: number;
    let lightBaseTone: number;

    if (mood.categoryStrategy === 'duoAccent') {
      const isSecondary = DUO_ACCENT_MASK[slot] === 1;
      const pole = isSecondary ? normalizeHue(seedHue + duoPoleGap) : seedHue;
      targetHue = normalizeHue(pole + DUO_ACCENT_SPREADS[slot] + randomRange(-6, 6));
      catChroma = applyTierChroma(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] * rollChromaScale + randomRange(-6, 6),
        34,
        92,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot] * 0.45;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.55;
    } else if (mood.categoryStrategy === 'focalPop') {
      const isFocal = FOCAL_POP_SLOTS.has(slot);
      if (isFocal) {
        targetHue = normalizeHue(focalPopHue + (FOCAL_POP_OFFSETS[slot] ?? 0) + randomRange(-6, 6));
        catChroma = clamp(randomRange(60, 88) * SLOT_CHROMA_SCALES[slot], 54, 92);
        darkBaseTone = randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) + 1.2;
        lightBaseTone = randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) - 1.5;
      } else {
        targetHue = normalizeHue(seedHue + FOCAL_ANCHOR_OFFSETS[slot] + randomRange(-5, 5));
        catChroma = clamp(randomRange(18, 36) * SLOT_CHROMA_SCALES[slot], 16, 40);
        darkBaseTone =
          randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
          INDUSTRIAL_TONE_SLOTS[slot] * 0.35;
        lightBaseTone =
          randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
          INDUSTRIAL_TONE_SLOTS[slot] * 0.55;
      }
    } else if (mood.categoryStrategy === 'analogousArc') {
      const arcPos = ANALOGOUS_ARC_POSITIONS[slot];
      targetHue = normalizeHue(seedHue + arcDirection * arcPos * arcSpan + randomRange(-4, 4));
      catChroma = applyTierChroma(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] * rollChromaScale + randomRange(-6, 6),
        28,
        88,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot] * 0.5;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.6;
    } else if (mood.categoryStrategy === 'multiCluster') {
      targetHue = normalizeHue(
        seedHue + clusterDirection * MULTI_CLUSTER_OFFSETS[slot] + randomRange(-7, 7),
      );
      catChroma = applyTierChroma(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] * rollChromaScale,
        30,
        92,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        MULTI_HUE_CONTRAST_STEPS[slot] * 0.55;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        MULTI_HUE_CONTRAST_STEPS[slot] * 0.65;
    } else if (mood.categoryStrategy === 'industrial') {
      targetHue = normalizeHue(seedHue + (slot - 4) * 8 + randomRange(-10, 10));
      catChroma = clamp(
        baseStyleChroma * INDUSTRIAL_CHROMA_MULT[slot] + randomRange(-2, 3),
        5,
        24,
      );
      darkBaseTone =
        (mood.darkCategoryTone[0] + mood.darkCategoryTone[1]) / 2 +
        INDUSTRIAL_TONE_SLOTS[slot] * 0.45;
      lightBaseTone =
        (mood.lightCategoryTone[0] + mood.lightCategoryTone[1]) / 2 -
        INDUSTRIAL_TONE_SLOTS[slot] * 0.75;
    } else if (mood.categoryStrategy === 'analogous') {
      const picked = rollAnalogousSet[slot % rollAnalogousSet.length] ?? sourceHct;
      targetHue = normalizeHue(picked.hue + randomRange(-5, 5));
      catChroma = applyTierChroma(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-6, 6),
        26,
        88,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot] * 0.5;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.6;
    } else if (mood.categoryStrategy === 'triadic') {
      const leg = TRIADIC_LEG_ORDER[slot];
      targetHue = normalizeHue(
        seedHue + leg * 120 + TRIADIC_SPREADS[slot] + randomRange(-6, 6),
      );
      catChroma = applyTierChroma(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-7, 7),
        34,
        90,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot] * 0.4;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.5;
    } else if (mood.categoryStrategy === 'splitComplementary') {
      const leg = SPLIT_COMP_LEG_ORDER[slot];
      const legAngle = leg === 0 ? 0 : leg === 1 ? 150 : 210;
      targetHue = normalizeHue(
        seedHue + legAngle + SPLIT_COMP_SPREADS[slot] + randomRange(-6, 6),
      );
      catChroma = applyTierChroma(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-8, 8),
        36,
        92,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot] * 0.45;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.55;
    } else if (mood.categoryStrategy === 'poline') {
      const pt = polinePoints[slot];
      targetHue = normalizeHue(pt.hue + randomRange(-5, 5));
      catChroma = applyTierChroma(pt.chroma + randomRange(-5, 5), 28, 90);
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        pt.toneShift * 0.25;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        pt.toneShift * 0.45;
    } else if (mood.categoryStrategy === 'warmCool') {
      const anchorHue = WARM_COOL_MASK[slot] === 1 ? warmCoolSurfaceHue : seedHue;
      targetHue = normalizeHue(anchorHue + WARM_COOL_OFFSETS[slot] + randomRange(-7, 7));
      catChroma = applyTierChroma(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-7, 7),
        34,
        90,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot] * 0.45;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.5;
    } else if (mood.categoryStrategy === 'blueprint') {
      targetHue = normalizeHue(
        seedHue + BLUEPRINT_OFFSET_SLOTS[slot] + blueprintRotation + randomRange(-5, 5),
      );
      catChroma = clamp(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-4, 4),
        16,
        46,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        INDUSTRIAL_TONE_SLOTS[slot] * 0.4;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        INDUSTRIAL_TONE_SLOTS[slot] * 0.6;
    } else if (mood.categoryStrategy === 'chromaticMono') {
      targetHue = normalizeHue(
        seedHue + CHROMATIC_MONO_HUE_SLOTS[slot] + randomRange(-4, 4),
      );
      catChroma = applyTierChroma(
        baseStyleChroma * CHROMATIC_MONO_CHROMA_MULT[slot] + randomRange(-5, 5),
        24,
        86,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        INDUSTRIAL_TONE_SLOTS[slot] * 0.4;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        INDUSTRIAL_TONE_SLOTS[slot] * 0.65;
    } else if (mood.categoryStrategy === 'tetradic') {
      const legAngle = TETRADIC_ANGLES[TETRADIC_LEG_ORDER[slot]];
      targetHue = normalizeHue(
        seedHue + legAngle + TETRADIC_SPREADS[slot] + randomRange(-6, 6),
      );
      catChroma = applyTierChroma(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-7, 7),
        36,
        92,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot] * 0.45;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.5;
    } else if (mood.categoryStrategy === 'complementary') {
      const leg = COMPLEMENTARY_LEG_ORDER[slot];
      targetHue = normalizeHue(
        seedHue + leg * 180 + COMPLEMENTARY_SPREADS[slot] + randomRange(-6, 6),
      );
      catChroma = applyTierChroma(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-7, 7),
        36,
        92,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot] * 0.45;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.5;
    } else {
      const curatedHue = activeCuratedHues?.[key] ?? band.center;
      const slotHueJitter =
        mood.curatedGroupRotation !== undefined ? randomRange(-3, 3) : randomRange(-5, 5);
      targetHue = normalizeHue(curatedHue + groupRotation + slotHueJitter);
      const isCuratedNeutral =
        Boolean(mood.curatedNeutralChroma && mood.curatedFocalHues) &&
        !mood.curatedFocalHues!.some((fh) => hueDistance(curatedHue, fh) <= 14);
      if (isCuratedNeutral) {
        catChroma = clamp(
          randomRange(mood.curatedNeutralChroma![0], mood.curatedNeutralChroma![1]),
          8,
          22,
        );
        darkBaseTone =
          randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
          INDUSTRIAL_TONE_SLOTS[slot] * 0.4;
        lightBaseTone =
          randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
          INDUSTRIAL_TONE_SLOTS[slot] * 0.55;
      } else {
        catChroma = applyTierChroma(
          baseStyleChroma * SLOT_CHROMA_SCALES[slot] * rollChromaScale + randomRange(-5, 5),
          Math.max(22, mood.categoryChroma[0] - 4),
          92,
        );
        darkBaseTone =
          randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
          MULTI_HUE_CONTRAST_STEPS[slot] * 0.45;
        lightBaseTone =
          randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
          MULTI_HUE_CONTRAST_STEPS[slot] * 0.55;
      }
    }

    const darkCand: RawCategoryCandidate = {
      targetHue,
      catChroma,
      darkBaseTone,
      lightTargetHue: targetHue,
      lightCatChroma: catChroma,
      lightBaseTone,
    };
    const lightCand = buildLightCategoryCandidate(
      slot,
      lightProfile.composition,
      seedHue,
      lightSurfaceHue,
      darkCand,
      mood,
      duoPoleGap,
      focalPopHue,
    );
    rawCandidates[key] = {
      ...darkCand,
      ...lightCand,
    };
  }

  const adoptedKeys = new Set<AdoptableSemanticKey>();
  const { hue: accentHue, chroma: rawAccentChroma } = pickAccentFromCandidates(
    mood,
    seedHue,
    seedChroma,
    baseStyleChroma,
    rawCandidates,
    adoptedKeys,
  );
  const accentChroma =
    mood.categoryStrategy === 'industrial'
      ? rawAccentChroma
      : clamp(rawAccentChroma * (tier.tier === 'mutedMorandi' ? 0.65 : 1), 28, 92);
  const useMorandiLightAccent =
    lightProfile.composition === 'gouacheEditorial' ||
    (lightProfile.composition === 'inkPaper' &&
      lightProfile.surface !== 'tintedCanvas' &&
      lightProfile.surface !== 'nativeWhite') ||
    mood.categoryStrategy === 'industrial';
  const lightAccentChroma = useMorandiLightAccent
    ? lightProfile.surface === 'editorialPaper'
      ? clamp(rawAccentChroma * 0.62, 38, 58)
      : clamp(rawAccentChroma * 0.5, 28, 46)
    : accentChroma;
  const maxWhiteSafeTone = Math.floor(safeDarker(100, 3.6, 52));
  const darkAccentTargetTone = randomRange(mood.darkAccentTone[0], mood.darkAccentTone[1]);
  const lightAccentTone = useMorandiLightAccent
    ? lightProfile.surface === 'editorialPaper'
      ? clamp(Math.round(randomRange(39, 46)), 36, Math.min(47, maxWhiteSafeTone))
      : clamp(Math.round(randomRange(35, 45)), 32, Math.min(46, maxWhiteSafeTone))
    : clamp(
        Math.round(randomRange(tier.lightAccentRange[0], tier.lightAccentRange[1])),
        24,
        Math.min(52, maxWhiteSafeTone),
      );

  const darkSubWindow = pickToneSubWindow(darkSurfaces, 'dark', true, tier.darkToneAnchor);
  const lightSubWindow = pickToneSubWindow(lightSurfaces, 'light', false, tier.lightToneAnchor);

  const fastDarkCats: [number, number, number][] = [];
  const fastLightCats: [number, number, number][] = [];
  for (const key of CATEGORY_KEYS) {
    if (lockedKeys.has(key)) {
      fastDarkCats.push(hexToLab(darkWorking[key]));
      fastLightCats.push(hexToLab(lightWorking[key]));
      continue;
    }
    const cand = rawCandidates[key]!;
    const dt = remapTone(clamp(cand.darkBaseTone, 55, 61.5), 'dark', darkSubWindow);
    const lt = remapTone(clamp(cand.lightBaseTone, 36, 58), 'light', lightSubWindow);
    fastDarkCats.push(hexToLab(formatHctHex(cand.targetHue, cand.catChroma, dt)));
    fastLightCats.push(hexToLab(formatHctHex(cand.lightTargetHue, cand.lightCatChroma, lt)));
  }

  const fastDarkAcc = formatHctHex(
    deflectHueBand(accentHue, 89, 112, 70, 134),
    accentChroma,
    darkAccentTargetTone,
  );
  const fastLightAcc = formatHctHex(
    deflectHueBand(accentHue, 55, 118, 34, 142),
    lightAccentChroma,
    lightAccentTone,
  );

  const fingerprint: RollVisualFingerprint = {
    darkPage: hexToLab(darkPageHex),
    darkCard: hexToLab(darkCardHex),
    darkAccent: hexToLab(fastDarkAcc),
    darkCats: fastDarkCats,
    lightPage: hexToLab(lightPageHex),
    lightCard: hexToLab(lightCardHex),
    lightAccent: hexToLab(fastLightAcc),
    lightCats: fastLightCats,
  };

  return {
    mood,
    tier,
    lightSurfaceArchetype: lightProfile.surface,
    lightComposition: lightProfile.composition,
    seedHue,
    seedChroma,
    baseStyleChroma,
    darkPageHex,
    darkCardHex,
    lightPageHex,
    lightCardHex,
    darkSurfaces,
    lightSurfaces,
    nextColors,
    darkWorking,
    lightWorking,
    lockedKeys,
    rawCandidates,
    accentHue,
    accentChroma,
    lightAccentChroma,
    darkAccentTargetTone,
    lightAccentTone,
    darkSubWindow,
    lightSubWindow,
    fingerprint,
  };
}

/**
 * Pool 1（「懒人配置」一键配色）：
 * Generates a cohesive, multi-layer hierarchy-aware 15-key Egern theme in one tap
 * using satisficing perceptual farthest-point sampling across 39 boundary-compliant archetypes.
 */
export function rollFullThemeWithRecipe(
  theme: ThemeState,
  locks: ThemeLocks,
  backgroundModes: BackgroundModes,
  syncs?: ThemeSyncs,
  activeMode?: Mode,
  rollScope: RollScope = 'both',
): RollThemeResult {
  const eligibleIndices = getEligibleMoodIndices();
  const candidateCount =
    recentRollFingerprints.length === 0
      ? 1
      : Math.min(eligibleIndices.length, PALETTE_POLICY.roll.fpsCandidateCount);
  const startOffset = Math.floor(Math.random() * eligibleIndices.length);

  interface FpsCandidate {
    bagIdx: number;
    bp: RollBlueprint;
    score: number;
    recentMin: number;
    lastDist: number;
  }
  const candidates: FpsCandidate[] = [];
  let bestCandidate: FpsCandidate | null = null;

  for (let c = 0; c < candidateCount; c += 1) {
    const bagIdx = eligibleIndices[(startOffset + c) % eligibleIndices.length];
    const mood = moodBag[bagIdx] ?? ROLL_MOODS[0];
    const bp = buildRollBlueprint(mood, theme, locks, backgroundModes);
    let score = scoreFingerprintAgainstHistory(bp.fingerprint, rollScope);
    if (Number.isFinite(score)) {
      if (!recentVisualFamilies.includes(mood.visualFamily)) score += 2.5;
      if (!recentSurfaceModes.includes(mood.surfaceMode)) score += 1.5;
    }
    const { recentMin, lastDist } = scoreFingerprintAgainstRecent(
      bp.fingerprint,
      rollScope,
      PALETTE_POLICY.roll.fpsRecentWindow,
    );
    const entry: FpsCandidate = { bagIdx, bp, score, recentMin, lastDist };
    candidates.push(entry);
    if (!bestCandidate || score > bestCandidate.score) {
      bestCandidate = entry;
    }
  }

  const qualified = candidates.filter(
    (item) =>
      item.recentMin >= PALETTE_POLICY.roll.fpsSatisficingDist &&
      item.lastDist >= PALETTE_POLICY.roll.fpsLastRollMin,
  );
  const picked =
    qualified.length > 0
      ? qualified[Math.floor(Math.random() * qualified.length)]
      : bestCandidate!;
  const bestIdxInBag = picked.bagIdx;
  const chosen = picked.bp;
  moodBag.splice(bestIdxInBag, 1);
  recordCooldownMood(chosen.mood);
  recordSeedHue(chosen.seedHue);

  const {
    mood,
    lightSurfaceArchetype,
    lightComposition,
    seedHue,
    darkPageHex,
    darkCardHex,
    lightPageHex,
    lightCardHex,
    darkSurfaces,
    lightSurfaces,
    nextColors,
    darkWorking,
    lightWorking,
    lockedKeys,
    rawCandidates,
    accentHue,
    accentChroma,
    lightAccentChroma,
    darkAccentTargetTone,
    lightAccentTone,
    darkSubWindow,
    lightSubWindow,
  } = chosen;
  const adoptedKeys = new Set<AdoptableSemanticKey>();

  const solvedLightAccent = solveLightAccentHex(
    accentHue,
    lightAccentChroma,
    lightAccentTone,
    lightPageHex,
    lightCardHex,
  );
  const solvedDarkAccent = solveDarkAccentHex(
    accentHue,
    accentChroma,
    darkAccentTargetTone,
    darkPageHex,
    darkCardHex,
  );
  const accent: ModeColor =
    syncs?.accent && activeMode
      ? {
          light: activeMode === 'dark' ? solvedDarkAccent : solvedLightAccent,
          dark: activeMode === 'dark' ? solvedDarkAccent : solvedLightAccent,
        }
      : {
          light: solvedLightAccent,
          dark: solvedDarkAccent,
        };
  nextColors.accent = accent;

  // Stage 3: 基于最终槽位施加各自层级约束并在可行子窗口内求解最终 HEX。
  for (const key of CATEGORY_KEYS) {
    if (lockedKeys.has(key)) continue;
    const cand = rawCandidates[key];
    if (!cand) continue;

    // `indigo` 兼顾 Policies 选中胶囊与未选 tertiary 区分度，保留足够彩度
    let catChroma = cand.catChroma;
    if (key === 'indigo' && mood.categoryStrategy !== 'industrial') {
      catChroma = Math.max(catChroma, 38);
    }
    let lightCatChroma = cand.lightCatChroma;
    if (key === 'indigo' && lightComposition !== 'inkPaper') {
      lightCatChroma = Math.max(lightCatChroma, 38);
    }

    const darkTone = clamp(cand.darkBaseTone, 55, 61.5);
    const lightTone = clamp(cand.lightBaseTone, 36, 58);

    darkWorking[key] = formatCategoryHexForHierarchy(
      key,
      cand.targetHue,
      catChroma,
      darkTone,
      darkSurfaces,
      'dark',
      false,
      darkSubWindow,
    );
    lightWorking[key] = formatCategoryHexForHierarchy(
      key,
      cand.lightTargetHue,
      lightCatChroma,
      lightTone,
      lightSurfaces,
      'light',
      false,
      lightSubWindow,
    );
  }

  // 可读性兜底（确保深色白图标 ≥ 2.2、卡片 ≥ 4.5）在去重护栏之前完成，避免后续压暗毁掉间距
  for (const key of CATEGORY_KEYS) {
    if (lockedKeys.has(key)) continue;
    const needsIcon = TOOLS_WHITE_ICON_KEYS.has(key);
    for (let step = 0; step < 12; step += 1) {
      const hex = darkWorking[key];
      const iconOk = !needsIcon || contrastRatio('#FFFFFF', hex) >= ICON_MIN_RATIO;
      const cardOk = contrastRatio(hex, darkSurfaces.cardHex) >= CARD_MIN_RATIO_DARK;
      if (iconOk && cardOk) break;
      const hct = Hct.fromInt(safeArgb(hex));
      const nextTone = !cardOk ? Math.min(82, hct.tone + 1) : Math.max(48, hct.tone - 1);
      darkWorking[key] = formatHctHex(hct.hue, hct.chroma, nextTone);
    }
  }

  // 同轮相邻色块最小 ΔE 去重护栏
  const isMonoOrMuted =
    mood.categoryStrategy === 'industrial' ||
    mood.categoryStrategy === 'blueprint' ||
    mood.categoryStrategy === 'chromaticMono';
  const rollSemanticLocks = new Set<CategoryKey>();
  enforcePaletteDistinctness(darkWorking, darkSurfaces, 'dark', lockedKeys, {
    lockedSemanticKeys: rollSemanticLocks,
    adoptedSemanticKeys: adoptedKeys,
    preserveHueFamily: isMonoOrMuted,
    minAdjacentDeltaE: isMonoOrMuted
      ? PALETTE_POLICY.distinctness.roll.adjacent.mono
      : PALETTE_POLICY.distinctness.roll.adjacent.default,
    minPairDeltaE: isMonoOrMuted
      ? PALETTE_POLICY.distinctness.roll.pair.mono
      : PALETTE_POLICY.distinctness.roll.pair.default,
  });
  const isLightFamilyLocked =
    isMonoOrMuted || lightComposition === 'inkPaper' || lightComposition === 'risoDuoInk';
  enforcePaletteDistinctness(lightWorking, lightSurfaces, 'light', lockedKeys, {
    lockedSemanticKeys: rollSemanticLocks,
    adoptedSemanticKeys: adoptedKeys,
    preserveHueFamily: isLightFamilyLocked,
    minAdjacentDeltaE: isMonoOrMuted
      ? PALETTE_POLICY.distinctness.roll.adjacentLightMono
      : isLightFamilyLocked
        ? 11
        : PALETTE_POLICY.distinctness.roll.adjacentLight,
    minPairDeltaE: isMonoOrMuted
      ? PALETTE_POLICY.distinctness.roll.pair.mono
      : isLightFamilyLocked
        ? 8.5
        : PALETTE_POLICY.distinctness.roll.pairLight,
    minChromaFloor:
      lightComposition === 'inkPaper' || Boolean(mood.curatedNeutralChroma) ? 8 : undefined,
  });

  for (const key of CATEGORY_KEYS) {
    if (lockedKeys.has(key)) continue;

    // 同步键：浅/深两态使用 activeMode 下生成的新色值（见 color-logic.md §8.1）。
    if (syncs?.[key] && activeMode) {
      const synced = activeMode === 'dark' ? darkWorking[key] : lightWorking[key];
      nextColors[key] = { light: synced, dark: synced };
      continue;
    }

    nextColors[key] = {
      light: lightWorking[key],
      dark: darkWorking[key],
    };
  }

  const finalColors: ThemeState['colors'] =
    rollScope !== 'both'
      ? (() => {
          const merged: ThemeState['colors'] = { ...theme.colors };
          for (const key of ALL_KEYS) {
            merged[key] = {
              ...theme.colors[key],
              [rollScope]: nextColors[key][rollScope],
            };
          }
          return merged;
        })()
      : nextColors;

  recordRollFingerprint(themeToRollFingerprint(finalColors));

  return {
    theme: {
      name: 'Untitled',
      colors: finalColors,
    },
    recipe: moodToRecipeSnapshot(
      mood,
      seedHue,
      finalColors,
      chosen.tier.tier,
      rollScope,
      lightSurfaceArchetype,
      lightComposition,
    ),
    moodId: mood.id,
    lightSurfaceArchetype,
    lightComposition,
  };
}

/**
 * 仅在导出 JSON 时解析主题名称：
 * - 若保留了用户导入的自定义名称（非空且非 Untitled），原样保留；
 * - 若所有 15 个深浅色值均与默认预设一致，返回 Untitled；
 * - 否则按当前主色色相与最近风格生成英文主题名。
 */
export function resolveExportThemeName(
  theme: ThemeState,
  mode: Mode,
  moodId?: string | null,
): string {
  const trimmed = theme.name.trim();
  if (trimmed.length > 0 && trimmed !== 'Untitled') {
    return theme.name;
  }

  const presetColors = createPresetTheme().colors;
  const isDefaultPreset = ALL_KEYS.every(
    (key) =>
      theme.colors[key].light === presetColors[key].light &&
      theme.colors[key].dark === presetColors[key].dark,
  );
  if (isDefaultPreset) {
    return 'Untitled';
  }

  const accentHex =
    normalizeHex(theme.colors.accent[mode] ?? '') ??
    normalizeHex(theme.colors.accent.dark ?? '') ??
    '#5956EB';
  const hue = Hct.fromInt(safeArgb(accentHex)).hue;
  return generateRollThemeName(hue, moodId ?? 'analogousHarmony');
}
