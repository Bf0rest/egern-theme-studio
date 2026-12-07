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
import { contrastRatio } from '../lib/color';

export type GeneratorStrategy = 'semantic' | 'custom';
export type SemanticStyle = 'balanced' | 'soft' | 'vivid' | 'colorblind';
export type MaterialSchemeVariant =
  | 'tonalSpot'
  | 'expressive'
  | 'content'
  | 'rainbow'
  | 'neutral'
  | 'monochromatic'
  | 'triadic'
  | 'splitComplementary'
  | 'poline';
export type MaterialContrastLevel = 0 | 0.5 | 1;
export type GeneratorAnchor = 'seed' | NonStructureKey;

type InternalMaterialScheme =
  | 'tonalSpot'
  | 'vibrant'
  | 'expressive'
  | 'content'
  | 'fidelity'
  | 'fruitSalad'
  | 'rainbow'
  | 'neutral';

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
  accentHarmonizeWeight: number;
}

const SEMANTIC_STYLE_CONFIG: Record<
  Exclude<SemanticStyle, 'colorblind'>,
  SemanticStyleConfig
> = {
  balanced: {
    chroma: 56,
    lightTone: 48,
    darkTone: 73,
    jitterTone: 3.5,
    jitterChroma: 9,
    hueJitterFactor: 1,
    accentHarmonizeWeight: 0.55,
  },
  soft: {
    chroma: 34,
    lightTone: 50,
    darkTone: 77,
    jitterTone: 2.5,
    jitterChroma: 6,
    hueJitterFactor: 0.85,
    accentHarmonizeWeight: 0.65,
  },
  vivid: {
    chroma: 78,
    lightTone: 45,
    darkTone: 71,
    jitterTone: 4,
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

/**
 * Okabe & Ito (2008) colorblind-safe palette mapped onto Egern's 9 category keys.
 * Hues stay fixed on confusion-line-safe angles (never shifted by Blend.harmonize)
 * and rely on luminance separation + blue-yellow axis differentiation for protanopia,
 * deuteranopia, and tritanopia legibility.
 */
const OKABE_ITO_SPECS: Record<
  CategoryKey,
  { hue: number; chroma: number; darkTone: number; lightTone: number }
> = {
  red: { hue: 33, chroma: 76, darkTone: 67, lightTone: 44 }, // Vermilion-crimson (clearly red, away from green)
  orange: { hue: 67, chroma: 74, darkTone: 76, lightTone: 47 }, // Okabe-Ito Orange (#E69F00 family)
  yellow: { hue: 103, chroma: 64, darkTone: 87, lightTone: 44 }, // Okabe-Ito Yellow (#F0E442 family)
  green: { hue: 166, chroma: 62, darkTone: 72, lightTone: 43 }, // Okabe-Ito Bluish Green (#009E73 family)
  teal: { hue: 195, chroma: 50, darkTone: 78, lightTone: 40 }, // Distinct bright teal bridge
  cyan: { hue: 229, chroma: 62, darkTone: 76, lightTone: 46 }, // Okabe-Ito Sky Blue (#56B4E9 family)
  blue: { hue: 249, chroma: 68, darkTone: 64, lightTone: 38 }, // Okabe-Ito Deep Blue (#0072B2 family)
  indigo: { hue: 278, chroma: 64, darkTone: 72, lightTone: 34 }, // Deep Tol-compatible indigo
  purple: { hue: 345, chroma: 56, darkTone: 74, lightTone: 44 }, // Okabe-Ito Reddish Purple (#CC79A7 family)
};

const SLOT_HUE_SPREADS = [0, -14, 14, 0, -14, 14, 0, -14, 14] as const;
const SLOT_CHROMA_SCALES = [1, 0.92, 0.86, 1.04, 0.9, 1.08, 0.96, 0.88, 1.02] as const;
const MONO_HUE_OFFSETS = [0, -3, 3, -2, 2, -4, 4, -1, 1] as const;
const MONO_CHROMA_SCALES = [1.0, 0.82, 0.72, 1.1, 0.62, 0.96, 0.52, 0.88, 0.76] as const;

// 9 槽位对比度阶梯（在目标对比度基础上正向递增，保证相邻色块清晰区分且永不低于目标档位）
const MULTI_HUE_CONTRAST_STEPS = [0, 0.55, 0.2, 0.85, 0.35, 0.7, 0.1, 0.95, 0.45] as const;
const MONO_CONTRAST_STEPS = [0, 1.4, 0.45, 2.2, 0.9, 2.8, 0.2, 1.8, 1.15] as const;

// 经典色轮几何（Itten / Matsuda）：三色均衡（120°）与分裂互补（±150°）
const TRIADIC_LEG_ORDER = [0, 1, 2, 0, 1, 2, 0, 1, 2] as const;
const TRIADIC_SPREADS = [0, 0, 0, -10, -10, -10, 10, 10, 10] as const;
const SPLIT_COMP_LEG_ORDER = [0, 1, 2, 0, 2, 1, 0, 1, 2] as const;
const SPLIT_COMP_SPREADS = [0, -6, 6, -11, -8, 10, 11, 8, -4] as const;
const ANALOGOUS_HUE_SLOTS = [-46, 22, -16, 48, -32, 34, -4, 62, 10] as const;
const ANALOGOUS_TONE_SLOTS = [0, 8, -5, 11, -2, 6, -6, 9, 3] as const;
const INDUSTRIAL_TONE_SLOTS = [0, 16, -9, 11, -13, 19, -5, 7, 13] as const;
const INDUSTRIAL_CHROMA_MULT = [1.1, 0.55, 0.9, 0.45, 0.8, 0.35, 1.0, 0.6, 0.75] as const;

/** Adobe Leonardo 式目标对比度档位映射（WCAG AA / AA+ / AAA）。 */
const LEONARDO_CONTRAST_TARGETS: Record<MaterialContrastLevel, number> = {
  0: 4.5,
  0.5: 6.0,
  1: 7.5,
};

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

function resolveCardBackground(theme: ThemeState, mode: Mode): string {
  const candidate =
    theme.colors.secondaryGroupedBackground[mode] ??
    theme.colors.background[mode];
  return normalizeHex(candidate ?? '') ?? (mode === 'dark' ? '#1C1C1E' : '#FFFFFF');
}

function buildMaterialScheme(
  variant: InternalMaterialScheme,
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
    Hct.from(normalizeHue(hue), Math.max(0, chroma), clamp(tone, 0, 100)),
  );
  return hexFromArgb(safe.toInt()).toUpperCase();
}

/**
 * 表面底色专用（grouped / card / tertiary / customBg）：
 * 禁止经由 DislikeAnalyzer 把暗色表面（tone 0–30、hue 90–111、chroma > 16）强行弹回 tone 70，
 * 保证深色模式卡片底色始终维持高白字对比度（≥ 11:1）。
 */
function formatSurfaceHctHex(hue: number, chroma: number, tone: number): string {
  const hct = Hct.from(normalizeHue(hue), Math.max(0, chroma), clamp(tone, 0, 100));
  return hexFromArgb(hct.toInt()).toUpperCase();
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

/**
 * 以 HCT 生成候选 hex 后，用真实 WCAG 对比度对最终 hex 复算；
 * 若低于安全阈值，则按精确方向逐级调整 tone（黄绿色带同步收敛 chroma），
 * 直到达标或触达护栏边界（中灰底色不榨干彩度）。
 */
function formatHctHexWithContrast(
  hue: number,
  chroma: number,
  targetTone: number,
  backgroundHex: string,
  minRatio: number,
  preferredMode?: Mode,
): string {
  const safeHue = normalizeHue(hue);
  const pushDarker = shouldPushDarker(backgroundHex, preferredMode);
  const safeMinRatio = resolveReachableContrast(backgroundHex, minRatio, pushDarker);
  const toneStep = 1.5;
  const minTone = 10;
  const maxTone = 94;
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
      // DislikeAnalyzer 会把 hue 90-110、chroma>=15、tone<65 强制拉回 tone 70，
      // 往暗推进时需同步收敛 chroma 让 tone 真正下降。
      currentChroma *= 0.82;
    }
    candidate = formatHctHex(safeHue, currentChroma, tone);
  }

  return candidate;
}

