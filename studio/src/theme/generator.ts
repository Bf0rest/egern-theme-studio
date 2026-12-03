import { clampChroma, formatHex, oklch, parse } from 'culori';
import type { Oklch } from 'culori';
import type {
  CategoryKey,
  Mode,
  ModeColor,
  NonStructureKey,
  ThemeLocks,
  ThemeState,
} from './model';
import { CATEGORY_KEYS, normalizeHex } from './model';

export type GeneratorStyle = 'balanced' | 'soft' | 'vivid' | 'unified';
export type GeneratorHarmony =
  | 'full'
  | 'complementary'
  | 'split'
  | 'triadic'
  | 'analogous'
  | 'monochrome';
export type GeneratorAnchor = 'seed' | NonStructureKey;
export type GeneratorScope = 'both' | 'current';

export interface GenerateInput {
  theme: ThemeState;
  mode: Mode;
  anchor: GeneratorAnchor;
  seed: string;
  style: GeneratorStyle;
  harmony: GeneratorHarmony;
  lightnessShift: number;
  chromaShift: number;
  scope: GeneratorScope;
  locks: ThemeLocks;
  variation: number;
}

export type GeneratedPalette = Partial<
  Record<CategoryKey, Partial<ModeColor>>
>;

interface StyleConfig {
  chroma: number;
  lightL: number;
  darkL: number;
  hueSpread: number;
  jitterL: number;
  jitterC: number;
}

const STYLE_CONFIG: Record<GeneratorStyle, StyleConfig> = {
  balanced: {
    chroma: 0.165,
    lightL: 0.585,
    darkL: 0.735,
    hueSpread: 1,
    jitterL: 0.025,
    jitterC: 0.03,
  },
  soft: {
    chroma: 0.105,
    lightL: 0.665,
    darkL: 0.79,
    hueSpread: 0.94,
    jitterL: 0.02,
    jitterC: 0.022,
  },
  vivid: {
    chroma: 0.235,
    lightL: 0.56,
    darkL: 0.72,
    hueSpread: 1.05,
    jitterL: 0.03,
    jitterC: 0.045,
  },
  unified: {
    chroma: 0.132,
    lightL: 0.6,
    darkL: 0.745,
    hueSpread: 0.58,
    jitterL: 0.012,
    jitterC: 0.016,
  },
};

const BASE_HUES: Record<CategoryKey, number> = {
  blue: 264,
  green: 151,
  orange: 58,
  purple: 306,
  red: 20,
  cyan: 206,
  indigo: 272,
  teal: 178,
  yellow: 84,
};

const BASE_L_OFFSETS: Record<CategoryKey, number> = {
  blue: 0.008,
  green: 0.026,
  orange: 0.034,
  purple: 0.018,
  red: 0.006,
  cyan: 0.03,
  indigo: -0.006,
  teal: 0.014,
  yellow: 0.044,
};

const COMP_RING_HUES = [0, -18, 18, -32, 180, 160, 200, 146, 214] as const;
const COMP_RING_L = [-0.01, 0.04, -0.04, 0.07, 0.02, -0.03, 0.06, 0.04, -0.05] as const;

const SPLIT_RING_HUES = [0, -14, 14, 136, 150, 164, 196, 210, 224] as const;
const TRIAD_RING_HUES = [0, -14, 14, 106, 120, 134, 226, 240, 254] as const;
const TRIAD_RING_L = [0, -0.045, 0.05, -0.04, 0.015, 0.055, -0.04, 0.01, 0.055] as const;

const ANALOGOUS_RING_HUES = [0, -13, 13, -26, 26, -39, 39, -52, 52] as const;

const MONO_RING_HUES = [0, -4, 4, -2, 3, 5, -5, -3, 2] as const;
const MONO_RING_L = [0, -0.11, 0.1, 0.06, -0.06, 0.14, -0.15, -0.02, 0.16] as const;
const MONO_RING_C = [1.0, 1.2, 0.85, 0.65, 1.08, 0.58, 1.24, 0.78, 0.92] as const;

const INDIGO_BASE_HUE = 272;

