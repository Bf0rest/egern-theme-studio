import type { CategoryKey } from '../model';
import type {
  AdoptableSemanticKey,
  PaletteIntensity,
  SemanticStyle,
} from './types';

export interface IntensityProfile {
  baseChroma: number;
  accentChroma: number;
  minCatChroma: number;
  maxCatChroma: number;
  darkSurfaceChroma: readonly [number, number];
  lightSurfaceChroma: readonly [number, number];
  vividDarkSurfaceChroma: readonly [number, number];
  vividLightSurfaceChroma: readonly [number, number];
}

export const INTENSITY_PROFILES: Record<PaletteIntensity, IntensityProfile> = {
  soft: {
    baseChroma: 38,
    accentChroma: 44,
    minCatChroma: 18,
    maxCatChroma: 62,
    darkSurfaceChroma: [5, 10],
    lightSurfaceChroma: [4, 9],
    vividDarkSurfaceChroma: [32, 46],
    vividLightSurfaceChroma: [24, 38],
  },
  balanced: {
    baseChroma: 58,
    accentChroma: 64,
    minCatChroma: 24,
    maxCatChroma: 88,
    darkSurfaceChroma: [8, 16],
    lightSurfaceChroma: [7, 14],
    vividDarkSurfaceChroma: [44, 62],
    vividLightSurfaceChroma: [34, 52],
  },
  vivid: {
    baseChroma: 74,
    accentChroma: 80,
    minCatChroma: 32,
    maxCatChroma: 92,
    darkSurfaceChroma: [12, 22],
    lightSurfaceChroma: [10, 18],
    vividDarkSurfaceChroma: [54, 74],
    vividLightSurfaceChroma: [42, 62],
  },
};

export interface SemanticStyleConfig {
  chroma: number;
  lightTone: number;
  darkTone: number;
  jitterTone: number;
  jitterChroma: number;
  hueJitterFactor: number;
  accentHarmonizeWeight: number;
}

export const SEMANTIC_STYLE_CONFIG: Record<
  Exclude<SemanticStyle, 'colorblind'>,
  SemanticStyleConfig
> = {
  balanced: {
    chroma: 58,
    lightTone: 40,
    darkTone: 60,
    jitterTone: 2.2,
    jitterChroma: 9,
    hueJitterFactor: 1,
    accentHarmonizeWeight: 0.55,
  },
  soft: {
    chroma: 38,
    lightTone: 41,
    darkTone: 60.5,
    jitterTone: 1.8,
    jitterChroma: 6,
    hueJitterFactor: 0.85,
    accentHarmonizeWeight: 0.65,
  },
  vivid: {
    chroma: 78,
    lightTone: 39,
    darkTone: 59.5,
    jitterTone: 2.4,
    jitterChroma: 12,
    hueJitterFactor: 1.05,
    accentHarmonizeWeight: 0.35,
  },
};

export interface SemanticBand {
  center: number;
  min: number;
  max: number;
  toneOffset: number;
  chromaScale: number;
}

/**
 * Non-overlapping CAM16 / HCT semantic hue corridors for the 9 Egern category keys.
 * `red` is tightly anchored inside crimson/vermilion (17°–30°) so error states never drift orange/brown.
 */
export const SEMANTIC_BANDS: Record<CategoryKey, SemanticBand> = {
  red: { center: 24, min: 17, max: 30, toneOffset: 0, chromaScale: 1.08 },
  orange: { center: 55, min: 45, max: 65, toneOffset: 1.5, chromaScale: 1.05 },
  yellow: { center: 92, min: 83, max: 101, toneOffset: 10, chromaScale: 1.02 },
  green: { center: 146, min: 134, max: 158, toneOffset: 1, chromaScale: 0.98 },
  teal: { center: 183, min: 173, max: 193, toneOffset: 0.5, chromaScale: 0.94 },
  cyan: { center: 214, min: 204, max: 224, toneOffset: 1, chromaScale: 0.96 },
  blue: { center: 254, min: 244, max: 264, toneOffset: 0, chromaScale: 1.04 },
  indigo: { center: 281, min: 272, max: 290, toneOffset: -1, chromaScale: 1.04 },
  purple: { center: 314, min: 302, max: 326, toneOffset: 0.5, chromaScale: 1.0 },
};

export interface NativeAdoptBand {
  center: number;
  min: number;
  max: number;
  minChroma: number;
}

export const NATIVE_ADOPT_BANDS: Record<AdoptableSemanticKey, NativeAdoptBand> = {
  red: { center: 24, min: 6, max: 38, minChroma: 26 },
  green: { center: 146, min: 122, max: 168, minChroma: 24 },
};

/**
 * Okabe & Ito (2008) colorblind-safe palette mapped onto Egern's 9 category keys.
 * Hues stay fixed on confusion-line-safe angles (never shifted by Blend.harmonize),
 * with explicit luminance separation between Tritanopia/Protanopia neighbor pairs
 * (`green`/`teal`/`cyan` and `blue`/`purple`).
 */
export const OKABE_ITO_SPECS: Record<
  CategoryKey,
  { hue: number; chroma: number; darkTone: number; lightTone: number }