/**
 * Adobe Leonardo 式目标对比度求解器：
 * 给定色相、彩度、实际背景色与目标 WCAG 对比度（如 4.5 / 6.0 / 7.5），
 * 通过二分搜索直接反推精确 HCT tone，再叠加用户明度微调（toneOffset）。
 */
function formatHctHexAtTargetContrast(
  hue: number,
  chroma: number,
  backgroundHex: string,
  targetRatio: number,
  preferredMode: Mode,
  toneOffset = 0,
): string {
  const safeHue = normalizeHue(hue);
  const pushDarker = shouldPushDarker(backgroundHex, preferredMode);
  const safeTarget = resolveReachableContrast(backgroundHex, targetRatio, pushDarker);
  const bgTone = Hct.fromInt(safeArgb(backgroundHex)).tone;
  const minTone = 10;
  const maxTone = 94;

  let workingChroma = Math.max(0, chroma);
  let solvedTone = pushDarker ? Math.max(minTone, bgTone - 40) : Math.min(maxTone, bgTone + 40);

  // 若黄绿色带在高彩度下因 DislikeAnalyzer 无法触及暗侧目标对比度，逐步收敛彩度后再二分求解。
  for (let pass = 0; pass < 6; pass += 1) {
    let low = pushDarker ? minTone : Math.min(maxTone, bgTone);
    let high = pushDarker ? Math.max(minTone, bgTone) : maxTone;

    const extremeTone = pushDarker ? low : high;
    const extremeRatio = contrastRatio(
      formatHctHex(safeHue, workingChroma, extremeTone),
      backgroundHex,
    );

    if (extremeRatio < safeTarget && isYellowGreenHue(safeHue) && pushDarker && workingChroma > 14) {
      workingChroma *= 0.72;
      continue;
    }

    for (let iter = 0; iter < 14; iter += 1) {
      const mid = (low + high) / 2;
      const midRatio = contrastRatio(
        formatHctHex(safeHue, workingChroma, mid),
        backgroundHex,
      );
      if (pushDarker) {
        // tone 越低对比度越高：达标则可尝试更靠近背景（更高 tone）以贴合目标对比度
        if (midRatio >= safeTarget) {
          solvedTone = mid;
          low = mid;
        } else {
          high = mid;
        }
      } else {
        // tone 越高对比度越高：达标则可尝试更靠近背景（更低 tone）以贴合目标对比度
        if (midRatio >= safeTarget) {
          solvedTone = mid;
          high = mid;
        } else {
          low = mid;
        }
      }
    }
    break;
  }

  const adjustedTone = clamp(solvedTone + toneOffset, minTone, maxTone);
  const candidate = formatHctHex(safeHue, workingChroma, adjustedTone);

  // 未主动压低明度时，确保最终值不低于目标下限；若用户主动拖了明度滑块，尊重用户微调。
  if (toneOffset === 0 && contrastRatio(candidate, backgroundHex) < safeTarget) {
    return formatHctHexWithContrast(
      safeHue,
      workingChroma,
      adjustedTone,
      backgroundHex,
      safeTarget,
      preferredMode,
    );
  }
  return candidate;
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
  const arcSpan = 125 + (variationSeed % 95); // 125°–219° 优雅弧跨
  const midShift = dir * (arcSpan * 0.48);
  const endShift = dir * arcSpan;

  const anchors = [
    { hue: normalizeHue(seedHue), r: clamp(baseChroma / 95, 0.35, 0.92), z: 0.25 },
    { hue: normalizeHue(seedHue + midShift), r: clamp((baseChroma * 0.88) / 95, 0.32, 0.86), z: 0.72 },
    { hue: normalizeHue(seedHue + endShift), r: clamp((baseChroma * 1.04) / 95, 0.38, 0.95), z: 0.48 },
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

    // X 使用正弦缓动、Y 略微相位偏移形成 Poline 标志性极坐标弧线，绕开圆心灰区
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
    const chroma = clamp(radius * 92, Math.max(24, baseChroma * 0.48), 92);
    const toneShift = (z - 0.5) * 14;

    results.push({ hue, chroma, toneShift });
  }

  return results;
}

