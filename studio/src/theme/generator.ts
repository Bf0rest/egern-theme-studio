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
  const seedHue = Math.random() * 360;
  const seedChroma = 40 + Math.random() * 34;
  const sourceHct = Hct.from(seedHue, seedChroma, 55);
  const sourceArgb = sourceHct.toInt();

  const variant =
    ROLL_SCHEMES[Math.floor(Math.random() * ROLL_SCHEMES.length)] ?? 'tonalSpot';
  const darkScheme = buildMaterialScheme(variant, sourceHct, true, 0);
  const lightScheme = buildMaterialScheme(variant, sourceHct, false, 0);

  const darkSurfaceHue = darkScheme.neutralVariantPalette.hue;
  const lightSurfaceHue = lightScheme.neutralVariantPalette.hue;
  const darkSurfaceChroma = clamp(darkScheme.neutralVariantPalette.chroma * 0.75, 4, 12);
  const lightSurfaceChroma = clamp(lightScheme.neutralVariantPalette.chroma * 0.65, 3, 10);

  const darkGroupedTone = Math.round(4 + Math.random() * 4);
  const darkCardTone = Math.round(12 + Math.random() * 4);
  const darkTertiaryTone = Math.round(19 + Math.random() * 4);
  const darkCustomBgTone = Math.round(5 + Math.random() * 4);

  const lightGroupedTone = Math.round(94 + Math.random() * 2);
  const lightCardTone = Math.round(99 + Math.random());
  const lightTertiaryTone = Math.round(91 + Math.random() * 2);
  const lightCustomBgTone = Math.round(97 + Math.random() * 2);

  const groupedBackground: ModeColor = {
    light: formatHctHex(lightSurfaceHue, lightSurfaceChroma, lightGroupedTone),
    dark: formatHctHex(darkSurfaceHue, darkSurfaceChroma, darkGroupedTone),
  };
  const secondaryGroupedBackground: ModeColor = {
    light: formatHctHex(lightSurfaceHue, lightSurfaceChroma * 0.6, lightCardTone),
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
  const darkAccentTone = clamp(Math.round(44 + Math.random() * 6), 42, Math.min(50, maxWhiteSafeTone));
  const lightAccentTone = clamp(Math.round(38 + Math.random() * 8), 36, Math.min(47, maxWhiteSafeTone));
  const darkAccentChroma = clamp(darkScheme.primaryPalette.chroma, 44, 76);
  const lightAccentChroma = clamp(lightScheme.primaryPalette.chroma, 44, 76);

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

  const styleChroma = 48 + Math.random() * 20;
  const lightCardBackground = secondaryGroupedBackground.light ?? '#FFFFFF';
  const darkCardBackground = secondaryGroupedBackground.dark ?? '#000000';
  for (const key of CATEGORY_KEYS) {
    if (locks[key]) continue;

    const band = SEMANTIC_BANDS[key];
    const jitter = (Math.random() - 0.5) * (band.max - band.min) * 0.7;
    const baseHue = clamp(band.center + jitter, band.min, band.max);
    const harmonized = Hct.fromInt(
      Blend.harmonize(Hct.from(baseHue, styleChroma, 62).toInt(), sourceArgb),
    );
    const safeHue = clamp(harmonized.hue, band.min - 3, band.max + 3);
    // yellow 色带在低 tone 时最容易因 sRGB 色域截断而发灰，收敛到 48-56 的稳定区间。
    const catChroma =
      key === 'yellow'
        ? clamp(styleChroma * band.chromaScale, 48, 56)
        : clamp(styleChroma * band.chromaScale, 36, 76);

    const darkTone = clamp(
      Math.max(64, minDarkCategoryTone) + band.toneOffset * 0.6 + (Math.random() - 0.5) * 6,
      Math.max(64, minDarkCategoryTone),
      key === 'indigo' ? 74 : 84,
    );
    const lightTone = clamp(
      Math.min(52, maxLightCategoryTone) + band.toneOffset * 0.5 + (Math.random() - 0.5) * 6,
      key === 'indigo' ? 40 : 34,
      Math.min(54, maxLightCategoryTone),
    );

    // 同步键：浅/深两态使用 activeMode 下生成的新色值（见 color-logic.md §8.1）。
    if (syncs?.[key] && activeMode) {
      const syncedTone = activeMode === 'dark' ? darkTone : lightTone;
      const syncedBackground =
        activeMode === 'dark' ? darkCardBackground : lightCardBackground;
      const synced = formatHctHexWithContrast(
        safeHue,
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
        safeHue,
        catChroma,
        lightTone,
        lightCardBackground,
        4.5,
      ),
      dark: formatHctHex(safeHue, catChroma, darkTone),
    };
  }

  return {
    name: theme.name,
    colors: nextColors,
  };
}
