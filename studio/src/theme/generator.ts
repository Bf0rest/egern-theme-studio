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
export type SeedSource = 'custom' | 'background' | 'random';
export type SurfaceStyle =
  | 'keep'
  | 'standard'
  | 'highContrast'
  | 'softMist'
  | 'vividGlass';
export type PaletteStrategy =
  | 'semantic'
  | 'analogous'
  | 'chromaticMono'
  | 'triadic'
  | 'splitComplementary'
  | 'warmCool'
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
  /** 这些锚点属于哪个配方；只有策略/浓淡都没变时才拿来复现 */
  paletteStrategy: PaletteStrategy;
  intensity: PaletteIntensity;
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

export interface RollThemeResult {
  theme: ThemeState;
  recipe: ThemeRecipeSnapshot;
  moodId: string;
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

function safeLighter(tone: number, ratio: number, fallback: number): number {
  const result = Contrast.lighter(tone, ratio);
  return result >= 0 ? result : fallback;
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

/**
 * accent 与红/绿语义锚拉开距离（ΔE ≥ 6）：朝远离更近那个锚的方向小步转色相。
 * 语义色优先，accent 让路。
 */
function separateAccentFromAnchors(
  accentHex: string,
  anchors: string[],
  minGap = 6,
): string {
  let hex = accentHex;
  for (let step = 0; step < 14; step += 1) {
    const gaps = anchors
      .filter(Boolean)
      .map((anchor) => ({ gap: labDeltaE76(hex, anchor), anchor }));
    if (gaps.length === 0) return hex;
    const nearest = gaps.reduce((a, b) => (a.gap <= b.gap ? a : b));
    if (nearest.gap >= minGap) return hex;
    const current = Hct.fromInt(safeArgb(hex));
    const target = Hct.fromInt(safeArgb(nearest.anchor));
    const away = ((current.hue - target.hue + 540) % 360) - 180 >= 0 ? 1 : -1;
    hex = formatHctHex(
      normalizeHue(current.hue + away * 2),
      current.chroma,
      current.tone,
    );
  }
  return hex;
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
  if (Math.max(r, g, b) - Math.min(r, g, b) > PALETTE_POLICY.lightCard.maxRgbSpread) {
    return formatSurfaceHctHex(safeHue, 0, safeTone);
  }
  return hex;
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

/** 历史明度骨架区间（mood 给的 targetTone 都落在其中），用于线性映射到新窗口。 */
const LEGACY_TONE_SPAN: Record<Mode, { lo: number; hi: number }> =
  PALETTE_POLICY.tone.legacySpan;

/** 新窗口的最大高度：过宽的阶梯会让类别色看起来像"深浅色卡"而不是同层级的分类色。 */
const TONE_WINDOW_MAX_SPAN: Record<Mode, number> = PALETTE_POLICY.tone.windowMaxSpan;

/** 浅色「雾纸」档的暖白卡片底：Lab C*≈1.2 / b*≈1.2，比纯白暖一点但不至于读出泛黄。 */
const LIGHT_CARD_WARM_HEX = PALETTE_POLICY.lightCard.warmHex;

const toneWindowCache = new Map<string, { lo: number; hi: number } | null>();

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
  for (let t = 8; t <= 92; t += 0.5) {
    const hex = formatHctHex(254, 60, t);
    if (contrastRatio(hex, surfaces.cardHex) < cardMinRatio(mode)) continue;
    if (chartOnTertiaryRatio(hex, surfaces.tertiaryHex) < 3.05) continue;
    if (tagContrastRatio(hex, surfaces.rootBgHex, mode) < tagMinRatio(mode)) continue;
    if (needsWhiteIcon && contrastRatio('#FFFFFF', hex) < ICON_MIN_RATIO) continue;
    pass.push(t);
  }

  let result: { lo: number; hi: number } | null = null;
  if (pass.length) {
    const lo0 = pass[0];
    const hi0 = pass[pass.length - 1];
    const maxSpan = TONE_WINDOW_MAX_SPAN[mode];
    // 深色以底面下限为锚（向下贴地板），浅色以天花板为锚（向上贴天花板），
    // 避免同一副骨架里出现"近白/近黑"的离群分类色。
    const lo = mode === 'dark' ? lo0 : Math.max(lo0, hi0 - maxSpan);
    const hi = mode === 'dark' ? Math.min(hi0, lo0 + maxSpan) : hi0;
    result = { lo, hi };
  }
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
): { lo: number; hi: number } | null {
  const win = resolveToneWindow(surfaces, mode, needsWhiteIcon);
  if (!win) return null;
  const span = win.hi - win.lo;
  const width = Math.min(span, PALETTE_POLICY.tone.subWindowWidth[mode]);
  const lo = win.lo + (span - width) * Math.random();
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
    const nextTone = pushDarker ? tone - toneStep : tone + toneStep;
    if (nextTone < minTone || nextTone > maxTone) break;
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
  // 轻移到干净暖金（84°）或嫩叶绿（116°）即可保持鲜活同时守住 3.0:1 白图标对比。
  const safeHue =
    needsWhiteIcon && rawHue >= 89 && rawHue <= 112
      ? rawHue < 100
        ? 84
        : 116
      : rawHue;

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
    if (chartOnTertiaryRatio(hex, surfaces.tertiaryHex) < 3.05) return false;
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

  // 深色模式下若仍未满足工具页白图标 3.0:1，且向下微调仍能维持 card ≥ 4.5 & tertiary ≥ 3.05，则回落到最佳甜蜜点
  if (needsWhiteIcon && contrastRatio('#FFFFFF', candidate) < 3.02) {
    for (let i = 0; i < 16; i += 1) {
      const lowerTone = tone - 1;
      if (lowerTone < 50) break;
      const trial = formatHctHex(safeHue, currentChroma, lowerTone);
      if (
        contrastRatio(trial, surfaces.cardHex) >= safeCardRatio &&
        chartOnTertiaryRatio(trial, surfaces.tertiaryHex) >= 3.05
      ) {
        tone = lowerTone;
        candidate = trial;
        if (contrastRatio('#FFFFFF', candidate) >= 3.02) break;
      } else {
        break;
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
  // 避开 DislikeAnalyzer 的暗黄绿弹跳区（89°–112°），避免深色 accent 被弹至 tone 70 导致按钮白字跌破 3:1
  const safeHue =
    rawHue >= 89 && rawHue <= 112 ? (rawHue < 100 ? 84 : 116) : rawHue;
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
  let safeHue = normalizeHue(hue);
  if (safeHue >= 68 && safeHue <= 114) {
    safeHue = safeHue < 91 ? 56 : 132;
  }
  let candidate = formatHctHexWithContrast(
    safeHue,
    chroma,
    clamp(preferredTone, 34, 54),
    '#FFFFFF',
    3.6,
    'light',
  );
  const cardIsLight = contrastRatio('#000000', cardHex) >= 6;
  const needsDarkerForBtn =
    contrastRatio('#FFFFFF', compositeHex(candidate, 0.92, pageHex)) < 3.4;
  const needsDarkerForTab = contrastRatio(candidate, lightTabBarHex) < 3.6;
  const needsDarkerForCard = cardIsLight && contrastRatio(candidate, cardHex) < 3.6;

  if (needsDarkerForBtn || needsDarkerForTab || needsDarkerForCard) {
    const startHct = Hct.fromInt(safeArgb(candidate));
    for (let t = startHct.tone; t >= 14; t -= 1.5) {
      const trial = formatHctHex(startHct.hue, startHct.chroma, t);
      const okBtn =
        contrastRatio('#FFFFFF', trial) >= 3.4 &&
        contrastRatio('#FFFFFF', compositeHex(trial, 0.92, pageHex)) >= 3.35;
      const okTab = contrastRatio(trial, lightTabBarHex) >= 3.6;
      const okCard = !cardIsLight || contrastRatio(trial, cardHex) >= 3.6;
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
  const safeHue =
    needsWhiteIcon && rawHue >= 89 && rawHue <= 112
      ? rawHue < 100
        ? 84
        : 116
      : rawHue;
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

  const meetsTarget = (hex: string): boolean => {
    if (contrastRatio(hex, surfaces.cardHex) < safeTarget) return false;
    if (chartOnTertiaryRatio(hex, surfaces.tertiaryHex) < 3.05) {
      // 仅当在 tertiary 上物理可达 3.05 时才要求
      const tertCeiling = pushDarker
        ? contrastRatio('#000000', surfaces.tertiaryHex)
        : contrastRatio('#FFFFFF', surfaces.tertiaryHex);
      if (tertCeiling >= 4.0) return false;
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

  const fallbackTarget = needsWhiteIcon ? cardFloor : safeTarget;
  if (toneOffset === 0 && contrastRatio(candidate, surfaces.cardHex) < fallbackTarget) {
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
    toneOffset === 0 &&
    contrastRatio('#FFFFFF', candidate) < ICON_MIN_RATIO
  ) {
    let iconTone = Hct.fromInt(safeArgb(candidate)).tone;
    for (let i = 0; i < 16; i += 1) {
      const lowerTone = iconTone - 1;
      if (lowerTone < 50) break;
      const trial = formatHctHex(safeHue, workingChroma, lowerTone);
      if (
        contrastRatio(trial, surfaces.cardHex) >= cardFloor &&
        chartOnTertiaryRatio(trial, surfaces.tertiaryHex) >= 3.05
      ) {
        iconTone = lowerTone;
        candidate = trial;
        if (contrastRatio('#FFFFFF', candidate) >= ICON_MIN_RATIO) break;
      } else {
        break;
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
  },
): void {
  const {
    lockedSemanticKeys,
    adoptedSemanticKeys,
    preserveHueFamily,
    minAdjacentDeltaE,
    minPairDeltaE,
    targetContrast,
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
    for (const dh of hueSteps) {
      for (const dt of toneSteps) {
        for (const dc of chromaSteps) {
          if (dh === 0 && dt === 0 && dc === 0) continue;
          perturbations.push({
            dh,
            dt,
            dc,
            mag: Math.abs(dh) / 8 + Math.abs(dt) / 4 + Math.abs(dc) / 12,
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
                  : 24,
            92,
          );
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
                  baseHct.tone + dt,
                )
              : formatCategoryHexForHierarchy(
                  key,
                  nextHue,
                  nextChroma,
                  baseHct.tone + dt,
                  surfaces,
                  mode,
                  isSemanticLocked && key === 'red',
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
  const chromaToneBias = chromaShift > 0 ? -Math.min(2.4, chromaShift * 0.06) : 0;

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
    const windowTone = toneWin.lo + (toneWin.hi - toneWin.lo) * frac;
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
    const safeHue =
      variedHue >= 86 && variedHue <= 122
        ? variedHue < 104
          ? 76
          : 132
        : variedHue;
    if (mode === 'dark') {
      const chromaRange = profile.vividDarkSurfaceChroma;
      const chroma = chromaRange[0] + r2 * (chromaRange[1] - chromaRange[0]);
      const pageTone = clamp(22 + r1 * 8 + lightnessShift * 0.25, 18, 32);
      const pageHex = formatSurfaceHctHex(safeHue, chroma, pageTone);
      return {
        pageHex,
        cardHex: solveGlassHex(pageHex, '#000000', 10 + r2 * 3),
        tertiaryHex: solveGlassHex(pageHex, '#000000', 4.2 + r1 * 1.8),
      };
    }
    const chromaRange = profile.vividLightSurfaceChroma;
    const chroma = chromaRange[0] + r2 * (chromaRange[1] - chromaRange[0]);
    const pageTone = clamp(72 + r1 * 14 + lightnessShift * 0.25, 68, 86);
    const pageHex = formatSurfaceHctHex(safeHue, chroma, pageTone);
    return {
      pageHex,
      cardHex: solveLightGlassCardHex(pageHex, 94.5 + r2 * 3),
      tertiaryHex: solveGlassHex(pageHex, '#FFFFFF', 87.5 + r1 * 3.5),
    };
  }

  if (surfaceStyle === 'highContrast') {
    if (mode === 'dark') {
      const chroma = r1 * 4;
      const pageTone = clamp(Math.round(r1 * 2 + Math.max(0, lightnessShift * 0.15)), 0, 4);
      const cardTone = clamp(8 + Math.round(r2 * 4 + lightnessShift * 0.2), 8, 14);
      const tertiaryTone = clamp(cardTone + 6, 14, 21);
      return {
        pageHex: formatSurfaceHctHex(variedHue, chroma, pageTone),
        cardHex: formatSurfaceHctHex(variedHue, chroma, cardTone),
        tertiaryHex: formatSurfaceHctHex(variedHue, chroma, tertiaryTone),
      };
    }
    const chroma = r1 * 5;
    const cardTone = clamp(96 + Math.round(r1 * 1.5), 95.5, 97.5);
    const tertiaryTone = clamp(88 + Math.round(r2 * 3), 87, 91);
    return {
      pageHex: '#FFFFFF',
      cardHex: formatLightCardHctHex(variedHue, chroma * 0.85, cardTone, 0.2),
      tertiaryHex: formatLightCardHctHex(variedHue, chroma, tertiaryTone),
    };
  }

  if (surfaceStyle === 'softMist') {
    if (mode === 'dark') {
      const chroma = 6 + r2 * 6;
      const pageTone = clamp(7 + Math.round(r1 * 3 + lightnessShift * 0.2), 5, 11);
      const cardTone = clamp(pageTone + 5 + Math.round(r2), 11, 16);
      const tertiaryTone = clamp(cardTone + 6, 17, 23);
      return {
        pageHex: formatSurfaceHctHex(variedHue, chroma, pageTone),
        cardHex: formatSurfaceHctHex(variedHue, chroma, cardTone),
        tertiaryHex: formatSurfaceHctHex(variedHue, chroma, tertiaryTone),
      };
    }
    const darkMidSoft = (profile.darkSurfaceChroma[0] + profile.darkSurfaceChroma[1]) / 2;
    const chroma =
      clamp(
        darkMidSoft * PALETTE_POLICY.roll.dualMode.softMistFactor,
        2.5,
        PALETTE_POLICY.roll.dualMode.softMistCap,
      ) +
      r2 * 2;
    // 雾纸档页面保持柔和明度，卡片明度由暖白常量固定（不再随 r2 下探）
    const pageTone = clamp(88 + Math.round(r1 * 6 + lightnessShift * 0.15), 86, 95);
    const tertiaryTone = clamp(pageTone - 3 - Math.round(r2), 83, 91);
    return {
      pageHex: formatSurfaceHctHex(variedHue, chroma, pageTone),
      // 雾纸档保留极轻暖白，这是唯一允许卡片带温度的一档（实测在 iPhone 上可接受）
      cardHex: LIGHT_CARD_WARM_HEX,
      tertiaryHex: formatSurfaceHctHex(variedHue, chroma, tertiaryTone),
    };
  }

  // standard
  if (mode === 'dark') {
    const chromaRange = profile.darkSurfaceChroma;
    const chroma = chromaRange[0] + r2 * (chromaRange[1] - chromaRange[0]);
    const pageTone = clamp(3 + Math.round(r1 * 4 + lightnessShift * 0.2), 1, 9);
    const cardTone = clamp(pageTone + 6 + Math.round(r2), 8, 16);
    const tertiaryTone = clamp(cardTone + 6 + Math.round(r1 * 2), 14, 23);
    return {
      pageHex: formatSurfaceHctHex(variedHue, chroma, pageTone),
      cardHex: formatSurfaceHctHex(variedHue, chroma, cardTone),
      tertiaryHex: formatSurfaceHctHex(variedHue, chroma, tertiaryTone),
    };
  }

  // 双模联动：浅色页面彩度由深色档推导（同一彩度在高明度上会显得浓得多）
  const darkMid = (profile.darkSurfaceChroma[0] + profile.darkSurfaceChroma[1]) / 2;
  const chroma =
    clamp(
      darkMid * PALETTE_POLICY.roll.dualMode.lightChromaFromDark,
      1.8,
      PALETTE_POLICY.roll.dualMode.lightChromaCap,
    ) +
    r2 * 1.5;
  const pageTone = clamp(88 + Math.round(r1 * 7 + lightnessShift * 0.15), 86, 96);
  const cardTone = clamp(pageTone + 5 + Math.round(r2 * 2), 97.5, 100);
  const tertiaryTone = clamp(pageTone - 3 - Math.round(r2), 84, 92);
  return {
    pageHex: formatSurfaceHctHex(variedHue, chroma, pageTone),
    cardHex: formatLightCardHctHex(variedHue, chroma * 0.45, cardTone, 0.25),
    tertiaryHex: formatSurfaceHctHex(variedHue, chroma, tertiaryTone),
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
    semanticLockKeys = [],
    lightnessShift,
    chromaShift,
    locks,
    variation,
    slotAnchors,
  } = input;

  // 首帧延续：策略、浓淡、明度/彩度微调都没变且未换批时，按 roll 的实际色复现，
  // 而不是用压缩配方重新推导。任何一项改变都会让 anchors 失效、回到法则推导。
  const replayAnchors =
    slotAnchors &&
    slotAnchors.paletteStrategy === paletteStrategy &&
    slotAnchors.intensity === intensity &&
    slotAnchors.surfacesHash === surfaceFingerprint(theme.colors) &&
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
  } else if (seedSource === 'random') {
    seedHue = pseudoRandom(`recipe:hue:${mode}`, variation + 11) * 360;
    analogousBaseChroma = profile.baseChroma;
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
  if (
    (surfaceStyle === 'vividGlass' || paletteStrategy === 'chromaticMono') &&
    seedHue >= 86 &&
    seedHue <= 122
  ) {
    seedHue = seedHue < 104 ? 76 : 132;
  }

  const isSeedWarm = seedHue < 120 || seedHue >= 300;
  const warmCoolSurfaceHue = normalizeHue(
    (isSeedWarm ? 222 : 34) +
      (pseudoRandom(`recipe:wch:${mode}`, variation) - 0.5) * 44,
  );

  const shouldDeriveSurfaces =
    surfaceStyle !== 'keep' && !preserveSurfaces && seedSource !== 'background';
  if (shouldDeriveSurfaces) {
    const surfaceHue =
      paletteStrategy === 'warmCool'
        ? warmCoolSurfaceHue
        : paletteStrategy === 'industrial'
          ? 225
          : seedHue;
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
          lightnessShift * 0.02,
      );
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
          (analogousBaseChroma * SLOT_CHROMA_SCALES[effSlot] + chromaJitter) * chromaMult,
          profile.minCatChroma,
          profile.maxCatChroma,
        );
      } else if (paletteStrategy === 'chromaticMono') {
        hue = normalizeHue(seedHue + CHROMATIC_MONO_HUE_SLOTS[effSlot] + hueJitter * 0.35);
        chroma = clamp(
          (profile.baseChroma * CHROMATIC_MONO_CHROMA_MULT[effSlot] + chromaJitter * 0.55) *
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
          (Math.max(profile.baseChroma, 44) * SLOT_CHROMA_SCALES[effSlot] + chromaJitter) *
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
          (Math.max(profile.baseChroma, 46) * SLOT_CHROMA_SCALES[effSlot] + chromaJitter) *
            chromaMult,
          profile.minCatChroma,
          profile.maxCatChroma,
        );
      } else if (paletteStrategy === 'warmCool') {
        const anchorHue = WARM_COOL_MASK[effSlot] === 1 ? warmCoolSurfaceHue : seedHue;
        hue = normalizeHue(anchorHue + WARM_COOL_OFFSETS[effSlot] + hueJitter * 0.75);
        chroma = clamp(
          (profile.baseChroma * SLOT_CHROMA_SCALES[effSlot] + chromaJitter) * chromaMult,
          profile.minCatChroma,
          profile.maxCatChroma,
        );
      } else if (paletteStrategy === 'poline') {
        const pt = polinePoints[effSlot];
        hue = normalizeHue(pt.hue + hueJitter * 0.6);
        chroma = clamp(
          (pt.chroma * (profile.baseChroma / 58) + chromaJitter * 0.65) * chromaMult,
          profile.minCatChroma,
          profile.maxCatChroma,
        );
        step = clamp((pt.toneShift + 5) * 0.1, 0, 1.15);
      } else {
        // industrial
        hue = normalizeHue(225 + (effSlot - 4) * 5 + hueJitter * 0.45);
        chroma = clamp(
          (14 * INDUSTRIAL_CHROMA_MULT[effSlot] + chromaJitter * 0.35) * chromaMult,
          4,
          24,
        );
        step = MONO_CONTRAST_STEPS[effSlot];
      }

      // 明度阶梯改为窗口内的 tone 档位（对比度只作下限），不再是"4.5 + 档位"的比值阶梯
      const ladder = ladderTone(
        step,
        isMonoLike ? 2.8 : 1.15,
        surfaces,
        mode,
        mode === 'dark' && TOOLS_WHITE_ICON_KEYS.has(key),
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

    if (lightnessShift === 0) {
      enforcePaletteDistinctness(working, surfaces, mode, immutable, {
        lockedSemanticKeys: lockedSemanticSet,
        preserveHueFamily: isMonoLike,
        minAdjacentDeltaE: isMonoLike
          ? PALETTE_POLICY.distinctness.panel.adjacent.mono
          : PALETTE_POLICY.distinctness.panel.adjacent.default,
        minPairDeltaE: isMonoLike
          ? PALETTE_POLICY.distinctness.panel.pair.mono
          : PALETTE_POLICY.distinctness.panel.pair.default,
        targetContrast: 4.5,
      });
    }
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

  if (syncAccent) {
    const varStep = Math.abs(Math.trunc(variation));
    let accentHue = seedHue;
    if (paletteStrategy === 'industrial') {
      accentHue = 225;
    } else if (paletteStrategy === 'splitComplementary') {
      const scOffsets = [150, 210, 0];
      accentHue = normalizeHue(seedHue + scOffsets[varStep % 3]);
    } else if (paletteStrategy === 'triadic') {
      accentHue = normalizeHue(seedHue + (varStep % 3) * 120);
    } else if (paletteStrategy === 'warmCool' && varStep % 2 === 1) {
      accentHue = warmCoolSurfaceHue;
    } else if (paletteStrategy === 'analogous' && variation > 0) {
      const aSet = new TemperatureCache(sourceHct).analogous(9, 12);
      accentHue = aSet[varStep % aSet.length]?.hue ?? seedHue;
    } else if (paletteStrategy === 'poline' && variation > 0) {
      const pPts = samplePolineAnchors(seedHue, Math.max(profile.baseChroma, 48), variation);
      accentHue = pPts[varStep % pPts.length]?.hue ?? seedHue;
    }
    if (accentHue >= 88 && accentHue <= 114) {
      accentHue = accentHue < 101 ? 78 : 124;
    }
    const accentChroma =
      paletteStrategy === 'industrial'
        ? clamp(22 * chromaMult, 14, 34)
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
    // 面板联动 accent 时同样给红/绿让路（与 roll 一致）
    output.accent = {
      [mode]: separateAccentFromAnchors(solvedAccent, [
        working.red,
        working.green,
      ]),
    };
  }

  return output;
}

type RollCategoryStrategy =
  | 'semantic'
  | 'semanticWarm'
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

type RollSurfaceMode = 'standard' | 'vividGlass' | 'whitePageInverted';

interface RollMoodProfile {
  id: string;
  categoryStrategy: RollCategoryStrategy;
  surfaceMode?: RollSurfaceMode;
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
  // 1. OLED 极暗高对比 + 锐利高饱和语义色
  {
    id: 'oledVivid',
    categoryStrategy: 'semantic',
    darkSurfaceChroma: [0, 5],
    lightSurfaceChroma: [0, 4],
    darkGroupedTone: [0, 2],
    darkCardGap: [7, 10],
    lightGroupedTone: [94, 96],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [36, 44],
    accentChroma: [68, 96],
    categoryChroma: [66, 90],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [34, 42],
    harmonizeWeight: 0.35,
  },
  // 2. 雾感莫兰迪 / Nord 低饱和柔和风
  {
    id: 'morandiMist',
    categoryStrategy: 'semantic',
    darkSurfaceChroma: [8, 15],
    lightSurfaceChroma: [7, 14],
    darkGroupedTone: [6, 10],
    darkCardGap: [6, 6],
    lightGroupedTone: [91, 94],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [32, 42],
    accentChroma: [32, 50],
    categoryChroma: [28, 44],
    darkCategoryTone: [59, 61],
    lightCategoryTone: [34, 41],
    harmonizeWeight: 0.7,
  },
  // 3. 奶油糖果 / Catppuccin 柔和氛围
  {
    id: 'catppuccinPastel',
    categoryStrategy: 'semantic',
    darkSurfaceChroma: [12, 22],
    lightSurfaceChroma: [9, 16],
    darkGroupedTone: [6, 10],
    darkCardGap: [6, 6],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [56, 59],
    lightAccentTone: [35, 44],
    accentChroma: [54, 76],
    categoryChroma: [44, 64],
    darkCategoryTone: [59, 61],
    lightCategoryTone: [35, 42],
    harmonizeWeight: 0.8,
  },
  // 4. 暖纸复古 / Gruvbox & Flexoki 温润羊皮纸质感
  {
    id: 'vintagePaper',
    categoryStrategy: 'semanticWarm',
    seedHueRange: [20, 150],
    darkSurfaceHueRange: [48, 86],
    lightSurfaceHueRange: [62, 92],
    darkSurfaceChroma: [10, 18],
    lightSurfaceChroma: [12, 20],
    darkGroupedTone: [5, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [91, 94],
    lightCardGap: [5, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [28, 40],
    accentChroma: [48, 74],
    categoryChroma: [44, 66],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [31, 40],
    harmonizeWeight: 0.85,
  },
  // 5. 深邃宝石 / Midnight & Plum 高对比深主色
  {
    id: 'deepJewel',
    categoryStrategy: 'semantic',
    darkSurfaceChroma: [16, 26],
    lightSurfaceChroma: [10, 18],
    darkGroupedTone: [4, 8],
    darkCardGap: [7, 8],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [24, 36],
    accentChroma: [54, 84],
    categoryChroma: [52, 78],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [28, 39],
    harmonizeWeight: 0.65,
  },
  // 6. 东京霓虹 / Tokyo Night 深蓝紫靛底 + 霓虹高亮分类色
  {
    id: 'tokyoNeon',
    categoryStrategy: 'semantic',
    seedHueRange: [220, 295],
    darkSurfaceHueRange: [250, 274],
    lightSurfaceHueRange: [228, 252],
    darkSurfaceChroma: [16, 24],
    lightSurfaceChroma: [8, 14],
    darkGroupedTone: [5, 9],
    darkCardGap: [7, 7],
    lightGroupedTone: [91, 94],
    lightCardGap: [5, 6],
    darkAccentTone: [56, 59],
    lightAccentTone: [32, 43],
    accentChroma: [68, 94],
    categoryChroma: [62, 88],
    darkCategoryTone: [59, 61],
    lightCategoryTone: [33, 42],
    harmonizeWeight: 0.5,
  },
  // 7. 和风森林 / Everforest 苔藓暗绿/岩灰底 + 低饱和自然矿物色
  {
    id: 'everforestMoss',
    categoryStrategy: 'semanticWarm',
    seedHueRange: [110, 168],
    darkSurfaceHueRange: [125, 158],
    lightSurfaceHueRange: [130, 162],
    darkSurfaceChroma: [8, 15],
    lightSurfaceChroma: [9, 16],
    darkGroupedTone: [6, 10],
    darkCardGap: [6, 6],
    lightGroupedTone: [91, 94],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 40],
    accentChroma: [38, 58],
    categoryChroma: [34, 52],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [33, 41],
    harmonizeWeight: 0.7,
  },
  // 8. 工业机械 / Nothing 信号风：纯无彩碳灰/钛灰底 + 低彩钛钢金属分类 & 同系信号主色
  {
    id: 'industrialSignal',
    categoryStrategy: 'industrial',
    darkSurfaceChroma: [0, 2],
    lightSurfaceChroma: [0, 2],
    darkGroupedTone: [2, 7],
    darkCardGap: [7, 8],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [34, 44],
    accentChroma: [72, 96],
    categoryChroma: [6, 16],
    darkCategoryTone: [56, 61],
    lightCategoryTone: [24, 42],
    harmonizeWeight: 0.3,
  },
  // 9. 邻近色氛围渐变（Itten / Matsuda Analogous，原生红/绿按需领养）
  {
    id: 'analogousHarmony',
    categoryStrategy: 'analogous',
    darkSurfaceChroma: [10, 20],
    lightSurfaceChroma: [9, 16],
    darkGroupedTone: [5, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [91, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [54, 84],
    categoryChroma: [46, 74],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [30, 42],
    harmonizeWeight: 0.7,
  },
  // 10. 三色均衡（Itten Triadic 120°，原生红/绿按需领养）
  {
    id: 'triadicBalance',
    categoryStrategy: 'triadic',
    darkSurfaceChroma: [10, 18],
    lightSurfaceChroma: [6, 13],
    darkGroupedTone: [4, 8],
    darkCardGap: [7, 8],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [32, 43],
    accentChroma: [58, 86],
    categoryChroma: [48, 78],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.65,
  },
  // 11. 分裂互补撞色（Itten Split-Complementary ±150°，原生红/绿按需领养）
  {
    id: 'splitComplementPop',
    categoryStrategy: 'splitComplementary',
    darkSurfaceChroma: [10, 20],
    lightSurfaceChroma: [6, 13],
    darkGroupedTone: [3, 8],
    darkCardGap: [7, 8],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [34, 44],
    accentChroma: [68, 94],
    categoryChroma: [48, 82],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.7,
  },
  // 12. 极坐标曲线（Poline 极坐标锚点插值，原生红/绿按需领养）
  {
    id: 'polineArc',
    categoryStrategy: 'poline',
    darkSurfaceChroma: [10, 20],
    lightSurfaceChroma: [7, 15],
    darkGroupedTone: [5, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [91, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [56, 86],
    categoryChroma: [48, 78],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [30, 42],
    harmonizeWeight: 0.7,
  },
  // 13. 黑/白玻璃鲜艳底（Porter-Duff 黑玻璃压暗 / 白玻璃提亮）
  {
    id: 'vividGlass',
    categoryStrategy: 'semantic',
    surfaceMode: 'vividGlass',
    darkSurfaceChroma: [58, 86],
    lightSurfaceChroma: [48, 76],
    darkGroupedTone: [24, 34],
    darkCardGap: [6, 7],
    lightGroupedTone: [66, 80],
    lightCardGap: [4, 6],
    darkAccentTone: [54, 59],
    lightAccentTone: [26, 38],
    accentChroma: [62, 92],
    categoryChroma: [54, 82],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 42],
    harmonizeWeight: 0.6,
  },
  // 14. 冷暖对冲 / 电影调色（Teal & Orange / Warm-Cool Split，原生红/绿按需领养）
  {
    id: 'warmCoolSplit',
    categoryStrategy: 'warmCool',
    darkSurfaceChroma: [12, 22],
    lightSurfaceChroma: [9, 16],
    darkGroupedTone: [4, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [91, 94],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [60, 90],
    categoryChroma: [46, 78],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [31, 41],
    harmonizeWeight: 0.6,
  },
  // 15. 玫瑰松 / 暗莓果（Rosé Pine & Berry Cream）
  {
    id: 'rosePine',
    categoryStrategy: 'semantic',
    seedHueRange: [315, 355],
    darkSurfaceHueRange: [305, 345],
    lightSurfaceHueRange: [325, 358],
    darkSurfaceChroma: [12, 22],
    lightSurfaceChroma: [8, 15],
    darkGroupedTone: [5, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 5],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [46, 72],
    categoryChroma: [38, 60],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [33, 42],
    harmonizeWeight: 0.78,
  },
  // 16. 极简白纸 / 建筑蓝图（浅色纯白底+淡灰卡，深色深墨蓝板）
  {
    id: 'paperBlueprint',
    categoryStrategy: 'blueprint',
    surfaceMode: 'whitePageInverted',
    seedHueRange: [215, 255],
    darkSurfaceHueRange: [222, 248],
    lightSurfaceHueRange: [215, 245],
    darkSurfaceChroma: [10, 18],
    lightSurfaceChroma: [4, 9],
    darkGroupedTone: [4, 8],
    darkCardGap: [6, 7],
    lightGroupedTone: [99, 100],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [60, 88],
    categoryChroma: [20, 36],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [28, 42],
    harmonizeWeight: 0.5,
  },
  // 17. 纯色相单色阶（带鲜明色相情绪的单色层次，原生红/绿按需领养）
  {
    id: 'chromaticMono',
    categoryStrategy: 'chromaticMono',
    darkSurfaceChroma: [8, 16],
    lightSurfaceChroma: [6, 12],
    darkGroupedTone: [4, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [58, 88],
    categoryChroma: [36, 72],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [28, 43],
    harmonizeWeight: 0.5,
  },
  // 18. 四色矩形均衡（Itten Tetradic 0°/60°/180°/240°，原生红/绿按需领养）
  {
    id: 'tetradicHarmony',
    categoryStrategy: 'tetradic',
    darkSurfaceChroma: [10, 18],
    lightSurfaceChroma: [7, 14],
    darkGroupedTone: [4, 9],
    darkCardGap: [6, 8],
    lightGroupedTone: [91, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [32, 43],
    accentChroma: [58, 88],
    categoryChroma: [48, 80],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [31, 42],
    harmonizeWeight: 0.65,
  },
  // 19. 猛男粉 / 芭比糖果（高彩粉玻璃底 + 热粉单色阶）
  {
    id: 'bubblegumPink',
    categoryStrategy: 'chromaticMono',
    surfaceMode: 'vividGlass',
    seedHueRange: [338, 358],
    darkSurfaceChroma: [52, 78],
    lightSurfaceChroma: [46, 72],
    darkGroupedTone: [22, 32],
    darkCardGap: [6, 7],
    lightGroupedTone: [70, 82],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [62, 88],
    categoryChroma: [56, 86],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [30, 44],
    harmonizeWeight: 0.5,
  },
  // 20. 鲜艳玻璃单色（全色环高彩黑/白玻璃底 + 同色单色阶）
  {
    id: 'vividMonoGlass',
    categoryStrategy: 'chromaticMono',
    surfaceMode: 'vividGlass',
    darkSurfaceChroma: [54, 82],
    lightSurfaceChroma: [44, 72],
    darkGroupedTone: [22, 32],
    darkCardGap: [6, 7],
    lightGroupedTone: [68, 82],
    lightCardGap: [4, 6],
    darkAccentTone: [54, 59],
    lightAccentTone: [28, 42],
    accentChroma: [60, 90],
    categoryChroma: [52, 82],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [30, 43],
    harmonizeWeight: 0.5,
  },
  // 21. 瑞士海报高纯单色（极简纯白/OLED极暗底 + 饱和单色阶）
  {
    id: 'swissPoster',
    categoryStrategy: 'chromaticMono',
    surfaceMode: 'whitePageInverted',
    darkSurfaceChroma: [2, 6],
    lightSurfaceChroma: [2, 6],
    darkGroupedTone: [1, 4],
    darkCardGap: [7, 9],
    lightGroupedTone: [99, 100],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [62, 90],
    categoryChroma: [58, 86],
    darkCategoryTone: [57, 61],
    lightCategoryTone: [28, 42],
    harmonizeWeight: 0.5,
  },
  // 22. 抹茶奶油单色（苔藓绿/暖燕麦浅底 + 柔和抹茶单色阶）
  {
    id: 'matchaCream',
    categoryStrategy: 'chromaticMono',
    seedHueRange: [138, 162],
    darkSurfaceHueRange: [132, 158],
    lightSurfaceHueRange: [148, 182],
    darkSurfaceChroma: [10, 16],
    lightSurfaceChroma: [6, 12],
    darkGroupedTone: [5, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 41],
    accentChroma: [36, 56],
    categoryChroma: [32, 54],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [31, 42],
    harmonizeWeight: 0.5,
  },
  // 23. 薰衣草紫雾单色（柔紫底 + 薰衣草/丁香紫单色阶）
  {
    id: 'lavenderHaze',
    categoryStrategy: 'chromaticMono',
    seedHueRange: [275, 315],
    darkSurfaceHueRange: [275, 310],
    lightSurfaceHueRange: [280, 315],
    darkSurfaceChroma: [12, 20],
    lightSurfaceChroma: [10, 16],
    darkGroupedTone: [5, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [38, 62],
    categoryChroma: [34, 58],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [30, 42],
    harmonizeWeight: 0.5,
  },
  // 24. 180° 互补撞色双色（Itten Complementary 0°/180°，原生红/绿按需领养）
  {
    id: 'complementaryDuo',
    categoryStrategy: 'complementary',
    darkSurfaceChroma: [10, 18],
    lightSurfaceChroma: [6, 13],
    darkGroupedTone: [4, 8],
    darkCardGap: [7, 8],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [32, 43],
    accentChroma: [60, 88],
    categoryChroma: [50, 80],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [31, 42],
    harmonizeWeight: 0.6,
  },
  // 25. OLED 纯黑霓虹双色（纯黑底 + 180° 高对比霓虹双色）
  {
    id: 'oledDuoPop',
    categoryStrategy: 'complementary',
    darkSurfaceChroma: [0, 3],
    lightSurfaceChroma: [0, 4],
    darkGroupedTone: [0, 1],
    darkCardGap: [8, 10],
    lightGroupedTone: [94, 96],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [34, 44],
    accentChroma: [68, 94],
    categoryChroma: [64, 90],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [33, 42],
    harmonizeWeight: 0.4,
  },
  // 26. 赛博朋克（深靛紫暗房 + 霓虹品红/电光青/紫外/激光绿世界观）
  {
    id: 'cyberpunkNeon',
    categoryStrategy: 'curated',
    heroHues: [334, 208, 254, 148],
    curatedHues: {
      blue: 254,
      green: 148,
      orange: 42,
      purple: 334,
      red: 18,
      cyan: 208,
      indigo: 292,
      teal: 184,
      yellow: 86,
    },
    darkSurfaceHueRange: [276, 304],
    lightSurfaceHueRange: [192, 224],
    darkSurfaceChroma: [18, 28],
    lightSurfaceChroma: [8, 15],
    darkGroupedTone: [3, 6],
    darkCardGap: [7, 8],
    lightGroupedTone: [91, 94],
    lightCardGap: [5, 6],
    darkAccentTone: [56, 59],
    lightAccentTone: [32, 43],
    accentChroma: [70, 94],
    categoryChroma: [66, 90],
    darkCategoryTone: [59, 61],
    lightCategoryTone: [33, 42],
    harmonizeWeight: 0.5,
  },
  // 27. 蒸汽波（粉紫暮色底 + 粉彩霓虹洋红/薄荷青/落日橙）
  {
    id: 'vaporwaveDream',
    categoryStrategy: 'curated',
    heroHues: [322, 198, 286, 42],
    curatedHues: {
      blue: 244,
      green: 162,
      orange: 42,
      purple: 322,
      red: 18,
      cyan: 198,
      indigo: 286,
      teal: 178,
      yellow: 76,
    },
    darkSurfaceHueRange: [288, 320],
    lightSurfaceHueRange: [300, 335],
    darkSurfaceChroma: [16, 26],
    lightSurfaceChroma: [10, 18],
    darkGroupedTone: [5, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 5],
    darkAccentTone: [56, 59],
    lightAccentTone: [33, 43],
    accentChroma: [52, 74],
    categoryChroma: [46, 68],
    darkCategoryTone: [59, 61],
    lightCategoryTone: [34, 42],
    harmonizeWeight: 0.6,
  },
  // 28. 复古胶片 / Kodachrome（暖棕暗房 + 柯达橙红/青绿/钴蓝胶片色调）
  {
    id: 'filmKodachrome',
    categoryStrategy: 'curated',
    heroHues: [52, 188, 26, 248],
    curatedHues: {
      blue: 248,
      green: 150,
      orange: 52,
      purple: 330,
      red: 26,
      cyan: 218,
      indigo: 276,
      teal: 188,
      yellow: 78,
    },
    darkSurfaceHueRange: [45, 72],
    lightSurfaceHueRange: [65, 88],
    darkSurfaceChroma: [6, 12],
    lightSurfaceChroma: [10, 16],
    darkGroupedTone: [4, 7],
    darkCardGap: [6, 8],
    lightGroupedTone: [91, 94],
    lightCardGap: [5, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [28, 40],
    accentChroma: [46, 66],
    categoryChroma: [40, 62],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [30, 40],
    harmonizeWeight: 0.6,
  },
  // 29. 敦煌岩彩（温润泥纸底 + 青金石蓝/石绿/朱砂红/赭黄矿物色）
  {
    id: 'dunhuangMineral',
    categoryStrategy: 'curated',
    heroHues: [246, 152, 56, 27],
    curatedHues: {
      blue: 246,
      green: 152,
      orange: 56,
      purple: 326,
      red: 27,
      cyan: 212,
      indigo: 270,
      teal: 182,
      yellow: 82,
    },
    darkSurfaceHueRange: [42, 68],
    lightSurfaceHueRange: [28, 54],
    darkSurfaceChroma: [10, 18],
    lightSurfaceChroma: [12, 20],
    darkGroupedTone: [5, 8],
    darkCardGap: [6, 7],
    lightGroupedTone: [91, 94],
    lightCardGap: [5, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [28, 40],
    accentChroma: [44, 64],
    categoryChroma: [38, 58],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [30, 40],
    harmonizeWeight: 0.6,
  },
  // 30. Solarized 护眼经典（深海青蓝底 / 暖米白纸底 + 经典八色）
  {
    id: 'solarizedClassic',
    categoryStrategy: 'curated',
    heroHues: [248, 196, 46, 334],
    curatedHues: {
      blue: 248,
      green: 128,
      orange: 46,
      purple: 334,
      red: 22,
      cyan: 196,
      indigo: 278,
      teal: 176,
      yellow: 80,
    },
    darkSurfaceHueRange: [212, 224],
    lightSurfaceHueRange: [78, 88],
    darkSurfaceChroma: [16, 22],
    lightSurfaceChroma: [14, 20],
    darkGroupedTone: [6, 9],
    darkCardGap: [6, 7],
    lightGroupedTone: [92, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [55, 59],
    lightAccentTone: [30, 42],
    accentChroma: [50, 70],
    categoryChroma: [46, 66],
    darkCategoryTone: [58, 61],
    lightCategoryTone: [32, 41],
    harmonizeWeight: 0.5,
  },
];

// 四色矩形、互补双色、纯单色阶、蓝图与冷暖对冲的 9 槽分布表
const TETRADIC_LEG_ORDER = [0, 2, 1, 3, 0, 2, 1, 3, 2] as const;
const TETRADIC_ANGLES = [0, 60, 180, 240] as const;
const TETRADIC_SPREADS = [0, -7, 7, -9, 9, 5, -5, 10, -4] as const;
const COMPLEMENTARY_LEG_ORDER = [0, 1, 0, 1, 0, 1, 0, 1, 1] as const;
const COMPLEMENTARY_SPREADS = [0, 0, -14, 14, 14, -14, -7, 7, 22] as const;
const CHROMATIC_MONO_HUE_SLOTS = [-14, 14, -7, 7, -18, 18, -3, 3, 11] as const;
const CHROMATIC_MONO_CHROMA_MULT = [1.15, 0.72, 0.96, 0.58, 0.88, 0.48, 1.06, 0.64, 0.82] as const;
const BLUEPRINT_HUE_SLOTS = [232, 206, 250, 218, 240, 198, 258, 224, 210] as const;
const WARM_COOL_MASK = [0, 1, 0, 0, 0, 1, 0, 1, 0] as const;
const WARM_COOL_OFFSETS = [0, -10, 18, -16, 10, 14, 28, -20, -26] as const;

let moodBag: RollMoodProfile[] = [];
let lastMoodId: string | null = null;
let lastSeedHue: number | null = null;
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
  oledVivid: ['Obsidian', 'Carbon', 'Onyx', 'Void', 'Eclipse', 'Noir'],
  morandiMist: ['Mist', 'Haze', 'Fog', 'Cloud', 'Ash', 'Linen'],
  catppuccinPastel: ['Cream', 'Velvet', 'Latte', 'Mocha', 'Silk', 'Sorbet'],
  vintagePaper: ['Paper', 'Parchment', 'Folio', 'Sepia', 'Vellum', 'Grain'],
  deepJewel: ['Velvet', 'Nocturne', 'Crown', 'Vault', 'Depths', 'Prism'],
  tokyoNeon: ['Neon', 'Pulse', 'Night', 'Cyber', 'Spark', 'Horizon'],
  everforestMoss: ['Forest', 'Canopy', 'Grove', 'Timber', 'Meadow', 'Dew'],
  industrialSignal: ['Signal', 'Graphite', 'Alloy', 'Chassis', 'Titanium', 'Mono'],
  analogousHarmony: ['Drift', 'Tide', 'Breeze', 'Flow', 'Wave', 'Aura'],
  triadicBalance: ['Triad', 'Chord', 'Facet', 'Mosaic', 'Spectrum', 'Balance'],
  splitComplementPop: ['Contrast', 'Pop', 'Flare', 'Clash', 'Edge', 'Vivid'],
  polineArc: ['Arc', 'Curve', 'Orbit', 'Gradient', 'Ribbon', 'Sweep'],
  vividGlass: ['Glass', 'Crystal', 'Lens', 'Glaze', 'Quartz', 'Sheen'],
  warmCoolSplit: ['Cinema', 'Dusk', 'Solstice', 'Horizon', 'Mirage', 'Split'],
  rosePine: ['Dawn', 'Petal', 'Bloom', 'Twilight', 'Dust', 'Whisper'],
  paperBlueprint: ['Blueprint', 'Draft', 'Grid', 'Ink', 'Canvas', 'Studio'],
  chromaticMono: ['Tone', 'Shade', 'Study', 'Tint', 'Monolith', 'Wash'],
  tetradicHarmony: ['Quartet', 'Matrix', 'Weave', 'Tile', 'Harmony', 'Prism'],
  bubblegumPink: ['Bubblegum', 'Sakura', 'Flamingo', 'Candy', 'Sugar', 'Macaron'],
  vividMonoGlass: ['Soda', 'Syrup', 'Jelly', 'Luster', 'Lucite', 'Enamel'],
  swissPoster: ['Poster', 'Swiss', 'Print', 'Press', 'Bauhaus', 'Type'],
  matchaCream: ['Matcha', 'Sencha', 'Kyoto', 'Teahouse', 'Oat', 'Ceramic'],
  lavenderHaze: ['Lilac', 'Wisteria', 'Lavender', 'Heather', 'Plume', 'Dream'],
  complementaryDuo: ['Duotone', 'Duo', 'Switch', 'Axis', 'Counter', 'Mirror'],
  oledDuoPop: ['Bolt', 'Laser', 'Voltage', 'Surge', 'Overdrive', 'Flash'],
  cyberpunkNeon: ['Cyberpunk', 'Synth', 'Hyper', 'Circuit', 'Arcade', 'Byte'],
  vaporwaveDream: ['Vapor', 'Retro', 'Cassette', 'Outrun', 'Palm', 'Synthwave'],
  filmKodachrome: ['Kodak', 'Film', 'Analog', 'Shutter', 'Frame', 'Reel'],
  dunhuangMineral: ['Mineral', 'Fresco', 'Lacquer', 'Scroll', 'Pigment', 'Kiln'],
  solarizedClassic: ['Solar', 'Sol', 'Meridian', 'Zenith', 'Equinox', 'Daylight'],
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
 * 固定色组（curated / 工业 / 蓝图）的整体旋转量，范围 ±28°。
 * 这几类色组表达的是"色组内部的关系"（如赛博朋克的青-品红对），不绑语义锚；
 * 用独立随机量旋转，组内关系不变、整族迁移——按键位 seedHue 推导会因原型自带的
 * seedHueRange 太窄而得到几乎固定的旋转角（实测 blueprint 只有 ±3°）。
 */
function fixedGroupRotation(): number {
  return randomRange(
    -PALETTE_POLICY.roll.fixedGroupRotation,
    PALETTE_POLICY.roll.fixedGroupRotation,
  );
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
  if (range && Math.abs(range[1] - range[0]) < 60) {
    const picked = normalizeHue(randomRange(range[0], range[1]));
    lastSeedHue = picked;
    return picked;
  }

  const span = range ? Math.max(1, Math.abs(range[1] - range[0])) : 360;
  const minGap = range ? Math.min(28, span * 0.3) : 65;
  let bestCandidate: number | null = null;
  let bestDist = -1;

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const candidate = range
      ? normalizeHue(randomRange(range[0], range[1]))
      : Math.random() * 360;
    const dist =
      lastSeedHue === null ? Infinity : hueDistance(candidate, lastSeedHue);
    if (dist >= minGap) {
      lastSeedHue = candidate;
      return candidate;
    }
    if (dist > bestDist) {
      bestDist = dist;
      bestCandidate = candidate;
    }
  }

  const fallback = range
    ? (bestCandidate ?? normalizeHue(randomRange(range[0], range[1])))
    : normalizeHue((lastSeedHue ?? 0) + 137.5);
  lastSeedHue = fallback;
  return fallback;
}

interface RawCategoryCandidate {
  targetHue: number;
  catChroma: number;
  darkBaseTone: number;
  lightBaseTone: number;
}

/**
 * 非语义原型在原生生成 9 个分类色候选后，检测其中是否自然出现了红色系或绿色系；
 * 若已存在原生红/绿，直接与目标语义槽（`red` / `green`）交换归位，不破坏原色板和谐度；
 * 若天然缺失，保持原样，绝不强行硬塞外来语义色。
 */
function adoptNativeRedGreen(
  rawCandidates: Partial<Record<CategoryKey, RawCategoryCandidate>>,
  lockedKeys: ReadonlySet<CategoryKey>,
): Set<AdoptableSemanticKey> {
  const adoptedKeys = new Set<AdoptableSemanticKey>();
  const claimedKeys = new Set<CategoryKey>();

  for (const targetKey of ['red', 'green'] as const) {
    if (lockedKeys.has(targetKey) || !rawCandidates[targetKey]) continue;

    const band = NATIVE_ADOPT_BANDS[targetKey];
    let bestKey: CategoryKey | null = null;
    let bestDist = Infinity;

    for (const key of CATEGORY_KEYS) {
      if (lockedKeys.has(key) || claimedKeys.has(key)) continue;
      const cand = rawCandidates[key];
      if (!cand || cand.catChroma < band.minChroma) continue;

      const hue = normalizeHue(cand.targetHue);
      if (hue < band.min || hue > band.max) continue;

      const effectiveDist = hueDistance(hue, band.center) - (key === targetKey ? 4 : 0);
      if (effectiveDist < bestDist) {
        bestDist = effectiveDist;
        bestKey = key;
      }
    }

    if (!bestKey) continue;

    if (bestKey !== targetKey) {
      const targetCand = rawCandidates[targetKey];
      const bestCand = rawCandidates[bestKey];
      if (targetCand && bestCand) {
        rawCandidates[targetKey] = bestCand;
        rawCandidates[bestKey] = targetCand;
      }
    }

    adoptedKeys.add(targetKey);
    claimedKeys.add(targetKey);
  }

  return adoptedKeys;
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
    const safeHue =
      seedHue >= 88 && seedHue <= 114 ? (seedHue < 101 ? 78 : 124) : seedHue;
    return {
      hue: normalizeHue(safeHue),
      chroma: clamp(seedChroma, 68, 94),
    };
  }

  if (
    mood.categoryStrategy === 'semantic' ||
    mood.categoryStrategy === 'semanticWarm'
  ) {
    let targetHue = normalizeHue(seedHue);
    if (targetHue >= 14 && targetHue <= 30) {
      targetHue = targetHue < 22 ? 8 : 34;
    } else if (targetHue >= 88 && targetHue <= 114) {
      targetHue = targetHue < 101 ? 78 : 124;
    }
    return {
      hue: normalizeHue(targetHue),
      chroma: clamp(seedChroma * 0.6 + baseStyleChroma * 0.4, 32, 92),
    };
  }

  const minChroma = 26;
  const maxChroma = 92;

  const available = CATEGORY_KEYS
    .map((key) => {
      const cand = rawCandidates[key];
      return cand ? ([key, cand] as const) : null;
    })
    .filter((entry): entry is readonly [CategoryKey, RawCategoryCandidate] => entry !== null);

  if (available.length === 0) {
    return {
      hue: seedHue,
      chroma: clamp(baseStyleChroma, minChroma, 90),
    };
  }

  let preferred: ReadonlyArray<readonly [CategoryKey, RawCategoryCandidate]>;
  if (mood.categoryStrategy === 'curated') {
    const noRedYellow = available.filter(([k]) => k !== 'red' && k !== 'yellow');
    preferred = noRedYellow.length > 0 ? noRedYellow : available;
  } else if (mood.categoryStrategy === 'chromaticMono') {
    preferred = available;
  } else {
    const isMuddyYellowGreen = (h: number) => h >= 89 && h <= 112;
    const strict = available.filter(([k, c]) => {
      if (adoptedKeys.has('red') && k === 'red') return false;
      return !isMuddyYellowGreen(normalizeHue(c.targetHue));
    });
    const withoutMuddy = available.filter(
      ([, c]) => !isMuddyYellowGreen(normalizeHue(c.targetHue)),
    );
    preferred =
      strict.length > 0
        ? strict
        : withoutMuddy.length > 0
          ? withoutMuddy
          : available;
  }

  let picked = preferred[0][1];
  if (mood.categoryStrategy === 'chromaticMono') {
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
    chroma: clamp(picked.catChroma, minChroma, maxChroma),
  };
}

function moodToRecipeSnapshot(
  mood: RollMoodProfile,
  seedHue: number,
  adoptedKeys: ReadonlySet<AdoptableSemanticKey>,
  colors?: ThemeState['colors'],
): ThemeRecipeSnapshot {
  let surfaceStyle: SurfaceStyle = 'standard';
  if (mood.surfaceMode === 'vividGlass') {
    surfaceStyle = 'vividGlass';
  } else if (
    mood.surfaceMode === 'whitePageInverted' ||
    (mood.darkGroupedTone[1] <= 2 && mood.darkSurfaceChroma[1] <= 5)
  ) {
    surfaceStyle = 'highContrast';
  } else if (
    mood.categoryStrategy === 'industrial' ||
    mood.id === 'morandiMist' ||
    mood.id === 'vintagePaper' ||
    mood.id === 'lavenderHaze' ||
    mood.id === 'matchaCream'
  ) {
    surfaceStyle = 'softMist';
  }

  let paletteStrategy: PaletteStrategy = 'semantic';
  switch (mood.categoryStrategy) {
    case 'analogous':
      paletteStrategy = 'analogous';
      break;
    case 'chromaticMono':
      paletteStrategy = 'chromaticMono';
      break;
    case 'triadic':
      paletteStrategy = 'triadic';
      break;
    case 'splitComplementary':
    case 'tetradic':
    case 'complementary':
      paletteStrategy = 'splitComplementary';
      break;
    case 'warmCool':
      paletteStrategy = 'warmCool';
      break;
    case 'poline':
      paletteStrategy = 'poline';
      break;
    case 'industrial':
    case 'blueprint':
      paletteStrategy = 'industrial';
      break;
    default:
      paletteStrategy = 'semantic';
      break;
  }

  const avgChroma = (mood.categoryChroma[0] + mood.categoryChroma[1]) / 2;
  const intensity: PaletteIntensity =
    avgChroma <= 44 ? 'soft' : avgChroma >= 64 ? 'vivid' : 'balanced';
  const isSemantic = paletteStrategy === 'semantic';

  // 记录 roll 的实际色：面板在"策略/浓淡/微调都没动"时按这些锚点复现首帧，
  // 而不是拿压缩后的配方重新推导（后者会换一张脸）。
  const slotAnchors: SlotAnchors | undefined = colors
    ? {
        paletteStrategy,
        intensity,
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
    seedHex: formatHctHex(seedHue, 68, 55),
    surfaceStyle,
    paletteStrategy,
    intensity,
    lockRedSemantic: isSemantic || adoptedKeys.has('red'),
    lockGreenSemantic: isSemantic || adoptedKeys.has('green'),
    slotAnchors,
  };
}

/**
 * Pool 1（「懒人配置」一键配色）：
 * Generates a cohesive, multi-layer hierarchy-aware 15-key Egern theme in one tap
 * across 30 shuffled archetypes. Semantic and curated archetypes keep `red` in the
 * crimson/vermilion corridor, while non-semantic archetypes generate all 9 slots natively
 * and adopt any naturally occurring native red/green into `red`/`green` without forcing missing ones.
 */
export function rollFullThemeWithRecipe(
  theme: ThemeState,
  locks: ThemeLocks,
  backgroundModes: BackgroundModes,
  syncs?: ThemeSyncs,
  activeMode?: Mode,
  rollScope: RollScope = 'both',
): RollThemeResult {
  const mood = drawNextMood();
  // 冷暖对冲：随机决定「冷底暖前景」或「暖底冷前景」
  const warmCoolWarmFg = mood.categoryStrategy === 'warmCool' ? Math.random() < 0.5 : false;
  let seedHue: number;
  if (mood.heroHues && mood.heroHues.length > 0) {
    seedHue = mood.heroHues[Math.floor(Math.random() * mood.heroHues.length)] ?? mood.heroHues[0];
    lastSeedHue = seedHue;
  } else if (mood.categoryStrategy === 'warmCool') {
    seedHue = warmCoolWarmFg ? randomRange(22, 66) : randomRange(198, 252);
    lastSeedHue = seedHue;
  } else {
    seedHue = drawDistinctSeedHue(mood.seedHueRange);
  }
  // 鲜艳玻璃与纯单色避开浑浊黄绿（86°–122°），保证高纯度质感
  if (
    (mood.surfaceMode === 'vividGlass' || mood.categoryStrategy === 'chromaticMono') &&
    seedHue >= 86 &&
    seedHue <= 122
  ) {
    seedHue = seedHue < 104 ? 76 : 132;
    lastSeedHue = seedHue;
  }
  const seedChroma = randomRange(mood.accentChroma[0], mood.accentChroma[1]);
  const sourceHct = Hct.from(seedHue, seedChroma, 55);
  const sourceArgb = sourceHct.toInt();

  const warmCoolSurfaceHue = warmCoolWarmFg ? randomRange(208, 252) : randomRange(32, 68);
  const darkSurfaceHue =
    mood.categoryStrategy === 'warmCool'
      ? warmCoolSurfaceHue
      : mood.categoryStrategy === 'industrial'
        ? 225
        : mood.darkSurfaceHueRange
          ? randomRange(mood.darkSurfaceHueRange[0], mood.darkSurfaceHueRange[1])
          : seedHue;
  const lightSurfaceHue =
    mood.categoryStrategy === 'warmCool'
      ? warmCoolSurfaceHue
      : mood.categoryStrategy === 'industrial'
        ? 225
        : mood.lightSurfaceHueRange
          ? randomRange(mood.lightSurfaceHueRange[0], mood.lightSurfaceHueRange[1])
          : seedHue;
  const darkSurfaceChroma = randomRange(
    mood.darkSurfaceChroma[0],
    mood.darkSurfaceChroma[1],
  );
  const lightSurfaceChroma = randomRange(
    mood.lightSurfaceChroma[0],
    mood.lightSurfaceChroma[1],
  );

  let darkGroupedTone: number;
  let darkCardTone: number;
  let darkTertiaryTone: number;
  let darkCustomBgTone: number;
  let lightGroupedTone: number;
  let lightCardTone: number;
  let lightTertiaryTone: number;
  let lightCustomBgTone: number;
  let groupedBackground: ModeColor;
  let secondaryGroupedBackground: ModeColor;
  let tertiaryGroupedBackground: ModeColor;

  if (mood.surfaceMode === 'vividGlass') {
    // 黑/白玻璃鲜艳壁纸风：深色走 Porter-Duff 黑玻璃压暗，浅色走白玻璃提亮，同时守住页面大标题对比度
    darkGroupedTone = Math.round(
      randomRange(mood.darkGroupedTone[0], mood.darkGroupedTone[1]),
    );
    lightGroupedTone = Math.round(
      randomRange(mood.lightGroupedTone[0], mood.lightGroupedTone[1]),
    );
    const darkPageHex = formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkGroupedTone);
    const lightPageHex = formatSurfaceHctHex(lightSurfaceHue, lightSurfaceChroma, lightGroupedTone);
    const darkCardHex = solveGlassHex(darkPageHex, '#000000', randomRange(9.5, 13.5));
    const darkTertHex = solveGlassHex(darkPageHex, '#000000', randomRange(4, 6.2));
    const lightCardHex = solveLightGlassCardHex(lightPageHex, randomRange(94.5, 97.5));
    const lightTertHex = solveGlassHex(lightPageHex, '#FFFFFF', randomRange(87.5, 91));

    darkCardTone = Hct.fromInt(safeArgb(darkCardHex)).tone;
    darkTertiaryTone = Hct.fromInt(safeArgb(darkTertHex)).tone;
    darkCustomBgTone = clamp(darkCardTone, 6, 14);
    lightCardTone = Hct.fromInt(safeArgb(lightCardHex)).tone;
    lightTertiaryTone = Hct.fromInt(safeArgb(lightTertHex)).tone;
    lightCustomBgTone = clamp(lightCardTone, 93, 98);

    groupedBackground = { light: lightPageHex, dark: darkPageHex };
    secondaryGroupedBackground = { light: lightCardHex, dark: darkCardHex };
    tertiaryGroupedBackground = { light: lightTertHex, dark: darkTertHex };
  } else {
    // 深色卡片严格控制在 tone 8–16（贴合 iOS 深色卡片基准），确保深色白字/二级灰字、工具页白图标与连接页胶囊同步清晰
    darkGroupedTone = Math.round(
      randomRange(mood.darkGroupedTone[0], mood.darkGroupedTone[1]),
    );
    darkCardTone = clamp(
      darkGroupedTone + Math.round(randomRange(mood.darkCardGap[0], mood.darkCardGap[1])),
      8,
      16,
    );
    darkTertiaryTone = clamp(
      darkCardTone + Math.round(randomRange(6, 8)),
      14,
      23,
    );
    darkCustomBgTone = clamp(
      darkGroupedTone + Math.round(randomRange(1, 3)),
      2,
      14,
    );

    const pastelInvertEligible =
      mood.surfaceMode !== 'whitePageInverted' &&
      (lightSurfaceHue < 35 || lightSurfaceHue > 136) &&
      (mood.id === 'catppuccinPastel' ||
        mood.id === 'lavenderHaze' ||
        mood.id === 'rosePine' ||
        mood.id === 'matchaCream' ||
        mood.id === 'chromaticMono' ||
        mood.id === 'analogousHarmony' ||
        mood.id === 'triadicBalance' ||
        mood.id === 'tetradicHarmony');
    const useInvertedPastel = pastelInvertEligible && Math.random() < 0.38;

    // 双模联动：浅色页面底的彩度由深色档推导，而不是各画各的。
    // 同一组彩度搬到高明度会显得浓得多（深色 L*≈9 的 C*19 看起来是"深底微染"，
    // 浅色 L*≈92 的 C*19 就是一片彩色壁纸），所以浅色取深色的 ~0.38 并封顶。
    const linkedLightChroma = clamp(
      darkSurfaceChroma * PALETTE_POLICY.roll.dualMode.lightChromaFromDark,
      1.8,
      PALETTE_POLICY.roll.dualMode.lightChromaCap,
    );
    let effectiveLightPageChroma = linkedLightChroma;
    if (mood.surfaceMode === 'whitePageInverted' || useInvertedPastel) {
      // 极简白纸 / 反转粉彩卡：浅色纯白页面 + 干净冷彩/淡灰卡片 + 更沉内格轨道
      lightGroupedTone = 100;
      lightCardTone = Math.round(randomRange(useInvertedPastel ? 96 : 97, useInvertedPastel ? 97 : 98));
      lightTertiaryTone = Math.round(randomRange(87, 90));
      lightCustomBgTone = lightCardTone;
      effectiveLightPageChroma = useInvertedPastel
        ? Math.max(linkedLightChroma, randomRange(6, 10))
        : linkedLightChroma;
    } else {
      // 常规浅色底面：高彩原型适度下探页面明度与彩度，让马卡龙/冰蓝/樱粉/薄荷在浅色模式下真正显色，卡片保持干净透白
      const vibrantLightPage =
        mood.lightSurfaceChroma[1] >= 12 && mood.categoryStrategy !== 'industrial';
      const rawGrouped = Math.round(
        randomRange(mood.lightGroupedTone[0], mood.lightGroupedTone[1]),
      );
      lightGroupedTone = vibrantLightPage
        ? clamp(rawGrouped - Math.round(randomRange(1, 5)), 86, 94)
        : rawGrouped;
      effectiveLightPageChroma = vibrantLightPage
        ? linkedLightChroma * randomRange(1.0, 1.15)
        : linkedLightChroma;
      lightCardTone = clamp(
        lightGroupedTone + Math.round(randomRange(mood.lightCardGap[0], mood.lightCardGap[1])),
        97.5,
        100,
      );
      lightTertiaryTone = clamp(
        lightGroupedTone - Math.round(randomRange(3, 4)),
        83,
        92,
      );
      lightCustomBgTone = clamp(
        lightCardTone - Math.round(randomRange(1, 3)),
        95.5,
        99,
      );
    }

    const lightCardChromaFactor =
      mood.surfaceMode === 'whitePageInverted' || useInvertedPastel
        ? 0.85
        : 0.45;

    groupedBackground = {
      light:
        mood.surfaceMode === 'whitePageInverted' || useInvertedPastel
          ? '#FFFFFF'
          : formatSurfaceHctHex(lightSurfaceHue, effectiveLightPageChroma, lightGroupedTone),
      dark: formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkGroupedTone),
    };
    secondaryGroupedBackground = {
      light: formatLightCardHctHex(
        lightSurfaceHue,
        effectiveLightPageChroma * lightCardChromaFactor,
        lightCardTone,
      ),
      dark: formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkCardTone),
    };
    tertiaryGroupedBackground = {
      light: formatSurfaceHctHex(lightSurfaceHue, effectiveLightPageChroma, lightTertiaryTone),
      dark: formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkTertiaryTone),
    };
  }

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

  const darkPageHex = groupedBackground.dark ?? '#000000';
  const darkCardHex = secondaryGroupedBackground.dark ?? '#1C1C1E';
  const lightPageHex = groupedBackground.light ?? '#F2F2F7';
  const lightCardHex = secondaryGroupedBackground.light ?? '#FFFFFF';

  const darkSurfaces: SurfaceContext = {
    cardHex: darkCardHex,
    rootBgHex: darkBg.hex,
    tertiaryHex: tertiaryGroupedBackground.dark ?? '#2C2C2E',
  };
  const lightSurfaces: SurfaceContext = {
    cardHex: lightCardHex,
    rootBgHex: lightBg.hex,
    tertiaryHex: tertiaryGroupedBackground.light ?? '#E5E5EA',
  };

  const minDarkCategoryTone = Math.max(
    safeLighter(darkCardTone, 4.6, 56),
    safeLighter(darkBg.tone, 4.6, 56),
  );
  const maxLightCategoryTone = Math.min(
    safeDarker(lightCardTone, 3.8, 52),
    safeDarker(lightBg.tone, 3.8, 52),
  );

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
  const warmAnchorArgb = Hct.from(54, 62, 58).toInt();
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

  const darkWorking = {} as Record<CategoryKey, string>;
  const lightWorking = {} as Record<CategoryKey, string>;
  const lockedKeys = new Set<CategoryKey>();
  const isSemanticMood =
    mood.categoryStrategy === 'semantic' ||
    mood.categoryStrategy === 'semanticWarm' ||
    mood.categoryStrategy === 'curated';
  const rawCandidates: Partial<Record<CategoryKey, RawCategoryCandidate>> = {};

  // 每轮一个彩度包络 + 一个非锚走廊平移量：给语义类原型提供两条安全的变异轴
  const rollChromaScale =
    PALETTE_POLICY.roll.semanticChromaEnvelope[0] +
    Math.random() *
      (PALETTE_POLICY.roll.semanticChromaEnvelope[1] -
        PALETTE_POLICY.roll.semanticChromaEnvelope[0]);
  const rollSemanticShift =
    (Math.random() - 0.5) * PALETTE_POLICY.roll.semanticZoneShift * 2;

  // Stage 1: 按当前原型策略原生生成所有未锁定分类槽位候选色。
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

    if (mood.categoryStrategy === 'industrial') {
      targetHue = normalizeHue(
        225 + fixedGroupRotation() + randomRange(-18, 18),
      );
      catChroma = clamp(
        baseStyleChroma * INDUSTRIAL_CHROMA_MULT[slot] + randomRange(-2, 2),
        3,
        18,
      );
      darkBaseTone =
        (mood.darkCategoryTone[0] + mood.darkCategoryTone[1]) / 2 +
        INDUSTRIAL_TONE_SLOTS[slot] * 0.4;
      lightBaseTone =
        (mood.lightCategoryTone[0] + mood.lightCategoryTone[1]) / 2 -
        INDUSTRIAL_TONE_SLOTS[slot] * 0.7;
    } else if (mood.categoryStrategy === 'analogous') {
      const picked = rollAnalogousSet[slot % rollAnalogousSet.length] ?? sourceHct;
      targetHue = normalizeHue(picked.hue + randomRange(-5, 5));
      catChroma = clamp(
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
      catChroma = clamp(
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
      catChroma = clamp(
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
      catChroma = clamp(pt.chroma + randomRange(-5, 5), 28, 90);
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        pt.toneShift * 0.25;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        pt.toneShift * 0.45;
    } else if (mood.categoryStrategy === 'warmCool') {
      const anchorHue = WARM_COOL_MASK[slot] === 1 ? warmCoolSurfaceHue : seedHue;
      targetHue = normalizeHue(anchorHue + WARM_COOL_OFFSETS[slot] + randomRange(-7, 7));
      catChroma = clamp(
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
        BLUEPRINT_HUE_SLOTS[slot] + fixedGroupRotation() + randomRange(-6, 6),
      );
      catChroma = clamp(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-4, 4),
        14,
        42,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        INDUSTRIAL_TONE_SLOTS[slot] * 0.35;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        INDUSTRIAL_TONE_SLOTS[slot] * 0.55;
    } else if (mood.categoryStrategy === 'chromaticMono') {
      targetHue = normalizeHue(
        seedHue + CHROMATIC_MONO_HUE_SLOTS[slot] + randomRange(-4, 4),
      );
      catChroma = clamp(
        baseStyleChroma * CHROMATIC_MONO_CHROMA_MULT[slot] + randomRange(-5, 5),
        24,
        84,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        INDUSTRIAL_TONE_SLOTS[slot] * 0.35;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        INDUSTRIAL_TONE_SLOTS[slot] * 0.6;
    } else if (mood.categoryStrategy === 'tetradic') {
      const legAngle = TETRADIC_ANGLES[TETRADIC_LEG_ORDER[slot]];
      targetHue = normalizeHue(
        seedHue + legAngle + TETRADIC_SPREADS[slot] + randomRange(-6, 6),
      );
      catChroma = clamp(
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
      catChroma = clamp(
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
    } else if (mood.categoryStrategy === 'curated' && mood.curatedHues) {
      targetHue = normalizeHue(
        mood.curatedHues[key] + fixedGroupRotation() + randomRange(-4, 4),
      );
      const minChroma =
        key === 'red'
          ? Math.max(44, mood.categoryChroma[0])
          : Math.max(26, mood.categoryChroma[0] - 4);
      catChroma =
        key === 'yellow'
          ? clamp(baseStyleChroma * band.chromaScale, 36, 68)
          : clamp(
              baseStyleChroma * band.chromaScale + randomRange(-4, 4),
              minChroma,
              92,
            );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        band.toneOffset * 0.5;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) +
        band.toneOffset * 0.4;
    } else {
      // 语义锚（red/green）锁在走廊正中；其余 7 个走廊每轮整体平移 ±10°，
      // 走廊之间间隙最小 5°，平移后仍不重叠——给语义类原型一条安全的色相变异轴。
      const zoneShift = key === 'red' || key === 'green' ? 0 : rollSemanticShift;
      const jitter = (Math.random() - 0.5) * (band.max - band.min) * 0.75;
      const baseHue = clamp(band.center + jitter, band.min, band.max);
      const blendTarget =
        mood.categoryStrategy === 'semanticWarm' ? warmAnchorArgb : sourceArgb;
      const harmonized = Hct.fromInt(
        Blend.harmonize(
          Hct.from(baseHue, Math.max(baseStyleChroma, 44), 58).toInt(),
          blendTarget,
        ),
      );
      const hueDiff = ((harmonized.hue - baseHue + 540) % 360) - 180;
      const effectiveHarmonizeWeight =
        key === 'red' ? Math.min(mood.harmonizeWeight, 0.55) : mood.harmonizeWeight;
      const rawBlendedHue = baseHue + hueDiff * effectiveHarmonizeWeight + zoneShift;
      const guard = key === 'red' ? 0 : 4;
      targetHue = normalizeHue(
        clamp(rawBlendedHue, band.min + zoneShift - guard, band.max + zoneShift + guard),
      );
      const minChroma = key === 'red' ? 48 : 24;
      catChroma =
        key === 'yellow'
          ? clamp(baseStyleChroma * band.chromaScale * rollChromaScale, 30, 68)
          : clamp(baseStyleChroma * band.chromaScale * rollChromaScale, minChroma, 92);
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        band.toneOffset * 0.6;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) +
        band.toneOffset * 0.4;
    }

    rawCandidates[key] = {
      targetHue,
      catChroma,
      darkBaseTone,
      lightBaseTone,
    };
  }

  // Stage 2: 非语义原型若自然长出了红色系/绿色系，直接领养归位到 red/green 槽；缺席则不强塞。
  const adoptedKeys = isSemanticMood
    ? new Set<AdoptableSemanticKey>()
    : adoptNativeRedGreen(rawCandidates, lockedKeys);

  // Stage 2.5: 从分类色板挑选控件色 `accent`（共享同一彩度与色相家族），再走各自三栖求解器保可读性。
  const { hue: accentHue, chroma: accentChroma } = pickAccentFromCandidates(
    mood,
    seedHue,
    seedChroma,
    baseStyleChroma,
    rawCandidates,
    adoptedKeys,
  );
  const maxWhiteSafeTone = Math.floor(safeDarker(100, 3.6, 52));
  const darkAccentTargetTone = randomRange(mood.darkAccentTone[0], mood.darkAccentTone[1]);
  const lightAccentTone = clamp(
    Math.round(randomRange(mood.lightAccentTone[0] + 6, mood.lightAccentTone[1] + 8)),
    36,
    Math.min(52, maxWhiteSafeTone),
  );
  const solvedLightAccent = solveLightAccentHex(
    accentHue,
    accentChroma,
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

  // Stage 3: 基于最终槽位施加各自层级约束（indigo 彩度、Tools 白图标上限）并求解最终 HEX。
  // 每轮在可行窗口里挑一个子窗口：盘内保留阶梯，盘与盘之间整体轻重不同。
  const darkSubWindow = pickToneSubWindow(darkSurfaces, 'dark', true);
  const lightSubWindow = pickToneSubWindow(lightSurfaces, 'light', false);
  for (const key of CATEGORY_KEYS) {
    if (lockedKeys.has(key)) continue;
    const cand = rawCandidates[key];
    if (!cand) continue;

    // `indigo` 兼顾 Policies 选中胶囊与未选 tertiary 区分度，保留足够彩度
    let catChroma = cand.catChroma;
    if (key === 'indigo' && mood.categoryStrategy !== 'industrial') {
      catChroma = Math.max(catChroma, 38);
    }

    const darkToneMax = TOOLS_WHITE_ICON_KEYS.has(key) ? 61.2 : 82;
    const darkTone = clamp(
      Math.max(minDarkCategoryTone, cand.darkBaseTone),
      Math.max(56, minDarkCategoryTone),
      darkToneMax,
    );
    const lightTone = clamp(
      Math.min(maxLightCategoryTone, cand.lightBaseTone + 4),
      24,
      Math.min(52, maxLightCategoryTone),
    );

    const enforceStrictRed = isSemanticMood && key === 'red';
    darkWorking[key] = formatCategoryHexForHierarchy(
      key,
      cand.targetHue,
      catChroma,
      darkTone,
      darkSurfaces,
      'dark',
      enforceStrictRed,
      darkSubWindow,
    );
    lightWorking[key] = formatCategoryHexForHierarchy(
      key,
      cand.targetHue,
      catChroma,
      lightTone,
      lightSurfaces,
      'light',
      enforceStrictRed,
      lightSubWindow,
    );
  }

  // 同轮相邻色块最小 ΔE 去重护栏（语义原型保留 red 语义锁；非语义原型护住领养的原生红/绿）
  const isMonoOrMuted =
    mood.categoryStrategy === 'industrial' ||
    mood.categoryStrategy === 'blueprint' ||
    mood.categoryStrategy === 'chromaticMono';
  const rollSemanticLocks = isSemanticMood
    ? new Set<CategoryKey>(['red'])
    : new Set<CategoryKey>();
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
  enforcePaletteDistinctness(lightWorking, lightSurfaces, 'light', lockedKeys, {
    lockedSemanticKeys: rollSemanticLocks,
    adoptedSemanticKeys: adoptedKeys,
    preserveHueFamily: isMonoOrMuted,
    minAdjacentDeltaE: isMonoOrMuted
      ? PALETTE_POLICY.distinctness.roll.adjacentLightMono
      : PALETTE_POLICY.distinctness.roll.adjacentLight,
    minPairDeltaE: isMonoOrMuted
      ? PALETTE_POLICY.distinctness.roll.pair.mono
      : PALETTE_POLICY.distinctness.roll.pairLight,
  });

  // 语义锚相衬：红彩度贴全盘中位、红区中心回调；accent 给语义色让路
  if (isSemanticMood) {
    if (!lockedKeys.has('red')) {
      harmonizeRedAnchor(darkWorking);
      harmonizeRedAnchor(lightWorking);
    }
  }
  nextColors.accent = {
    light: separateAccentFromAnchors(
      nextColors.accent.light ?? solvedLightAccent,
      [lightWorking.red, lightWorking.green],
    ),
    dark: separateAccentFromAnchors(
      nextColors.accent.dark ?? solvedDarkAccent,
      [darkWorking.red, darkWorking.green],
    ),
  };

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

  if (rollScope !== 'both') {
    const mergedColors: ThemeState['colors'] = { ...theme.colors };
    for (const key of ALL_KEYS) {
      mergedColors[key] = {
        ...theme.colors[key],
        [rollScope]: nextColors[key][rollScope],
      };
    }
    return {
      theme: {
        name: 'Untitled',
        colors: mergedColors,
      },
      recipe: moodToRecipeSnapshot(mood, seedHue, adoptedKeys, mergedColors),
      moodId: mood.id,
    };
  }

  return {
    theme: {
      name: 'Untitled',
      colors: nextColors,
    },
    recipe: moodToRecipeSnapshot(mood, seedHue, adoptedKeys, nextColors),
    moodId: mood.id,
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