function generateSemanticColor(
  key: CategoryKey,
  mode: Mode,
  style: SemanticStyle,
  accentArgb: number | null,
  cardBackgroundHex: string,
  familyTilt: number,
  lightnessShift: number,
  chromaShift: number,
  variation: number,
): string {
  const chromaMult = 1 + chromaShift / 100;

  // 色盲友好档：基于 Okabe & Ito (2008) 标准防混淆色相，不经 Blend.harmonize 偏移色相，
  // 仅结合当前卡片底色做 WCAG 对比度兜底。
  if (style === 'colorblind') {
    const spec = OKABE_ITO_SPECS[key];
    const toneNoise =
      variation === 0
        ? 0
        : (pseudoRandom(`cb:t:${key}:${mode}`, variation + 13) - 0.5) * 6;
    const chromaNoise =
      variation === 0
        ? 0
        : (pseudoRandom(`cb:c:${key}:${mode}`, variation + 29) - 0.5) * 10;

    const baseTone = mode === 'dark' ? spec.darkTone : spec.lightTone;
    const targetTone = clamp(baseTone + lightnessShift + toneNoise, 18, 92);
    const targetChroma = clamp((spec.chroma + chromaNoise) * chromaMult, 16, 92);

    return formatHctHexWithContrast(
      spec.hue,
      targetChroma,
      targetTone,
      cardBackgroundHex,
      4.5,
      mode,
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

  const halfSpan = (band.max - band.min) * 0.42 * config.hueJitterFactor;
  const rawHue = clamp(
    band.center + familyTilt * config.hueJitterFactor + hueNoise * 2 * halfSpan,
    band.min,
    band.max,
  );

  // 自动向用户当前的 `accent` 轻度色温调和，让 9 个分类色与自选主色/背景融为一体，同时严守各自语义走廊。
  let targetHue = rawHue;
  if (accentArgb !== null) {
    const harmonized = Hct.fromInt(
      Blend.harmonize(Hct.from(rawHue, config.chroma, 62).toInt(), accentArgb),
    );
    const hueDiff = ((harmonized.hue - rawHue + 540) % 360) - 180;
    targetHue = clamp(
      rawHue + hueDiff * config.accentHarmonizeWeight,
      band.min,
      band.max,
    );
  }

  const baseTone = mode === 'dark' ? config.darkTone : config.lightTone;
  const targetTone = clamp(
    baseTone + band.toneOffset + lightnessShift + toneNoise * config.jitterTone * 2,
    18,
    92,
  );

  const targetChroma = Math.max(
    8,
    (config.chroma * band.chromaScale + chromaNoise * config.jitterChroma * 2) *
      chromaMult,
  );

  return formatHctHexWithContrast(
    targetHue,
    targetChroma,
    targetTone,
    cardBackgroundHex,
    4.5,
    mode,
  );
}

/**
 * 池三（生成器 · 自定义）：
 * 以基准色（Anchor / Seed）为源色，按选定正统算法（Material 3 / Triadic / Split-Complementary / Poline）
 * 计算色相与彩度，再由 Adobe Leonardo 式目标对比度求解器针对当前卡片底色精准反推 HCT tone。
 */
function generateCustomSlotColor(
  key: CategoryKey,
  slot: number,
  mode: Mode,
  sourceHct: Hct,
  variant: MaterialSchemeVariant,
  scheme: DynamicScheme | null,
  analogousSet: readonly Hct[],
  polinePoints: ReadonlyArray<{ hue: number; chroma: number; toneShift: number }>,
  cardBackgroundHex: string,
  contrastLevel: MaterialContrastLevel,
  lightnessShift: number,
  chromaShift: number,
  variation: number,
): string {
  const chromaMult = 1 + chromaShift / 100;
  const baseTargetRatio = LEONARDO_CONTRAST_TARGETS[contrastLevel];
  const hueJitter =
    variation === 0
      ? 0
      : (pseudoRandom(`cust:h:${key}:${mode}:${variant}`, variation + 37) - 0.5) * 10;
  const chromaJitter =
    variation === 0
      ? 0
      : (pseudoRandom(`cust:c:${key}:${mode}:${variant}`, variation + 23) - 0.5) * 8;

  let hue = sourceHct.hue;
  let chroma = Math.max(sourceHct.chroma, 38);
  let slotContrastStep: number = MULTI_HUE_CONTRAST_STEPS[slot];

  if (variant === 'monochromatic') {
    hue = normalizeHue(sourceHct.hue + MONO_HUE_OFFSETS[slot] + hueJitter * 0.4);
    const baseChroma = Math.max(sourceHct.chroma * 0.9, 34);
    chroma = Math.max(6, (baseChroma * MONO_CHROMA_SCALES[slot] + chromaJitter) * chromaMult);
    slotContrastStep = MONO_CONTRAST_STEPS[slot];
  } else if (variant === 'triadic') {
    const leg = TRIADIC_LEG_ORDER[slot];
    hue = normalizeHue(sourceHct.hue + leg * 120 + TRIADIC_SPREADS[slot] + hueJitter * 0.6);
    const baseChroma = Math.max(sourceHct.chroma, 46);
    chroma = clamp((baseChroma * SLOT_CHROMA_SCALES[slot] + chromaJitter) * chromaMult, 20, 92);
  } else if (variant === 'splitComplementary') {
    const leg = SPLIT_COMP_LEG_ORDER[slot];
    const legAngle = leg === 0 ? 0 : leg === 1 ? 150 : 210;
    hue = normalizeHue(sourceHct.hue + legAngle + SPLIT_COMP_SPREADS[slot] + hueJitter * 0.6);
    const baseChroma = Math.max(sourceHct.chroma, 48);
    chroma = clamp((baseChroma * SLOT_CHROMA_SCALES[slot] + chromaJitter) * chromaMult, 22, 92);
  } else if (variant === 'poline') {
    const pt = polinePoints[slot];
    hue = normalizeHue(pt.hue + hueJitter * 0.5);
    chroma = clamp((pt.chroma + chromaJitter * 0.6) * chromaMult, 18, 92);
    slotContrastStep = clamp((pt.toneShift + 7) * 0.08, 0, 1.15);
  } else if (variant === 'neutral' && scheme) {
    const palettes = [
      scheme.primaryPalette,
      scheme.secondaryPalette,
      scheme.neutralVariantPalette,
    ];
    const palette = palettes[slot % palettes.length];
    hue = normalizeHue(palette.hue + hueJitter * 0.5);
    chroma = Math.max(2, (Math.max(palette.chroma, 8) + chromaJitter * 0.4) * chromaMult);
    slotContrastStep = MONO_CONTRAST_STEPS[slot];
  } else if (variant === 'content' && scheme) {
    const picked = analogousSet[slot % analogousSet.length] ?? scheme.sourceColorHct;
    hue = normalizeHue(picked.hue + hueJitter * 0.6);
    const fidelityBias = variation % 2 === 1;
    const baseChroma = Math.max(
      fidelityBias ? scheme.primaryPalette.chroma : scheme.secondaryPalette.chroma * 1.4,
      picked.chroma * 0.85,
      28,
    );
    chroma = Math.max(6, (baseChroma * SLOT_CHROMA_SCALES[slot] + chromaJitter) * chromaMult);
  } else if (scheme) {
    // tonalSpot（合并原 vibrant 弹性）、expressive、rainbow（合并原 fruitSalad 弹性）
    const palettes = [
      scheme.primaryPalette,
      scheme.secondaryPalette,
      scheme.tertiaryPalette,
    ];
    const groupIndex = Math.floor(slot / 3) % palettes.length;
    const palette = palettes[groupIndex];
    const spreadScale =
      variant === 'rainbow' ? 1.45 : variant === 'expressive' ? 1.25 : 1;
    hue = normalizeHue(
      palette.hue + SLOT_HUE_SPREADS[slot] * spreadScale + hueJitter,
    );
    const baseChroma = Math.max(palette.chroma, variant === 'tonalSpot' ? 28 : 40);
    chroma = Math.max(
      6,
      (baseChroma * SLOT_CHROMA_SCALES[slot] + chromaJitter) * chromaMult,
    );
  }

  return formatHctHexAtTargetContrast(
    hue,
    chroma,
    cardBackgroundHex,
    baseTargetRatio + slotContrastStep,
    mode,
    lightnessShift,
  );
}

export function generatePalette(input: GenerateInput): GeneratedPalette {
  const {
    theme,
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
  const cardBackgroundHex = resolveCardBackground(theme, mode);

  if (strategy === 'semantic') {
    const familyTilt =
      variation === 0
        ? 0
        : (pseudoRandom(`sem:tilt:${mode}:${semanticStyle}`, variation) - 0.5) * 14;
    const accentHex = normalizeHex(theme.colors.accent[mode] ?? '');
    const accentArgb = accentHex ? safeArgb(accentHex) : null;

    for (const key of CATEGORY_KEYS) {
      if (locks[key]) continue;

      output[key] = {
        [mode]: generateSemanticColor(
          key,
          mode,
          semanticStyle,
          accentArgb,
          cardBackgroundHex,
          familyTilt,
          lightnessShift,
          chromaShift,
          variation,
        ),
      };
    }
    return output;
  }

  const sourceHct = Hct.fromInt(safeArgb(sourceHex));

  // 合并对（tonalSpot↔vibrant、content↔fidelity、rainbow↔fruitSalad）在换一批时自然切换细微风格，不丢丰富度。
  let scheme: DynamicScheme | null = null;
  let analogousSet: readonly Hct[] = [];

  if (
    materialVariant === 'tonalSpot' ||
    materialVariant === 'expressive' ||
    materialVariant === 'content' ||
    materialVariant === 'rainbow' ||
    materialVariant === 'neutral'
  ) {
    let internalScheme: InternalMaterialScheme = materialVariant;
    if (materialVariant === 'tonalSpot' && variation % 2 === 1) {
      internalScheme = 'vibrant';
    } else if (materialVariant === 'content' && variation % 2 === 1) {
      internalScheme = 'fidelity';
    } else if (materialVariant === 'rainbow' && variation % 2 === 1) {
      internalScheme = 'fruitSalad';
    }
    scheme = buildMaterialScheme(
      internalScheme,
      sourceHct,
      mode === 'dark',
      contrastLevel,
    );
    if (materialVariant === 'content') {
      analogousSet = new TemperatureCache(sourceHct).analogous(9, 12);
    }
  }

  const polinePoints =
    materialVariant === 'poline'
      ? samplePolineAnchors(sourceHct.hue, Math.max(sourceHct.chroma, 48), variation)
      : [];

  for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
    const key = CATEGORY_KEYS[slot];
    if (locks[key] || (anchorCategory && key === anchorCategory)) continue;

    output[key] = {
      [mode]: generateCustomSlotColor(
        key,
        slot,
        mode,
        sourceHct,
        materialVariant,
        scheme,
        analogousSet,
        polinePoints,
        cardBackgroundHex,
        contrastLevel,
        lightnessShift,
        chromaShift,
        variation,
      ),
    };
  }

  return output;
}

const ROLL_SCHEMES: ReadonlyArray<
  Exclude<InternalMaterialScheme, 'neutral' | 'fruitSalad' | 'rainbow'>
> = ['tonalSpot', 'vibrant', 'content', 'fidelity', 'expressive'];

type RollCategoryStrategy =
  | 'semantic'
  | 'semanticWarm'
  | 'industrial'
  | 'analogous'
  | 'triadic'
  | 'splitComplementary'
  | 'poline';

interface RollMoodProfile {
  id: string;
  categoryStrategy: RollCategoryStrategy;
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
    darkAccentTone: [38, 47],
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
  // 4. 暖纸复古 / Gruvbox & Flexoki 温润羊皮纸质感
  {
    id: 'vintagePaper',
    categoryStrategy: 'semanticWarm',
    seedHueRange: [20, 150],
    darkSurfaceHueRange: [48, 86],
    lightSurfaceHueRange: [62, 92],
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
  // 5. 深邃宝石 / Midnight & Plum 高对比深主色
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
  // 6. 东京霓虹 / Tokyo Night 深蓝紫靛底 + 霓虹高亮分类色
  {
    id: 'tokyoNeon',
    categoryStrategy: 'semantic',
    seedHueRange: [220, 295],
    darkSurfaceHueRange: [250, 274],
    lightSurfaceHueRange: [228, 252],
    darkSurfaceChroma: [16, 26],
    lightSurfaceChroma: [8, 15],
    darkGroupedTone: [6, 11],
    darkCardGap: [7, 9],
    lightGroupedTone: [88, 92],
    lightCardGap: [5, 7],
    darkAccentTone: [40, 48],
    lightAccentTone: [32, 44],
    accentChroma: [68, 94],
    categoryChroma: [62, 88],
    darkCategoryTone: [70, 86],
    lightCategoryTone: [34, 46],
    harmonizeWeight: 0.5,
  },
  // 7. 和风森林 / Everforest 苔藓暗绿/岩灰底 + 低饱和自然矿物色
  {
    id: 'everforestMoss',
    categoryStrategy: 'semanticWarm',
    seedHueRange: [110, 168],
    darkSurfaceHueRange: [125, 158],
    lightSurfaceHueRange: [78, 118],
    darkSurfaceChroma: [8, 16],
    lightSurfaceChroma: [10, 18],
    darkGroupedTone: [9, 14],
    darkCardGap: [6, 8],
    lightGroupedTone: [89, 93],
    lightCardGap: [4, 6],
    darkAccentTone: [38, 46],
    lightAccentTone: [30, 42],
    accentChroma: [36, 56],
    categoryChroma: [30, 50],
    darkCategoryTone: [70, 82],
    lightCategoryTone: [34, 45],
    harmonizeWeight: 0.7,
  },
  // 8. 工业机械 / Nothing 信号风：纯无彩碳灰/钛灰底 + 低彩金属分类 + 高纯度信号主色 & 报错红
  {
    id: 'industrialSignal',
    categoryStrategy: 'industrial',
    darkSurfaceChroma: [0, 2],
    lightSurfaceChroma: [0, 2],
    darkGroupedTone: [2, 8],
    darkCardGap: [7, 9],
    lightGroupedTone: [91, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [40, 48],
    lightAccentTone: [34, 46],
    accentChroma: [72, 96],
    categoryChroma: [6, 16],
    darkCategoryTone: [62, 88],
    lightCategoryTone: [24, 48],
    harmonizeWeight: 0.3,
  },
  // 9. 邻近色氛围渐变（Itten / Matsuda Analogous，red 锁语义）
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
    harmonizeWeight: 0.75,
  },
  // 10. 三色均衡（Itten Triadic 120°，red 锁语义）
  {
    id: 'triadicBalance',
    categoryStrategy: 'triadic',
    darkSurfaceChroma: [10, 20],
    lightSurfaceChroma: [6, 14],
    darkGroupedTone: [4, 10],
    darkCardGap: [7, 9],
    lightGroupedTone: [91, 95],
    lightCardGap: [4, 6],
    darkAccentTone: [39, 48],
    lightAccentTone: [32, 44],
    accentChroma: [58, 86],
    categoryChroma: [48, 78],
    darkCategoryTone: [68, 84],
    lightCategoryTone: [32, 47],
    harmonizeWeight: 0.65,
  },
  // 11. 分裂互补撞色（Itten Split-Complementary ±150°，red 锁语义）
  {
    id: 'splitComplementPop',
    categoryStrategy: 'splitComplementary',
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
    harmonizeWeight: 0.7,
  },
  // 12. 极坐标曲线（Poline 极坐标锚点插值，red 锁语义）
  {
    id: 'polineArc',
    categoryStrategy: 'poline',
    darkSurfaceChroma: [10, 22],
    lightSurfaceChroma: [8, 16],
    darkGroupedTone: [5, 11],
    darkCardGap: [7, 9],
    lightGroupedTone: [90, 94],
    lightCardGap: [4, 6],
    darkAccentTone: [39, 48],
    lightAccentTone: [30, 44],
    accentChroma: [56, 86],
    categoryChroma: [46, 78],
    darkCategoryTone: [66, 86],
    lightCategoryTone: [30, 48],
    harmonizeWeight: 0.7,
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
  const minGap = range ? 30 : 65;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const candidate = range
      ? normalizeHue(randomRange(range[0], range[1]))
      : Math.random() * 360;
    if (lastSeedHue === null || hueDistance(candidate, lastSeedHue) >= minGap) {
      lastSeedHue = candidate;
      return candidate;
    }
  }
  const fallback = normalizeHue((lastSeedHue ?? 0) + (range ? 42 : 137.5));
  lastSeedHue = fallback;
  return fallback;
}

/**
 * Pool 1（「懒人配置」一键配色）：
 * Generates a cohesive, WCAG-readable 15-key Egern theme in one tap across 12 shuffled archetypes.
 * `red` is locked to the semantic error corridor in every archetype.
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

  const darkSurfaceHue = mood.darkSurfaceHueRange
    ? randomRange(mood.darkSurfaceHueRange[0], mood.darkSurfaceHueRange[1])
    : darkScheme.neutralVariantPalette.hue;
  const lightSurfaceHue = mood.lightSurfaceHueRange
    ? randomRange(mood.lightSurfaceHueRange[0], mood.lightSurfaceHueRange[1])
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

  const lightCardChromaFactor =
    mood.id === 'vintagePaper' || mood.id === 'everforestMoss' ? 0.72 : 0.55;

  const groupedBackground: ModeColor = {
    light: formatSurfaceHctHex(lightSurfaceHue, lightSurfaceChroma, lightGroupedTone),
    dark: formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkGroupedTone),
  };
  const secondaryGroupedBackground: ModeColor = {
    light: formatSurfaceHctHex(
      lightSurfaceHue,
      lightSurfaceChroma * lightCardChromaFactor,
      lightCardTone,
    ),
    dark: formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkCardTone),
  };
  const tertiaryGroupedBackground: ModeColor = {
    light: formatSurfaceHctHex(lightSurfaceHue, lightSurfaceChroma, lightTertiaryTone),
    dark: formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkTertiaryTone),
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
      'light',
    ),
    dark: formatHctHexWithContrast(
      darkScheme.primaryPalette.hue,
      darkAccentChroma,
      darkAccentTone,
      '#FFFFFF',
      4.6,
      'light',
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
  const warmAnchorArgb = Hct.from(54, 62, 58).toInt();
  const polinePoints =
    mood.categoryStrategy === 'poline'
      ? samplePolineAnchors(
          seedHue,
          baseStyleChroma,
          Math.floor(Math.random() * 10_000),
        )
      : [];

  for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
    const key = CATEGORY_KEYS[slot];
    if (locks[key]) continue;

    const band = SEMANTIC_BANDS[key];
    let targetHue: number;
    let catChroma: number;
    let darkBaseTone: number;
    let lightBaseTone: number;

    // `red` 承担失败/报错语义，所有风格（含工业/邻近/三色/分裂互补/Poline）统一锁定在红色语义走廊内。
    const useRelaxedStrategy = key !== 'red';

    if (useRelaxedStrategy && mood.categoryStrategy === 'industrial') {
      // 极克制冷金属灰阶：低彩度 + 强明度阶梯，将视觉焦点完全让给信号色 `accent` 与报错 `red`。
      targetHue = normalizeHue(225 + randomRange(-18, 18));
      catChroma = clamp(
        baseStyleChroma * INDUSTRIAL_CHROMA_MULT[slot] + randomRange(-2, 2),
        3,
        18,
      );
      darkBaseTone =
        (mood.darkCategoryTone[0] + mood.darkCategoryTone[1]) / 2 +
        INDUSTRIAL_TONE_SLOTS[slot];
      lightBaseTone =
        (mood.lightCategoryTone[0] + mood.lightCategoryTone[1]) / 2 -
        INDUSTRIAL_TONE_SLOTS[slot] * 0.7;
    } else if (useRelaxedStrategy && mood.categoryStrategy === 'analogous') {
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
    } else if (useRelaxedStrategy && mood.categoryStrategy === 'triadic') {
      const leg = TRIADIC_LEG_ORDER[slot];
      targetHue = normalizeHue(
        seedHue + leg * 120 + TRIADIC_SPREADS[slot] + randomRange(-6, 6),
      );
      catChroma = clamp(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-7, 7),
        32,
        90,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot] * 0.7;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.5;
    } else if (useRelaxedStrategy && mood.categoryStrategy === 'splitComplementary') {
      const leg = SPLIT_COMP_LEG_ORDER[slot];
      const legAngle = leg === 0 ? 0 : leg === 1 ? 150 : 210;
      targetHue = normalizeHue(
        seedHue + legAngle + SPLIT_COMP_SPREADS[slot] + randomRange(-6, 6),
      );
      catChroma = clamp(
        baseStyleChroma * SLOT_CHROMA_SCALES[slot] + randomRange(-8, 8),
        34,
        92,
      );
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[slot] * 0.75;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[slot] * 0.55;
    } else if (useRelaxedStrategy && mood.categoryStrategy === 'poline') {
      const pt = polinePoints[slot];
      targetHue = normalizeHue(pt.hue + randomRange(-5, 5));
      catChroma = clamp(pt.chroma + randomRange(-5, 5), 26, 90);
      darkBaseTone =
        randomRange(mood.darkCategoryTone[0], mood.darkCategoryTone[1]) +
        pt.toneShift * 0.65;
      lightBaseTone =
        randomRange(mood.lightCategoryTone[0], mood.lightCategoryTone[1]) -
        pt.toneShift * 0.5;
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
      const hueDiff = ((harmonized.hue - baseHue + 540) % 360) - 180;
      const effectiveHarmonizeWeight =
        key === 'red' ? Math.min(mood.harmonizeWeight, 0.75) : mood.harmonizeWeight;
      const rawBlendedHue = baseHue + hueDiff * effectiveHarmonizeWeight;
      const guard = key === 'red' ? 3 : 5;
      targetHue = normalizeHue(
        clamp(rawBlendedHue, band.min - guard, band.max + guard),
      );
      // 工业低彩风格下给报错红保留鲜明信号彩度，避免发灰失去警示语义。
      const minChroma =
        key === 'red' && mood.categoryStrategy === 'industrial' ? 52 : 20;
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
        activeMode,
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
        'light',
      ),
      dark: formatHctHexWithContrast(
        targetHue,
        catChroma,
        darkTone,
        darkCardBackground,
        4.5,
        'dark',
      ),
    };
  }

  return {
    name: theme.name,
    colors: nextColors,
  };
}
