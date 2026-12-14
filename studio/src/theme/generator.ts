import {
  argbFromHex,
  Blend,
  Contrast,
  DislikeAnalyzer,
  Hct,
  hexFromArgb,
  TemperatureCache,
} from '@material/material-color-utilities';
import { PALETTE_POLICY } from './policy';
import type {
  BackgroundModes,
  CategoryKey,
  Mode,
  ModeColor,
  ThemeLocks,
  ThemeState,
  ThemeSyncs,
  TokenKey,
} from './model';
import {
  ALL_KEYS,
  CATEGORY_KEYS,
  createPresetTheme,
  DEFAULT_BACKGROUND,
  normalizeHex,
} from './model';
import { contrastRatio } from '../lib/color';

export type RollScope = 'both' | 'dark' | 'light';
export type SeedSource = 'custom' | 'background';
export type SurfaceStyle =
  | 'keep'
  | 'standard'
  | 'highContrast'
  | 'softMist'
  | 'deepTinted'
  | 'vividGlass';
export type PaletteStrategy =
  | 'semantic'
  | 'analogous'
  | 'chromaticMono'
  | 'triadic'
  | 'splitComplementary'
  | 'warmCool'
  | 'duoAccent'
  | 'focalPop'
  | 'multiCluster'
  | 'poline'
  | 'industrial'
  | 'colorblind';
export type PaletteIntensity = 'soft' | 'balanced' | 'vivid';
export type SemanticStyle = PaletteIntensity | 'colorblind';
export type CustomSemanticLockKey = 'red' | 'green';

/** 单槽位的 HCT 锚点（roll 出来的实际色，用于面板"首帧延续"） */
export interface SlotAnchor {
  h: number;
  c: number;
  t: number;
}

export interface SlotAnchors {
  /** 这些锚点属于哪个配方；只有策略/浓淡/种子都没变时才拿来复现 */
  paletteStrategy: PaletteStrategy;
  intensity: PaletteIntensity;
  /** 生成这些锚点时的主色种子；种子变化时作废锚点 */
  seedHex?: string;
  /** 生成这些锚点时的表面指纹；表面被手改过就必须作废锚点 */
  surfacesHash: string;
  dark: Partial<Record<CategoryKey, SlotAnchor>>;
  light: Partial<Record<CategoryKey, SlotAnchor>>;
}

export interface ThemeRecipeSnapshot {
  seedSource: SeedSource;
  seedHex: string;
  surfaceStyle: SurfaceStyle;
  paletteStrategy: PaletteStrategy;
  intensity: PaletteIntensity;
  lockRedSemantic: boolean;
  lockGreenSemantic: boolean;
  /** roll 的实际色锚点：面板在"策略与浓淡都未改"时用它复现首帧，而不是重新按法则推导 */
  slotAnchors?: SlotAnchors;
}

export interface GenerateInput {
  theme: ThemeState;
  mode: Mode;
  seedSource: SeedSource;
  seedHex: string;
  surfaceStyle: SurfaceStyle;
  paletteStrategy: PaletteStrategy;
  intensity: PaletteIntensity;
  syncAccent: boolean;
  preserveSurfaces?: boolean;
  semanticLockKeys?: ReadonlyArray<CustomSemanticLockKey>;
  lightnessShift: number;
  chromaShift: number;
  locks: ThemeLocks;
  variation: number;
  /** 仅重推结构层（及显式联动的 accent）时传 true，保持 9 个分类色不动 */
  preserveCategories?: boolean;
  /** 传入后：策略、浓淡、明度/彩度微调都没变且 variation=0 时，按 roll 的实际色复现首帧 */
  slotAnchors?: SlotAnchors;
}

export type GeneratedPalette = Partial<Record<TokenKey, Partial<ModeColor>>>;

/** 面板只在「分类色动作」里允许写的内容：9 个分类色 + 显式联动的 accent */
export type CategoryPalette = Partial<Record<CategoryKey, Partial<ModeColor>>> & {
  accent?: Partial<ModeColor>;
};

/**
 * 把生成结果裁回分类色 + accent。
 * 结构层（背景/卡片/轨道）只有「结构层」控件能改——其余动作即便内部重推了表面，
 * 也不允许把表面写回主题，否则又会出现「换个法则连背景一起变」。
 */
export function stripStructure(updates: GeneratedPalette): CategoryPalette {
  const out: CategoryPalette = {};
  for (const key of CATEGORY_KEYS) {
    if (updates[key]) out[key] = updates[key];
  }
  if (updates.accent) out.accent = updates.accent;
  return out;
}

export type LightSurfaceArchetype =
  | 'nativeWhite'
  | 'crispPrint'
  | 'tintedCanvas'
  | 'editorialPaper'
  | 'recessedTinted'
  | 'frostedGlass';

export type LightCompositionStyle =
  | 'inkPaper'
  | 'daylightJewel'
  | 'gouacheEditorial'
  | 'risoDuoInk';

export interface RollThemeResult {
  theme: ThemeState;
  recipe: ThemeRecipeSnapshot;
  moodId: string;
  lightSurfaceArchetype?: LightSurfaceArchetype;
  lightComposition?: LightCompositionStyle;
}

interface IntensityProfile {
  baseChroma: number;
  accentChroma: number;
  minCatChroma: number;
  maxCatChroma: number;
  darkSurfaceChroma: readonly [number, number];
  lightSurfaceChroma: readonly [number, number];
  vividDarkSurfaceChroma: readonly [number, number];
  vividLightSurfaceChroma: readonly [number, number];
}

