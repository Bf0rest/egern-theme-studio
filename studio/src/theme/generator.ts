import {
  argbFromHex,
  Blend,
  Contrast,
  DislikeAnalyzer,
  Hct,
  hexFromArgb,
  SchemeContent,
  SchemeExpressive,
  SchemeFidelity,
  SchemeFruitSalad,
  SchemeNeutral,
  SchemeRainbow,
  SchemeTonalSpot,
  SchemeVibrant,
  TemperatureCache,
} from '@material/material-color-utilities';
import type { DynamicScheme } from '@material/material-color-utilities';
import type {
  BackgroundModes,
  CategoryKey,
  Mode,
  ModeColor,
  NonStructureKey,
  ThemeLocks,
  ThemeState,
  ThemeSyncs,
} from './model';
import { CATEGORY_KEYS, DEFAULT_BACKGROUND, normalizeHex } from './model';
import { contrastRatio, relativeLuminance } from '../lib/color';

export type GeneratorStrategy = 'semantic' | 'custom';
export type SemanticStyle = 'balanced' | 'soft' | 'vivid' | 'unified';
export type MaterialSchemeVariant =
  | 'tonalSpot'
  | 'vibrant'
  | 'expressive'
  | 'content'
  | 'fidelity'
  | 'fruitSalad'
  | 'rainbow'
  | 'neutral'
  | 'monochromatic';
export type MaterialContrastLevel = 0 | 0.5 | 1;
export type GeneratorAnchor = 'seed' | NonStructureKey;

export interface GenerateInput {
  theme: ThemeState;
  mode: Mode;
  strategy: GeneratorStrategy;
  sourceHex: string;
  anchorCategory?: CategoryKey | null;
  semanticStyle: SemanticStyle;
  materialVariant: MaterialSchemeVariant;
  contrastLevel: MaterialContrastLevel;
  lightnessShift: number;
  chromaShift: number;
  locks: ThemeLocks;
  variation: number;
}

export type GeneratedPalette = Partial<
  Record<CategoryKey, Partial<ModeColor>>
>;

interface SemanticStyleConfig {
  chroma: number;
  lightTone: number;
  darkTone: number;
  jitterTone: number;
  jitterChroma: number;
  hueJitterFactor: number;
}

const SEMANTIC_STYLE_CONFIG: Record<SemanticStyle, SemanticStyleConfig> = {
  balanced: {
    chroma: 56,
    lightTone: 52,
    darkTone: 71,
    jitterTone: 3.5,
    jitterChroma: 9,
    hueJitterFactor: 1,
  },
  soft: {
    chroma: 34,
    lightTone: 58,
    darkTone: 76,
    jitterTone: 2.5,
    jitterChroma: 6,
    hueJitterFactor: 0.85,
  },
  vivid: {
    chroma: 78,
    lightTone: 49,
    darkTone: 69,
    jitterTone: 4,
    jitterChroma: 12,
    hueJitterFactor: 1.05,
  },
  unified: {
    chroma: 44,
    lightTone: 54,
    darkTone: 72,
    jitterTone: 1.5,
    jitterChroma: 4,
    hueJitterFactor: 0.45,
  },
};

interface SemanticBand {
  center: number;
  min: number;
  max: number;
  toneOffset: number;
  chromaScale: number;
}

/**
 * Non-overlapping CAM16 / HCT semantic hue corridors for the 9 Egern category keys.
 * Each key stays strictly inside its own semantic hue range (e.g. red stays red, green stays green).
 */
const SEMANTIC_BANDS: Record<CategoryKey, SemanticBand> = {
  red: { center: 25, min: 15, max: 35, toneOffset: 0, chromaScale: 1.08 },
  orange: { center: 55, min: 45, max: 65, toneOffset: 4, chromaScale: 1.05 },
  yellow: { center: 92, min: 83, max: 101, toneOffset: 9, chromaScale: 1.02 },
  green: { center: 146, min: 134, max: 158, toneOffset: 3, chromaScale: 0.98 },
  teal: { center: 183, min: 173, max: 193, toneOffset: 2, chromaScale: 0.92 },
  cyan: { center: 214, min: 204, max: 224, toneOffset: 4, chromaScale: 0.94 },
  blue: { center: 254, min: 244, max: 264, toneOffset: 0, chromaScale: 1.04 },
  indigo: { center: 281, min: 272, max: 290, toneOffset: -2, chromaScale: 1.04 },
  purple: { center: 314, min: 302, max: 326, toneOffset: 1, chromaScale: 1.0 },
};

const SLOT_HUE_SPREADS = [0, -14, 14, 0, -14, 14, 0, -14, 14] as const;
const SLOT_TONE_OFFSETS = [0, -7, 8, -3, 6, -9, 4, -5, 10] as const;
const SLOT_CHROMA_SCALES = [1, 0.92, 0.86, 1.04, 0.9, 1.08, 0.96, 0.88, 1.02] as const;
const MONO_HUE_OFFSETS = [0, -3, 3, -2, 2, -4, 4, -1, 1] as const;
const MONO_TONE_OFFSETS = [0, -14, 14, -7, 8, -20, 19, -3, 12] as const;
const MONO_CHROMA_SCALES = [1.0, 0.82, 0.72, 1.1, 0.62, 0.96, 0.52, 0.88, 0.76] as const;
const NEUTRAL_TONE_OFFSETS = [0, -11, 11, -6, 7, -15, 15, -3, 9] as const;