function pseudoRandom(seed: string, index: number): number {
  let hash = 2166136261;
  const input = `${seed}:${index}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

function toOklch(hex: string): Oklch | null {
  const parsed = parse(hex);
  if (!parsed) return null;
  return oklch(parsed);
}

function normalizeHue(value: number): number {
  const next = value % 360;
  return next < 0 ? next + 360 : next;
}

function slotFor(key: CategoryKey, anchorCategory: CategoryKey): number {
  const anchorIdx = CATEGORY_KEYS.indexOf(anchorCategory);
  const keyIdx = CATEGORY_KEYS.indexOf(key);
  return (keyIdx - anchorIdx + CATEGORY_KEYS.length) % CATEGORY_KEYS.length;
}

function computeHue(
  key: CategoryKey,
  slot: number,
  anchorHue: number,
  anchorCategory: CategoryKey | null,
  style: GeneratorStyle,
  harmony: GeneratorHarmony,
): number {
  const spread =
    style === 'unified' && harmony === 'full' ? STYLE_CONFIG[style].hueSpread : 1;
  switch (harmony) {
    case 'complementary':
      return anchorHue + COMP_RING_HUES[slot];
    case 'split':
      return anchorHue + SPLIT_RING_HUES[slot];
    case 'triadic':
      return anchorHue + TRIAD_RING_HUES[slot];
    case 'analogous':
      return (
        anchorHue +
        ANALOGOUS_RING_HUES[slot] * (style === 'unified' ? 0.7 : 1)
      );
    case 'monochrome':
      return anchorHue + MONO_RING_HUES[slot];
    case 'full':
    default: {
      const anchorBaseHue = anchorCategory
        ? BASE_HUES[anchorCategory]
        : INDIGO_BASE_HUE;
      return anchorHue + (BASE_HUES[key] - anchorBaseHue) * spread;
    }
  }
}

function computeHarmonyLOffset(
  key: CategoryKey,
  slot: number,
  harmony: GeneratorHarmony,
): number {
  switch (harmony) {
    case 'complementary':
      return COMP_RING_L[slot];
    case 'split':
    case 'triadic':
      return TRIAD_RING_L[slot];
    case 'monochrome':
      return MONO_RING_L[slot];
    case 'analogous':
      return COMP_RING_L[slot] * 0.85;
    case 'full':
    default:
      return BASE_L_OFFSETS[key];
  }
}

function colorFor(
  key: CategoryKey,
  mode: Mode,
  anchorHue: number,
  anchorCategory: CategoryKey | null,
  style: GeneratorStyle,
  harmony: GeneratorHarmony,
  lightnessShift: number,
  chromaShift: number,
  variation: number,
): string {
  const slot = slotFor(key, anchorCategory ?? 'indigo');
  const config = STYLE_CONFIG[style];
  const freeHue = computeHue(key, slot, anchorHue, anchorCategory, style, harmony);
  const noise = pseudoRandom(`${key}:${mode}:${anchorHue}:${harmony}`, variation);
  const secondNoise = pseudoRandom(`${mode}:${key}:hue:${harmony}`, variation + 19);
  const jitterSpan =
    harmony === 'monochrome'
      ? 2.5
      : style === 'unified'
        ? 2
        : 6;
  const hue = normalizeHue(freeHue + (secondNoise - 0.5) * jitterSpan);

  const baseL = mode === 'dark' ? config.darkL : config.lightL;
  const harmonyL = computeHarmonyLOffset(key, slot, harmony);
  const modeShift = style === 'unified' ? 0 : mode === 'dark' ? 0.01 : -0.005;
  const lightness = Math.min(
    0.94,
    Math.max(
      0.22,
      baseL +
        harmonyL +
        lightnessShift / 100 +
        (noise - 0.5) * config.jitterL * 2 +
        modeShift,
    ),
  );

  const chromaMult =
    (harmony === 'monochrome' ? MONO_RING_C[slot] : 1) * (1 + chromaShift / 100);
  const rawChroma =
    config.chroma * chromaMult +
    (pseudoRandom(`${key}:${mode}:c:${harmony}`, variation + 7) - 0.5) *
      config.jitterC *
      2;
  const chroma = Math.max(0.015, rawChroma);

  const candidate: Oklch = {
    mode: 'oklch',
    l: lightness,
    c: chroma,
    h: hue,
  };
  const safe = clampChroma(candidate, 'oklch');
  return (formatHex(safe) ?? '#808080').toUpperCase();
}

export function generatePalette(input: GenerateInput): GeneratedPalette {
  const {
    theme,
    mode,
    anchor,
    seed,
    style,
    harmony,
    lightnessShift,
    chromaShift,
    scope,
    locks,
    variation,
  } = input;

  const anchorSource =
    anchor === 'seed'
      ? normalizeHex(seed) ??
        theme.colors.accent[mode] ??
        theme.colors.indigo[mode] ??
        '#5956EB'
      : theme.colors[anchor][mode] ??
        theme.colors.accent[mode] ??
        '#5956EB';

  const anchorColor = toOklch(anchorSource);
  const anchorHue = anchorColor?.h ?? INDIGO_BASE_HUE;
  const anchorCategory: CategoryKey | null =
    anchor !== 'seed' && anchor !== 'accent' ? anchor : null;
  const targetModes: Mode[] =
    scope === 'both' ? ['light', 'dark'] : [mode];
  const output: GeneratedPalette = {};

  for (const key of CATEGORY_KEYS) {
    if (locks[key]) continue;
    if (anchorCategory && key === anchorCategory) continue;

    const entry: Partial<ModeColor> = {};
    for (const targetMode of targetModes) {
      const generated = colorFor(
        key,
        targetMode,
        anchorHue,
        anchorCategory,
        style,
        harmony,
        lightnessShift,
        chromaShift,
        variation,
      );
      if (targetMode === 'light') {
        entry.light = generated;
      } else {
        entry.dark = generated;
      }
    }
    output[key] = entry;
  }

  return output;
}