const INTENSITY_PROFILES: Record<PaletteIntensity, IntensityProfile> = {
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

interface SemanticStyleConfig {
  chroma: number;
  lightTone: number;
  darkTone: number;
  jitterTone: number;
  jitterChroma: number;
  hueJitterFactor: number;
  accentHarmonizeWeight: number;
}

const SEMANTIC_STYLE_CONFIG: Record<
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

interface SemanticBand {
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
const SEMANTIC_BANDS: Record<CategoryKey, SemanticBand> = {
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

type AdoptableSemanticKey = 'red' | 'green';

interface NativeAdoptBand {
  center: number;
  min: number;
  max: number;
  minChroma: number;
}

const NATIVE_ADOPT_BANDS: Record<AdoptableSemanticKey, NativeAdoptBand> = {
  red: { center: 24, min: 6, max: 38, minChroma: 26 },
  green: { center: 146, min: 122, max: 168, minChroma: 24 },
};

/**
 * Okabe & Ito (2008) colorblind-safe palette mapped onto Egern's 9 category keys.
 * Hues stay fixed on confusion-line-safe angles (never shifted by Blend.harmonize),
 * with explicit luminance separation between Tritanopia/Protanopia neighbor pairs
 * (`green`/`teal`/`cyan` and `blue`/`purple`).
 */
const OKABE_ITO_SPECS: Record<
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
const TOOLS_WHITE_ICON_KEYS: ReadonlySet<CategoryKey> = new Set([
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
const POLICY_BAR_ORDER: readonly CategoryKey[] = [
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
const DNS_PIE_PAIRS: ReadonlyArray<readonly [CategoryKey, CategoryKey]> = [
  ['blue', 'green'],
  ['green', 'orange'],
  ['orange', 'blue'],
];

const SLOT_CHROMA_SCALES = [1, 0.92, 0.86, 1.04, 0.9, 1.08, 0.96, 0.88, 1.02] as const;

// 9 槽位对比度阶梯（在目标对比度基础上正向递增，保证相邻色块清晰区分且永不低于目标档位）
const MULTI_HUE_CONTRAST_STEPS = [0, 0.55, 0.2, 0.85, 0.35, 0.7, 0.1, 0.95, 0.45] as const;
const MONO_CONTRAST_STEPS = [0, 1.4, 0.45, 2.2, 0.9, 2.8, 0.2, 1.8, 1.15] as const;

// 经典色轮几何（Itten / Matsuda）：三色均衡（120°）与分裂互补（±150°）
const TRIADIC_LEG_ORDER = [0, 1, 2, 0, 1, 2, 0, 1, 2] as const;
const TRIADIC_SPREADS = [0, 0, 0, -12, -12, -12, 12, 12, 12] as const;
const SPLIT_COMP_LEG_ORDER = [0, 1, 2, 0, 2, 1, 0, 1, 2] as const;
const SPLIT_COMP_SPREADS = [0, -8, 8, -14, -10, 14, 14, 10, -6] as const;
const ANALOGOUS_TONE_SLOTS = [0, 3, -2, 4, -1, 2, -2, 3, 1] as const;
const INDUSTRIAL_TONE_SLOTS = [0, 8, -4, 5, -6, 10, -2, 4, 7] as const;
const INDUSTRIAL_CHROMA_MULT = [1.1, 0.55, 0.9, 0.45, 0.8, 0.35, 1.0, 0.6, 0.75] as const;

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

function hexToRgbTuple(hex: string): [number, number, number] {
  const normalized = normalizeHex(hex) ?? '#000000';
  const n = Number.parseInt(normalized.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbTupleToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

/** 精确 sRGB alpha 混合（与 phone.ts / 浏览器 CSS 混合一致）。 */
function compositeHex(fgHex: string, alpha: number, bgHex: string): string {
  const [fr, fg, fb] = hexToRgbTuple(fgHex);
  const [br, bg, bb] = hexToRgbTuple(bgHex);
  return rgbTupleToHex(
    fr * alpha + br * (1 - alpha),
    fg * alpha + bg * (1 - alpha),
    fb * alpha + bb * (1 - alpha),
  );
}

/** 轻量 CIE76 ΔE，用于防止相邻策略条/饼图切片塌缩成近似色或同色。 */
function hexToLab(hex: string): [number, number, number] {
  const [r8, g8, b8] = hexToRgbTuple(hex);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = lin(r8);
  const g = lin(g8);
  const b = lin(b8);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function labDeltaE76(a: string, b: string): number {
  const [l1, a1, b1] = hexToLab(a);
  const [l2, a2, b2] = hexToLab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** 连接页胶囊真实文字对比度（`--key` 印在同色 20%/12% alpha 叠 `rootBg` 的 `--key-tag-bg` 上）。 */
function tagContrastRatio(fgHex: string, rootBgHex: string, mode: Mode): number {
  const tagBg = compositeHex(fgHex, mode === 'dark' ? 0.2 : 0.12, rootBgHex);
  return contrastRatio(fgHex, tagBg);
}

/** Analytics Hostname 进度条真实对比度（91% alpha 色条叠在 `tertiary` 轨道上）。 */
function chartOnTertiaryRatio(fgHex: string, tertiaryHex: string): number {
  const bar = compositeHex(fgHex, 0.91, tertiaryHex);
  return contrastRatio(bar, tertiaryHex);
}

/** 估算默认液态玻璃标签栏在当前页底色上的保守复合底色（用于 accent 对比度求解）。 */
function compositeDefaultTabBar(pageHex: string, mode: Mode): string {
  const baseHex = mode === 'dark' ? '#242428' : '#FAFAFE';
  const alpha = mode === 'dark' ? 0.74 : 0.82;
  const first = compositeHex(baseHex, alpha, pageHex);
  return compositeHex(baseHex, alpha, first);
}

/** Policies 选中节点药丸（indigo 35% 深 / 26% 浅叠卡片）上一级黑白字的真实对比度。 */
function indigoPillTextRatio(indigoHex: string, cardHex: string, mode: Mode): number {
  const pillBg = compositeHex(indigoHex, mode === 'dark' ? 0.35 : 0.26, cardHex);
  return contrastRatio(mode === 'dark' ? '#FFFFFF' : '#000000', pillBg);
}

/** iOS 固定二级灰字相对底色的真实对比度。 */
function secondaryLabelRatio(bgHex: string, mode: Mode): number {
  const labelRgb = mode === 'dark' ? '#EBEBF5' : '#3C3C43';
  const blended = compositeHex(labelRgb, 0.6, bgHex);
  return contrastRatio(blended, bgHex);
}

function ensureDarkSecondarySafe(hex: string, hue: number, chroma: number, tone: number): string {
  let t = tone;
  let out = hex;
  const minRatio = PALETTE_POLICY.surface.secondaryLabelMin.dark;
  while (secondaryLabelRatio(out, 'dark') < minRatio && t > 2) {
    t -= 1;
    out = formatSurfaceHctHex(hue, chroma, t);
  }
  return out;
}

function ensureLightSecondarySafe(hex: string, hue: number, chroma: number, tone: number): string {
  let t = tone;
  let out = hex;
  const minRatio = PALETTE_POLICY.surface.secondaryLabelMin.lightCard;
  while (secondaryLabelRatio(out, 'light') < minRatio && t < 96) {
    t += 1;
    out = formatSurfaceHctHex(hue, chroma, t);
  }
  return out;
}

function ensureLightPageSecondarySafe(hex: string, hue: number, chroma: number, tone: number): string {
  let t = tone;
  let out = hex;
  const minRatio = PALETTE_POLICY.surface.secondaryLabelMin.lightPage;
  while (secondaryLabelRatio(out, 'light') < minRatio && t < 94) {
    t += 1;
    out = formatSurfaceHctHex(hue, chroma, t);
  }
  return out;
}

interface SurfaceContext {
  cardHex: string;
  rootBgHex: string;
  tertiaryHex: string;
}

function resolveSurfaceContext(theme: ThemeState, mode: Mode): SurfaceContext {
  const defaultCard = mode === 'dark' ? '#1C1C1E' : '#FFFFFF';
  const defaultRoot = mode === 'dark' ? '#000000' : '#FFFFFF';
  const defaultTertiary = mode === 'dark' ? '#2C2C2E' : '#E5E5EA';

  const cardHex =
    normalizeHex(theme.colors.secondaryGroupedBackground[mode] ?? '') ??
    normalizeHex(theme.colors.groupedBackground[mode] ?? '') ??
    defaultCard;
  const rootBgHex =
    normalizeHex(theme.colors.background[mode] ?? '') ?? cardHex ?? defaultRoot;
  const tertiaryHex =
    normalizeHex(theme.colors.tertiaryGroupedBackground[mode] ?? '') ??
    defaultTertiary;
  return { cardHex, rootBgHex, tertiaryHex };
}

/** 参与可读性求解的 4 个表面；任一被手改，旧锚点就不再适用 */
export function surfaceFingerprint(colors: ThemeState['colors']): string {
  const keys = [
    'groupedBackground',
    'background',
    'secondaryGroupedBackground',
    'tertiaryGroupedBackground',
  ] as const;
  const joined = keys
    .map(
      (key) =>
        `${key}=${normalizeHex(colors[key].light ?? '') ?? '-'}/${normalizeHex(colors[key].dark ?? '') ?? '-'}`,
    )
    .join(';');
  let hash = 5381;
  for (let i = 0; i < joined.length; i += 1) {
    hash = ((hash * 33) ^ joined.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function safeDarker(tone: number, ratio: number, fallback: number): number {
  const result = Contrast.darker(tone, ratio);
  return result >= 0 ? result : fallback;
}

/** 盘的彩度中位（不含 red 本身） */
function paletteMedianChroma(
  hexes: Record<string, string>,
  exclude: string,
): number {
  const values = Object.entries(hexes)
    .filter(([key]) => key !== exclude)
    .map(([, hex]) => Hct.fromInt(safeArgb(hex)).chroma)
    .sort((a, b) => a - b);
  if (values.length === 0) return 0;
  return values[Math.floor(values.length / 2)];
}

/**
 * 红色是语义锚：彩度贴住全盘中位（不抢），色相收在 [-10, 12] 的朱红区（不偏橙）。
 * 只动 hue/chroma，tone 不变，所以对比度结论不受影响。
 */
function harmonizeRedAnchor(hexes: Record<CategoryKey, string>): void {
  const hex = hexes.red;
  if (!hex) return;
  const red = Hct.fromInt(safeArgb(hex));
  const median = paletteMedianChroma(hexes, 'red');
  const hueNorm = (((red.hue + 180) % 360) + 360) % 360 - 180;
  const nextHue = clamp(hueNorm, -10, 12);
  const nextChroma =
    median > 0
      ? clamp(red.chroma, median * 0.85, Math.max(median * 1.05, 22))
      : red.chroma;
  if (Math.abs(nextHue - hueNorm) < 0.5 && Math.abs(nextChroma - red.chroma) < 0.5) {
    return;
  }
  hexes.red = formatHctHex(normalizeHue(nextHue), nextChroma, red.tone);
}

function formatHctHex(hue: number, chroma: number, tone: number): string {
  const safe = DislikeAnalyzer.fixIfDisliked(
    Hct.from(normalizeHue(hue), Math.max(0, chroma), clamp(tone, 0, 100)),
  );
  return hexFromArgb(safe.toInt()).toUpperCase();
}

/**
 * 表面底色专用（grouped / card / tertiary / customBg）：
 * 禁止经由 DislikeAnalyzer 把暗色表面（tone 0–30、hue 90–111、chroma > 16）强行弹回 tone 70，
 * 保证深色模式卡片底色始终维持高白字对比度（≥ 12:1）。
 */
function formatSurfaceHctHex(hue: number, chroma: number, tone: number): string {
  const safeTone = clamp(tone, 0, 100);
  if (safeTone >= 99.4) return '#FFFFFF';
  const safeChroma = safeTone >= 98.5 && chroma <= 3 ? 0 : Math.max(0, chroma);
  const hct = Hct.from(normalizeHue(hue), safeChroma, safeTone);
  return hexFromArgb(hct.toInt()).toUpperCase();
}

/**
 * 浅色卡片抗泛黄守卫：
 * 1) 暖黄/黄绿段（HCT 32°–148°）在高明度低彩度下极易呈现“老化发黄屏幕”观感，
 *    收敛卡片彩度以保纯净白/冷净底感，暖意仅留在页面外底（groupedBackground）。
 * 2) 绕开 HctSolver 在 tone >= 98.5 + hue ~120° 附近的 #FCFFDD 数值溢出伪影。
 */
function formatLightCardHctHex(
  hue: number,
  chroma: number,
  tone: number,
  maxChroma = 2.4,
): string {
  const safeHue = normalizeHue(hue);
  const safeTone = clamp(tone, 0, 100);
  if (safeTone >= 99) return '#FFFFFF';
  let safeChroma = Math.max(0, chroma);
  // 卡片底是"纸"：浅色下不着色，只靠明度往白/纸的方向走。
  // 全色相压到几乎无彩，暖黄/橄榄段再往零压——任何可辨识的色相在卡片上都会被读成"屏幕老化"。
  const [warmLo, warmHi] = PALETTE_POLICY.lightCard.warmHueRange;
  if (safeHue >= warmLo && safeHue <= warmHi) {
    safeChroma = Math.min(safeChroma * 0.04, PALETTE_POLICY.lightCard.maxChromaWarm);
  } else {
    safeChroma = Math.min(safeChroma * 0.08, PALETTE_POLICY.lightCard.maxChromaCool);
  }
  safeChroma = Math.min(safeChroma, maxChroma);
  const hex = formatSurfaceHctHex(safeHue, safeChroma, safeTone);
  // 亮度已经到"纸/白"这一档，任何超过 4/255 的通道差都会被读成泛色 → 直接中和。
  // 用 RGB 通道差而不是 HCT chroma：tone ≥ 96 时 HCT chroma 数值不稳，会把 C*≈1.8 读成 0.4。
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return Math.max(r, g, b) - Math.min(r, g, b) > PALETTE_POLICY.lightCard.maxRgbSpread
    ? formatSurfaceHctHex(safeHue, 0, safeTone)
    : hex;
}

/**
 * 黑字界面质感浅卡：允许 tone 85–94.5 / C 4–16 的有意识纸感与冷灰卡（彻底告别单一纯白卡）；
 * 若落入 tone >= 95 且在暖黄/橄榄段，强制回归抗泛黄老化守卫，确保不会出现屏幕老化感。
 */
function formatLightTintedCardHctHex(hue: number, chroma: number, tone: number): string {
  const safeHue = normalizeHue(hue);
  const safeTone = clamp(tone, 85, 95.5);
  const safeChroma = clamp(chroma, 0, PALETTE_POLICY.surface.lightEditorialCard.chroma[1]);
  const [warmLo, warmHi] = PALETTE_POLICY.lightCard.warmHueRange;
  if (
    safeTone >= PALETTE_POLICY.surface.lightEditorialCard.antiYellowToneFloor &&
    safeHue >= warmLo &&
    safeHue <= warmHi
  ) {
    return formatLightCardHctHex(safeHue, safeChroma, safeTone);
  }
  let workingChroma = safeChroma;
  let out = ensureLightSecondarySafe(
    formatSurfaceHctHex(safeHue, workingChroma, safeTone),
    safeHue,
    workingChroma,
    safeTone,
  );
  for (let i = 0; i < 6; i += 1) {
    const [, a, b] = hexToLab(out);
    if (Math.hypot(a, b) <= 16.5 || workingChroma <= 1) break;
    workingChroma *= 0.84;
    out = ensureLightSecondarySafe(
      formatSurfaceHctHex(safeHue, workingChroma, safeTone),
      safeHue,
      workingChroma,
      safeTone,
    );
  }
  return out;
}

function buildMidpointLightTertiaryHex(
  hue: number,
  chroma: number,
  pageTone: number,
  cardTone: number,
  fraction = 0.48,
): string {
  const safeHue = normalizeHue(hue);
  const safeChroma = clamp(chroma, 0, 15);
  const lo = pageTone + 0.8;
  const hi = cardTone - 0.8;
  let target = clamp(pageTone + (cardTone - pageTone) * fraction, lo, hi);
  let out = formatSurfaceHctHex(safeHue, safeChroma, target);
  let t = Hct.fromInt(safeArgb(out)).tone;
  for (let i = 0; i < 6 && (t <= pageTone + 0.4 || t >= cardTone - 0.4); i += 1) {
    target = t <= pageTone + 0.4 ? Math.min(hi, target + 0.6) : Math.max(lo, target - 0.6);
    out = formatSurfaceHctHex(safeHue, safeChroma, target);
    t = Hct.fromInt(safeArgb(out)).tone;
  }
  return out;
}

/**
 * 浅色白玻璃卡片反解：暖黄/黄绿底页下进一步提高白玻璃混入比例，避免卡片发黄发浊。
 */
function solveLightGlassCardHex(lightPageHex: string, targetTone: number): string {
  const pageHue = Hct.fromInt(safeArgb(lightPageHex)).hue;
  const solved =
    pageHue >= 35 && pageHue <= 136
      ? solveGlassHex(lightPageHex, '#FFFFFF', clamp(targetTone + 3.5, 98.4, 99.6))
      : solveGlassHex(lightPageHex, '#FFFFFF', targetTone);
  // 玻璃档允许保留一点染色，但同样设上限：卡片底再艳也不该抢过页面底
  const hct = Hct.fromInt(safeArgb(solved));
  const cleanTone = Math.max(hct.tone, 97.5);
  const sr = Number.parseInt(solved.slice(1, 3), 16);
  const sg = Number.parseInt(solved.slice(3, 5), 16);
  const sb = Number.parseInt(solved.slice(5, 7), 16);
  // 玻璃档允许保留一点染色，但同样以 RGB 通道差为准（>6 才中和）
  return Math.max(sr, sg, sb) - Math.min(sr, sg, sb) > PALETTE_POLICY.lightCard.glassMaxRgbSpread
    ? formatSurfaceHctHex(hct.hue, 0, cleanTone)
    : formatSurfaceHctHex(hct.hue, hct.chroma, cleanTone);
}

/**
 * 最终 HEX 级 `red` 色相复核：确保 sRGB 量化后实际 HCT hue 依然稳守 [15.5°, 34.5°]，
 * 不出现偏橙褐（>35°）或越过下界（<15°）。
 */
function clampFinalRedHue(hex: string): string {
  const hct = Hct.fromInt(safeArgb(hex));
  if (hct.hue >= 15.5 && hct.hue <= 34.5) return hex;
  const clampedHue = clamp(hct.hue > 180 ? 17 : hct.hue, 17, 30);
  return formatHctHex(clampedHue, Math.max(hct.chroma, 42), hct.tone);
}

/** 黄绿色带在低 tone 时容易因 sRGB 色域截断而出现亮度逃逸，需同步收敛 chroma。 */
const YELLOW_GREEN_HUE_MIN = 60;
const YELLOW_GREEN_HUE_MAX = 165;

function isYellowGreenHue(hue: number): boolean {
  const safeHue = normalizeHue(hue);
  return safeHue >= YELLOW_GREEN_HUE_MIN && safeHue <= YELLOW_GREEN_HUE_MAX;
}

/**
 * 精确判定相对指定背景应往深推还是往亮推。
 * 使用 WCAG 真实黑白对比上限（等效于精确平衡中点 L = 0.1791），
 * 并在常规深/浅模式下优先尊重当前外观方向。
 */
function shouldPushDarker(backgroundHex: string, preferredMode?: Mode): boolean {
  const blackCeiling = contrastRatio('#000000', backgroundHex);
  const whiteCeiling = contrastRatio('#FFFFFF', backgroundHex);

  if (preferredMode === 'dark' && whiteCeiling >= 4.5) return false;
  if (preferredMode === 'light' && blackCeiling >= 4.5) return true;
  return blackCeiling >= whiteCeiling;
}

/**
 * 计算在当前背景上既可读又不榨干彩度的可达目标对比度。
 * 常规纯黑/深灰/纯白/浅灰底色上限高达 14–21:1，完全无损通过；
 * 若用户将卡片调成正中灰（上限约 4–5.3:1），自动留出彩度余量防止颜色被逼成死黑/纯白。
 */
function resolveReachableContrast(
  backgroundHex: string,
  requestedRatio: number,
  pushDarker: boolean,
): number {
  const ceiling = pushDarker
    ? contrastRatio('#000000', backgroundHex)
    : contrastRatio('#FFFFFF', backgroundHex);
  if (ceiling >= requestedRatio + 1.2) return requestedRatio;
  return Math.min(requestedRatio, Math.max(2.6, ceiling * 0.86));
}

// ---------------------------------------------------------------------------
// 材质口径（2026-12 实测校准，见 studio/scripts/color-audit）
// Tools 图标 = 56pt 方块 + ~30pt 白色实心图标；tag = 13pt semibold 小字，底为同色 12%/20% 叠底。
// 按 APCA 换算成 WCAG 比值的等价近似：白图标（Lc45）≈2.2:1，浅色 tag（Lc60）≈3.5:1，深色 tag（Lc35）≈3.4:1。
// 审计脚本以 APCA 为最终口径；要改口径只需动这一组常量。
// ---------------------------------------------------------------------------
const ICON_MIN_RATIO = PALETTE_POLICY.contrast.iconDark;
const TAG_MIN_RATIO_LIGHT = PALETTE_POLICY.contrast.tag.light;
const TAG_MIN_RATIO_DARK = PALETTE_POLICY.contrast.tag.dark;
const CARD_MIN_RATIO_DARK = PALETTE_POLICY.contrast.card.dark;
const CARD_MIN_RATIO_LIGHT = PALETTE_POLICY.contrast.card.light;

const tagMinRatio = (mode: Mode): number =>
  mode === 'dark' ? TAG_MIN_RATIO_DARK : TAG_MIN_RATIO_LIGHT;
const cardMinRatio = (mode: Mode): number =>
  mode === 'dark' ? CARD_MIN_RATIO_DARK : CARD_MIN_RATIO_LIGHT;
const barOnTertiaryMin = (mode: Mode): number =>
  PALETTE_POLICY.contrast.barOnTertiary[mode];

/** 历史明度骨架区间（mood 给的 targetTone 都落在其中），用于线性映射到新窗口。 */
const LEGACY_TONE_SPAN: Record<Mode, { lo: number; hi: number }> =
  PALETTE_POLICY.tone.legacySpan;

/** 新窗口的最大高度：过宽的阶梯会让类别色看起来像"深浅色卡"而不是同层级的分类色。 */
const TONE_WINDOW_MAX_SPAN: Record<Mode, number> = PALETTE_POLICY.tone.windowMaxSpan;

const toneWindowCache = new Map<string, { lo: number; hi: number } | null>();

const TONE_SAMPLE_TABLE: ReadonlyArray<{ tone: number; hex: string }> = (() => {
  const rows: Array<{ tone: number; hex: string }> = [];
  for (let t = 8; t <= 92; t += 0.5) {
    rows.push({ tone: t, hex: formatHctHex(254, 60, t) });
  }
  return rows;
})();

/**
 * 求解当前底面上的可行 tone 窗口。对比度只作下限，窗口两端由材质门槛决定；
 * 对比度只取决于亮度，所以用中性色采样一次即可复用（按表面+模式缓存）。
 */
function resolveToneWindow(
  surfaces: SurfaceContext,
  mode: Mode,
  needsWhiteIcon: boolean,
): { lo: number; hi: number } | null {
  const cacheKey = `${mode}|${surfaces.cardHex}|${surfaces.tertiaryHex}|${surfaces.rootBgHex}|${needsWhiteIcon}`;
  const hit = toneWindowCache.get(cacheKey);
  if (hit !== undefined) return hit;

  const pass: number[] = [];
  const barMin = barOnTertiaryMin(mode);
  for (let i = 0; i < TONE_SAMPLE_TABLE.length; i += 1) {
    const { tone: t, hex } = TONE_SAMPLE_TABLE[i];
    if (contrastRatio(hex, surfaces.cardHex) < cardMinRatio(mode)) continue;
    if (chartOnTertiaryRatio(hex, surfaces.tertiaryHex) < barMin) continue;
    if (tagContrastRatio(hex, surfaces.rootBgHex, mode) < tagMinRatio(mode)) continue;
    if (needsWhiteIcon && contrastRatio('#FFFFFF', hex) < ICON_MIN_RATIO) continue;
    pass.push(t);
  }

  let result: { lo: number; hi: number } | null = null;
  if (pass.length) {
    const lo0 = pass[0];
    const hiRaw = pass[pass.length - 1];
    const hi0 = mode === 'dark' ? hiRaw : Math.min(hiRaw, PALETTE_POLICY.tone.lightMaxTone);
    const maxSpan = TONE_WINDOW_MAX_SPAN[mode];
    // 深色以底面下限为锚（向下贴地板），浅色以清透天花板为锚（收窄跨度至 14 防同盘碎裂）。
    const lo = mode === 'dark' ? lo0 : Math.max(lo0, hi0 - maxSpan);
    const hi = mode === 'dark' ? Math.min(hiRaw, lo0 + maxSpan) : Math.max(lo, hi0);
    result = { lo, hi };
  }
  if (toneWindowCache.size > 512) toneWindowCache.clear();
  toneWindowCache.set(cacheKey, result);
  return result;
}

/**
 * 每轮在可行窗口里挑一个子窗口：让不同轮次的整体轻重不同（盘间差异），同时保留盘内阶梯。
 * 位置随机、宽度固定，宽度越小盘内阶梯越平但盘间差异越大。
 */
function pickToneSubWindow(
  surfaces: SurfaceContext,
  mode: Mode,
  needsWhiteIcon: boolean,
  anchorFraction?: number,
): { lo: number; hi: number } | null {
  const win = resolveToneWindow(surfaces, mode, needsWhiteIcon);
  if (!win) return null;
  const span = win.hi - win.lo;
  const width = Math.min(span, PALETTE_POLICY.tone.subWindowWidth[mode]);
  const maxOffset = Math.max(0, span - width);
  const frac =
    anchorFraction === undefined
      ? Math.random()
      : clamp(anchorFraction + (Math.random() - 0.5) * 0.25, 0, 1);
  const lo = win.lo + maxOffset * frac;
  return { lo, hi: lo + width };
}

/** 把旧骨架区间里的 tone 线性映射进新窗口，保留各色之间的相对层次。 */
function remapTone(
  tone: number,
  mode: Mode,
  win: { lo: number; hi: number } | null,
): number {
  if (!win) return tone;
  const legacy = LEGACY_TONE_SPAN[mode];
  const ratio = clamp((tone - legacy.lo) / (legacy.hi - legacy.lo), 0, 1);
  return win.lo + (win.hi - win.lo) * ratio;
}

/** 把历史"对比度档位"换算成窗口内的 tone 档位（0 = 窗口底，1 = 窗口顶）。 */
function ladderTone(
  step: number,
  stepMax: number,
  surfaces: SurfaceContext,
  mode: Mode,
  needsWhiteIcon: boolean,
): number {
  const win = resolveToneWindow(surfaces, mode, needsWhiteIcon);
  const legacy = LEGACY_TONE_SPAN[mode];
  const base = win ? win.lo : legacy.lo;
  const ceil = win ? win.hi : legacy.hi;
  return base + (ceil - base) * clamp(step / stepMax, 0, 1);
}

/** 面板「换一批」确定性子窗口：variation ≠ 0 时在可行窗口内漂移子区间，拉开不同批次整体明暗节奏。 */
function ladderToneForVariation(
  step: number,
  stepMax: number,
  surfaces: SurfaceContext,
  mode: Mode,
  needsWhiteIcon: boolean,
  paletteStrategy: PaletteStrategy,
  variation: number,
): number {
  if (variation === 0) {
    return ladderTone(step, stepMax, surfaces, mode, needsWhiteIcon);
  }
  const win = resolveToneWindow(surfaces, mode, needsWhiteIcon);
  if (!win) {
    return ladderTone(step, stepMax, surfaces, mode, needsWhiteIcon);
  }
  const span = win.hi - win.lo;
  const width = Math.min(
    span,
    Math.max(PALETTE_POLICY.tone.subWindowWidth[mode] + 2, span * 0.58),
  );
  const maxOffset = Math.max(0, span - width);
  const frac = pseudoRandom(`recipe:subwin:${mode}:${paletteStrategy}`, variation + 73);
  const subLo = win.lo + maxOffset * frac;
  const subHi = subLo + width;
  return subLo + (subHi - subLo) * clamp(step / stepMax, 0, 1);
}

/**
 * 以 HCT 生成候选 hex 后，用真实 WCAG 对比度对最终 hex 复算；
 * 若低于安全阈值，则按精确方向逐级调整 tone（黄绿色带同步收敛 chroma）。
 */
function formatHctHexWithContrast(
  hue: number,
  chroma: number,
  targetTone: number,
  backgroundHex: string,
  minRatio: number,
  preferredMode?: Mode,
  maxToneOverride = 94,
): string {
  const safeHue = normalizeHue(hue);
  const pushDarker = shouldPushDarker(backgroundHex, preferredMode);
  const safeMinRatio = resolveReachableContrast(backgroundHex, minRatio, pushDarker);
  const toneStep = 1.5;
  const minTone = 10;
  const maxTone = clamp(maxToneOverride, minTone + 4, 94);
  const maxIterations = 80;

  let tone = clamp(targetTone, minTone, maxTone);
  let currentChroma = Math.max(0, chroma);
  let candidate = formatHctHex(safeHue, currentChroma, tone);

  for (let i = 0; i < maxIterations; i += 1) {
    if (contrastRatio(candidate, backgroundHex) >= safeMinRatio) return candidate;
    if (
      pushDarker &&
      isYellowGreenHue(safeHue) &&
      Hct.fromInt(safeArgb(candidate)).tone > tone + 6 &&
      currentChroma > 12
    ) {
      currentChroma = Math.min(currentChroma * 0.72, 15.5);
      candidate = formatHctHex(safeHue, currentChroma, tone);
      continue;
    }
    const nextTone = pushDarker ? tone - toneStep : tone + toneStep;
    if (nextTone < minTone || nextTone > maxTone) {
      if (pushDarker && isYellowGreenHue(safeHue) && currentChroma > 12) {
        tone = minTone;
        currentChroma = Math.min(currentChroma * 0.72, 15.5);
        candidate = formatHctHex(safeHue, currentChroma, tone);
        continue;
      }
      break;
    }
    tone = nextTone;
    if (isYellowGreenHue(safeHue) && pushDarker && currentChroma > 15) {
      currentChroma *= 0.82;
    }
    candidate = formatHctHex(safeHue, currentChroma, tone);
  }

  return candidate;
}

/**
 * Egern 多层级分类色求解器（用于池一 / 池二）：
 * - 浅色模式：同时满足 card ≥ 4.5:1、连接页 tag-bg ≥ 4.5:1、tertiary 进度条 ≥ 3.1:1（且自然满足工具页白图标 ≥ 4.5:1）；
 * - 深色模式：满足 card ≥ 4.5:1、tertiary 进度条 ≥ 3.1:1，并对 ToolsPage 8 个彩色图标尽量守住白图标 ≥ 3.0:1 甜蜜区（tone ≤ 61.5），同时尽量拉高连接页 tag-bg。
 */
function formatCategoryHexForHierarchy(
  key: CategoryKey,
  hue: number,
  chroma: number,
  targetTone: number,
  surfaces: SurfaceContext,
  mode: Mode,
  enforceStrictRed = false,
  toneWindowOverride?: { lo: number; hi: number } | null,
  toneIsWindowSpace = false,
): string {
  const rawHue = normalizeHue(hue);
  const pushDarker = shouldPushDarker(surfaces.cardHex, mode);
  const targetRatio = cardMinRatio(mode);
  const safeCardRatio = resolveReachableContrast(surfaces.cardHex, targetRatio, pushDarker);
  const safeTagRatio = resolveReachableContrast(surfaces.rootBgHex, tagMinRatio(mode), pushDarker);
  const needsWhiteIcon = mode === 'dark' && !pushDarker && TOOLS_WHITE_ICON_KEYS.has(key);
  const toneWindow =
    toneWindowOverride === undefined
      ? resolveToneWindow(surfaces, mode, needsWhiteIcon)
      : toneWindowOverride;
  // 深色工具页白图标色若落入 DislikeAnalyzer 的黄绿弹跳区（89°–112°），会被强行弹到 tone 70 压低白图标对比；
  // 按比例平滑映射至两侧干净区，避免全部撞到同一度数。
  const safeHue = needsWhiteIcon ? deflectHueBand(rawHue, 89, 112, 70, 134) : rawHue;

  const minTone = 10;
  // 深色模式下对工具页 8 个承载白图标的分类色使用材质窗口上限（白图标 Lc45 ≈ 2.2:1）
  const whiteIconSafeMaxTone = needsWhiteIcon ? (toneWindow?.hi ?? 74) : 90;
  const maxTone = pushDarker ? 90 : whiteIconSafeMaxTone;

  const mappedTone = toneIsWindowSpace ? targetTone : remapTone(targetTone, mode, toneWindow);
  let tone = clamp(mappedTone, minTone, maxTone);
  let currentChroma = Math.max(0, chroma);
  let candidate = formatHctHex(safeHue, currentChroma, tone);

  const satisfies = (hex: string): boolean => {
    if (contrastRatio(hex, surfaces.cardHex) < safeCardRatio) return false;
    if (chartOnTertiaryRatio(hex, surfaces.tertiaryHex) < barOnTertiaryMin(mode)) return false;
    if (pushDarker) {
      // 浅色（或暗推）下压深 tone 可无冲突地同时满足连接页 tag-bg ≥ 4.5:1
      if (tagContrastRatio(hex, surfaces.rootBgHex, mode) < safeTagRatio) {
        return false;
      }
    } else if (!needsWhiteIcon) {
      // 非工具页色（如 yellow）无白图标约束，直接满足连接页 tag-bg ≥ 4.5:1
      if (tagContrastRatio(hex, surfaces.rootBgHex, mode) < safeTagRatio) {
        return false;
      }
    }
    return true;
  };

  const step = 1.25;
  for (let i = 0; i < 80; i += 1) {
    if (satisfies(candidate)) break;
    const nextTone = pushDarker ? tone - step : tone + step;
    if (nextTone < minTone || nextTone > maxTone) {
      if (pushDarker && isYellowGreenHue(safeHue) && currentChroma > 14) {
        // 到达 minTone 时若仍受 DislikeAnalyzer 黄绿弹跳影响，继续收敛 chroma 直到脱离弹跳区
        tone = minTone;
        currentChroma *= 0.72;
        candidate = formatHctHex(safeHue, currentChroma, tone);
        continue;
      }
      // 若在白图标上限内仍未满足裸卡片 4.5:1（例如极亮自定义深卡），放宽上限保卡片文字可读
      if (!pushDarker && contrastRatio(candidate, surfaces.cardHex) < safeCardRatio && nextTone <= 92) {
        tone = nextTone;
      } else {
        break;
      }
    } else {
      tone = nextTone;
    }
    if (isYellowGreenHue(safeHue) && pushDarker && currentChroma > 14) {
      currentChroma *= 0.76;
    }
    candidate = formatHctHex(safeHue, currentChroma, tone);
  }

  // 深色模式下若仍未满足工具页白图标材质口径（2.2:1），且向下微调仍能维持 card ≥ 4.5 & tertiary ≥ 3.05，则回落到可行区间
  if (needsWhiteIcon && contrastRatio('#FFFFFF', candidate) < ICON_MIN_RATIO) {
    for (let i = 0; i < 16; i += 1) {
      const lowerTone = tone - 1;
      if (lowerTone < 50) break;
      const trial = formatHctHex(safeHue, currentChroma, lowerTone);
      if (
        contrastRatio(trial, surfaces.cardHex) >= safeCardRatio &&
        chartOnTertiaryRatio(trial, surfaces.tertiaryHex) >= barOnTertiaryMin(mode)
      ) {
        tone = lowerTone;
        candidate = trial;
        if (contrastRatio('#FFFFFF', candidate) >= ICON_MIN_RATIO) break;
      } else {
        break;
      }
    }
  }

  // indigo 独家承载 Policies 选中药丸底（35% 深 / 26% 浅叠卡片），须保证一级黑白字 ≥ 4.5:1
  if (key === 'indigo') {
    const pillMin = PALETTE_POLICY.surface.indigoPillTextMin;
    if (indigoPillTextRatio(candidate, surfaces.cardHex, mode) < pillMin) {
      let curTone = Hct.fromInt(safeArgb(candidate)).tone;
      const curChroma = Hct.fromInt(safeArgb(candidate)).chroma;
      for (let i = 0; i < 16; i += 1) {
        const nextTone = mode === 'dark' ? curTone - 1 : curTone + 1;
        if (nextTone < 20 || nextTone > 88) break;
        const trial = formatHctHex(safeHue, curChroma, nextTone);
        const cardOk = contrastRatio(trial, surfaces.cardHex) >= safeCardRatio;
        const tertOk = chartOnTertiaryRatio(trial, surfaces.tertiaryHex) >= barOnTertiaryMin(mode);
        const tagOk = !pushDarker || tagContrastRatio(trial, surfaces.rootBgHex, mode) >= safeTagRatio;
        if (!cardOk || !tertOk || !tagOk) break;
        curTone = nextTone;
        candidate = trial;
        if (indigoPillTextRatio(candidate, surfaces.cardHex, mode) >= pillMin) break;
      }
    }
  }

  if (enforceStrictRed && key === 'red') {
    const snapped = clampFinalRedHue(candidate);
    if (contrastRatio(snapped, surfaces.cardHex) >= safeCardRatio) {
      return snapped;
    }
  }

  return candidate;
}

/**
 * 深色 `accent` 三栖求解器（白字按钮 / 深色卡片勾选 / 深色 TabBar 激活图标）：
 * 在真实 iOS 甜蜜区（tone 54–60，参考 Apple #0A84FF）内寻找使三处同时清晰的平衡解：
 * - 白字（含 92% 叠 page 按钮）≥ 3.1:1（WCAG 大字/加粗按钮标准）
 * - 深色卡片前景 ≥ 4.5:1、深色双层 TabBar 前景 ≥ 3.8–4.5:1
 */
function solveDarkAccentHex(
  hue: number,
  chroma: number,
  preferredTone: number,
  pageHex: string,
  cardHex: string,
): string {
  const rawHue = normalizeHue(hue);
  // 避开 DislikeAnalyzer 的暗黄绿弹跳区（89°–112°），平滑散射到两侧干净区
  const safeHue = deflectHueBand(rawHue, 89, 112, 70, 134);
  const tabBarHex = compositeDefaultTabBar(pageHex, 'dark');
  let bestHex = formatHctHex(safeHue, chroma, clamp(preferredTone, 54, 60));
  let bestScore = -Infinity;

  for (let tone = 42; tone <= 61; tone += 0.5) {
    const hex = formatHctHex(safeHue, chroma, tone);
    const whiteDirect = contrastRatio('#FFFFFF', hex);
    const whiteOnBtn = contrastRatio('#FFFFFF', compositeHex(hex, 0.92, pageHex));
    const onCard = contrastRatio(hex, cardHex);
    const onTabBar = contrastRatio(hex, tabBarHex);

    const whiteMin = Math.min(whiteDirect, whiteOnBtn);
    const darkBgMin = Math.min(onCard, onTabBar);

    // 优先保证白字按钮 ≥ 3.15 且深卡/TabBar ≥ 3.8（理想双达标 ≥ 4.5）
    const hardPass = whiteMin >= 3.15 && darkBgMin >= 3.8;
    const score =
      (hardPass ? 100 : 0) +
      (whiteMin >= 3.15 ? 25 : 0) +
      Math.min(whiteMin, 3.8) * 8 +
      Math.min(darkBgMin, 4.7) * 10 -
      Math.abs(tone - preferredTone) * 0.25;

    if (score > bestScore) {
      bestScore = score;
      bestHex = hex;
    }
  }

  return bestHex;
}

/**
 * 浅色 `accent` 三栖求解器（对标 iOS 原生 #007AFF / #FF9500 / #34C759 鲜活区间）：
 * 守住 Stop/FAB 白字 ≥ 3.35:1（WCAG 大按钮/图标标准，零 < 3.0:1 失败）、
 * 浅色标签栏前景 ≥ 3.6:1、正常浅色卡片前景 ≥ 3.6:1，并避开暗沉橄榄褐区间（68°–114°）。
 */
function solveLightAccentHex(
  hue: number,
  chroma: number,
  preferredTone: number,
  pageHex: string,
  cardHex: string,
): string {
  const lightTabBarHex = compositeDefaultTabBar(pageHex, 'light');
  const safeHue = deflectHueBand(hue, 55, 118, 34, 142);
  let candidate = formatHctHexWithContrast(
    safeHue,
    chroma,
    clamp(preferredTone, 36, 54),
    '#FFFFFF',
    3.4,
    'light',
  );
  const cardIsLight = contrastRatio('#000000', cardHex) >= 6;
  const needsDarkerForBtn =
    contrastRatio('#FFFFFF', compositeHex(candidate, 0.92, pageHex)) < 3.35;
  const needsDarkerForTab = contrastRatio(candidate, lightTabBarHex) < 3.2;
  const needsDarkerForCard = cardIsLight && contrastRatio(candidate, cardHex) < 3.0;

  if (needsDarkerForBtn || needsDarkerForTab || needsDarkerForCard) {
    const startHct = Hct.fromInt(safeArgb(candidate));
    for (let t = startHct.tone; t >= 14; t -= 1.5) {
      const trial = formatHctHex(startHct.hue, startHct.chroma, t);
      const okBtn =
        contrastRatio('#FFFFFF', trial) >= 3.4 &&
        contrastRatio('#FFFFFF', compositeHex(trial, 0.92, pageHex)) >= 3.35;
      const okTab = contrastRatio(trial, lightTabBarHex) >= 3.2;
      const okCard = !cardIsLight || contrastRatio(trial, cardHex) >= 3.0;
      candidate = trial;
      if (okBtn && okTab && okCard) break;
    }
  }
  return candidate;
}

/**
 * Adobe Leonardo 式目标对比度求解器（用于池三「自定义」）：
 * 给定色相、彩度、实际表面上下文与目标 WCAG 对比度（4.5 / 6.0 / 7.5），
 * 通过二分搜索直接反推精确 HCT tone，并兼顾 tertiary 进度条（≥ 3.05:1）与浅色 tag-bg 可读性。
 */
function formatHctHexAtTargetContrast(
  key: CategoryKey,
  hue: number,
  chroma: number,
  surfaces: SurfaceContext,
  targetRatio: number,
  preferredMode: Mode,
  toneOffset = 0,
  targetTone?: number,
): string {
  const rawHue = normalizeHue(hue);
  const pushDarker = shouldPushDarker(surfaces.cardHex, preferredMode);
  const needsWhiteIcon =
    preferredMode === 'dark' && !pushDarker && TOOLS_WHITE_ICON_KEYS.has(key);
  const safeHue = needsWhiteIcon ? deflectHueBand(rawHue, 89, 112, 70, 134) : rawHue;
  const requestedCardTarget =
    preferredMode === 'light' && pushDarker ? Math.min(targetRatio, 4.4) : targetRatio;
  const safeTarget = resolveReachableContrast(
    surfaces.cardHex,
    requestedCardTarget,
    pushDarker,
  );
  const cardFloor = resolveReachableContrast(
    surfaces.cardHex,
    cardMinRatio(preferredMode),
    pushDarker,
  );
  const safeTagFloor = resolveReachableContrast(
    surfaces.rootBgHex,
    tagMinRatio(preferredMode),
    pushDarker,
  );
  const bgTone = Hct.fromInt(safeArgb(surfaces.cardHex)).tone;
  const minTone = 10;
  let maxTone = 94;
  if (needsWhiteIcon) {
    // 白图标上限来自材质窗口（Lc45 ≈ 2.2:1），不再依赖 targetRatio 是否越过 5.65 的分支
    const iconWindow = resolveToneWindow(surfaces, preferredMode, true);
    const iconCap = iconWindow?.hi ?? 74;
    const cappedHex = formatHctHex(safeHue, Math.max(0, chroma), iconCap);
    if (contrastRatio(cappedHex, surfaces.cardHex) >= cardFloor) {
      maxTone = iconCap;
    }
  }

  let workingChroma = Math.max(0, chroma);
  let solvedTone = pushDarker
    ? Math.max(minTone, bgTone - 40)
    : clamp(bgTone + 40, minTone, maxTone);

  const tertCeiling = pushDarker
    ? contrastRatio('#000000', surfaces.tertiaryHex)
    : contrastRatio('#FFFFFF', surfaces.tertiaryHex);

  const tertFloor = barOnTertiaryMin(preferredMode);
  const tertCeilingMin = preferredMode === 'light' ? 3.2 : 4.0;
  const meetsTarget = (hex: string): boolean => {
    if (contrastRatio(hex, surfaces.cardHex) < safeTarget) return false;
    if (chartOnTertiaryRatio(hex, surfaces.tertiaryHex) < tertFloor && tertCeiling >= tertCeilingMin) {
      return false;
    }
    if (pushDarker && tagContrastRatio(hex, surfaces.rootBgHex, preferredMode) < safeTagFloor) {
      return false;
    }
    return true;
  };

  for (let pass = 0; pass < 6; pass += 1) {
    let low = pushDarker ? minTone : Math.min(maxTone, bgTone);
    let high = pushDarker ? Math.max(minTone, bgTone) : maxTone;

    const extremeTone = pushDarker ? low : high;
    const extremeHex = formatHctHex(safeHue, workingChroma, extremeTone);

    if (!meetsTarget(extremeHex) && isYellowGreenHue(safeHue) && pushDarker && workingChroma > 14) {
      workingChroma *= 0.72;
      continue;
    }

    for (let iter = 0; iter < 14; iter += 1) {
      const mid = (low + high) / 2;
      const midHex = formatHctHex(safeHue, workingChroma, mid);
      if (pushDarker) {
        if (meetsTarget(midHex)) {
          solvedTone = mid;
          low = mid;
        } else {
          high = mid;
        }
      } else {
        if (meetsTarget(midHex)) {
          solvedTone = mid;
          high = mid;
        } else {
          low = mid;
        }
      }
    }
    break;
  }

  // 目标 tone 优先：区间内取目标值，只有越界才被夹到可行边界。
  const feasibleLow = pushDarker ? minTone : solvedTone;
  const feasibleHigh = pushDarker ? solvedTone : maxTone;
  const adjustedTone =
    targetTone === undefined
      ? clamp(solvedTone + toneOffset, minTone, toneOffset > 0 ? 94 : maxTone)
      : clamp(targetTone + toneOffset, feasibleLow, feasibleHigh);
  let candidate = formatHctHex(safeHue, workingChroma, adjustedTone);

  const fallbackTarget = needsWhiteIcon || toneOffset !== 0 ? cardFloor : safeTarget;
  const meetsFloor = (hex: string): boolean => {
    if (contrastRatio(hex, surfaces.cardHex) < fallbackTarget) return false;
    if (chartOnTertiaryRatio(hex, surfaces.tertiaryHex) < tertFloor && tertCeiling >= tertCeilingMin) {
      return false;
    }
    if (pushDarker && tagContrastRatio(hex, surfaces.rootBgHex, preferredMode) < safeTagFloor) {
      return false;
    }
    return true;
  };

  if (!meetsFloor(candidate)) {
    let repairTone = adjustedTone;
    let repairChroma = workingChroma;
    const repairCap = needsWhiteIcon ? maxTone : 94;
    for (let i = 0; i < 60; i += 1) {
      if (
        pushDarker &&
        isYellowGreenHue(safeHue) &&
        Hct.fromInt(safeArgb(candidate)).tone > repairTone + 6 &&
        repairChroma > 12
      ) {
        repairChroma = Math.min(repairChroma * 0.72, 15.5);
        candidate = formatHctHex(safeHue, repairChroma, repairTone);
        if (meetsFloor(candidate)) break;
      }
      const nextTone = pushDarker ? repairTone - 1.25 : repairTone + 1.25;
      if (nextTone < minTone || nextTone > repairCap) {
        if (pushDarker && isYellowGreenHue(safeHue) && repairChroma > 12) {
          repairTone = minTone;
          repairChroma = Math.min(repairChroma * 0.72, 15.5);
          candidate = formatHctHex(safeHue, repairChroma, repairTone);
          if (meetsFloor(candidate)) break;
          continue;
        }
        if (!pushDarker && contrastRatio(candidate, surfaces.cardHex) < cardFloor && nextTone <= 94) {
          repairTone = nextTone;
        } else {
          break;
        }
      } else {
        repairTone = nextTone;
        if (pushDarker && isYellowGreenHue(safeHue) && repairChroma > 14) {
          repairChroma *= 0.8;
        }
      }
      candidate = formatHctHex(safeHue, repairChroma, repairTone);
      if (meetsFloor(candidate)) break;
    }
  }

  if (contrastRatio(candidate, surfaces.cardHex) < fallbackTarget) {
    candidate = formatHctHexWithContrast(
      safeHue,
      workingChroma,
      adjustedTone,
      surfaces.cardHex,
      fallbackTarget,
      preferredMode,
      needsWhiteIcon ? maxTone : 94,
    );
  }

  if (
    needsWhiteIcon &&
    contrastRatio('#FFFFFF', candidate) < ICON_MIN_RATIO
  ) {
    let iconTone = Hct.fromInt(safeArgb(candidate)).tone;
    for (let i = 0; i < 16; i += 1) {
      const lowerTone = iconTone - 1;
      if (lowerTone < 50) break;
      const trial = formatHctHex(safeHue, workingChroma, lowerTone);
      if (
        contrastRatio(trial, surfaces.cardHex) >= cardFloor &&
        chartOnTertiaryRatio(trial, surfaces.tertiaryHex) >= tertFloor
      ) {
        iconTone = lowerTone;
        candidate = trial;
        if (contrastRatio('#FFFFFF', candidate) >= ICON_MIN_RATIO) break;
      } else {
        break;
      }
    }
  }

  // indigo 独家承载 Policies 选中药丸底（35% 深 / 26% 浅叠卡片），须保证一级黑白字 ≥ 4.5:1
  if (key === 'indigo') {
    const pillMin = PALETTE_POLICY.surface.indigoPillTextMin;
    if (indigoPillTextRatio(candidate, surfaces.cardHex, preferredMode) < pillMin) {
      let curTone = Hct.fromInt(safeArgb(candidate)).tone;
      const curChroma = Hct.fromInt(safeArgb(candidate)).chroma;
      for (let i = 0; i < 16; i += 1) {
        const nextTone = preferredMode === 'dark' ? curTone - 1 : curTone + 1;
        if (nextTone < 20 || nextTone > 88) break;
        const trial = formatHctHex(safeHue, curChroma, nextTone);
        const cardOk = contrastRatio(trial, surfaces.cardHex) >= cardFloor;
        const tertOk = chartOnTertiaryRatio(trial, surfaces.tertiaryHex) >= tertFloor;
        const tagOk = !pushDarker || tagContrastRatio(trial, surfaces.rootBgHex, preferredMode) >= safeTagFloor;
        if (!cardOk || !tertOk || !tagOk) break;
        curTone = nextTone;
        candidate = trial;
        if (indigoPillTextRatio(candidate, surfaces.cardHex, preferredMode) >= pillMin) break;
      }
    }
  }

  return candidate;
}

/**
 * 同轮相邻色块最小 ΔE 去重护栏（覆盖策略条相邻对、DNS 饼图三对及全盘防完全同色）：
 * 当相邻分类色在真实卡片上 91% 混合后 ΔE76 过低时，在保持对比度与语义规则前提下微调色相/明度/彩度拉开差距。
 */
function enforcePaletteDistinctness(
  palette: Record<CategoryKey, string>,
  surfaces: SurfaceContext,
  mode: Mode,
  immutableKeys: ReadonlySet<CategoryKey>,
  options: {
    lockedSemanticKeys: ReadonlySet<CategoryKey>;
    adoptedSemanticKeys?: ReadonlySet<AdoptableSemanticKey>;
    preserveHueFamily: boolean;
    minAdjacentDeltaE: number;
    minPairDeltaE: number;
    targetContrast?: number;
    minChromaFloor?: number;
  },
): void {
  const {
    lockedSemanticKeys,
    adoptedSemanticKeys,
    preserveHueFamily,
    minAdjacentDeltaE,
    minPairDeltaE,
    targetContrast,
    minChromaFloor,
  } = options;

  const isAdjacent = (a: CategoryKey, b: CategoryKey): boolean => {
    const ia = POLICY_BAR_ORDER.indexOf(a);
    const ib = POLICY_BAR_ORDER.indexOf(b);
    if (Math.abs(ia - ib) === 1) return true;
    return DNS_PIE_PAIRS.some(
      ([x, y]) => (x === a && y === b) || (x === b && y === a),
    );
  };

  const chartHex = (hex: string) => compositeHex(hex, 0.91, surfaces.cardHex);

  const minGapToPrevious = (key: CategoryKey, candidateHex: string, seen: readonly CategoryKey[]): {
    minAdj: number;
    minAll: number;
  } => {
    const candChart = chartHex(candidateHex);
    let minAdj = Infinity;
    let minAll = Infinity;
    for (const prev of seen) {
      const d = labDeltaE76(candChart, chartHex(palette[prev]));
      if (d < minAll) minAll = d;
      if (isAdjacent(key, prev) && d < minAdj) minAdj = d;
    }
    return { minAdj, minAll };
  };

  const seen: CategoryKey[] = [];
  for (const key of POLICY_BAR_ORDER) {
    if (immutableKeys.has(key) || seen.length === 0) {
      seen.push(key);
      continue;
    }

    const current = palette[key];
    const initial = minGapToPrevious(key, current, seen);
    if (initial.minAdj >= minAdjacentDeltaE && initial.minAll >= minPairDeltaE) {
      seen.push(key);
      continue;
    }

    const isSemanticLocked = lockedSemanticKeys.has(key);
    const isAdopted =
      !isSemanticLocked &&
      (key === 'red' || key === 'green') &&
      Boolean(adoptedSemanticKeys?.has(key));
    const adoptBand = isAdopted ? NATIVE_ADOPT_BANDS[key] : null;
    const semanticBand = SEMANTIC_BANDS[key];
    const baseHct = Hct.fromInt(safeArgb(current));
    const hueSteps =
      preserveHueFamily || isSemanticLocked || isAdopted
        ? [0, 6, -6, 12, -12]
        : PALETTE_POLICY.distinctness.steps.hueFree;
    const toneSteps =
      mode === 'dark'
        ? PALETTE_POLICY.distinctness.steps.toneDark
        : PALETTE_POLICY.distinctness.steps.toneLight;
    const chromaSteps = preserveHueFamily
      ? PALETTE_POLICY.distinctness.steps.chromaMono
      : PALETTE_POLICY.distinctness.steps.chromaFree;

    // 最小必要修正：候选按"扰动幅度"升序尝试（明度 → 彩度 → 色相），
    // 取第一个达标的组合就停。这样只修真正撞色的那一个，不会把阶梯和彩度包络抹平，
    // 也不会为了拉开 ΔE 把色相甩到 100° 开外。
    const perturbations: Array<{ dh: number; dt: number; dc: number; mag: number }> = [];
    const toneWeight = mode === 'light' ? 2.8 : 4;
    for (const dh of hueSteps) {
      for (const dt of toneSteps) {
        for (const dc of chromaSteps) {
          if (dh === 0 && dt === 0 && dc === 0) continue;
          perturbations.push({
            dh,
            dt,
            dc,
            mag: Math.abs(dh) / 8 + Math.abs(dt) / toneWeight + Math.abs(dc) / 12,
          });
        }
      }
    }
    perturbations.sort((a, b) => a.mag - b.mag);

    let bestHex = current;
    let bestScore = Math.min(initial.minAdj, initial.minAll * 1.25);

    for (const { dh, dt, dc } of perturbations) {          const nextHue = isSemanticLocked
            ? clamp(baseHct.hue + dh, semanticBand.min, semanticBand.max)
            : adoptBand
              ? clamp(baseHct.hue + dh, adoptBand.min, adoptBand.max)
              : normalizeHue(baseHct.hue + dh);
          const minLockedChroma = key === 'red' ? 42 : 32;
          const nextChroma = clamp(
            baseHct.chroma + dc,
            isSemanticLocked
              ? minLockedChroma
              : adoptBand
                ? adoptBand.minChroma
                : preserveHueFamily
                  ? 4
                  : (minChromaFloor ?? 24),
            92,
          );
          const perturbedTone =
            mode === 'light' && baseHct.tone >= 32
              ? Math.max(32, baseHct.tone + dt)
              : baseHct.tone + dt;
          let candidate =
            targetContrast !== undefined
              ? formatHctHexAtTargetContrast(
                  key,
                  nextHue,
                  nextChroma,
                  surfaces,
                  targetContrast,
                  mode,
                  0,
                  perturbedTone,
                )
              : formatCategoryHexForHierarchy(
                  key,
                  nextHue,
                  nextChroma,
                  perturbedTone,
                  surfaces,
                  mode,
                  isSemanticLocked && key === 'red',
                  undefined,
                  true,
                );
          if (isSemanticLocked && key === 'red') {
            candidate = clampFinalRedHue(candidate);
          }

          const gap = minGapToPrevious(key, candidate, seen);
          const score = Math.min(gap.minAdj, gap.minAll * 1.25);
          if (score > bestScore) {
            bestScore = score;
            bestHex = candidate;
          }
          if (gap.minAdj >= minAdjacentDeltaE && gap.minAll >= minPairDeltaE) {
            bestHex = candidate;
            break;
          }
    }

    palette[key] = bestHex;
    seen.push(key);
  }
}

/**
 * Poline 极坐标锚点插值算法（参考 meodai/poline）：
 * 将锚点映射到极坐标圆盘 (x, y, z)，利用正弦/余弦缓动沿曲线采样 9 个色相与彩度节点，
 * 避免直线穿越中心灰区，产出顺滑且有层次的多分类配色。
 */
function sinusoidalEase(t: number): number {
  return (1 - Math.cos(t * Math.PI)) / 2;
}

function samplePolineAnchors(
  seedHue: number,
  baseChroma: number,
  variationSeed: number,
): ReadonlyArray<{ hue: number; chroma: number; toneShift: number }> {
  const dir = variationSeed % 2 === 0 ? 1 : -1;
  const arcSpan = 135 + (variationSeed % 95); // 135°–229° 弧跨
  const midShift = dir * (arcSpan * 0.48);
  const endShift = dir * arcSpan;

  const anchors = [
    { hue: normalizeHue(seedHue), r: clamp(baseChroma / 95, 0.38, 0.92), z: 0.25 },
    { hue: normalizeHue(seedHue + midShift), r: clamp((baseChroma * 0.88) / 95, 0.34, 0.86), z: 0.72 },
    { hue: normalizeHue(seedHue + endShift), r: clamp((baseChroma * 1.04) / 95, 0.4, 0.95), z: 0.48 },
  ].map((a) => {
    const rad = (a.hue * Math.PI) / 180;
    return {
      x: 0.5 + 0.5 * a.r * Math.cos(rad),
      y: 0.5 + 0.5 * a.r * Math.sin(rad),
      z: a.z,
    };
  });

  // 按交错顺序采样，避免相邻分类条紧挨在一起分不清
  const sampleOrder = [0, 5, 2, 7, 1, 6, 3, 8, 4] as const;
  const results: Array<{ hue: number; chroma: number; toneShift: number }> = [];

  for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
    const pos = sampleOrder[slot] / (CATEGORY_KEYS.length - 1);
    const seg = pos < 0.5 ? 0 : 1;
    const localT = seg === 0 ? pos * 2 : (pos - 0.5) * 2;
    const p0 = anchors[seg];
    const p1 = anchors[seg + 1];

    const tx = sinusoidalEase(localT);
    const ty = sinusoidalEase(clamp(localT * 0.85 + 0.075, 0, 1));
    const tz = sinusoidalEase(localT);

    const x = p0.x + (p1.x - p0.x) * tx;
    const y = p0.y + (p1.y - p0.y) * ty;
    const z = p0.z + (p1.z - p0.z) * tz;

    const dx = x - 0.5;
    const dy = y - 0.5;
    const hue = normalizeHue((Math.atan2(dy, dx) * 180) / Math.PI);
    const radius = Math.hypot(dx, dy) * 2;
    const chroma = clamp(radius * 92, Math.max(28, baseChroma * 0.52), 92);
    const toneShift = (z - 0.5) * 10;

    results.push({ hue, chroma, toneShift });
  }

  return results;
}

function generateSemanticColor(
  key: CategoryKey,
  mode: Mode,
  style: SemanticStyle,
  accentArgb: number | null,
  surfaces: SurfaceContext,
  familyTilt: number,
  lightnessShift: number,
  chromaShift: number,
  variation: number,
  zoneShift = 0,
  chromaScale = 1,
  toneSpread = 0,
  toneFraction = 0,
): string {
  const chromaMult = 1 + chromaShift / 100;
  // 正彩度微调在色域边缘会饱和，把富余量转成一点压深（同 tone 下能容纳更多彩度）
  const chromaToneBias = chromaShift > 0 ? -Math.min(3.2, chromaShift * 0.085) : 0;

  // 色盲友好档：基于 Okabe & Ito (2008) 标准防混淆色相，不经 Blend.harmonize 偏移色相，
  // 并针对卡片/连接页/轨道/工具页层级求解。
  if (style === 'colorblind') {
    const spec = OKABE_ITO_SPECS[key];
    const toneNoise =
      variation === 0
        ? 0
        : (pseudoRandom(`cb:t:${key}:${mode}`, variation + 13) - 0.5) * 14;
    const chromaNoise =
      variation === 0
        ? 0
        : (pseudoRandom(`cb:c:${key}:${mode}`, variation + 29) - 0.5) * 10;
    // 色盲档色相必须钉在 Okabe-Ito 的安全角上，只允许 ±4° 的微漂
    const hueNoise =
      variation === 0
        ? 0
        : (pseudoRandom(`cb:h:${key}:${mode}`, variation + 47) - 0.5) * 12;

    const baseTone = mode === 'dark' ? spec.darkTone : spec.lightTone;
    const targetTone = clamp(
      baseTone + lightnessShift + toneNoise + toneSpread + chromaToneBias,
      16,
      90,
    );
    const targetChroma = clamp(
      (spec.chroma + chromaNoise) * chromaMult * chromaScale,
      18,
      92,
    );

    return formatCategoryHexForHierarchy(
      key,
      normalizeHue(spec.hue + hueNoise),
      targetChroma,
      targetTone,
      surfaces,
      mode,
      false,
    );
  }

  const band = SEMANTIC_BANDS[key];
  const config = SEMANTIC_STYLE_CONFIG[style];

  const hueNoise =
    variation === 0
      ? 0
      : pseudoRandom(`sem:h:${key}:${mode}:${style}`, variation) - 0.5;
  const toneNoise =
    variation === 0
      ? 0
      : pseudoRandom(`sem:t:${key}:${mode}:${style}`, variation + 13) - 0.5;
  const chromaNoise =
    variation === 0
      ? 0
      : pseudoRandom(`sem:c:${key}:${mode}:${style}`, variation + 29) - 0.5;

  // red/green 是语义锚，不参与走廊平移
  const anchored = key === 'red' || key === 'green';
  const shift = anchored ? 0 : zoneShift;
  const halfSpan = (band.max - band.min) * 0.42 * config.hueJitterFactor;
  const rawHue = clamp(
    band.center + familyTilt * config.hueJitterFactor + hueNoise * 2 * halfSpan,
    band.min + shift,
    band.max + shift,
  );

  let targetHue = rawHue;
  if (accentArgb !== null) {
    const harmonized = Hct.fromInt(
      Blend.harmonize(Hct.from(rawHue, config.chroma, 60).toInt(), accentArgb),
    );
    const hueDiff = ((harmonized.hue - rawHue + 540) % 360) - 180;
    targetHue = clamp(
      rawHue + hueDiff * config.accentHarmonizeWeight,
      band.min + shift,
      band.max + shift,
    );
  }

  const baseTone = mode === 'dark' ? config.darkTone : config.lightTone;
  const targetTone = clamp(
    baseTone +
      band.toneOffset +
      lightnessShift +
      toneNoise * config.jitterTone * 2 +
      toneSpread +
      chromaToneBias,
    18,
    90,
  );

  const targetChroma = Math.max(
    key === 'red' ? 44 : 10,
    (config.chroma * band.chromaScale + chromaNoise * config.jitterChroma * 2) *
      chromaMult *
      chromaScale,
  );

  // 语义档的明度直接落在窗口内的"分数位置"上：legacy→window 的线性映射会把
  // 靠近区间顶的 baseTone 全部压到天花板，导致每批的明度骨架完全一样。
  const toneWin = resolveToneWindow(surfaces, mode, TOOLS_WHITE_ICON_KEYS.has(key));
  if (toneWin) {
    const baseFrac = mode === 'dark' ? 0.45 : 0.5;
    const frac = clamp(baseFrac + toneFraction, 0.05, 0.95);
    const windowTone = clamp(
      toneWin.lo + (toneWin.hi - toneWin.lo) * frac + chromaToneBias,
      toneWin.lo,
      toneWin.hi,
    );
    return formatCategoryHexForHierarchy(
      key,
      targetHue,
      targetChroma,
      windowTone,
      surfaces,
      mode,
      key === 'red',
      toneWin,
      true,
    );
  }

  // 拿不到可行窗口时（例如面板沿用了 roll 的深色卡片），仍在 baseTone 周围做相对阶梯，
  // 否则同批 9 色会全部落在同一个 tone 上（明度骨架塌成一条线）。
  return formatCategoryHexForHierarchy(
    key,
    targetHue,
    targetChroma,
    clamp(targetTone + toneFraction * 12, 20, 88),
    surfaces,
    mode,
    key === 'red',
    null,
  );
}

/**
 * 按底面质感（标准微染 / 极简反差 / 柔和雾纸 / 鲜艳玻璃）与主色相派生完整三层表面。
 * variation === 0 时取居中的确定性阶梯，Roll 时在安全区间内产生细腻变化。
 */
function deriveSurfacesForStyle(
  surfaceStyle: Exclude<SurfaceStyle, 'keep'>,
  surfaceHue: number,
  mode: Mode,
  intensity: PaletteIntensity,
  variation: number,
  lightnessShift: number,
): { pageHex: string; cardHex: string; tertiaryHex: string } {
  const profile = INTENSITY_PROFILES[intensity];
  const r1 = variation === 0 ? 0.5 : pseudoRandom(`surf:v1:${surfaceStyle}:${mode}`, variation);
  const r2 = variation === 0 ? 0.5 : pseudoRandom(`surf:v2:${surfaceStyle}:${mode}`, variation + 31);
  const surfHueShift =
    variation === 0 || surfaceStyle === 'highContrast'
      ? 0
      : (pseudoRandom(`surf:h:${surfaceStyle}:${mode}`, variation + 53) - 0.5) * 32;
  const variedHue = normalizeHue(surfaceHue + surfHueShift);

  if (surfaceStyle === 'vividGlass') {
    const safeHue = deflectHueBand(variedHue, 86, 122, 62, 144);
    if (mode === 'dark') {
      const chromaRange = profile.vividDarkSurfaceChroma;
      const chroma = chromaRange[0] + r2 * (chromaRange[1] - chromaRange[0]);
      const pageTone = clamp(18 + r1 * 7 + lightnessShift * 0.25, 16, 25);
      const pageHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(safeHue, chroma, pageTone),
        safeHue,
        chroma,
        pageTone,
      );
      const rawCardHex = solveGlassHex(pageHex, '#000000', 10 + r2 * 3);
      const cardHct = Hct.fromInt(safeArgb(rawCardHex));
      const clampedCardTone = Math.min(cardHct.tone, PALETTE_POLICY.surface.darkTintedPage.cardMaxTone);
      const cardHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(cardHct.hue, cardHct.chroma, clampedCardTone),
        cardHct.hue,
        cardHct.chroma,
        clampedCardTone,
      );
      return {
        pageHex,
        cardHex,
        tertiaryHex: solveGlassHex(pageHex, '#000000', 4.2 + r1 * 1.8),
      };
    }
    const [tLo, tHi] = PALETTE_POLICY.surface.vividGlassLight.tone;
    const [cLo, cHi] = PALETTE_POLICY.surface.vividGlassLight.chroma;
    const intensityScale = intensity === 'soft' ? 0.85 : intensity === 'vivid' ? 1.15 : 1.0;
    const chroma = clamp((cLo + r2 * (cHi - cLo)) * intensityScale, cLo, cHi);
    let pageTone = clamp(
      tLo + r1 * (tHi - tLo - 0.8) + lightnessShift * 0.12,
      tLo + 0.3,
      tHi - 0.8,
    );
    let pageHex = ensureLightSecondarySafe(
      formatSurfaceHctHex(safeHue, chroma, pageTone),
      safeHue,
      chroma,
      pageTone,
    );
    const secMin = PALETTE_POLICY.surface.secondaryLabelMin.light;
    while (Hct.fromInt(safeArgb(pageHex)).tone < tLo && pageTone < tHi - 0.3) {
      pageTone += 0.5;
      pageHex = formatSurfaceHctHex(safeHue, chroma, pageTone);
    }
    while (Hct.fromInt(safeArgb(pageHex)).tone > tHi && pageTone > tLo + 0.5) {
      const nextTone = pageTone - 0.5;
      const trial = formatSurfaceHctHex(safeHue, chroma, nextTone);
      if (
        secondaryLabelRatio(trial, 'light') < secMin ||
        Hct.fromInt(safeArgb(trial)).tone < tLo
      ) {
        break;
      }
      pageTone = nextTone;
      pageHex = trial;
    }
    while (Hct.fromInt(safeArgb(pageHex)).chroma < cLo && pageTone > tLo + 0.5) {
      const nextTone = pageTone - 0.5;
      const trial = formatSurfaceHctHex(safeHue, Math.min(cHi, chroma + 2), nextTone);
      if (
        secondaryLabelRatio(trial, 'light') < secMin ||
        Hct.fromInt(safeArgb(trial)).tone < tLo
      ) {
        break;
      }
      pageTone = nextTone;
      pageHex = trial;
    }
    const resolvedPageTone = Hct.fromInt(safeArgb(pageHex)).tone;
    const cardHex = solveLightGlassCardHex(pageHex, 98.2 + r2 * 1.0);
    const resolvedCardTone = Hct.fromInt(safeArgb(cardHex)).tone;
    const tertiaryTone = clamp(
      resolvedPageTone + (resolvedCardTone - resolvedPageTone) * 0.48,
      resolvedPageTone + 1.5,
      resolvedCardTone - 1.5,
    );
    return {
      pageHex,
      cardHex,
      tertiaryHex: solveGlassHex(pageHex, '#FFFFFF', tertiaryTone),
    };
  }

  if (surfaceStyle === 'highContrast') {
    if (mode === 'dark') {
      const chroma = r1 * 4;
      const pageTone = clamp(Math.round(r1 * 2 + Math.max(0, lightnessShift * 0.15)), 0, 4);
      const cardTone = clamp(8 + Math.round(r2 * 4 + lightnessShift * 0.2), 8, 14);
      const tertiaryTone = clamp(cardTone + 6, 14, 21);
      return {
        pageHex: ensureDarkSecondarySafe(
          formatSurfaceHctHex(variedHue, chroma, pageTone),
          variedHue,
          chroma,
          pageTone,
        ),
        cardHex: ensureDarkSecondarySafe(
          formatSurfaceHctHex(variedHue, chroma, cardTone),
          variedHue,
          chroma,
          cardTone,
        ),
        tertiaryHex: formatSurfaceHctHex(variedHue, chroma, tertiaryTone),
      };
    }
    // 极净莫兰迪灰页 + 纯白卡（页 < 轨 < 卡）
    const safeStoneHue = deflectHueBand(variedHue, 50, 145, 22, 215);
    const stoneChroma = clamp(
      2.2 + r2 * 3.2 + (intensity === 'vivid' ? 1 : intensity === 'soft' ? -0.6 : 0),
      1.8,
      6.2,
    );
    const pageTone = clamp(92.4 + r1 * 1.8 + lightnessShift * 0.04, 91.5, 94.3);
    const pageHex = ensureLightPageSecondarySafe(
      formatSurfaceHctHex(safeStoneHue, stoneChroma, pageTone),
      safeStoneHue,
      stoneChroma,
      pageTone,
    );
    const resolvedPageTone = Hct.fromInt(safeArgb(pageHex)).tone;
    return {
      pageHex,
      cardHex: '#FFFFFF',
      tertiaryHex: buildMidpointLightTertiaryHex(
        safeStoneHue,
        clamp(stoneChroma * 0.45, 0.8, 2.4),
        resolvedPageTone,
        100,
        0.52,
      ),
    };
  }

  if (surfaceStyle === 'softMist') {
    if (mode === 'dark') {
      const chroma = 6 + r2 * 6;
      const pageTone = clamp(7 + Math.round(r1 * 3 + lightnessShift * 0.2), 5, 11);
      const cardTone = clamp(
        pageTone + 5 + Math.round(r2),
        11,
        PALETTE_POLICY.surface.darkTintedPage.cardMaxTone,
      );
      const tertiaryTone = clamp(cardTone + 6, 17, 23);
      return {
        pageHex: ensureDarkSecondarySafe(
          formatSurfaceHctHex(variedHue, chroma, pageTone),
          variedHue,
          chroma,
          pageTone,
        ),
        cardHex: ensureDarkSecondarySafe(
          formatSurfaceHctHex(variedHue, chroma, cardTone),
          variedHue,
          chroma,
          cardTone,
        ),
        tertiaryHex: formatSurfaceHctHex(variedHue, chroma, tertiaryTone),
      };
    }
    // 莫兰迪水粉/美术纸面（Editorial Paper，页 < 轨 < 卡，卡 ≥ T92.4 防整体灰暗，避开浑浊黄褐）
    const safePaperHue = deflectHueBand(variedHue, 62, 128, 32, 148);
    const chroma = clamp(
      7.5 + r2 * 7.5 + (intensity === 'vivid' ? 2 : intensity === 'soft' ? -1.5 : 0),
      6.5,
      17,
    );
    let pageTone = clamp(81.5 + r1 * 4.2 + lightnessShift * 0.1, 80.5, 85.8);
    let pageHex = ensureLightPageSecondarySafe(
      formatSurfaceHctHex(safePaperHue, chroma, pageTone),
      safePaperHue,
      chroma,
      pageTone,
    );
    let resolvedPageTone = Hct.fromInt(safeArgb(pageHex)).tone;
    const useAnalogousCard =
      variation !== 0 && pseudoRandom('surf:ed:shift', variation + 71) > 0.55;
    const cardHue = useAnalogousCard
      ? deflectHueBand(normalizeHue(safePaperHue + (r2 - 0.5) * 40), 62, 128, 32, 148)
      : safePaperHue;
    const cardTone = clamp(resolvedPageTone + 7.6 + r2 * 1.8, 92.4, 94.6);
    const cardHex = formatLightTintedCardHctHex(
      cardHue,
      clamp(chroma * 0.48, 3.5, 8.5),
      cardTone,
    );
    const resolvedCardTone = Hct.fromInt(safeArgb(cardHex)).tone;
    while (resolvedCardTone - resolvedPageTone < 6.2 && pageTone > 77) {
      pageTone -= 0.5;
      pageHex = ensureLightPageSecondarySafe(
        formatSurfaceHctHex(safePaperHue, chroma, pageTone),
        safePaperHue,
        chroma,
        pageTone,
      );
      resolvedPageTone = Hct.fromInt(safeArgb(pageHex)).tone;
    }
    return {
      pageHex,
      cardHex,
      tertiaryHex: buildMidpointLightTertiaryHex(
        safePaperHue,
        clamp(chroma * 0.68, 4.5, 10.5),
        resolvedPageTone,
        resolvedCardTone,
        0.48,
      ),
    };
  }

  if (surfaceStyle === 'deepTinted') {
    if (mode === 'dark') {
      const chromaRange =
        intensity === 'soft'
          ? ([15, 22] as const)
          : intensity === 'vivid'
            ? ([22, 32] as const)
            : ([18, 28] as const);
      const chroma = chromaRange[0] + r2 * (chromaRange[1] - chromaRange[0]);
      let pageTone = clamp(10 + Math.round(r1 * 3 + lightnessShift * 0.12), 10, 13.5);
      let cardTone = clamp(
        Math.max(pageTone + 4 + Math.round(r2), 14.5),
        14.5,
        PALETTE_POLICY.surface.darkTintedPage.cardMaxTone,
      );
      const tertiaryTone = clamp(cardTone + 5, 19, 23);
      let cardHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(variedHue, chroma * 0.88, cardTone),
        variedHue,
        chroma * 0.88,
        cardTone,
      );
      while (
        Hct.fromInt(safeArgb(cardHex)).tone > PALETTE_POLICY.surface.darkTintedPage.cardMaxTone &&
        cardTone > 10
      ) {
        cardTone -= 0.5;
        cardHex = ensureDarkSecondarySafe(
          formatSurfaceHctHex(variedHue, chroma * 0.88, cardTone),
          variedHue,
          chroma * 0.88,
          cardTone,
        );
      }
      let pageHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(variedHue, chroma, pageTone),
        variedHue,
        chroma,
        pageTone,
      );
      const resolvedCardTone = Hct.fromInt(safeArgb(cardHex)).tone;
      while (
        resolvedCardTone - Hct.fromInt(safeArgb(pageHex)).tone <
          PALETTE_POLICY.surface.pageCardToneGapMin.dark &&
        pageTone > 9
      ) {
        pageTone -= 0.5;
        pageHex = ensureDarkSecondarySafe(
          formatSurfaceHctHex(variedHue, chroma, pageTone),
          variedHue,
          chroma,
          pageTone,
        );
      }
      return {
        pageHex,
        cardHex,
        tertiaryHex: formatSurfaceHctHex(variedHue, chroma * 0.82, tertiaryTone),
      };
    }
    // 中浅莫兰迪彩底 + 浅染柔纸卡（Tinted Canvas，页 < 轨 < 卡）
    const safeCanvasHue = deflectHueBand(variedHue, 88, 118, 66, 140);
    const baseChroma = intensity === 'soft' ? 14.5 : intensity === 'vivid' ? 22 : 17.5;
    const chroma = clamp(baseChroma + r2 * 6.5, 14, 28);
    const pageTone = clamp(75.8 + r1 * 7.6 + lightnessShift * 0.1, 75.6, 83.6);
    const pageHex = ensureLightPageSecondarySafe(
      formatSurfaceHctHex(safeCanvasHue, chroma, pageTone),
      safeCanvasHue,
      chroma,
      pageTone,
    );
    const resolvedPageTone = Hct.fromInt(safeArgb(pageHex)).tone;
    const cardHex = formatLightTintedCardHctHex(
      safeCanvasHue,
      clamp(chroma * 0.26, 3.2, 6.8),
      clamp(93.8 + r2 * 1.0, 93.8, 94.9),
    );
    const resolvedCardTone = Hct.fromInt(safeArgb(cardHex)).tone;
    return {
      pageHex,
      cardHex,
      tertiaryHex: buildMidpointLightTertiaryHex(
        safeCanvasHue,
        clamp(chroma * 0.46, 5, 12),
        resolvedPageTone,
        resolvedCardTone,
        0.54,
      ),
    };
  }

  // standard
  if (mode === 'dark') {
    const chromaRange = profile.darkSurfaceChroma;
    const chroma = chromaRange[0] + r2 * (chromaRange[1] - chromaRange[0]);
    const pageTone = clamp(3 + Math.round(r1 * 4 + lightnessShift * 0.2), 1, 9);
    const cardTone = clamp(
      pageTone + 6 + Math.round(r2),
      8,
      PALETTE_POLICY.surface.darkTintedPage.cardMaxTone,
    );
    const tertiaryTone = clamp(cardTone + 6 + Math.round(r1 * 2), 14, 23);
    return {
      pageHex: ensureDarkSecondarySafe(
        formatSurfaceHctHex(variedHue, chroma, pageTone),
        variedHue,
        chroma,
        pageTone,
      ),
      cardHex: ensureDarkSecondarySafe(
        formatSurfaceHctHex(variedHue, chroma, cardTone),
        variedHue,
        chroma,
        cardTone,
      ),
      tertiaryHex: formatSurfaceHctHex(variedHue, chroma, tertiaryTone),
    };
  }

  // 莫兰迪雾底 + 柔白纸卡（标准微染，页 < 轨 < 卡）
  const safeMorandiHue = deflectHueBand(variedHue, 78, 118, 52, 142);
  const pageChroma = clamp(
    5.0 + r2 * 4.5 + (intensity === 'vivid' ? 2 : intensity === 'soft' ? -1.5 : 0),
    4.0,
    11.5,
  );
  let pageTone = clamp(84.4 + r1 * 3.4 + lightnessShift * 0.08, 83.2, 87.8);
  let pageHex = ensureLightPageSecondarySafe(
    formatSurfaceHctHex(safeMorandiHue, pageChroma, pageTone),
    safeMorandiHue,
    pageChroma,
    pageTone,
  );
  let resolvedPageTone = Hct.fromInt(safeArgb(pageHex)).tone;
  const cardHue =
    variation !== 0 && r2 > 0.6
      ? normalizeHue(safeMorandiHue + (r1 > 0.5 ? 16 : -16))
      : safeMorandiHue;
  const cardChroma = clamp(pageChroma * 0.52, 2.5, 6.2);
  const cardTone = clamp(94.0 + r1 * 0.8, 93.8, 94.9);
  const cardHex = formatLightTintedCardHctHex(cardHue, cardChroma, cardTone);
  const resolvedCardTone = Hct.fromInt(safeArgb(cardHex)).tone;
  while (resolvedCardTone - resolvedPageTone < 6.0 && pageTone > 79) {
    pageTone -= 0.5;
    pageHex = ensureLightPageSecondarySafe(
      formatSurfaceHctHex(safeMorandiHue, pageChroma, pageTone),
      safeMorandiHue,
      pageChroma,
      pageTone,
    );
    resolvedPageTone = Hct.fromInt(safeArgb(pageHex)).tone;
  }
  return {
    pageHex,
    cardHex,
    tertiaryHex: buildMidpointLightTertiaryHex(
      safeMorandiHue,
      clamp(pageChroma * 0.65, 3, 7.5),
      resolvedPageTone,
      resolvedCardTone,
      0.48,
    ),
  };
}

/**
 * Porter-Duff 物理黑/白玻璃混合 + HCT 目标明度反解遮罩 α：
 * - 深色模式叠纯黑 `#000000`（如 #0000F2 → #000074 → #00004D），保留高饱和色相不发灰、白字 ≥ 15:1；
 * - 浅色模式叠纯白 `#FFFFFF`（如 #0000F2 → #E6E6FE → #CECEFC），保留清透白玻璃质感、黑字 ≥ 12:1。
 */
function solveGlassHex(
  baseHex: string,
  scrimHex: '#000000' | '#FFFFFF',
  targetTone: number,
): string {
  const pushDarker = scrimHex === '#000000';
  let low = 0.12;
  let high = 0.96;
  let bestHex = compositeHex(scrimHex, 0.6, baseHex);
  let bestDiff = Infinity;

  for (let i = 0; i < 14; i += 1) {
    const mid = (low + high) / 2;
    const candidate = compositeHex(scrimHex, mid, baseHex);
    const tone = Hct.fromInt(safeArgb(candidate)).tone;
    const diff = Math.abs(tone - targetTone);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestHex = candidate;
    }
    if (pushDarker) {
      if (tone > targetTone) low = mid;
      else high = mid;
    } else {
      if (tone < targetTone) low = mid;
      else high = mid;
    }
  }
  return bestHex;
}

/**
 * 自定义模式下开启「红 / 绿语义锁」时的槽位求解：
 * 严守各自语义走廊，按当前基准色轻度色温调和、按方案自适应彩度，并走同一套 Leonardo 目标对比度求解器。
 */
function generateCustomSemanticLockedSlot(
  key: CustomSemanticLockKey,
  slot: number,
  mode: Mode,
  sourceHct: Hct,
  isMuted: boolean,
  surfaces: SurfaceContext,
  lightnessShift: number,
  chromaShift: number,
  variation: number,
): string {
  const band = SEMANTIC_BANDS[key];
  const chromaMult = 1 + chromaShift / 100;
  const hueNoise =
    variation === 0
      ? 0
      : (pseudoRandom(`cust:semlock:h:${key}:${mode}:${isMuted ? 'm' : 'n'}`, variation + 19) -
          0.5) *
        (band.max - band.min) *
        0.7;
  const rawHue = clamp(band.center + hueNoise, band.min, band.max);
  const harmonized = Hct.fromInt(
    Blend.harmonize(Hct.from(rawHue, 58, 58).toInt(), sourceHct.toInt()),
  );
  const hueDiff = ((harmonized.hue - rawHue + 540) % 360) - 180;
  const targetHue = clamp(rawHue + hueDiff * 0.45, band.min, band.max);

  const baseChroma =
    key === 'red'
      ? isMuted
        ? 44
        : Math.max(sourceHct.chroma, 58)
      : isMuted
        ? 38
        : Math.max(sourceHct.chroma * 0.92, 52);
  const minChroma = key === 'red' ? 38 : 32;
  const chroma = clamp(baseChroma * chromaMult, minChroma, 90);

  const hex = formatHctHexAtTargetContrast(
    key,
    targetHue,
    chroma,
    surfaces,
    cardMinRatio(mode),
    mode,
    lightnessShift,
    ladderTone(
      MULTI_HUE_CONTRAST_STEPS[slot],
      0.95,
      surfaces,
      mode,
      mode === 'dark' && TOOLS_WHITE_ICON_KEYS.has(key),
    ),
  );
  return key === 'red' ? clampFinalRedHue(hex) : hex;
}

export function generatePalette(input: GenerateInput): GeneratedPalette {
  const {
    theme,
    mode,
    seedSource,
    seedHex,
    surfaceStyle,
    paletteStrategy,
    intensity,
    syncAccent,
    preserveSurfaces = false,
    preserveCategories = false,
    semanticLockKeys = [],
    lightnessShift,
    chromaShift,
    locks,
    variation,
    slotAnchors,
  } = input;

  // 首帧延续：策略、浓淡、主色种子、明度/彩度微调都没变且未换批时，按 roll 的实际色复现，
  // 而不是用压缩配方重新推导。任何一项改变都会让 anchors 失效、回到法则推导。
  const normalizedInputSeed = normalizeHex(seedHex) ?? seedHex.toUpperCase();
  const normalizedAnchorSeed = slotAnchors?.seedHex
    ? (normalizeHex(slotAnchors.seedHex) ?? slotAnchors.seedHex.toUpperCase())
    : null;
  const anchorSeedMatch =
    !normalizedAnchorSeed ||
    (seedSource === 'custom' && normalizedInputSeed === normalizedAnchorSeed);
  const replayAnchors =
    slotAnchors &&
    slotAnchors.paletteStrategy === paletteStrategy &&
    slotAnchors.intensity === intensity &&
    slotAnchors.surfacesHash === surfaceFingerprint(theme.colors) &&
    anchorSeedMatch &&
    variation === 0 &&
    lightnessShift === 0 &&
    chromaShift === 0
      ? slotAnchors[mode]
      : undefined;
  const output: GeneratedPalette = {};
  const profile = INTENSITY_PROFILES[intensity];
  const chromaMult = 1 + chromaShift / 100;

  let surfaces = resolveSurfaceContext(theme, mode);
  const anchorWindow = resolveToneWindow(surfaces, mode, false);
  let activePageHex =
    normalizeHex(theme.colors.groupedBackground[mode] ?? '') ??
    (mode === 'dark' ? '#000000' : '#F2F2F7');

  const pageHct = Hct.fromInt(safeArgb(activePageHex));
  const fallbackAccentHex = normalizeHex(theme.colors.accent[mode] ?? '');
  const fallbackAccentHct = fallbackAccentHex
    ? Hct.fromInt(safeArgb(fallbackAccentHex))
    : null;

  let seedHue: number;
  let analogousBaseChroma: number;

  if (seedSource === 'background') {
    const cardHct = Hct.fromInt(safeArgb(surfaces.cardHex));
    const surfaceBgHct =
      pageHct.chroma >= 6
        ? pageHct
        : cardHct.chroma >= 6
          ? cardHct
          : null;
    if (surfaceBgHct) {
      seedHue = surfaceBgHct.hue;
      analogousBaseChroma =
        intensity === 'soft'
          ? clamp(surfaceBgHct.chroma * 1.5, 32, 54)
          : intensity === 'vivid'
            ? clamp(surfaceBgHct.chroma * 2.6, 58, 86)
            : clamp(surfaceBgHct.chroma * 2.1, 44, 78);
    } else {
      seedHue =
        variation === 0
          ? fallbackAccentHct && fallbackAccentHct.chroma >= 12
            ? fallbackAccentHct.hue
            : 262
          : pseudoRandom(`recipe:hue:${mode}`, variation) * 360;
      analogousBaseChroma = profile.baseChroma;
    }
  } else {
    const rawHct = Hct.fromInt(safeArgb(seedHex));
    seedHue =
      rawHct.chroma >= 6
        ? rawHct.hue
        : fallbackAccentHct && fallbackAccentHct.chroma >= 12
          ? fallbackAccentHct.hue
          : 262;
    analogousBaseChroma = profile.baseChroma;
  }

  seedHue = normalizeHue(seedHue);
  if (surfaceStyle === 'vividGlass' || paletteStrategy === 'chromaticMono') {
    seedHue = deflectHueBand(seedHue, 86, 122, 62, 144);
  }

  const isSeedWarm = seedHue < 120 || seedHue >= 300;
  const warmCoolSurfaceHue = normalizeHue(
    (isSeedWarm ? 222 : 34) +
      (pseudoRandom(`recipe:wch:${mode}`, variation) - 0.5) * 44,
  );
  const duoPoleGap =
    variation === 0
      ? 165
      : 135 + pseudoRandom(`recipe:duo:${mode}`, variation + 41) * 70;
  const focalPopHue = normalizeHue(
    seedHue +
      (variation === 0
        ? 175
        : 140 + pseudoRandom(`recipe:focal:${mode}`, variation + 43) * 80),
  );

  const shouldDeriveSurfaces =
    surfaceStyle !== 'keep' && !preserveSurfaces && seedSource !== 'background';
  if (shouldDeriveSurfaces) {
    const surfaceHue =
      paletteStrategy === 'warmCool' ? warmCoolSurfaceHue : seedHue;
    const derived = deriveSurfacesForStyle(
      surfaceStyle,
      surfaceHue,
      mode,
      intensity,
      variation,
      lightnessShift,
    );
    activePageHex = derived.pageHex;
    surfaces = {
      cardHex: derived.cardHex,
      rootBgHex: derived.cardHex,
      tertiaryHex: derived.tertiaryHex,
    };
    output.groupedBackground = { [mode]: derived.pageHex };
    output.secondaryGroupedBackground = { [mode]: derived.cardHex };
    output.tertiaryGroupedBackground = { [mode]: derived.tertiaryHex };
    output.background = { [mode]: derived.cardHex };
    output.tabBarBackground = { [mode]: null };
  }

  const sourceHct = Hct.from(seedHue, analogousBaseChroma, 55);
  const sourceArgb = sourceHct.toInt();

  const working = {} as Record<CategoryKey, string>;
  const immutable = new Set<CategoryKey>();
  const lockedSemanticSet = new Set<CategoryKey>(semanticLockKeys);

  if (!preserveCategories) {
    for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
      const key = CATEGORY_KEYS[slot];
      if (locks[key]) {
        immutable.add(key);
        working[key] = normalizeHex(theme.colors[key][mode] ?? '') ?? '#5956EB';
      }
    }

    if (paletteStrategy === 'semantic' || paletteStrategy === 'colorblind') {
      const semanticStyle: SemanticStyle =
        paletteStrategy === 'colorblind' ? 'colorblind' : intensity;
      const familyTilt =
        variation === 0
          ? 0
          : (pseudoRandom(`sem:tilt:${mode}:${intensity}`, variation) - 0.5) * 28;
      // 面板侧变异轴：每批的走廊平移（叠加主色相方向）+ 彩度包络 + 明度阶梯
      const zoneFromVariation =
        variation === 0
          ? 0
          : (pseudoRandom(`sem:zone:${mode}:${intensity}`, variation + 71) - 0.5) *
            2 *
            PALETTE_POLICY.roll.semanticZoneShift;
      const zoneFromSeed = clamp(
        ((((seedHue + 180) % 360) - 180) * 10) / 180,
        -10,
        10,
      );
      const semZoneShift = zoneFromVariation + zoneFromSeed;
      const env = PALETTE_POLICY.roll.panelChromaEnvelope;
      const semChromaScale =
        variation === 0
          ? 1
          : env[0] + pseudoRandom(`sem:env:${mode}:${intensity}`, variation + 17) * (env[1] - env[0]);
      const semToneSpreadTotal =
        variation === 0
          ? 0
          : (pseudoRandom(`sem:ladder:${mode}:${intensity}`, variation + 37) - 0.5) * 9;
      for (const key of CATEGORY_KEYS) {
        if (immutable.has(key)) continue;
        const anchor = replayAnchors?.[key];
        if (anchor) {
          working[key] = formatCategoryHexForHierarchy(
            key,
            anchor.h,
            anchor.c,
            anchor.t,
            surfaces,
            mode,
            false,
            anchorWindow,
            true,
          );
          continue;
        }
        const keyIndex = CATEGORY_KEYS.indexOf(key);
        working[key] = generateSemanticColor(
          key,
          mode,
          semanticStyle,
          sourceArgb,
          surfaces,
          familyTilt,
          lightnessShift,
          chromaShift,
          variation,
          semZoneShift,
          semChromaScale,
          (keyIndex / (CATEGORY_KEYS.length - 1) - 0.5) * semToneSpreadTotal,
          (keyIndex / (CATEGORY_KEYS.length - 1) - 0.5) * 0.45 +
            (variation === 0
              ? 0
              : (pseudoRandom(`sem:frac:${mode}:${intensity}`, variation + 59) - 0.5) * 0.5) +
            lightnessShift * 0.036,
        );
      }
      if (paletteStrategy === 'semantic' && !replayAnchors) {
        enforcePaletteDistinctness(working, surfaces, mode, immutable, {
          lockedSemanticKeys: new Set(CATEGORY_KEYS),
          preserveHueFamily: false,
          minAdjacentDeltaE: PALETTE_POLICY.distinctness.panel.adjacent.default,
          minPairDeltaE: PALETTE_POLICY.distinctness.panel.pair.default,
          targetContrast: cardMinRatio(mode),
        });
      }
    } else {
      const analogousSet =
        paletteStrategy === 'analogous'
          ? new TemperatureCache(sourceHct).analogous(9, 12)
          : [];
      const polinePoints =
        paletteStrategy === 'poline'
          ? samplePolineAnchors(seedHue, Math.max(profile.baseChroma, 48), variation)
          : [];
      const isMonoLike =
        paletteStrategy === 'chromaticMono' || paletteStrategy === 'industrial';
      const panelEnv = PALETTE_POLICY.roll.panelChromaEnvelope;
      const panelChromaScale =
        variation === 0
          ? 1
          : panelEnv[0] +
            pseudoRandom(`recipe:env:${mode}:${paletteStrategy}`, variation + 61) *
              (panelEnv[1] - panelEnv[0]);
      const clusterDir =
        variation === 0
          ? 1
          : pseudoRandom(`recipe:mcdir:${mode}`, variation + 47) < 0.5
            ? 1
            : -1;
      const slotShift =
        variation === 0
          ? 0
          : Math.floor(
              pseudoRandom(`recipe:rot:${mode}:${paletteStrategy}`, variation + 7) *
                CATEGORY_KEYS.length,
            );

      for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
        const key = CATEGORY_KEYS[slot];
        const effSlot = (slot + slotShift) % CATEGORY_KEYS.length;
        if (immutable.has(key)) continue;

        if (lockedSemanticSet.has(key) && (key === 'red' || key === 'green')) {
          working[key] = generateCustomSemanticLockedSlot(
            key,
            slot,
            mode,
            sourceHct,
            isMonoLike,
            surfaces,
            lightnessShift,
            chromaShift,
            variation,
          );
          continue;
        }
        const replay = replayAnchors?.[key];
        if (replay) {
          working[key] = formatCategoryHexForHierarchy(
            key,
            replay.h,
            replay.c,
            replay.t,
            surfaces,
            mode,
            false,
            anchorWindow,
            true,
          );
          continue;
        }

        const hueJitter =
          variation === 0
            ? 0
            : (pseudoRandom(`recipe:h:${key}:${mode}:${paletteStrategy}`, variation + 17) -
                0.5) *
              26;
        const chromaJitter =
          variation === 0
            ? 0
            : (pseudoRandom(`recipe:c:${key}:${mode}:${paletteStrategy}`, variation + 29) -
                0.5) *
              22;

        let hue = seedHue;
        let chroma = profile.baseChroma;
        let step: number = MULTI_HUE_CONTRAST_STEPS[effSlot];

        if (paletteStrategy === 'analogous') {
          const picked = analogousSet[effSlot % analogousSet.length] ?? sourceHct;
          hue = normalizeHue(picked.hue + hueJitter * 0.75);
          chroma = clamp(
            (analogousBaseChroma * SLOT_CHROMA_SCALES[effSlot] * panelChromaScale + chromaJitter) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'chromaticMono') {
          hue = normalizeHue(seedHue + CHROMATIC_MONO_HUE_SLOTS[effSlot] + hueJitter * 0.35);
          chroma = clamp(
            (profile.baseChroma *
              CHROMATIC_MONO_CHROMA_MULT[effSlot] *
              panelChromaScale +
              chromaJitter * 0.55) *
              chromaMult,
            Math.max(16, profile.minCatChroma - 4),
            profile.maxCatChroma,
          );
          step = MONO_CONTRAST_STEPS[effSlot];
        } else if (paletteStrategy === 'triadic') {
          const leg = TRIADIC_LEG_ORDER[effSlot];
          hue = normalizeHue(
            seedHue + leg * 120 + TRIADIC_SPREADS[effSlot] + hueJitter * 0.75,
          );
          chroma = clamp(
            (Math.max(profile.baseChroma, 44) *
              SLOT_CHROMA_SCALES[effSlot] *
              panelChromaScale +
              chromaJitter) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'splitComplementary') {
          const leg = SPLIT_COMP_LEG_ORDER[effSlot];
          const legAngle = leg === 0 ? 0 : leg === 1 ? 150 : 210;
          hue = normalizeHue(
            seedHue + legAngle + SPLIT_COMP_SPREADS[effSlot] + hueJitter * 0.75,
          );
          chroma = clamp(
            (Math.max(profile.baseChroma, 46) *
              SLOT_CHROMA_SCALES[effSlot] *
              panelChromaScale +
              chromaJitter) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'warmCool') {
          const anchorHue = WARM_COOL_MASK[effSlot] === 1 ? warmCoolSurfaceHue : seedHue;
          hue = normalizeHue(anchorHue + WARM_COOL_OFFSETS[effSlot] + hueJitter * 0.75);
          chroma = clamp(
            (profile.baseChroma * SLOT_CHROMA_SCALES[effSlot] * panelChromaScale + chromaJitter) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'duoAccent') {
          const pole =
            DUO_ACCENT_MASK[effSlot] === 1 ? normalizeHue(seedHue + duoPoleGap) : seedHue;
          hue = normalizeHue(pole + DUO_ACCENT_SPREADS[effSlot] + hueJitter * 0.5);
          chroma = clamp(
            (Math.max(profile.baseChroma, 44) *
              SLOT_CHROMA_SCALES[effSlot] *
              panelChromaScale +
              chromaJitter * 0.7) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'focalPop') {
          const isFocal = FOCAL_POP_SLOTS.has(effSlot);
          if (isFocal) {
            hue = normalizeHue(
              focalPopHue + (FOCAL_POP_OFFSETS[effSlot] ?? 0) + hueJitter * 0.5,
            );
            chroma = clamp(
              (Math.max(profile.baseChroma * 1.15, 62) *
                SLOT_CHROMA_SCALES[effSlot] *
                panelChromaScale +
                chromaJitter * 0.5) *
                chromaMult,
              52,
              92,
            );
          } else {
            hue = normalizeHue(seedHue + FOCAL_ANCHOR_OFFSETS[effSlot] + hueJitter * 0.4);
            chroma =
              mode === 'light'
                ? clamp(
                    (clamp(profile.baseChroma * 0.3, 10, 22) * SLOT_CHROMA_SCALES[effSlot] +
                      chromaJitter * 0.25) *
                      chromaMult,
                    8,
                    24,
                  )
                : clamp(
                    (clamp(profile.baseChroma * 0.44, 18, 34) * SLOT_CHROMA_SCALES[effSlot] +
                      chromaJitter * 0.35) *
                      chromaMult,
                    14,
                    42,
                  );
          }
        } else if (paletteStrategy === 'multiCluster') {
          hue = normalizeHue(
            seedHue + clusterDir * MULTI_CLUSTER_OFFSETS[effSlot] + hueJitter * 0.6,
          );
          chroma = clamp(
            (profile.baseChroma * SLOT_CHROMA_SCALES[effSlot] * panelChromaScale +
              chromaJitter * 0.75) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'poline') {
          const pt = polinePoints[effSlot];
          hue = normalizeHue(pt.hue + hueJitter * 0.6);
          chroma = clamp(
            (pt.chroma * (profile.baseChroma / 58) * panelChromaScale + chromaJitter * 0.65) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
          step = clamp((pt.toneShift + 5) * 0.1, 0, 1.15);
        } else {
          // industrial
          hue = normalizeHue(seedHue + (effSlot - 4) * 7 + hueJitter * 0.45);
          const indBase = intensity === 'soft' ? 11 : intensity === 'vivid' ? 21 : 15;
          chroma = clamp(
            (indBase * INDUSTRIAL_CHROMA_MULT[effSlot] + chromaJitter * 0.35) * chromaMult,
            4,
            26,
          );
          step = MONO_CONTRAST_STEPS[effSlot];
        }

        // 明度阶梯改为窗口内的 tone 档位（对比度只作下限），不再是"4.5 + 档位"的比值阶梯
        const ladder = ladderToneForVariation(
          step,
          isMonoLike ? 2.8 : 1.15,
          surfaces,
          mode,
          mode === 'dark' && TOOLS_WHITE_ICON_KEYS.has(key),
          paletteStrategy,
          variation,
        );
        working[key] = formatHctHexAtTargetContrast(
          key,
          hue,
          chroma,
          surfaces,
          cardMinRatio(mode),
          mode,
          lightnessShift,
          ladder,
        );
      }

      enforcePaletteDistinctness(working, surfaces, mode, immutable, {
        lockedSemanticKeys: lockedSemanticSet,
        preserveHueFamily: isMonoLike,
        minAdjacentDeltaE: isMonoLike
          ? PALETTE_POLICY.distinctness.panel.adjacent.mono
          : PALETTE_POLICY.distinctness.panel.adjacent.default,
        minPairDeltaE: isMonoLike
          ? PALETTE_POLICY.distinctness.panel.pair.mono
          : PALETTE_POLICY.distinctness.panel.pair.default,
        targetContrast: cardMinRatio(mode),
        minChromaFloor: mode === 'light' && paletteStrategy === 'focalPop' ? 8 : undefined,
      });
    }

    // 语义/色盲档：红也要跟全盘相衬（彩度贴中位、色相收在朱红区）
    // 色盲档的红由 Okabe-Ito 固定角决定，不参与相衬调整（否则会压掉批间差异）
    if (paletteStrategy === 'semantic' && !replayAnchors) {
      if (!immutable.has('red')) harmonizeRedAnchor(working);
    }

    for (const key of CATEGORY_KEYS) {
      if (immutable.has(key)) continue;
      output[key] = { [mode]: working[key] };
    }
  }

  if (syncAccent) {
    const varStep = Math.abs(Math.trunc(variation));
    let accentHue = seedHue;
    if (paletteStrategy === 'splitComplementary') {
      const scOffsets = [150, 210, 0];
      accentHue = normalizeHue(seedHue + scOffsets[varStep % 3]);
    } else if (paletteStrategy === 'triadic') {
      accentHue = normalizeHue(seedHue + (varStep % 3) * 120);
    } else if (paletteStrategy === 'duoAccent' && varStep % 2 === 1) {
      accentHue = normalizeHue(seedHue + duoPoleGap);
    } else if (paletteStrategy === 'focalPop') {
      accentHue = focalPopHue;
    } else if (paletteStrategy === 'multiCluster' && variation > 0) {
      accentHue = normalizeHue(
        seedHue + MULTI_CLUSTER_OFFSETS[varStep % MULTI_CLUSTER_OFFSETS.length],
      );
    } else if (paletteStrategy === 'warmCool' && varStep % 2 === 1) {
      accentHue = warmCoolSurfaceHue;
    } else if (paletteStrategy === 'analogous' && variation > 0) {
      const aSet = new TemperatureCache(sourceHct).analogous(9, 12);
      accentHue = aSet[varStep % aSet.length]?.hue ?? seedHue;
    } else if (paletteStrategy === 'poline' && variation > 0) {
      const pPts = samplePolineAnchors(seedHue, Math.max(profile.baseChroma, 48), variation);
      accentHue = pPts[varStep % pPts.length]?.hue ?? seedHue;
    }
    accentHue = deflectHueBand(accentHue, 88, 114, 68, 134);
    const accentChroma =
      paletteStrategy === 'industrial'
        ? clamp(22 * chromaMult, 14, 34)
        : mode === 'light' && intensity === 'soft'
          ? clamp(
              Math.max(analogousBaseChroma, profile.accentChroma) * 0.52 * chromaMult,
              28,
              46,
            )
          : clamp(
              Math.max(analogousBaseChroma, profile.accentChroma) * chromaMult,
              34,
              92,
            );
    const solvedAccent =
      mode === 'dark'
        ? solveDarkAccentHex(
            accentHue,
            accentChroma,
            clamp(57 + lightnessShift * 0.35, 51, 61),
            activePageHex,
            surfaces.cardHex,
          )
        : solveLightAccentHex(
            accentHue,
            accentChroma,
            clamp(45 + lightnessShift * 0.45, 30, 54),
            activePageHex,
            surfaces.cardHex,
          );
    output.accent = { [mode]: solvedAccent };
  }

  return output;
}

const recentPanelFingerprints: Record<Mode, Array<ReadonlyArray<[number, number, number]>>> = {
  dark: [],
  light: [],
};

export function resetPanelRollHistory(): void {
  recentPanelFingerprints.dark.length = 0;
  recentPanelFingerprints.light.length = 0;
}

/**
 * 面板「换一批」最远点采样：评估 8 个候选 variation，按 Chamfer Lab 距离挑出离最近 10 轮最远的一组，
 * 让连点「换一批」不重复也不单调；`generatePalette` 本身仍保持纯函数确定性。
 */
export function pickDistinctPanelVariation(
  input: Omit<GenerateInput, 'variation'>,
  candidateCount = 8,
): { variation: number; updates: GeneratedPalette } {
  const mode = input.mode;
  const history = recentPanelFingerprints[mode];
  const tries = history.length === 0 ? 1 : Math.max(1, candidateCount);

  let bestVariation = Math.floor(Math.random() * 1_000_000) + 1;
  let bestUpdates: GeneratedPalette = {};
  let bestFingerprint: ReadonlyArray<[number, number, number]> = [];
  let bestScore = -Infinity;

  for (let i = 0; i < tries; i += 1) {
    const variation = i === 0 ? bestVariation : Math.floor(Math.random() * 1_000_000) + 1;
    const updates = generatePalette({ ...input, variation });
    const fp = CATEGORY_KEYS.map((key) =>
      hexToLab(
        normalizeHex(updates[key]?.[mode] ?? input.theme.colors[key][mode] ?? '') ?? '#5956EB',
      ),
    );
    let score = Infinity;
    if (history.length > 0) {
      for (let h = 0; h < history.length; h += 1) {
        const recencyWeight = history.length - h <= 3 ? 0.85 : 1.0;
        const d = chamferLab(fp, history[h]) * recencyWeight;
        if (d < score) score = d;
      }
    }
    if (i === 0 || score > bestScore) {
      bestScore = score;
      bestVariation = variation;
      bestUpdates = updates;
      bestFingerprint = fp;
    }
  }

  history.push(bestFingerprint);
  if (history.length > 10) history.shift();

  return { variation: bestVariation, updates: bestUpdates };
}

type RollCategoryStrategy =
  | 'duoAccent'
  | 'focalPop'
  | 'analogousArc'
  | 'multiCluster'
  | 'industrial'
  | 'analogous'
  | 'triadic'
  | 'splitComplementary'
  | 'poline'
  | 'warmCool'
  | 'blueprint'
  | 'chromaticMono'
  | 'tetradic'
  | 'complementary'
  | 'curated';

type RollSurfaceMode =
  | 'oledBlack'
  | 'deepTinted'
  | 'deepRecessed'
  | 'softNeutral'
  | 'tintedMist'
  | 'vividGlass'
  | 'whitePageInverted';

type RollVisualFamily = 'duo' | 'focal' | 'arc' | 'triad' | 'mono' | 'curated' | 'multi';
type SurfaceHueRelation = 'same' | 'neutral' | 'contrast';

interface RollMoodProfile {
  id: string;
  categoryStrategy: RollCategoryStrategy;
  surfaceMode: RollSurfaceMode;
  visualFamily: RollVisualFamily;
  surfaceHueRelation?: SurfaceHueRelation;
  seedHueRange?: readonly [number, number];
  darkSurfaceHueRange?: readonly [number, number];
  lightSurfaceHueRange?: readonly [number, number];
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
  curatedHues?: Readonly<Record<CategoryKey, number>>;
  heroHues?: readonly number[];
}

const ROLL_MOODS: readonly RollMoodProfile[] = [
  // 1. OLED 纯黑 + 撞色双极
  {
    id: 'oledDuo',
    categoryStrategy: 'duoAccent',
    surfaceMode: 'oledBlack',
    visualFamily: 'duo',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [0, 4],
    lightSurfaceChroma: [0, 3],
    darkGroupedTone: [0, 2],
    darkCardGap: [8, 10],
    lightGroupedTone: [91, 95],
    lightCardGap: [-3, -2],
    darkAccentTone: [55, 59],
    lightAccentTone: [35, 43],
    accentChroma: [68, 94],
    categoryChroma: [60, 88],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [33, 42],
    harmonizeWeight: 0.4,
  },
  // 2. 中暗有色底 + 双极主副色
  {
    id: 'deepTintedDuo',
    categoryStrategy: 'duoAccent',
    surfaceMode: 'deepTinted',
    visualFamily: 'duo',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [16, 28],
    lightSurfaceChroma: [7, 13],
    darkGroupedTone: [10, 13],
    darkCardGap: [4, 5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [33, 42],
    accentChroma: [58, 86],
    categoryChroma: [50, 80],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 41],
    harmonizeWeight: 0.6,
  },
  // 3. 深邃黑玻璃下沉卡 + 冷暖对冲双极
  {
    id: 'recessedContrastDuo',
    categoryStrategy: 'complementary',
    surfaceMode: 'deepRecessed',
    visualFamily: 'duo',
    surfaceHueRelation: 'contrast',
    darkSurfaceChroma: [18, 32],
    lightSurfaceChroma: [8, 14],
    darkGroupedTone: [14, 19],
    darkCardGap: [-7, -5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [32, 42],
    accentChroma: [60, 88],
    categoryChroma: [52, 82],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.55,
  },
  // 4. 淡彩雾底 + 柔和双极
  {
    id: 'mistPaperDuo',
    categoryStrategy: 'duoAccent',
    surfaceMode: 'tintedMist',
    visualFamily: 'duo',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [11, 19],
    lightSurfaceChroma: [8, 14],
    darkGroupedTone: [7, 12],
    darkCardGap: [5, 6],
    lightGroupedTone: [89, 93],
    lightCardGap: [6, 8],
    darkAccentTone: [55, 59],
    lightAccentTone: [33, 42],
    accentChroma: [46, 72],
    categoryChroma: [38, 64],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [33, 42],
    harmonizeWeight: 0.7,
  },
  // 5. 中性石板纸面 + 180° 互补双色
  {
    id: 'neutralPopDuo',
    categoryStrategy: 'complementary',
    surfaceMode: 'softNeutral',
    visualFamily: 'duo',
    surfaceHueRelation: 'neutral',
    darkSurfaceChroma: [3, 9],
    lightSurfaceChroma: [2, 7],
    darkGroupedTone: [6, 10],
    darkCardGap: [6, 7],
    lightGroupedTone: [91, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [32, 42],
    accentChroma: [60, 88],
    categoryChroma: [50, 80],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [31, 42],
    harmonizeWeight: 0.6,
  },
  // 6. 黑/白玻璃彩底 + 双极聚焦
  {
    id: 'vividGlassDuo',
    categoryStrategy: 'duoAccent',
    surfaceMode: 'vividGlass',
    visualFamily: 'duo',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [48, 74],
    lightSurfaceChroma: [14, 24],
    darkGroupedTone: [18, 25],
    darkCardGap: [-10, -7],
    lightGroupedTone: [88, 93],
    lightCardGap: [5, 7],
    darkAccentTone: [54, 59],
    lightAccentTone: [28, 40],
    accentChroma: [62, 92],
    categoryChroma: [54, 82],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.55,
  },
  // 7. OLED 纯黑 + 杂志感 6+3 焦点跳色
  {
    id: 'oledFocal',
    categoryStrategy: 'focalPop',
    surfaceMode: 'oledBlack',
    visualFamily: 'focal',
    surfaceHueRelation: 'neutral',
    darkSurfaceChroma: [0, 3],
    lightSurfaceChroma: [0, 3],
    darkGroupedTone: [0, 2],
    darkCardGap: [8, 10],
    lightGroupedTone: [91, 95],
    lightCardGap: [-3, -2],
    darkAccentTone: [55, 59],
    lightAccentTone: [34, 43],
    accentChroma: [68, 94],
    categoryChroma: [54, 82],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.45,
  },
  // 8. 石板灰底 + 6+3 克制焦点色
  {
    id: 'slateFocal',
    categoryStrategy: 'focalPop',
    surfaceMode: 'softNeutral',
    visualFamily: 'focal',
    surfaceHueRelation: 'neutral',
    darkSurfaceChroma: [3, 8],
    lightSurfaceChroma: [2, 7],
    darkGroupedTone: [7, 11],
    darkCardGap: [5, 6],
    lightGroupedTone: [91, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [32, 42],
    accentChroma: [62, 88],
    categoryChroma: [48, 76],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [31, 42],
    harmonizeWeight: 0.5,
  },
  // 9. 中暗有色底 + 6+3 跳色
  {
    id: 'tintedFocal',
    categoryStrategy: 'focalPop',
    surfaceMode: 'deepTinted',
    visualFamily: 'focal',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [15, 27],
    lightSurfaceChroma: [6, 13],
    darkGroupedTone: [10, 13],
    darkCardGap: [4, 5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [31, 41],
    accentChroma: [60, 88],
    categoryChroma: [46, 74],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.55,
  },
  // 10. 工业金属（全色相钛灰/暖铜灰/冷钢灰 + 信号强调）
  {
    id: 'industrialSignal',
    categoryStrategy: 'industrial',
    surfaceMode: 'softNeutral',
    visualFamily: 'focal',
    surfaceHueRelation: 'neutral',
    darkSurfaceChroma: [1, 5],
    lightSurfaceChroma: [1, 5],
    darkGroupedTone: [5, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [34, 44],
    accentChroma: [70, 96],
    categoryChroma: [7, 18],
    darkCategoryTone: [56, 61],
    lightCategoryTone: [26, 42],
    harmonizeWeight: 0.3,
  },
  // 11. 中暗有色底 + 115° 有限邻近弧
  {
    id: 'deepTintedArc',
    categoryStrategy: 'analogousArc',
    surfaceMode: 'deepTinted',
    visualFamily: 'arc',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [16, 29],
    lightSurfaceChroma: [7, 14],
    darkGroupedTone: [10, 13],
    darkCardGap: [4, 5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [31, 41],
    accentChroma: [56, 84],
    categoryChroma: [46, 76],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [31, 42],
    harmonizeWeight: 0.7,
  },
  // 12. 黑玻璃下沉底 + 有限邻近弧
  {
    id: 'recessedArc',
    categoryStrategy: 'analogousArc',
    surfaceMode: 'deepRecessed',
    visualFamily: 'arc',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [18, 32],
    lightSurfaceChroma: [7, 14],
    darkGroupedTone: [14, 19],
    darkCardGap: [-7, -5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 41],
    accentChroma: [58, 86],
    categoryChroma: [48, 78],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [31, 42],
    harmonizeWeight: 0.7,
  },
  // 13. 淡彩粉雾 + 柔和邻近弧
  {
    id: 'pastelMistArc',
    categoryStrategy: 'analogousArc',
    surfaceMode: 'tintedMist',
    visualFamily: 'arc',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [11, 19],
    lightSurfaceChroma: [8, 15],
    darkGroupedTone: [7, 12],
    darkCardGap: [5, 6],
    lightGroupedTone: [89, 93],
    lightCardGap: [6, 8],
    darkAccentTone: [55, 59],
    lightAccentTone: [33, 42],
    accentChroma: [42, 68],
    categoryChroma: [34, 58],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [33, 42],
    harmonizeWeight: 0.75,
  },
  // 14. 中性冷暖纸底 + 反差邻近弧
  {
    id: 'contrastArc',
    categoryStrategy: 'analogousArc',
    surfaceMode: 'softNeutral',
    visualFamily: 'arc',
    surfaceHueRelation: 'contrast',
    darkSurfaceChroma: [4, 10],
    lightSurfaceChroma: [3, 8],
    darkGroupedTone: [6, 10],
    darkCardGap: [6, 7],
    lightGroupedTone: [91, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [31, 41],
    accentChroma: [58, 86],
    categoryChroma: [48, 78],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [30, 42],
    harmonizeWeight: 0.65,
  },
  // 15. 中暗有色底 + Poline 极坐标弧
  {
    id: 'polineDeep',
    categoryStrategy: 'poline',
    surfaceMode: 'deepTinted',
    visualFamily: 'arc',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [15, 27],
    lightSurfaceChroma: [7, 14],
    darkGroupedTone: [10, 13],
    darkCardGap: [4, 5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [56, 86],
    categoryChroma: [48, 78],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [30, 42],
    harmonizeWeight: 0.7,
  },
  // 16. OLED 纯黑 + 120° 三色均衡
  {
    id: 'oledTriad',
    categoryStrategy: 'triadic',
    surfaceMode: 'oledBlack',
    visualFamily: 'triad',
    surfaceHueRelation: 'neutral',
    darkSurfaceChroma: [0, 4],
    lightSurfaceChroma: [0, 3],
    darkGroupedTone: [0, 2],
    darkCardGap: [8, 10],
    lightGroupedTone: [91, 95],
    lightCardGap: [-3, -2],
    darkAccentTone: [55, 59],
    lightAccentTone: [33, 43],
    accentChroma: [62, 90],
    categoryChroma: [56, 84],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.6,
  },
  // 17. 中暗有色底 + ±150° 分裂互补
  {
    id: 'deepSplit',
    categoryStrategy: 'splitComplementary',
    surfaceMode: 'deepTinted',
    visualFamily: 'triad',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [16, 28],
    lightSurfaceChroma: [7, 13],
    darkGroupedTone: [10, 13],
    darkCardGap: [4, 5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [33, 43],
    accentChroma: [64, 90],
    categoryChroma: [50, 82],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.65,
  },
  // 18. 黑玻璃下沉底 + 四色矩形
  {
    id: 'recessedTetrad',
    categoryStrategy: 'tetradic',
    surfaceMode: 'deepRecessed',
    visualFamily: 'triad',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [18, 30],
    lightSurfaceChroma: [7, 13],
    darkGroupedTone: [14, 19],
    darkCardGap: [-7, -5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [32, 43],
    accentChroma: [58, 88],
    categoryChroma: [48, 80],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [31, 42],
    harmonizeWeight: 0.65,
  },
  // 19. 淡彩雾底 + 柔和分裂互补
  {
    id: 'mistSplit',
    categoryStrategy: 'splitComplementary',
    surfaceMode: 'tintedMist',
    visualFamily: 'triad',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [11, 19],
    lightSurfaceChroma: [8, 14],
    darkGroupedTone: [7, 12],
    darkCardGap: [5, 6],
    lightGroupedTone: [89, 93],
    lightCardGap: [6, 8],
    darkAccentTone: [55, 59],
    lightAccentTone: [33, 43],
    accentChroma: [52, 78],
    categoryChroma: [42, 70],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.7,
  },
  // 20. 电影冷暖对冲（中暗有色反差底）
  {
    id: 'warmCoolCinema',
    categoryStrategy: 'warmCool',
    surfaceMode: 'deepTinted',
    visualFamily: 'triad',
    surfaceHueRelation: 'contrast',
    darkSurfaceChroma: [16, 28],
    lightSurfaceChroma: [7, 14],
    darkGroupedTone: [10, 13],
    darkCardGap: [4, 5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [60, 90],
    categoryChroma: [48, 78],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [31, 41],
    harmonizeWeight: 0.6,
  },
  // 21. 温润灰纸 + 冷暖分裂
  {
    id: 'warmCoolPaper',
    categoryStrategy: 'warmCool',
    surfaceMode: 'softNeutral',
    visualFamily: 'triad',
    surfaceHueRelation: 'contrast',
    darkSurfaceChroma: [4, 10],
    lightSurfaceChroma: [3, 8],
    darkGroupedTone: [6, 10],
    darkCardGap: [6, 7],
    lightGroupedTone: [91, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [56, 86],
    categoryChroma: [44, 74],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [31, 41],
    harmonizeWeight: 0.6,
  },
  // 22. OLED 纯黑 + 鲜明单色阶（全色相自由）
  {
    id: 'oledMono',
    categoryStrategy: 'chromaticMono',
    surfaceMode: 'oledBlack',
    visualFamily: 'mono',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [0, 4],
    lightSurfaceChroma: [0, 3],
    darkGroupedTone: [0, 2],
    darkCardGap: [8, 10],
    lightGroupedTone: [91, 95],
    lightCardGap: [-3, -2],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [60, 90],
    categoryChroma: [48, 82],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [29, 43],
    harmonizeWeight: 0.5,
  },
  // 23. 深邃丝绒单色（黑玻璃下沉底 + 全色相单色阶）
  {
    id: 'deepVelvetMono',
    categoryStrategy: 'chromaticMono',
    surfaceMode: 'deepRecessed',
    visualFamily: 'mono',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [18, 30],
    lightSurfaceChroma: [7, 13],
    darkGroupedTone: [14, 19],
    darkCardGap: [-7, -5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [52, 82],
    categoryChroma: [40, 74],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [29, 43],
    harmonizeWeight: 0.5,
  },
  // 24. 淡彩粉雾单色（全色相马卡龙/矿物单色阶）
  {
    id: 'mistPastelMono',
    categoryStrategy: 'chromaticMono',
    surfaceMode: 'tintedMist',
    visualFamily: 'mono',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [11, 19],
    lightSurfaceChroma: [8, 14],
    darkGroupedTone: [7, 12],
    darkCardGap: [5, 6],
    lightGroupedTone: [89, 93],
    lightCardGap: [6, 8],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [42, 68],
    categoryChroma: [32, 58],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [30, 42],
    harmonizeWeight: 0.5,
  },
  // 25. 瑞士海报反色单色（白纸冷灰卡 + 饱和单色阶）
  {
    id: 'swissPosterMono',
    categoryStrategy: 'chromaticMono',
    surfaceMode: 'whitePageInverted',
    visualFamily: 'mono',
    surfaceHueRelation: 'neutral',
    darkSurfaceChroma: [2, 6],
    lightSurfaceChroma: [1, 4],
    darkGroupedTone: [2, 5],
    darkCardGap: [7, 9],
    lightGroupedTone: [99, 100],
    lightCardGap: [-3, -2],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [62, 90],
    categoryChroma: [56, 86],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [28, 42],
    harmonizeWeight: 0.5,
  },
  // 26. 鲜艳玻璃单色（全色环黑玻璃底 + 轻霜白底 + 同色单色阶）
  {
    id: 'vividMonoGlass',
    categoryStrategy: 'chromaticMono',
    surfaceMode: 'vividGlass',
    visualFamily: 'mono',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [48, 76],
    lightSurfaceChroma: [14, 24],
    darkGroupedTone: [18, 25],
    darkCardGap: [-10, -7],
    lightGroupedTone: [88, 93],
    lightCardGap: [5, 7],
    darkAccentTone: [54, 59],
    lightAccentTone: [28, 42],
    accentChroma: [60, 90],
    categoryChroma: [52, 82],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [30, 43],
    harmonizeWeight: 0.5,
  },
  // 27. 极简白纸 / 工程蓝图（全冷色系自由方位，白纸灰卡）
  {
    id: 'paperBlueprint',
    categoryStrategy: 'blueprint',
    surfaceMode: 'whitePageInverted',
    visualFamily: 'mono',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [10, 18],
    lightSurfaceChroma: [3, 7],
    darkGroupedTone: [4, 8],
    darkCardGap: [6, 7],
    lightGroupedTone: [99, 100],
    lightCardGap: [-3, -2],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [60, 88],
    categoryChroma: [22, 40],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [28, 42],
    harmonizeWeight: 0.5,
  },
  // 28. 赛博夜城（4 簇特调：品红 / 电青 / 紫外 / 激光绿 + 整组旋转）
  {
    id: 'cyberpunkNeon',
    categoryStrategy: 'curated',
    surfaceMode: 'deepRecessed',
    visualFamily: 'curated',
    surfaceHueRelation: 'same',
    heroHues: [332, 202, 264, 142],
    curatedHues: {
      blue: 202,
      green: 142,
      orange: 332,
      purple: 264,
      red: 342,
      cyan: 194,
      indigo: 274,
      teal: 162,
      yellow: 320,
    },
    darkSurfaceHueRange: [268, 304],
    lightSurfaceHueRange: [194, 232],
    darkSurfaceChroma: [18, 30],
    lightSurfaceChroma: [7, 13],
    darkGroupedTone: [14, 19],
    darkCardGap: [-7, -5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [56, 59],
    lightAccentTone: [32, 43],
    accentChroma: [70, 94],
    categoryChroma: [64, 88],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [33, 42],
    harmonizeWeight: 0.5,
  },
  // 29. 敦煌岩彩（4 簇矿物色：朱砂 / 青金石 / 石绿 / 赭黄 + 整组旋转）
  {
    id: 'dunhuangMineral',
    categoryStrategy: 'curated',
    surfaceMode: 'tintedMist',
    visualFamily: 'curated',
    surfaceHueRelation: 'same',
    heroHues: [248, 156, 58, 24],
    curatedHues: {
      blue: 248,
      green: 156,
      orange: 58,
      purple: 24,
      red: 34,
      cyan: 226,
      indigo: 262,
      teal: 168,
      yellow: 72,
    },
    darkSurfaceHueRange: [38, 68],
    lightSurfaceHueRange: [36, 62],
    darkSurfaceChroma: [11, 19],
    lightSurfaceChroma: [8, 14],
    darkGroupedTone: [7, 12],
    darkCardGap: [5, 6],
    lightGroupedTone: [89, 93],
    lightCardGap: [6, 8],
    darkAccentTone: [55, 59],
    lightAccentTone: [29, 40],
    accentChroma: [46, 68],
    categoryChroma: [40, 62],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [30, 40],
    harmonizeWeight: 0.6,
  },
  // 30. 极光非均匀多簇（覆盖 ~240° 扇区 + 留白区，告别全圆 9 色均分彩虹）
  {
    id: 'auroraMulti',
    categoryStrategy: 'multiCluster',
    surfaceMode: 'deepTinted',
    visualFamily: 'multi',
    surfaceHueRelation: 'same',
    darkSurfaceChroma: [16, 28],
    lightSurfaceChroma: [7, 13],
    darkGroupedTone: [10, 13],
    darkCardGap: [4, 5],
    lightGroupedTone: [90, 94],
    lightCardGap: [5, 7],
    darkAccentTone: [55, 59],
    lightAccentTone: [32, 42],
    accentChroma: [60, 88],
    categoryChroma: [52, 82],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.55,
  },
];

// 四色矩形、互补双色、纯单色阶、蓝图、冷暖对冲、双极与有限弧的 9 槽分布表
const TETRADIC_LEG_ORDER = [0, 2, 1, 3, 0, 2, 1, 3, 2] as const;
const TETRADIC_ANGLES = [0, 60, 180, 240] as const;
const TETRADIC_SPREADS = [0, -7, 7, -9, 9, 5, -5, 10, -4] as const;
const COMPLEMENTARY_LEG_ORDER = [0, 1, 0, 1, 0, 1, 0, 1, 1] as const;
const COMPLEMENTARY_SPREADS = [0, 0, -14, 14, 14, -14, -7, 7, 22] as const;
const CHROMATIC_MONO_HUE_SLOTS = [-14, 14, -7, 7, -18, 18, -3, 3, 11] as const;
const CHROMATIC_MONO_CHROMA_MULT = [1.15, 0.72, 0.96, 0.58, 0.88, 0.48, 1.06, 0.64, 0.82] as const;
const BLUEPRINT_OFFSET_SLOTS = [0, -24, 20, -12, 10, -30, 28, -6, 16] as const;
const WARM_COOL_MASK = [0, 1, 0, 0, 0, 1, 0, 1, 0] as const;
const WARM_COOL_OFFSETS = [0, -10, 18, -16, 10, 14, 28, -20, -26] as const;
const DUO_ACCENT_MASK = [0, 1, 0, 1, 0, 1, 0, 1, 0] as const;
const DUO_ACCENT_SPREADS = [0, 0, -15, 13, 15, -13, -7, 7, 20] as const;
const FOCAL_POP_SLOTS = new Set<number>([0, 1, 4]);
const FOCAL_ANCHOR_OFFSETS = [0, 0, -16, 12, 0, -8, 18, -22, 6] as const;
const FOCAL_POP_OFFSETS: Record<number, number> = { 0: 0, 1: 28, 4: -24 };
const ANALOGOUS_ARC_POSITIONS = [0.0, 0.74, 0.34, 0.98, 0.16, 0.56, 0.86, 0.45, 0.24] as const;
const MULTI_CLUSTER_OFFSETS = [0, 148, 72, 232, 24, 174, 96, 212, 48] as const;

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

// 30 套风格原型对应的英文材质/氛围词
const MOOD_ATMOSPHERE_WORDS: Record<string, readonly string[]> = {
  oledDuo: ['Obsidian', 'Onyx', 'Duo', 'Void', 'Eclipse', 'Noir'],
  deepTintedDuo: ['Velvet', 'Depths', 'Duotone', 'Dusk', 'Vault', 'Twin'],
  recessedContrastDuo: ['Shadow', 'Abyss', 'Mirror', 'Counter', 'Prism', 'Shift'],
  mistPaperDuo: ['Mist', 'Linen', 'Haze', 'Chalk', 'Cloud', 'Soft'],
  neutralPopDuo: ['Slate', 'Graphite', 'Switch', 'Axis', 'Stone', 'Mono'],
  vividGlassDuo: ['Glass', 'Crystal', 'Lens', 'Quartz', 'Glaze', 'Sheen'],
  oledFocal: ['Carbon', 'Spark', 'Accent', 'Flash', 'Beacon', 'Night'],
  slateFocal: ['Editorial', 'Ink', 'Ash', 'Pebble', 'Spot', 'Focus'],
  tintedFocal: ['Nocturne', 'Flare', 'Crown', 'Ember', 'Pulse', 'Depths'],
  industrialSignal: ['Signal', 'Titanium', 'Alloy', 'Chassis', 'Grid', 'Steel'],
  deepTintedArc: ['Tide', 'Drift', 'Lagoon', 'Horizon', 'Flow', 'Wave'],
  recessedArc: ['Curve', 'Trench', 'Orbit', 'Gradient', 'Sweep', 'Aura'],
  pastelMistArc: ['Dew', 'Silk', 'Sorbet', 'Morning', 'Breeze', 'Petal'],
  contrastArc: ['Folio', 'Vellum', 'Parchment', 'Draft', 'Canvas', 'Print'],
  polineDeep: ['Arc', 'Ribbon', 'Spline', 'Chord', 'Vector', 'Trace'],
  oledTriad: ['Triad', 'Facet', 'Mosaic', 'Bolt', 'Laser', 'Overdrive'],
  deepSplit: ['Clash', 'Edge', 'Vivid', 'Surge', 'Spectrum', 'Flare'],
  recessedTetrad: ['Quartet', 'Matrix', 'Tile', 'Weave', 'Lattice', 'Chamber'],
  mistSplit: ['Bloom', 'Whisper', 'Twilight', 'Pastel', 'Latte', 'Cloud'],
  warmCoolCinema: ['Cinema', 'Solstice', 'Mirage', 'Split', 'Reel', 'Frame'],
  warmCoolPaper: ['Sepia', 'Paper', 'Grain', 'Studio', 'Daylight', 'Sand'],
  oledMono: ['Monolith', 'Shade', 'Pure', 'Tone', 'Carbon', 'Beam'],
  deepVelvetMono: ['Velvet', 'Plush', 'Wash', 'Tint', 'Chamber', 'Study'],
  mistPastelMono: ['Macaron', 'Ceramic', 'Cream', 'Cloud', 'Feather', 'Foam'],
  swissPosterMono: ['Poster', 'Swiss', 'Bauhaus', 'Type', 'Press', 'Print'],
  vividMonoGlass: ['Lucite', 'Soda', 'Jelly', 'Luster', 'Enamel', 'Syrup'],
  paperBlueprint: ['Blueprint', 'Grid', 'Draft', 'Arch', 'Metric', 'Plan'],
  cyberpunkNeon: ['Cyberpunk', 'Synth', 'Hyper', 'Circuit', 'Arcade', 'Byte'],
  dunhuangMineral: ['Mineral', 'Fresco', 'Lacquer', 'Scroll', 'Pigment', 'Kiln'],
  auroraMulti: ['Aurora', 'Northern', 'Prism', 'Canopy', 'Meadow', 'Zenith'],
};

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

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(normalizeHue(a) - normalizeHue(b));
  return diff > 180 ? 360 - diff : diff;
}

/**
 * 将落入浊黄绿段的色相按位置平滑映射至两侧干净区，避免多个颜色撞成同一坨橄榄绿。
 */
function deflectHueBand(
  hue: number,
  lo: number,
  hi: number,
  outLo: number,
  outHi: number,
): number {
  const h = normalizeHue(hue);
  if (h < lo || h > hi) return h;
  const mid = (lo + hi) / 2;
  if (h < mid) {
    const t = (h - lo) / Math.max(1, mid - lo);
    return normalizeHue(outLo + t * (lo - 1 - outLo));
  }
  const t = (h - mid) / Math.max(1, hi - mid);
  return normalizeHue(hi + 1 + t * (outHi - (hi + 1)));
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

function labDist(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function chamferLab(
  A: ReadonlyArray<readonly [number, number, number]>,
  B: ReadonlyArray<readonly [number, number, number]>,
): number {
  let sum = 0;
  for (let i = 0; i < A.length; i += 1) {
    const a = A[i];
    let minD = Infinity;
    for (let j = 0; j < B.length; j += 1) {
      const d = labDist(a, B[j]);
      if (d < minD) minD = d;
    }
    sum += minD;
  }
  for (let j = 0; j < B.length; j += 1) {
    const b = B[j];
    let minD = Infinity;
    for (let i = 0; i < A.length; i += 1) {
      const d = labDist(b, A[i]);
      if (d < minD) minD = d;
    }
    sum += minD;
  }
  return sum / Math.max(1, A.length + B.length);
}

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

function recordRollFingerprint(fp: RollVisualFingerprint): void {
  recentRollFingerprints.push(fp);
  if (recentRollFingerprints.length > 26) recentRollFingerprints.shift();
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
    return normalizeHue(picked + randomRange(-16, 16));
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

type RollCharacterTier = 'inkDeep' | 'mutedMorandi' | 'balanced' | 'vividPop';

interface CharacterTierConfig {
  tier: RollCharacterTier;
  darkToneAnchor: number;
  lightToneAnchor: number;
  chromaMult: [number, number];
  chromaFloor: number;
  chromaCeil: number;
  lightAccentRange: [number, number];
}

const CHARACTER_TIERS: Record<RollCharacterTier, CharacterTierConfig> = {
  inkDeep: {
    tier: 'inkDeep',
    darkToneAnchor: 0.18,
    lightToneAnchor: 0.22,
    chromaMult: [0.88, 1.08],
    chromaFloor: 30,
    chromaCeil: 86,
    lightAccentRange: [32, 42],
  },
  mutedMorandi: {
    tier: 'mutedMorandi',
    darkToneAnchor: 0.56,
    lightToneAnchor: 0.62,
    chromaMult: [0.42, 0.58],
    chromaFloor: 20,
    chromaCeil: 38,
    lightAccentRange: [38, 48],
  },
  balanced: {
    tier: 'balanced',
    darkToneAnchor: 0.48,
    lightToneAnchor: 0.55,
    chromaMult: [0.88, 1.08],
    chromaFloor: 26,
    chromaCeil: 84,
    lightAccentRange: [38, 48],
  },
  vividPop: {
    tier: 'vividPop',
    darkToneAnchor: 0.8,
    lightToneAnchor: 0.84,
    chromaMult: [1.08, 1.3],
    chromaFloor: 56,
    chromaCeil: 92,
    lightAccentRange: [42, 52],
  },
};

const ROLL_TIER_POOL: readonly RollCharacterTier[] = [
  'inkDeep',
  'mutedMorandi',
  'balanced',
  'vividPop',
];

interface LightProfileMapping {
  surface: LightSurfaceArchetype;
  composition: LightCompositionStyle;
}

const LIGHT_PROFILE_BY_MOOD: Readonly<Record<string, LightProfileMapping>> = {
  oledDuo: { surface: 'nativeWhite', composition: 'risoDuoInk' },
  deepTintedDuo: { surface: 'tintedCanvas', composition: 'risoDuoInk' },
  recessedContrastDuo: { surface: 'editorialPaper', composition: 'risoDuoInk' },
  mistPaperDuo: { surface: 'editorialPaper', composition: 'gouacheEditorial' },
  neutralPopDuo: { surface: 'nativeWhite', composition: 'risoDuoInk' },
  vividGlassDuo: { surface: 'frostedGlass', composition: 'risoDuoInk' },
  oledFocal: { surface: 'nativeWhite', composition: 'inkPaper' },
  slateFocal: { surface: 'recessedTinted', composition: 'inkPaper' },
  tintedFocal: { surface: 'tintedCanvas', composition: 'inkPaper' },
  industrialSignal: { surface: 'recessedTinted', composition: 'inkPaper' },
  deepTintedArc: { surface: 'tintedCanvas', composition: 'daylightJewel' },
  recessedArc: { surface: 'recessedTinted', composition: 'daylightJewel' },
  pastelMistArc: { surface: 'editorialPaper', composition: 'gouacheEditorial' },
  contrastArc: { surface: 'recessedTinted', composition: 'gouacheEditorial' },
  polineDeep: { surface: 'frostedGlass', composition: 'gouacheEditorial' },
  oledTriad: { surface: 'nativeWhite', composition: 'daylightJewel' },
  deepSplit: { surface: 'tintedCanvas', composition: 'daylightJewel' },
  recessedTetrad: { surface: 'recessedTinted', composition: 'daylightJewel' },
  mistSplit: { surface: 'editorialPaper', composition: 'gouacheEditorial' },
  warmCoolCinema: { surface: 'tintedCanvas', composition: 'risoDuoInk' },
  warmCoolPaper: { surface: 'editorialPaper', composition: 'risoDuoInk' },
  oledMono: { surface: 'crispPrint', composition: 'inkPaper' },
  deepVelvetMono: { surface: 'recessedTinted', composition: 'gouacheEditorial' },
  mistPastelMono: { surface: 'editorialPaper', composition: 'gouacheEditorial' },
  swissPosterMono: { surface: 'crispPrint', composition: 'inkPaper' },
  vividMonoGlass: { surface: 'frostedGlass', composition: 'daylightJewel' },
  paperBlueprint: { surface: 'crispPrint', composition: 'inkPaper' },
  cyberpunkNeon: { surface: 'frostedGlass', composition: 'daylightJewel' },
  dunhuangMineral: { surface: 'editorialPaper', composition: 'gouacheEditorial' },
  auroraMulti: { surface: 'nativeWhite', composition: 'daylightJewel' },
};

function buildLightSurfacesForArchetype(
  archetype: LightSurfaceArchetype,
  surfaceHue: number,
): {
  lightPageHex: string;
  lightCardHex: string;
  lightTertHex: string;
  lightGroupedTone: number;
  lightCardTone: number;
  lightCustomBgTone: number;
} {
  if (archetype === 'nativeWhite') {
    const lightPageHex = '#F2F2F7';
    const lightTertHex = '#F6F6FA';
    const lightGroupedTone = Hct.fromInt(safeArgb(lightPageHex)).tone;
    return {
      lightPageHex,
      lightCardHex: '#FFFFFF',
      lightTertHex,
      lightGroupedTone,
      lightCardTone: 100,
      lightCustomBgTone: 100,
    };
  }

  if (archetype === 'crispPrint') {
    const safeStoneHue = deflectHueBand(surfaceHue, 50, 145, 22, 215);
    const stoneChroma = randomRange(2.0, 5.5);
    const rawPageTone = randomRange(92.4, 94.4);
    const lightPageHex = ensureLightPageSecondarySafe(
      formatSurfaceHctHex(safeStoneHue, stoneChroma, rawPageTone),
      safeStoneHue,
      stoneChroma,
      rawPageTone,
    );
    const lightGroupedTone = Hct.fromInt(safeArgb(lightPageHex)).tone;
    const lightTertHex = buildMidpointLightTertiaryHex(
      safeStoneHue,
      clamp(stoneChroma * 0.45, 0.8, 2.2),
      lightGroupedTone,
      100,
      0.52,
    );
    return {
      lightPageHex,
      lightCardHex: '#FFFFFF',
      lightTertHex,
      lightGroupedTone,
      lightCardTone: 100,
      lightCustomBgTone: 100,
    };
  }

  if (archetype === 'tintedCanvas') {
    const safeCanvasHue = deflectHueBand(surfaceHue, 86, 120, 64, 142);
    const canvasChroma = randomRange(PALETTE_POLICY.surface.lightTintedCanvas.chroma[0], 26);
    const rawPageTone = Math.max(
      75.8,
      randomRange(PALETTE_POLICY.surface.lightTintedCanvas.tone[0] - 0.2, 83.5),
    );
    const lightPageHex = ensureLightPageSecondarySafe(
      formatSurfaceHctHex(safeCanvasHue, canvasChroma, rawPageTone),
      safeCanvasHue,
      canvasChroma,
      rawPageTone,
    );
    const lightGroupedTone = Hct.fromInt(safeArgb(lightPageHex)).tone;
    const targetCardTone = randomRange(93.8, 94.9);
    const lightCardHex = formatLightTintedCardHctHex(
      safeCanvasHue,
      clamp(canvasChroma * 0.26, 3.2, 6.8),
      targetCardTone,
    );
    const lightCardTone = Hct.fromInt(safeArgb(lightCardHex)).tone;
    const lightTertHex = buildMidpointLightTertiaryHex(
      safeCanvasHue,
      clamp(canvasChroma * 0.46, 5, 12),
      lightGroupedTone,
      lightCardTone,
      0.54,
    );
    return {
      lightPageHex,
      lightCardHex,
      lightTertHex,
      lightGroupedTone,
      lightCardTone,
      lightCustomBgTone: lightCardTone,
    };
  }

  if (archetype === 'editorialPaper') {
    const safePaperHue = deflectHueBand(surfaceHue, 62, 128, 32, 148);
    const paperChroma = randomRange(8.0, 15.5);
    let rawPageTone = randomRange(81.5, 85.8);
    let lightPageHex = ensureLightPageSecondarySafe(
      formatSurfaceHctHex(safePaperHue, paperChroma, rawPageTone),
      safePaperHue,
      paperChroma,
      rawPageTone,
    );
    let lightGroupedTone = Hct.fromInt(safeArgb(lightPageHex)).tone;
    const cardHue =
      Math.random() < 0.45
        ? deflectHueBand(
            normalizeHue(safePaperHue + (Math.random() < 0.5 ? 1 : -1) * randomRange(20, 30)),
            62,
            128,
            32,
            148,
          )
        : safePaperHue;
    const targetCardTone = clamp(lightGroupedTone + randomRange(7.4, 9.6), 92.4, 94.6);
    const lightCardHex = formatLightTintedCardHctHex(
      cardHue,
      clamp(paperChroma * 0.48, 3.5, 8.5),
      targetCardTone,
    );
    const lightCardTone = Hct.fromInt(safeArgb(lightCardHex)).tone;
    while (lightCardTone - lightGroupedTone < 6.2 && rawPageTone > 77) {
      rawPageTone -= 0.5;
      lightPageHex = ensureLightPageSecondarySafe(
        formatSurfaceHctHex(safePaperHue, paperChroma, rawPageTone),
        safePaperHue,
        paperChroma,
        rawPageTone,
      );
      lightGroupedTone = Hct.fromInt(safeArgb(lightPageHex)).tone;
    }
    const lightTertHex = buildMidpointLightTertiaryHex(
      safePaperHue,
      clamp(paperChroma * 0.68, 4.5, 10.5),
      lightGroupedTone,
      lightCardTone,
      0.48,
    );
    return {
      lightPageHex,
      lightCardHex,
      lightTertHex,
      lightGroupedTone,
      lightCardTone,
      lightCustomBgTone: lightCardTone,
    };
  }

  if (archetype === 'recessedTinted') {
    const safeMorandiHue = deflectHueBand(surfaceHue, 78, 118, 52, 142);
    const pageChroma = randomRange(5.0, 10.5);
    let rawPageTone = randomRange(84.2, 87.8);
    let lightPageHex = ensureLightPageSecondarySafe(
      formatSurfaceHctHex(safeMorandiHue, pageChroma, rawPageTone),
      safeMorandiHue,
      pageChroma,
      rawPageTone,
    );
    let lightGroupedTone = Hct.fromInt(safeArgb(lightPageHex)).tone;
    const cardHue =
      Math.random() < 0.4
        ? normalizeHue(safeMorandiHue + (Math.random() < 0.5 ? 16 : -16))
        : safeMorandiHue;
    const lightCardHex = formatLightTintedCardHctHex(
      cardHue,
      clamp(pageChroma * 0.52, 2.5, 5.8),
      randomRange(94.0, 94.9),
    );
    const lightCardTone = Hct.fromInt(safeArgb(lightCardHex)).tone;
    while (lightCardTone - lightGroupedTone < 6.0 && rawPageTone > 79) {
      rawPageTone -= 0.5;
      lightPageHex = ensureLightPageSecondarySafe(
        formatSurfaceHctHex(safeMorandiHue, pageChroma, rawPageTone),
        safeMorandiHue,
        pageChroma,
        rawPageTone,
      );
      lightGroupedTone = Hct.fromInt(safeArgb(lightPageHex)).tone;
    }
    const lightTertHex = buildMidpointLightTertiaryHex(
      safeMorandiHue,
      clamp(pageChroma * 0.65, 3, 7.5),
      lightGroupedTone,
      lightCardTone,
      0.48,
    );
    return {
      lightPageHex,
      lightCardHex,
      lightTertHex,
      lightGroupedTone,
      lightCardTone,
      lightCustomBgTone: lightCardTone,
    };
  }

  // frostedGlass
  const safeGlassHue = deflectHueBand(surfaceHue, 86, 122, 62, 144);
  const rawGroupedTone = Math.round(
    randomRange(
      PALETTE_POLICY.surface.vividGlassLight.tone[0],
      PALETTE_POLICY.surface.vividGlassLight.tone[1] - 1,
    ),
  );
  const tamedLightChroma = randomRange(
    PALETTE_POLICY.surface.vividGlassLight.chroma[0],
    PALETTE_POLICY.surface.vividGlassLight.chroma[1],
  );
  const lightPageHex = ensureLightSecondarySafe(
    formatSurfaceHctHex(safeGlassHue, tamedLightChroma, rawGroupedTone),
    safeGlassHue,
    tamedLightChroma,
    rawGroupedTone,
  );
  const lightGroupedTone = Hct.fromInt(safeArgb(lightPageHex)).tone;
  const lightCardHex = solveLightGlassCardHex(lightPageHex, randomRange(98.2, 99.3));
  const lightCardTone = Hct.fromInt(safeArgb(lightCardHex)).tone;
  const lightTertHex = solveGlassHex(
    lightPageHex,
    '#FFFFFF',
    clamp(
      lightGroupedTone + (lightCardTone - lightGroupedTone) * 0.48,
      lightGroupedTone + 1.5,
      lightCardTone - 1.5,
    ),
  );
  return {
    lightPageHex,
    lightCardHex,
    lightTertHex,
    lightGroupedTone,
    lightCardTone,
    lightCustomBgTone: clamp(lightCardTone, 95, 99),
  };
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
    return {
      lightTargetHue: deflectHueBand(darkCand.targetHue, 64, 116, 42, 138),
      lightCatChroma: clamp(
        darkCand.catChroma * 0.72 + randomRange(-2, 4),
        36,
        60,
      ),
      lightBaseTone: randomRange(47, 57) - ANALOGOUS_TONE_SLOTS[slot] * 0.3,
    };
  }

  // daylightJewel: T48–60 峰值清透原彩
  return {
    lightTargetHue: deflectHueBand(darkCand.targetHue, 78, 112, 56, 134),
    lightCatChroma: clamp(Math.max(darkCand.catChroma, 44), 42, 84),
    lightBaseTone: randomRange(48, 58) - ANALOGOUS_TONE_SLOTS[slot] * 0.3,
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
    if (mood.categoryStrategy === 'curated' && (k === 'red' || k === 'yellow')) return false;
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
        paletteStrategy = 'multiCluster';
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
    mood.categoryStrategy === 'industrial' || mood.categoryStrategy === 'blueprint'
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
  const groupRotation = fixedGroupRotation();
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
      const curatedHue = mood.curatedHues?.[key] ?? band.center;
      targetHue = normalizeHue(curatedHue + groupRotation + randomRange(-5, 5));
      catChroma = applyTierChroma(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] * rollChromaScale + randomRange(-5, 5),
        Math.max(26, mood.categoryChroma[0] - 4),
        92,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        MULTI_HUE_CONTRAST_STEPS[slot] * 0.45;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        MULTI_HUE_CONTRAST_STEPS[slot] * 0.55;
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
 * using perceptual farthest-point sampling across 30 boundary-compliant archetypes.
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
  const candidateCount = recentRollFingerprints.length === 0 ? 1 : 16;
  const startOffset = Math.floor(Math.random() * eligibleIndices.length);

  let bestIdxInBag = eligibleIndices[startOffset];
  let bestBlueprint: RollBlueprint | null = null;
  let bestScore = -Infinity;

  for (let c = 0; c < candidateCount; c += 1) {
    const bagIdx = eligibleIndices[(startOffset + c) % eligibleIndices.length];
    const mood = moodBag[bagIdx] ?? ROLL_MOODS[0];
    const bp = buildRollBlueprint(mood, theme, locks, backgroundModes);
    let score = scoreFingerprintAgainstHistory(bp.fingerprint, rollScope);
    if (Number.isFinite(score)) {
      if (!recentVisualFamilies.includes(mood.visualFamily)) score += 2.5;
      if (!recentSurfaceModes.includes(mood.surfaceMode)) score += 1.5;
    }
    if (!bestBlueprint || score > bestScore) {
      bestScore = score;
      bestBlueprint = bp;
      bestIdxInBag = bagIdx;
    }
  }

  const chosen = bestBlueprint!;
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
    minChromaFloor: lightComposition === 'inkPaper' ? 8 : undefined,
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