function pseudoRandom(seed: string, index: number): number {
  let hash = 2166136261;
  const input = `${seed}:${index}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeHue(value: number): number {
  const next = value % 360;
  return next < 0 ? next + 360 : next;
}

function safeArgb(hex: string): number {
  const normalized = normalizeHex(hex) ?? '#5956EB';
  try {
    return argbFromHex(normalized);
  } catch {
    return argbFromHex('#5956EB');
  }
}

function buildMaterialScheme(
  variant: Exclude<MaterialSchemeVariant, 'monochromatic'>,
  sourceHct: Hct,
  isDark: boolean,
  contrastLevel: MaterialContrastLevel,
): DynamicScheme {
  switch (variant) {
    case 'vibrant':
      return new SchemeVibrant(sourceHct, isDark, contrastLevel);
    case 'expressive':
      return new SchemeExpressive(sourceHct, isDark, contrastLevel);
    case 'content':
      return new SchemeContent(sourceHct, isDark, contrastLevel);
    case 'fidelity':
      return new SchemeFidelity(sourceHct, isDark, contrastLevel);
    case 'fruitSalad':
      return new SchemeFruitSalad(sourceHct, isDark, contrastLevel);
    case 'rainbow':
      return new SchemeRainbow(sourceHct, isDark, contrastLevel);
    case 'neutral':
      return new SchemeNeutral(sourceHct, isDark, contrastLevel);
    case 'tonalSpot':
    default:
      return new SchemeTonalSpot(sourceHct, isDark, contrastLevel);
  }
}

function generateSemanticColor(
  key: CategoryKey,
  mode: Mode,
  style: SemanticStyle,
  familyTilt: number,
  lightnessShift: number,
  chromaShift: number,
  variation: number,
): string {
  const band = SEMANTIC_BANDS[key];
  const config = SEMANTIC_STYLE_CONFIG[style];

  const hueNoise = pseudoRandom(`sem:h:${key}:${mode}:${style}`, variation) - 0.5;
  const toneNoise = pseudoRandom(`sem:t:${key}:${mode}:${style}`, variation + 13) - 0.5;
  const chromaNoise = pseudoRandom(`sem:c:${key}:${mode}:${style}`, variation + 29) - 0.5;

  const halfSpan = (band.max - band.min) * 0.42 * config.hueJitterFactor;
  const targetHue = clamp(
    band.center + familyTilt * config.hueJitterFactor + hueNoise * 2 * halfSpan,
    band.min,
    band.max,
  );

  const baseTone = mode === 'dark' ? config.darkTone : config.lightTone;
  const targetTone = clamp(
    baseTone + band.toneOffset + lightnessShift + toneNoise * config.jitterTone * 2,
    24,
    92,
  );

  const chromaMult = 1 + chromaShift / 100;
  const targetChroma = Math.max(
    6,
    (config.chroma * band.chromaScale + chromaNoise * config.jitterChroma * 2) *
      chromaMult,
  );

  const finalHct = DislikeAnalyzer.fixIfDisliked(
    Hct.from(targetHue, targetChroma, targetTone),
  );
  return hexFromArgb(finalHct.toInt()).toUpperCase();
}

function generateMonochromaticColor(
  key: CategoryKey,
  slot: number,
  mode: Mode,
  sourceHct: Hct,
  contrastLevel: MaterialContrastLevel,
  lightnessShift: number,
  chromaShift: number,
  variation: number,
): string {
  const isDark = mode === 'dark';
  const baseTone = isDark ? 70 + contrastLevel * 5 : 50 - contrastLevel * 5;
  const toneSpread = 1 + contrastLevel * 0.25;
  const toneJitter =
    (pseudoRandom(`mono:t:${key}:${mode}`, variation + 11) - 0.5) * 6;
  const chromaJitter =
    (pseudoRandom(`mono:c:${key}:${mode}`, variation + 23) - 0.5) * 8;
  const hueJitter =
    (pseudoRandom(`mono:h:${key}:${mode}`, variation + 37) - 0.5) * 4;

  const hue = normalizeHue(sourceHct.hue + MONO_HUE_OFFSETS[slot] + hueJitter);
  const tone = clamp(
    baseTone + MONO_TONE_OFFSETS[slot] * toneSpread + lightnessShift + toneJitter,
    20,
    92,
  );
  const baseChroma = Math.max(sourceHct.chroma * 0.9, 34);
  const chroma = Math.max(
    6,
    (baseChroma * MONO_CHROMA_SCALES[slot] + chromaJitter) * (1 + chromaShift / 100),
  );

  const finalHct = DislikeAnalyzer.fixIfDisliked(Hct.from(hue, chroma, tone));
  return hexFromArgb(finalHct.toInt()).toUpperCase();
}

function generateCustomColor(
  key: CategoryKey,
  slot: number,
  mode: Mode,
  scheme: DynamicScheme,
  variant: Exclude<MaterialSchemeVariant, 'monochromatic'>,
  analogousSet: readonly Hct[],
  contrastLevel: MaterialContrastLevel,
  lightnessShift: number,
  chromaShift: number,
  variation: number,
): string {
  const isDark = mode === 'dark';
  const baseTone = isDark ? 72 + contrastLevel * 6 : 50 - contrastLevel * 6;
  const toneJitter =
    (pseudoRandom(`mat:t:${key}:${mode}:${variant}`, variation + 11) - 0.5) * 6;
  const chromaJitter =
    (pseudoRandom(`mat:c:${key}:${mode}:${variant}`, variation + 23) - 0.5) * 8;
  const hueJitter =
    (pseudoRandom(`mat:h:${key}:${mode}:${variant}`, variation + 37) - 0.5) * 10;
  const chromaMult = 1 + chromaShift / 100;

  if (variant === 'neutral') {
    const palettes = [
      scheme.primaryPalette,
      scheme.secondaryPalette,
      scheme.neutralVariantPalette,
    ];
    const palette = palettes[slot % palettes.length];
    const tone = clamp(
      baseTone + NEUTRAL_TONE_OFFSETS[slot] + lightnessShift + toneJitter * 0.7,
      22,
      92,
    );
    const chroma = Math.max(
      2,
      (Math.max(palette.chroma, 8) + chromaJitter * 0.4) * chromaMult,
    );
    const hct = DislikeAnalyzer.fixIfDisliked(
      Hct.from(normalizeHue(palette.hue + hueJitter * 0.5), chroma, tone),
    );
    return hexFromArgb(hct.toInt()).toUpperCase();
  }

  if (variant === 'content' || variant === 'fidelity') {
    const picked = analogousSet[slot % analogousSet.length] ?? scheme.sourceColorHct;
    const tone = clamp(
      baseTone + SLOT_TONE_OFFSETS[slot] + lightnessShift + toneJitter,
      24,
      92,
    );
    const baseChroma = Math.max(
      variant === 'fidelity'
        ? scheme.primaryPalette.chroma
        : scheme.secondaryPalette.chroma * 1.4,
      picked.chroma * 0.85,
      28,
    );
    const chroma = Math.max(
      6,
      (baseChroma * SLOT_CHROMA_SCALES[slot] + chromaJitter) * chromaMult,
    );
    const hct = DislikeAnalyzer.fixIfDisliked(
      Hct.from(normalizeHue(picked.hue + hueJitter * 0.6), chroma, tone),
    );
    return hexFromArgb(hct.toInt()).toUpperCase();
  }

  // tonalSpot, vibrant, expressive, fruitSalad, rainbow:
  // Expand the official scheme's primary / secondary / tertiary TonalPalettes into 9 distinguishable category colors.
  const palettes = [
    scheme.primaryPalette,
    scheme.secondaryPalette,
    scheme.tertiaryPalette,
  ];
  const groupIndex = Math.floor(slot / 3) % palettes.length;
  const palette = palettes[groupIndex];
  const spreadScale =
    variant === 'rainbow' || variant === 'fruitSalad'
      ? 1.45
      : variant === 'expressive'
        ? 1.25
        : 1;

  const hue = normalizeHue(
    palette.hue + SLOT_HUE_SPREADS[slot] * spreadScale + hueJitter,
  );
  const tone = clamp(
    baseTone + SLOT_TONE_OFFSETS[slot] + lightnessShift + toneJitter,
    24,
    92,
  );
  const baseChroma = Math.max(palette.chroma, variant === 'tonalSpot' ? 24 : 36);
  const chroma = Math.max(
    6,
    (baseChroma * SLOT_CHROMA_SCALES[slot] + chromaJitter) * chromaMult,
  );

  const hct = DislikeAnalyzer.fixIfDisliked(Hct.from(hue, chroma, tone));
  return hexFromArgb(hct.toInt()).toUpperCase();
}

export function generatePalette(input: GenerateInput): GeneratedPalette {
  const {
    mode,
    strategy,
    sourceHex,
    anchorCategory = null,
    semanticStyle,
    materialVariant,
    contrastLevel,
    lightnessShift,
    chromaShift,
    locks,
    variation,
  } = input;

  const output: GeneratedPalette = {};

  if (strategy === 'semantic') {
    const familyTilt =
      variation === 0
        ? 0
        : (pseudoRandom(`sem:tilt:${mode}:${semanticStyle}`, variation) - 0.5) * 14;

    for (const key of CATEGORY_KEYS) {
      if (locks[key]) continue;

      output[key] = {
        [mode]: generateSemanticColor(
          key,
          mode,
          semanticStyle,
          familyTilt,
          lightnessShift,
          chromaShift,
          variation,
        ),
      };
    }
    return mode === 'light' ? protectLightPalette(output) : output;
  }

  const sourceHct = Hct.fromInt(safeArgb(sourceHex));

  if (materialVariant === 'monochromatic') {
    for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
      const key = CATEGORY_KEYS[slot];
      if (locks[key] || (anchorCategory && key === anchorCategory)) continue;

      output[key] = {
        [mode]: generateMonochromaticColor(
          key,
          slot,
          mode,
          sourceHct,
          contrastLevel,
          lightnessShift,
          chromaShift,
          variation,
        ),
      };
    }
    return mode === 'light' ? protectLightPalette(output) : output;
  }

  const scheme = buildMaterialScheme(
    materialVariant,
    sourceHct,
    mode === 'dark',
    contrastLevel,
  );
  const analogousSet =
    materialVariant === 'content' || materialVariant === 'fidelity'
      ? new TemperatureCache(sourceHct).analogous(9, 12)
      : [];

  for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
    const key = CATEGORY_KEYS[slot];
    if (locks[key] || (anchorCategory && key === anchorCategory)) continue;

    output[key] = {
      [mode]: generateCustomColor(
        key,
        slot,
        mode,
        scheme,
        materialVariant,
        analogousSet,
        contrastLevel,
        lightnessShift,
        chromaShift,
        variation,
      ),
    };
  }

  return mode === 'light' ? protectLightPalette(output) : output;
}

const ROLL_SCHEMES: ReadonlyArray<
  Exclude<MaterialSchemeVariant, 'neutral' | 'monochromatic' | 'fruitSalad' | 'rainbow'>
> = ['tonalSpot', 'vibrant', 'content', 'fidelity', 'expressive'];

type RollCategoryStrategy =
  | 'semantic'
  | 'semanticWarm'
  | 'analogous'
  | 'monochrome'
  | 'duotone';

interface RollMoodProfile {
  id: string;
  categoryStrategy: RollCategoryStrategy;
  seedHueRange?: readonly [number, number];
  surfaceHueShift?: number;
  darkSurfaceChroma: readonly [number, number];
  lightSurfaceChroma: readonly [number, number];
  darkGroupedTone: readonly [number, number];
  darkCardGap: readonly [number, number];
  lightGroupedTone: readonly [number, number];
  lightCardGap: readonly [number, number];
  darkAccentTone: readonly [number, number];
  lightAccentTone: readonly [number, number];
  accentChroma: readonly [number, number];
  categoryChroma: readonly [number, number];
  darkCategoryTone: readonly [number, number];
  lightCategoryTone: readonly [number, number];
  harmonizeWeight: number;
}

const ROLL_MOODS: readonly RollMoodProfile[] = [
  // 1. OLED 极暗高对比 + 锐利高饱和分类色
  {
    id: 'oledVivid',
    categoryStrategy: 'semantic',
    darkSurfaceChroma: [0, 5],
    lightSurfaceChroma: [0, 4],
    darkGroupedTone: [0, 2],
    darkCardGap: [7, 10],
    lightGroupedTone: [94, 96],
    lightCardGap: [4, 6],
    darkAccentTone: [40, 48],
    lightAccentTone: [38, 46],
    accentChroma: [68, 96],
    categoryChroma: [66, 90],
    darkCategoryTone: [68, 82],
    lightCategoryTone: [36, 48],
    harmonizeWeight: 0.35,
  },
  // 2. 雾感莫兰迪 / Nord 低饱和柔和风
  {
    id: 'morandiMist',
    categoryStrategy: 'semantic',
    darkSurfaceChroma: [8, 16],
    lightSurfaceChroma: [8, 16],
    darkGroupedTone: [10, 15],
    darkCardGap: [6, 7],
    lightGroupedTone: [88, 92],
    lightCardGap: [4, 6],
    darkAccentTone: [36, 47],
    lightAccentTone: [32, 43],
    accentChroma: [28, 46],
    categoryChroma: [24, 40],
    darkCategoryTone: [70, 82],
    lightCategoryTone: [36, 46],
    harmonizeWeight: 0.75,
  },
  // 3. 奶油糖果 / Catppuccin 柔和氛围
  {
    id: 'catppuccinPastel',
    categoryStrategy: 'semantic',
    darkSurfaceChroma: [14, 24],
    lightSurfaceChroma: [10, 18],
    darkGroupedTone: [8, 13],
    darkCardGap: [6, 8],
    lightGroupedTone: [90, 94],
    lightCardGap: [4, 6],
    darkAccentTone: [40, 48],
    lightAccentTone: [36, 46],
    accentChroma: [52, 74],
    categoryChroma: [40, 60],
    darkCategoryTone: [76, 88],
    lightCategoryTone: [38, 48],
    harmonizeWeight: 0.85,
  },
  // 4. 暖纸复古 / Gruvbox & Solarized 温润质感
  {
    id: 'vintagePaper',
    categoryStrategy: 'semanticWarm',
    seedHueRange: [20, 160],
    darkSurfaceChroma: [10, 20],
    lightSurfaceChroma: [14, 24],
    darkGroupedTone: [6, 11],
    darkCardGap: [6, 8],
    lightGroupedTone: [87, 91],
    lightCardGap: [5, 7],
    darkAccentTone: [38, 46],
    lightAccentTone: [28, 42],
    accentChroma: [46, 72],
    categoryChroma: [42, 66],
    darkCategoryTone: [68, 82],
    lightCategoryTone: [32, 44],
    harmonizeWeight: 0.9,
  },
  // 5. 深邃宝石 / Midnight & Plum & Forest 高对比深主色
  {
    id: 'deepJewel',
    categoryStrategy: 'semantic',
    darkSurfaceChroma: [18, 30],
    lightSurfaceChroma: [12, 20],
    darkGroupedTone: [4, 9],
    darkCardGap: [7, 9],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [38, 46],
    lightAccentTone: [24, 36],
    accentChroma: [52, 82],
    categoryChroma: [52, 78],
    darkCategoryTone: [68, 84],
    lightCategoryTone: [28, 42],
    harmonizeWeight: 0.65,
  },
  // 6. 邻近色氛围渐变（海洋 / 晚霞 / 樱雾 / 森林，放宽分类色相）
  {
    id: 'analogousHarmony',
    categoryStrategy: 'analogous',
    darkSurfaceChroma: [12, 24],
    lightSurfaceChroma: [10, 20],
    darkGroupedTone: [5, 12],
    darkCardGap: [7, 9],
    lightGroupedTone: [89, 94],
    lightCardGap: [4, 6],
    darkAccentTone: [39, 48],
    lightAccentTone: [30, 44],
    accentChroma: [52, 82],
    categoryChroma: [42, 72],
    darkCategoryTone: [66, 86],
    lightCategoryTone: [30, 48],
    harmonizeWeight: 1,
  },
  // 7. 极简杂志 / 低彩同色系焦点（放宽分类色相）
  {
    id: 'editorialMono',
    categoryStrategy: 'monochrome',
    darkSurfaceChroma: [2, 8],
    lightSurfaceChroma: [2, 8],
    darkGroupedTone: [3, 9],
    darkCardGap: [7, 9],
    lightGroupedTone: [91, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [39, 48],
    lightAccentTone: [28, 44],
    accentChroma: [58, 90],
    categoryChroma: [12, 34],
    darkCategoryTone: [62, 88],
    lightCategoryTone: [26, 48],
    harmonizeWeight: 1,
  },
  // 8. 双色撞色 / 赛博包豪斯（主色 + 互补/分裂互补，放宽分类色相）
  {
    id: 'duotonePop',
    categoryStrategy: 'duotone',
    darkSurfaceChroma: [12, 22],
    lightSurfaceChroma: [6, 14],
    darkGroupedTone: [3, 8],
    darkCardGap: [7, 9],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [38, 48],
    lightAccentTone: [34, 46],
    accentChroma: [68, 94],
    categoryChroma: [48, 82],
    darkCategoryTone: [66, 86],
    lightCategoryTone: [32, 48],
    harmonizeWeight: 1,
  },
];

let moodBag: RollMoodProfile[] = [];
let lastMoodId: string | null = null;
let lastSeedHue: number | null = null;

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(normalizeHue(a) - normalizeHue(b));
  return diff > 180 ? 360 - diff : diff;
}

function drawNextMood(): RollMoodProfile {
  if (moodBag.length === 0) {
    moodBag = [...ROLL_MOODS];
    for (let i = moodBag.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = moodBag[i];
      moodBag[i] = moodBag[j];
      moodBag[j] = tmp;
    }
    // 防止新旧两轮首尾撞同一个风格原型
    if (lastMoodId && moodBag.length > 1 && moodBag[moodBag.length - 1].id === lastMoodId) {
      const swapIdx = Math.floor(Math.random() * (moodBag.length - 1));
      const tmp = moodBag[moodBag.length - 1];
      moodBag[moodBag.length - 1] = moodBag[swapIdx];
      moodBag[swapIdx] = tmp;
    }
  }
  const picked = moodBag.pop() ?? ROLL_MOODS[0];
  lastMoodId = picked.id;
  return picked;
}

function drawDistinctSeedHue(range?: readonly [number, number]): number {
  const minGap = range ? 35 : 65;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const candidate = range
      ? normalizeHue(randomRange(range[0], range[1]))
      : Math.random() * 360;
    if (lastSeedHue === null || hueDistance(candidate, lastSeedHue) >= minGap) {
      lastSeedHue = candidate;
      return candidate;
    }
  }
  const fallback = normalizeHue((lastSeedHue ?? 0) + (range ? 45 : 137.5));
  lastSeedHue = fallback;
  return fallback;
}

// 9 个分类色在非严格语义模式下的交错色相/明度/彩度排布，保证策略条与圆环相邻色块清晰可辨。
const ANALOGOUS_HUE_SLOTS = [-46, 22, -16, 48, -32, 34, -4, 62, 10] as const;
const ANALOGOUS_TONE_SLOTS = [0, 8, -5, 11, -2, 6, -6, 9, 3] as const;
const MONO_ROLL_HUE_SLOTS = [0, 14, -14, 24, -22, 8, -8, 18, -16] as const;
const MONO_ROLL_TONE_SLOTS = [0, 14, -8, 10, -12, 18, -4, 6, 12] as const;
const MONO_ROLL_CHROMA_MULT = [1.2, 0.72, 1.0, 0.58, 0.9, 0.48, 1.1, 0.66, 0.82] as const;
const DUOTONE_COMPLEMENT_MASK = [0, 1, 0, 1, 0, 1, 0, 1, 1] as const;
const DUOTONE_HUE_OFFSETS = [-16, -12, 12, 16, -24, 24, 4, -4, 28] as const;
const DUOTONE_TONE_SLOTS = [0, 7, -5, 10, 4, -6, 9, -3, 6] as const;

function safeLighter(tone: number, ratio: number, fallback: number): number {
  const result = Contrast.lighter(tone, ratio);
  return result >= 0 ? result : fallback;
}

function safeDarker(tone: number, ratio: number, fallback: number): number {
  const result = Contrast.darker(tone, ratio);
  return result >= 0 ? result : fallback;
}

function formatHctHex(hue: number, chroma: number, tone: number): string {
  const safe = DislikeAnalyzer.fixIfDisliked(
    Hct.from(normalizeHue(hue), chroma, clamp(tone, 0, 100)),
  );
  return hexFromArgb(safe.toInt()).toUpperCase();
}

/** 黄绿色带在低 tone 时容易因 sRGB 色域截断而出现亮度逃逸，需同步收敛 chroma。 */
const YELLOW_GREEN_HUE_MIN = 60;
const YELLOW_GREEN_HUE_MAX = 165;

function isYellowGreenHue(hue: number): boolean {
  const safeHue = normalizeHue(hue);
  return safeHue >= YELLOW_GREEN_HUE_MIN && safeHue <= YELLOW_GREEN_HUE_MAX;
}

/**
 * 以 HCT 生成候选 hex 后，用真实 WCAG 对比度对最终 hex 复算；
 * 若低于 minRatio，则按背景明度方向逐级调整 tone（黄绿色带同时降 chroma），
 * 直到达标或触达安全边界。返回值为最终可用的 hex。
 */
function formatHctHexWithContrast(
  hue: number,
  chroma: number,
  targetTone: number,
  backgroundHex: string,
  minRatio: number,
): string {
  const safeHue = normalizeHue(hue);
  const backgroundIsLight = relativeLuminance(backgroundHex) > 0.35;
  const toneStep = 1.5;
  const minTone = 4;
  const maxTone = 96;
  const maxIterations = 90;

  let tone = clamp(targetTone, minTone, maxTone);
  let currentChroma = Math.max(0, chroma);
  let candidate = formatHctHex(safeHue, currentChroma, tone);

  for (let i = 0; i < maxIterations; i += 1) {
    if (contrastRatio(candidate, backgroundHex) >= minRatio) return candidate;
    const nextTone = backgroundIsLight ? tone - toneStep : tone + toneStep;
    if (nextTone < minTone || nextTone > maxTone) break;
    tone = nextTone;
    if (isYellowGreenHue(safeHue) && currentChroma > 15) {
      // DislikeAnalyzer 会把 hue 90-110、chroma>=15、tone<65 的候选强制拉回 tone 70，
      // 因此必须尽快把 chroma 压到 15 以下，tone 才能真正继续下降。
      currentChroma *= 0.8;
    }
    candidate = formatHctHex(safeHue, currentChroma, tone);
  }

  return candidate;
}

/** 对既有 HEX 做同样的 WCAG 兜底，尽量保留原始色相/彩度。 */
function ensureHexContrast(
  hex: string,
  backgroundHex: string,
  minRatio: number,
): string {
  const normalized = normalizeHex(hex);
  if (!normalized) return hex;
  const hct = Hct.fromInt(safeArgb(normalized));
  return formatHctHexWithContrast(
    hct.hue,
    hct.chroma,
    hct.tone,
    backgroundHex,
    minRatio,
  );
}

function protectLightPalette(palette: GeneratedPalette): GeneratedPalette {
  for (const key of CATEGORY_KEYS) {
    const pair = palette[key];
    if (!pair?.light) continue;
    pair.light = ensureHexContrast(pair.light, '#FFFFFF', 4.5);
  }
  return palette;
}

/**
 * Generates a cohesive, WCAG-readable 15-key Egern theme in one tap.
 * Surface hues subtly echo the chosen seed while guaranteeing fixed iOS text contrast,
 * white foreground contrast on `accent`, and semantic category legibility over card/connection backgrounds.
 */
export function rollFullTheme(
  theme: ThemeState,
  locks: ThemeLocks,
  backgroundModes: BackgroundModes,
  syncs?: ThemeSyncs,
  activeMode?: Mode,
): ThemeState {
  const mood = drawNextMood();
  const seedHue = drawDistinctSeedHue(mood.seedHueRange);
  const seedChroma = randomRange(mood.accentChroma[0], mood.accentChroma[1]);
  const sourceHct = Hct.from(seedHue, seedChroma, 55);
  const sourceArgb = sourceHct.toInt();

  const variant =
    ROLL_SCHEMES[Math.floor(Math.random() * ROLL_SCHEMES.length)] ?? 'tonalSpot';
  const darkScheme = buildMaterialScheme(variant, sourceHct, true, 0);
  const lightScheme = buildMaterialScheme(variant, sourceHct, false, 0);

  // 暖纸风格把底面色相固定在温暖羊皮纸/深焙棕区域，其它风格跟随方案色相
  const darkSurfaceHue =
    mood.id === 'vintagePaper'
      ? randomRange(48, 86)
      : darkScheme.neutralVariantPalette.hue;
  const lightSurfaceHue =
    mood.id === 'vintagePaper'
      ? randomRange(62, 92)
      : lightScheme.neutralVariantPalette.hue;
  const darkSurfaceChroma = randomRange(
    mood.darkSurfaceChroma[0],
    mood.darkSurfaceChroma[1],
  );
  const lightSurfaceChroma = randomRange(
    mood.lightSurfaceChroma[0],
    mood.lightSurfaceChroma[1],
  );

  // 深色上限 22（保证纯白字对比度 ≥ 11:1），浅色下限 87（保证纯黑字对比度 ≥ 14:1）
  const darkGroupedTone = Math.round(
    randomRange(mood.darkGroupedTone[0], mood.darkGroupedTone[1]),
  );
  const darkCardTone = clamp(
    darkGroupedTone + Math.round(randomRange(mood.darkCardGap[0], mood.darkCardGap[1])),
    8,
    22,
  );
  const darkTertiaryTone = clamp(
    darkCardTone + Math.round(randomRange(6, 9)),
    15,
    30,
  );
  const darkCustomBgTone = clamp(
    darkGroupedTone + Math.round(randomRange(1, 4)),
    2,
    18,
  );

  const lightGroupedTone = Math.round(
    randomRange(mood.lightGroupedTone[0], mood.lightGroupedTone[1]),
  );
  const lightCardTone = clamp(
    lightGroupedTone + Math.round(randomRange(mood.lightCardGap[0], mood.lightCardGap[1])),
    93,
    100,
  );
  const lightTertiaryTone = clamp(
    lightGroupedTone - Math.round(randomRange(3, 5)),
    83,
    92,
  );
  const lightCustomBgTone = clamp(
    lightCardTone - Math.round(randomRange(1, 3)),
    91,
    99,
  );

  const groupedBackground: ModeColor = {
    light: formatHctHex(lightSurfaceHue, lightSurfaceChroma, lightGroupedTone),
    dark: formatHctHex(darkSurfaceHue, darkSurfaceChroma, darkGroupedTone),
  };
  const secondaryGroupedBackground: ModeColor = {
    light: formatHctHex(
      lightSurfaceHue,
      lightSurfaceChroma * (mood.id === 'vintagePaper' ? 0.72 : 0.55),
      lightCardTone,
    ),
    dark: formatHctHex(darkSurfaceHue, darkSurfaceChroma, darkCardTone),
  };
  const tertiaryGroupedBackground: ModeColor = {
    light: formatHctHex(lightSurfaceHue, lightSurfaceChroma, lightTertiaryTone),
    dark: formatHctHex(darkSurfaceHue, darkSurfaceChroma, darkTertiaryTone),
  };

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
      hex: formatHctHex(hue, chroma, fallbackTone),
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

  const maxWhiteSafeTone = Math.floor(safeDarker(100, 4.6, 48));
  // 深色 accent 同时用于白字按钮背景和深色 TabBar 激活图标，因此下限锁定在 38 兼顾两边可读。
  const darkAccentTone = clamp(
    Math.round(randomRange(mood.darkAccentTone[0], mood.darkAccentTone[1])),
    38,
    Math.min(50, maxWhiteSafeTone),
  );
  const lightAccentTone = clamp(
    Math.round(randomRange(mood.lightAccentTone[0], mood.lightAccentTone[1])),
    24,
    Math.min(48, maxWhiteSafeTone),
  );
  const darkAccentChroma = randomRange(mood.accentChroma[0], mood.accentChroma[1]);
  const lightAccentChroma = randomRange(mood.accentChroma[0], mood.accentChroma[1]);

  // `accent` 的前景文字恒为白色，因此浅/深两种模式都必须对 #FFFFFF 达到 4.6:1。
  const accent: ModeColor = {
    light: formatHctHexWithContrast(
      lightScheme.primaryPalette.hue,
      lightAccentChroma,
      lightAccentTone,
      '#FFFFFF',
      4.6,
    ),
    dark: formatHctHexWithContrast(
      darkScheme.primaryPalette.hue,
      darkAccentChroma,
      darkAccentTone,
      '#FFFFFF',
      4.6,
    ),
  };

  const minDarkCategoryTone = Math.max(
    safeLighter(darkCardTone, 4.6, 66),
    safeLighter(darkBg.tone, 4.6, 66),
  );
  const maxLightCategoryTone = Math.min(
    safeDarker(lightCardTone, 4.6, 52),
    safeDarker(lightBg.tone, 4.6, 52),
  );

  const nextColors: ThemeState['colors'] = {
    ...theme.colors,
    groupedBackground,
    secondaryGroupedBackground,
    tertiaryGroupedBackground,
    background: {
      light: lightBg.hex,
      dark: darkBg.hex,
    },
    accent,
  };

  const baseStyleChroma = randomRange(mood.categoryChroma[0], mood.categoryChroma[1]);
  const lightCardBackground = secondaryGroupedBackground.light ?? '#FFFFFF';
  const darkCardBackground = secondaryGroupedBackground.dark ?? '#000000';
  const duotonePartnerShift = randomRange(145, 205);
  const warmAnchorArgb = Hct.from(54, 62, 58).toInt();

  for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
    const key = CATEGORY_KEYS[slot];
    if (locks[key]) continue;

    const band = SEMANTIC_BANDS[key];
    let targetHue: number;
    let catChroma: number;
    let darkBaseTone: number;
    let lightBaseTone: number;

    // `red` 承担失败/报错语义，所有风格（含邻近色/极简单色/双色撞色）统一锁定在红色语义走廊内。
    const useRelaxedStrategy = key !== 'red';

    if (useRelaxedStrategy && mood.categoryStrategy === 'analogous') {
      targetHue = normalizeHue(
        seedHue + ANALOGOUS_HUE_SLOTS[slot] + randomRange(-8, 8),
      );
      catChroma = clamp(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-6, 6),
        22,
        88,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot];
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.7;
    } else if (useRelaxedStrategy && mood.categoryStrategy === 'monochrome') {
      targetHue = normalizeHue(
        seedHue + MONO_ROLL_HUE_SLOTS[slot] + randomRange(-5, 5),
      );
      catChroma = clamp(
        baseStyleChroma * MONO_ROLL_CHROMA_MULT[slot] + randomRange(-3, 3),
        8,
        46,
      );
      darkBaseTone =
        (mood.darkCategoryTone[0] + mood.darkCategoryTone[1]) / 2 +
        MONO_ROLL_TONE_SLOTS[slot];
      lightBaseTone =
        (mood.lightCategoryTone[0] + mood.lightCategoryTone[1]) / 2 -
        MONO_ROLL_TONE_SLOTS[slot] * 0.7;
    } else if (useRelaxedStrategy && mood.categoryStrategy === 'duotone') {
      const anchorHue =
        DUOTONE_COMPLEMENT_MASK[slot] === 1
          ? normalizeHue(seedHue + duotonePartnerShift)
          : seedHue;
      targetHue = normalizeHue(
        anchorHue + DUOTONE_HUE_OFFSETS[slot] + randomRange(-6, 6),
      );
      catChroma = clamp(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-8, 8),
        34,
        92,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        DUOTONE_TONE_SLOTS[slot];
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        DUOTONE_TONE_SLOTS[slot] * 0.7;
    } else {
      const jitter = (Math.random() - 0.5) * (band.max - band.min) * 0.85;
      const baseHue = clamp(band.center + jitter, band.min, band.max);
      const blendTarget =
        mood.categoryStrategy === 'semanticWarm' ? warmAnchorArgb : sourceArgb;
      const harmonized = Hct.fromInt(
        Blend.harmonize(
          Hct.from(baseHue, Math.max(baseStyleChroma, 36), 62).toInt(),
          blendTarget,
        ),
      );
      const hueDiff =
        ((harmonized.hue - baseHue + 540) % 360) - 180;
      const effectiveHarmonizeWeight =
        key === 'red' ? Math.min(mood.harmonizeWeight, 0.75) : mood.harmonizeWeight;
      const rawBlendedHue = baseHue + hueDiff * effectiveHarmonizeWeight;
      const guard = key === 'red' ? 3 : 5;
      targetHue = normalizeHue(
        clamp(rawBlendedHue, band.min - guard, band.max + guard),
      );
      // 极简低彩风格下给报错红保留最低彩度，避免发灰发褐丧失警示语义。
      const minChroma =
        key === 'red' && mood.categoryStrategy === 'monochrome' ? 38 : 20;
      catChroma =
        key === 'yellow'
          ? clamp(baseStyleChroma * band.chromaScale, 32, 62)
          : clamp(baseStyleChroma * band.chromaScale, minChroma, 92);
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        band.toneOffset * 0.6;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) +
        band.toneOffset * 0.4;
    }

    const darkTone = clamp(
      Math.max(minDarkCategoryTone, darkBaseTone),
      Math.max(60, minDarkCategoryTone),
      key === 'indigo' && mood.categoryStrategy === 'semantic' ? 78 : 88,
    );
    const lightTone = clamp(
      Math.min(maxLightCategoryTone, lightBaseTone),
      24,
      Math.min(54, maxLightCategoryTone),
    );

    // 同步键：浅/深两态使用 activeMode 下生成的新色值（见 color-logic.md §8.1）。
    if (syncs?.[key] && activeMode) {
      const syncedTone = activeMode === 'dark' ? darkTone : lightTone;
      const syncedBackground =
        activeMode === 'dark' ? darkCardBackground : lightCardBackground;
      const synced = formatHctHexWithContrast(
        targetHue,
        catChroma,
        syncedTone,
        syncedBackground,
        4.5,
      );
      nextColors[key] = { light: synced, dark: synced };
      continue;
    }

    nextColors[key] = {
      light: formatHctHexWithContrast(
        targetHue,
        catChroma,
        lightTone,
        lightCardBackground,
        4.5,
      ),
      dark: formatHctHexWithContrast(
        targetHue,
        catChroma,
        darkTone,
        darkCardBackground,
        4.5,
      ),
    };
  }

  return {
    name: theme.name,
    colors: nextColors,
  };
}
