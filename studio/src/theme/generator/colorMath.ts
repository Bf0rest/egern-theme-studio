import {
  argbFromHex,
  Contrast,
  DislikeAnalyzer,
  Hct,
  hexFromArgb,
} from '@material/material-color-utilities';
import { contrastRatio } from '../../lib/color';
import type { CategoryKey, Mode, ThemeState } from '../model';
import { CATEGORY_KEYS, normalizeHex } from '../model';
import { PALETTE_POLICY } from '../policy';
import type {
  AdoptableSemanticKey,
  PaletteStrategy,
  RollScope,
  SurfaceContext,
} from './types';
import {
  DNS_PIE_PAIRS,
  NATIVE_ADOPT_BANDS,
  POLICY_BAR_ORDER,
  SEMANTIC_BANDS,
  TOOLS_WHITE_ICON_KEYS,
} from './paletteSpecs';

export function pseudoRandom(seed: string, index: number): number {
  let hash = 2166136261;
  const input = `${seed}:${index}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeHue(value: number): number {
  const next = value % 360;
  return next < 0 ? next + 360 : next;
}

export function safeArgb(hex: string): number {
  const normalized = normalizeHex(hex) ?? '#5956EB';
  try {
    return argbFromHex(normalized);
  } catch {
    return argbFromHex('#5956EB');
  }
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const normalized = normalizeHex(hex) ?? '#000000';
  const n = Number.parseInt(normalized.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbTupleToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

/** 精确 sRGB alpha 混合（与 phone.ts / 浏览器 CSS 混合一致）。 */
export function compositeHex(fgHex: string, alpha: number, bgHex: string): string {
  const [fr, fg, fb] = hexToRgbTuple(fgHex);
  const [br, bg, bb] = hexToRgbTuple(bgHex);
  return rgbTupleToHex(
    fr * alpha + br * (1 - alpha),
    fg * alpha + bg * (1 - alpha),
    fb * alpha + bb * (1 - alpha),
  );
}

/** 轻量 CIE76 ΔE，用于防止相邻策略条/饼图切片塌缩成近似色或同色。 */
export function hexToLab(hex: string): [number, number, number] {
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

export function labDeltaE76(a: string, b: string): number {
  const [l1, a1, b1] = hexToLab(a);
  const [l2, a2, b2] = hexToLab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** 连接页胶囊真实文字对比度（`--key` 印在同色 20%/12% alpha 叠 `rootBg` 的 `--key-tag-bg` 上）。 */
export function tagContrastRatio(fgHex: string, rootBgHex: string, mode: Mode): number {
  const tagBg = compositeHex(fgHex, mode === 'dark' ? 0.2 : 0.12, rootBgHex);
  return contrastRatio(fgHex, tagBg);
}

/** Analytics Hostname 进度条真实对比度（91% alpha 色条叠在 `tertiary` 轨道上）。 */
export function chartOnTertiaryRatio(fgHex: string, tertiaryHex: string): number {
  const bar = compositeHex(fgHex, 0.91, tertiaryHex);
  return contrastRatio(bar, tertiaryHex);
}

/** 估算默认液态玻璃标签栏在当前页底色上的保守复合底色（用于 accent 对比度求解）。 */
export function compositeDefaultTabBar(pageHex: string, mode: Mode): string {
  const baseHex = mode === 'dark' ? '#242428' : '#FAFAFE';
  const alpha = mode === 'dark' ? 0.74 : 0.82;
  const first = compositeHex(baseHex, alpha, pageHex);
  return compositeHex(baseHex, alpha, first);
}

/** Policies 选中节点药丸（indigo 35% 深 / 26% 浅叠卡片）上一级黑白字的真实对比度。 */
export function indigoPillTextRatio(indigoHex: string, cardHex: string, mode: Mode): number {
  const pillBg = compositeHex(indigoHex, mode === 'dark' ? 0.35 : 0.26, cardHex);
  return contrastRatio(mode === 'dark' ? '#FFFFFF' : '#000000', pillBg);
}

/** iOS 固定二级灰字相对底色的真实对比度。 */
export function secondaryLabelRatio(bgHex: string, mode: Mode): number {
  const labelRgb = mode === 'dark' ? '#EBEBF5' : '#3C3C43';
  const blended = compositeHex(labelRgb, 0.6, bgHex);
  return contrastRatio(blended, bgHex);
}

export function resolveSurfaceContext(theme: ThemeState, mode: Mode): SurfaceContext {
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

export function safeDarker(tone: number, ratio: number, fallback: number): number {
  const result = Contrast.darker(tone, ratio);
  return result >= 0 ? result : fallback;
}

/** 盘的彩度中位（不含 red 本身） */
export function paletteMedianChroma(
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
export function harmonizeRedAnchor(hexes: Record<CategoryKey, string>): void {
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

export function formatHctHex(hue: number, chroma: number, tone: number): string {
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
export function formatSurfaceHctHex(hue: number, chroma: number, tone: number): string {
  const safeTone = clamp(tone, 0, 100);
  if (safeTone >= 99.4) return '#FFFFFF';
  const safeChroma = safeTone >= 98.5 && chroma <= 3 ? 0 : Math.max(0, chroma);
  const hct = Hct.from(normalizeHue(hue), safeChroma, safeTone);
  return hexFromArgb(hct.toInt()).toUpperCase();
}

/**
 * 最终 HEX 级 `red` 色相复核：确保 sRGB 量化后实际 HCT hue 依然稳守 [15.5°, 34.5°]，
 * 不出现偏橙褐（>35°）或越过下界（<15°）。
 */
export function clampFinalRedHue(hex: string): string {
  const hct = Hct.fromInt(safeArgb(hex));
  if (hct.hue >= 15.5 && hct.hue <= 34.5) return hex;
  const clampedHue = clamp(hct.hue > 180 ? 17 : hct.hue, 17, 30);
  return formatHctHex(clampedHue, Math.max(hct.chroma, 42), hct.tone);
}

/** 黄绿色带在低 tone 时容易因 sRGB 色域截断而出现亮度逃逸，需同步收敛 chroma。 */
export const YELLOW_GREEN_HUE_MIN = 60;
export const YELLOW_GREEN_HUE_MAX = 165;

export function isYellowGreenHue(hue: number): boolean {
  const safeHue = normalizeHue(hue);
  return safeHue >= YELLOW_GREEN_HUE_MIN && safeHue <= YELLOW_GREEN_HUE_MAX;
}

/**
 * 精确判定相对指定背景应往深推还是往亮推。
 * 使用 WCAG 真实黑白对比上限（等效于精确平衡中点 L = 0.1791），
 * 并在常规深/浅模式下优先尊重当前外观方向。
 */
export function shouldPushDarker(backgroundHex: string, preferredMode?: Mode): boolean {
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
export function resolveReachableContrast(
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
export const ICON_MIN_RATIO = PALETTE_POLICY.contrast.iconDark;
export const TAG_MIN_RATIO_LIGHT = PALETTE_POLICY.contrast.tag.light;
export const TAG_MIN_RATIO_DARK = PALETTE_POLICY.contrast.tag.dark;
export const CARD_MIN_RATIO_DARK = PALETTE_POLICY.contrast.card.dark;
export const CARD_MIN_RATIO_LIGHT = PALETTE_POLICY.contrast.card.light;

export const tagMinRatio = (mode: Mode): number =>
  mode === 'dark' ? TAG_MIN_RATIO_DARK : TAG_MIN_RATIO_LIGHT;
export const cardMinRatio = (mode: Mode): number =>
  mode === 'dark' ? CARD_MIN_RATIO_DARK : CARD_MIN_RATIO_LIGHT;
export const barOnTertiaryMin = (mode: Mode): number =>
  PALETTE_POLICY.contrast.barOnTertiary[mode];

/** 历史明度骨架区间（mood 给的 targetTone 都落在其中），用于线性映射到新窗口。 */
export const LEGACY_TONE_SPAN: Record<Mode, { lo: number; hi: number }> =
  PALETTE_POLICY.tone.legacySpan;

/** 新窗口的最大高度：过宽的阶梯会让类别色看起来像"深浅色卡"而不是同层级的分类色。 */
export const TONE_WINDOW_MAX_SPAN: Record<Mode, number> = PALETTE_POLICY.tone.windowMaxSpan;

export const toneWindowCache = new Map<string, { lo: number; hi: number } | null>();

export const TONE_SAMPLE_TABLE: ReadonlyArray<{ tone: number; hex: string }> = (() => {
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
export function resolveToneWindow(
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
export function pickToneSubWindow(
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
export function remapTone(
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
export function ladderTone(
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
export function ladderToneForVariation(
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
export function formatHctHexWithContrast(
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
export function formatCategoryHexForHierarchy(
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
export function solveDarkAccentHex(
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
export function solveLightAccentHex(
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
export function formatHctHexAtTargetContrast(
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
export function enforcePaletteDistinctness(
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
export function sinusoidalEase(t: number): number {
  return (1 - Math.cos(t * Math.PI)) / 2;
}

export function samplePolineAnchors(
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

export function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function hueDistance(a: number, b: number): number {
  const diff = Math.abs(normalizeHue(a) - normalizeHue(b));
  return diff > 180 ? 360 - diff : diff;
}

/**
 * 将落入浊黄绿段的色相按位置平滑映射至两侧干净区，避免多个颜色撞成同一坨橄榄绿。
 */
export function deflectHueBand(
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

export function labDist(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function chamferLab(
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

/**
 * 一张盘的无序感知指纹：9 分类色 + 页/卡 + accent。
 * 一键配色的候选筛选与离线审计共用这几个函数，避免“优化用的尺”和“验收用的尺”不是同一把。
 */
export interface RollVisualFingerprint {
  darkPage: [number, number, number];
  darkCard: [number, number, number];
  darkAccent: [number, number, number];
  darkCats: ReadonlyArray<[number, number, number]>;
  lightPage: [number, number, number];
  lightCard: [number, number, number];
  lightAccent: [number, number, number];
  lightCats: ReadonlyArray<[number, number, number]>;
}

export function themeToRollFingerprint(colors: ThemeState['colors']): RollVisualFingerprint {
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

export function rollFingerprintModeDistance(
  a: RollVisualFingerprint,
  b: RollVisualFingerprint,
  mode: Mode,
): number {
  const weights = PALETTE_POLICY.roll.visualDistance;
  if (mode === 'dark') {
    const surf = (labDist(a.darkPage, b.darkPage) + labDist(a.darkCard, b.darkCard)) / 2;
    const acc = labDist(a.darkAccent, b.darkAccent);
    return (
      weights.categories * chamferLab(a.darkCats, b.darkCats) +
      weights.surfaces * surf +
      weights.accent * acc
    );
  }
  const surf = (labDist(a.lightPage, b.lightPage) + labDist(a.lightCard, b.lightCard)) / 2;
  const acc = labDist(a.lightAccent, b.lightAccent);
  return (
    weights.categories * chamferLab(a.lightCats, b.lightCats) +
    weights.surfaces * surf +
    weights.accent * acc
  );
}

export function combineRollFingerprintDistances(
  darkDistance: number,
  lightDistance: number,
  rollScope: RollScope,
): number {
  if (rollScope === 'dark') return darkDistance;
  if (rollScope === 'light') return lightDistance;
  const weights = PALETTE_POLICY.roll.visualDistance;
  const weaker = Math.min(darkDistance, lightDistance * weights.lightModeBoost);
  return weaker * weights.weakerModeShare + ((darkDistance + lightDistance) / 2) * (1 - weights.weakerModeShare);
}

export function rollFingerprintDistance(
  a: RollVisualFingerprint,
  b: RollVisualFingerprint,
  rollScope: RollScope,
): number {
  return combineRollFingerprintDistances(
    rollFingerprintModeDistance(a, b, 'dark'),
    rollFingerprintModeDistance(a, b, 'light'),
    rollScope,
  );
}