> = {
  red: { hue: 29, chroma: 78, darkTone: 59, lightTone: 38 }, // Crimson-vermilion
  orange: { hue: 66, chroma: 76, darkTone: 61, lightTone: 42 }, // Okabe-Ito Orange
  yellow: { hue: 102, chroma: 64, darkTone: 84, lightTone: 40 }, // Okabe-Ito Yellow (not on ToolsPage)
  green: { hue: 162, chroma: 66, darkTone: 59, lightTone: 41 }, // Okabe-Ito Bluish Green
  teal: { hue: 192, chroma: 52, darkTone: 74, lightTone: 24 }, // Strong luminance separation from green/cyan
  cyan: { hue: 226, chroma: 64, darkTone: 61, lightTone: 43 }, // Okabe-Ito Sky Blue
  blue: { hue: 252, chroma: 74, darkTone: 57, lightTone: 29 }, // Okabe-Ito Deep Blue (darker than cyan/purple)
  indigo: { hue: 282, chroma: 64, darkTone: 61, lightTone: 22 }, // Deep indigo
  purple: { hue: 344, chroma: 64, darkTone: 68, lightTone: 43 }, // Okabe-Ito Reddish Purple (lighter than blue)
};

// ToolsPage 8 个彩色图标底色承载固定白色图标（yellow 不在 ToolsPage 上）
export const TOOLS_WHITE_ICON_KEYS: ReadonlySet<CategoryKey> = new Set([
  'blue',
  'green',
  'orange',
  'purple',
  'red',
  'cyan',
  'indigo',
  'teal',
]);

// Analytics 策略条与 DNS 饼图的真实相邻顺序（用于相邻最小 ΔE 去重护栏）
export const POLICY_BAR_ORDER: readonly CategoryKey[] = [
  'blue',
  'green',
  'orange',
  'purple',
  'red',
  'cyan',
  'indigo',
  'teal',
  'yellow',
];
export const DNS_PIE_PAIRS: ReadonlyArray<readonly [CategoryKey, CategoryKey]> = [
  ['blue', 'green'],
  ['green', 'orange'],
  ['orange', 'blue'],
];

export const SLOT_CHROMA_SCALES = [1, 0.92, 0.86, 1.04, 0.9, 1.08, 0.96, 0.88, 1.02] as const;

// 9 槽位对比度阶梯（在目标对比度基础上正向递增，保证相邻色块清晰区分且永不低于目标档位）
export const MULTI_HUE_CONTRAST_STEPS = [0, 0.55, 0.2, 0.85, 0.35, 0.7, 0.1, 0.95, 0.45] as const;
export const MONO_CONTRAST_STEPS = [0, 1.4, 0.45, 2.2, 0.9, 2.8, 0.2, 1.8, 1.15] as const;

// 经典色轮几何（Itten / Matsuda）：三色均衡（120°）与分裂互补（±150°）
export const TRIADIC_LEG_ORDER = [0, 1, 2, 0, 1, 2, 0, 1, 2] as const;
export const TRIADIC_SPREADS = [0, 0, 0, -12, -12, -12, 12, 12, 12] as const;
export const SPLIT_COMP_LEG_ORDER = [0, 1, 2, 0, 2, 1, 0, 1, 2] as const;
export const SPLIT_COMP_SPREADS = [0, -8, 8, -14, -10, 14, 14, 10, -6] as const;
export const ANALOGOUS_TONE_SLOTS = [0, 3, -2, 4, -1, 2, -2, 3, 1] as const;
export const INDUSTRIAL_TONE_SLOTS = [0, 8, -4, 5, -6, 10, -2, 4, 7] as const;
export const INDUSTRIAL_CHROMA_MULT = [1.1, 0.55, 0.9, 0.45, 0.8, 0.35, 1.0, 0.6, 0.75] as const;

export const TETRADIC_LEG_ORDER = [0, 2, 1, 3, 0, 2, 1, 3, 2] as const;
export const TETRADIC_ANGLES = [0, 60, 180, 240] as const;
export const TETRADIC_SPREADS = [0, -7, 7, -9, 9, 5, -5, 10, -4] as const;
export const COMPLEMENTARY_LEG_ORDER = [0, 1, 0, 1, 0, 1, 0, 1, 1] as const;
export const COMPLEMENTARY_SPREADS = [0, 0, -14, 14, 14, -14, -7, 7, 22] as const;
export const CHROMATIC_MONO_HUE_SLOTS = [-14, 14, -7, 7, -18, 18, -3, 3, 11] as const;
export const CHROMATIC_MONO_CHROMA_MULT = [1.15, 0.72, 0.96, 0.58, 0.88, 0.48, 1.06, 0.64, 0.82] as const;
export const BLUEPRINT_OFFSET_SLOTS = [0, -24, 20, -12, 10, -30, 28, -6, 16] as const;
export const WARM_COOL_MASK = [0, 1, 0, 0, 0, 1, 0, 1, 0] as const;
export const WARM_COOL_OFFSETS = [0, -10, 18, -16, 10, 14, 28, -20, -26] as const;
export const DUO_ACCENT_MASK = [0, 1, 0, 1, 0, 1, 0, 1, 0] as const;
export const DUO_ACCENT_SPREADS = [0, 0, -15, 13, 15, -13, -7, 7, 20] as const;
export const FOCAL_POP_SLOTS = new Set<number>([0, 1, 4]);
export const FOCAL_ANCHOR_OFFSETS = [0, 0, -16, 12, 0, -8, 18, -22, 6] as const;
export const FOCAL_POP_OFFSETS: Record<number, number> = { 0: 0, 1: 28, 4: -24 };
export const ANALOGOUS_ARC_POSITIONS = [0.0, 0.74, 0.34, 0.98, 0.16, 0.56, 0.86, 0.45, 0.24] as const;
export const MULTI_CLUSTER_OFFSETS = [0, 148, 72, 232, 24, 174, 96, 212, 48] as const;
