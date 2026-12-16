import { Hct } from '@material/material-color-utilities';
import { hexToHsl } from '../../lib/color';
import type { Mode } from '../model';
import { PALETTE_POLICY } from '../policy';
import type { LightSurfaceArchetype, PaletteIntensity, SurfaceStyle } from './types';
import type { RollSurfaceMode } from './moods/types';
import { INTENSITY_PROFILES } from './paletteSpecs';
import { assertNever } from './strategies';
import {
  clamp,
  compositeHex,
  deflectHueBand,
  formatSurfaceHctHex,
  hexToLab,
  normalizeHue,
  pseudoRandom,
  randomRange,
  safeArgb,
  secondaryLabelRatio,
} from './colorMath';

export function ensureDarkSecondarySafe(hex: string, hue: number, chroma: number, tone: number): string {
  let t = tone;
  let out = hex;
  const minRatio = PALETTE_POLICY.surface.secondaryLabelMin.dark;
  while (secondaryLabelRatio(out, 'dark') < minRatio && t > 2) {
    t -= 1;
    out = formatSurfaceHctHex(hue, chroma, t);
  }
  return out;
}

export function ensureLightSecondarySafe(hex: string, hue: number, chroma: number, tone: number): string {
  let t = tone;
  let out = hex;
  const minRatio = PALETTE_POLICY.surface.secondaryLabelMin.lightCard;
  while (secondaryLabelRatio(out, 'light') < minRatio && t < 96) {
    t += 1;
    out = formatSurfaceHctHex(hue, chroma, t);
  }
  return out;
}

export function ensureLightPageSecondarySafe(hex: string, hue: number, chroma: number, tone: number): string {
  let t = tone;
  let out = hex;
  const minRatio = PALETTE_POLICY.surface.secondaryLabelMin.lightPage;
  while (secondaryLabelRatio(out, 'light') < minRatio && t < 94) {
    t += 1;
    out = formatSurfaceHctHex(hue, chroma, t);
  }
  return out;
}

/**
 * 浅色卡片抗泛黄守卫：
 * 1) 暖黄/黄绿段（HCT 32°–148°）在高明度低彩度下极易呈现“老化发黄屏幕”观感，
 *    收敛卡片彩度以保纯净白/冷净底感，暖意仅留在页面外底（groupedBackground）。
 * 2) 绕开 HctSolver 在 tone >= 98.5 + hue ~120° 附近的 #FCFFDD 数值溢出伪影。
 */
export function formatLightCardHctHex(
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
 * 黑字界面质感浅卡：保留纸感与微染冷暖区分，硬守 HSL L ≥ 98%；
 * 若落入 tone >= 95 且在暖黄/橄榄段（含量化后落入），强制回归抗泛黄老化守卫。
 */
export function formatLightTintedCardHctHex(hue: number, chroma: number, tone: number): string {
  const safeHue = normalizeHue(hue);
  const safeChroma = clamp(chroma, 0, PALETTE_POLICY.surface.lightEditorialCard.chroma[1]);
  const [warmLo, warmHi] = PALETTE_POLICY.lightCard.warmHueRange;
  const { minHslL, antiYellowToneFloor } = PALETTE_POLICY.surface.lightEditorialCard;

  const resolveForTone = (t: number): string => {
    if (t >= antiYellowToneFloor && safeHue >= warmLo && safeHue <= warmHi) {
      return formatLightCardHctHex(safeHue, safeChroma, t);
    }
    let workingChroma = safeChroma;
    let candidate = ensureLightSecondarySafe(
      formatSurfaceHctHex(safeHue, workingChroma, t),
      safeHue,
      workingChroma,
      t,
    );
    for (let i = 0; i < 6; i += 1) {
      const [, a, b] = hexToLab(candidate);
      if (Math.hypot(a, b) <= 16.5 || workingChroma <= 1) break;
      workingChroma *= 0.84;
      candidate = ensureLightSecondarySafe(
        formatSurfaceHctHex(safeHue, workingChroma, t),
        safeHue,
        workingChroma,
        t,
      );
    }
    const resolved = Hct.fromInt(safeArgb(candidate));
    if (resolved.tone >= antiYellowToneFloor && resolved.hue >= warmLo && resolved.hue <= warmHi) {
      return formatLightCardHctHex(safeHue, safeChroma, Math.max(t, resolved.tone));
    }
    return candidate;
  };

  let workingTone = clamp(tone, 94.8, 98.0);
  let out = resolveForTone(workingTone);
  while (hexToHsl(out).l < minHslL && workingTone < 99.2) {
    workingTone = Math.min(99.2, workingTone + 0.4);
    out = resolveForTone(workingTone);
  }
  return out;
}

export function buildMidpointLightTertiaryHex(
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
export function solveLightGlassCardHex(lightPageHex: string, targetTone: number): string {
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
  // 玻璃档允许保留一点染色，但同样以 RGB 通道差为准（>6 才中和），并保底 HSL L ≥ 98%
  let out =
    Math.max(sr, sg, sb) - Math.min(sr, sg, sb) > PALETTE_POLICY.lightCard.glassMaxRgbSpread
      ? formatSurfaceHctHex(hct.hue, 0, cleanTone)
      : formatSurfaceHctHex(hct.hue, hct.chroma, cleanTone);
  let glassTone = cleanTone;
  while (hexToHsl(out).l < PALETTE_POLICY.surface.lightEditorialCard.minHslL && glassTone < 99.6) {
    glassTone = Math.min(99.6, glassTone + 0.4);
    out =
      Math.max(sr, sg, sb) - Math.min(sr, sg, sb) > PALETTE_POLICY.lightCard.glassMaxRgbSpread
        ? formatSurfaceHctHex(hct.hue, 0, glassTone)
        : formatSurfaceHctHex(hct.hue, hct.chroma, glassTone);
  }
  return out;
}

export function deriveSurfacesForStyle(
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

  switch (surfaceStyle) {
    case 'vividGlass': {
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
        tertiaryHex: solveDarkTertiaryHex(cardHex, r1),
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

  case 'highContrast': {
    if (mode === 'dark') {
      const chroma = r1 * 4;
      const pageTone = clamp(Math.round(r1 * 2 + Math.max(0, lightnessShift * 0.15)), 0, 4);
      const cardTone = clamp(8 + Math.round(r2 * 4 + lightnessShift * 0.2), 8, 14);
      const pageHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(variedHue, chroma, pageTone),
        variedHue,
        chroma,
        pageTone,
      );
      const cardHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(variedHue, chroma, cardTone),
        variedHue,
        chroma,
        cardTone,
      );
      return {
        pageHex,
        cardHex,
        tertiaryHex: solveDarkTertiaryHex(cardHex, r1),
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

  case 'softMist': {
    if (mode === 'dark') {
      const chroma = 6 + r2 * 6;
      const pageTone = clamp(7 + Math.round(r1 * 3 + lightnessShift * 0.2), 5, 11);
      const cardTone = clamp(
        pageTone + 5 + Math.round(r2),
        11,
        PALETTE_POLICY.surface.darkTintedPage.cardMaxTone,
      );
      const pageHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(variedHue, chroma, pageTone),
        variedHue,
        chroma,
        pageTone,
      );
      const cardHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(variedHue, chroma, cardTone),
        variedHue,
        chroma,
        cardTone,
      );
      return {
        pageHex,
        cardHex,
        tertiaryHex: solveDarkTertiaryHex(cardHex, r2),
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
    const cardTone = clamp(resolvedPageTone + 10.5 + r2 * 1.8, 95.2, 96.6);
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

  case 'deepTinted': {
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
        tertiaryHex: solveDarkTertiaryHex(cardHex, r1),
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
      clamp(95.4 + r2 * 1.2, 95.4, 96.8),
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

  case 'standard': {
    if (mode === 'dark') {
      const chromaRange = profile.darkSurfaceChroma;
      const chroma = chromaRange[0] + r2 * (chromaRange[1] - chromaRange[0]);
      const pageTone = clamp(3 + Math.round(r1 * 4 + lightnessShift * 0.2), 1, 9);
      const cardTone = clamp(
        pageTone + 6 + Math.round(r2),
        8,
        PALETTE_POLICY.surface.darkTintedPage.cardMaxTone,
      );
      const pageHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(variedHue, chroma, pageTone),
        variedHue,
        chroma,
        pageTone,
      );
      const cardHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(variedHue, chroma, cardTone),
        variedHue,
        chroma,
        cardTone,
      );
      return {
        pageHex,
        cardHex,
        tertiaryHex: solveDarkTertiaryHex(cardHex, r1),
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
    const cardTone = clamp(95.6 + r1 * 1.2, 95.5, 97.0);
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

  default:
    return assertNever(surfaceStyle, 'SurfaceStyle');
  }
}

/**
 * Porter-Duff 物理黑/白玻璃混合 + HCT 目标明度反解遮罩 α：
 * - 深色模式叠纯黑 `#000000`（如 #0000F2 → #000074 → #00004D），保留高饱和色相不发灰、白字 ≥ 15:1；
 * - 浅色模式叠纯白 `#FFFFFF`（如 #0000F2 → #E6E6FE → #CECEFC），保留清透白玻璃质感、黑字 ≥ 12:1。
 */
export function solveGlassHex(
  baseHex: string,
  scrimHex: '#000000' | '#FFFFFF',
  targetTone: number,
  minAlpha = 0.12,
): string {
  const pushDarker = scrimHex === '#000000';
  let low = minAlpha;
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
 * 深色轨道/策略组内格统一派生：以卡片底色叠纯黑遮罩微压暗 3.2–4.5 Tone（等价于取色器 HSL L - 3~4%），
 * 同时执行 T ≥ 5.2 防黑洞保底，避免策略组内格变成死黑窟窿。
 */
export function solveDarkTertiaryHex(cardHex: string, variationFactor = 0.5): string {
  const cardTone = Hct.fromInt(safeArgb(cardHex)).tone;
  const { toneDropRange, minTone, minCardGap } = PALETTE_POLICY.surface.darkTertiary;
  const brightnessRatio = clamp((cardTone - 9) / 8, 0, 1);
  const factor = clamp(brightnessRatio * 0.65 + clamp(variationFactor, 0, 1) * 0.35, 0, 1);
  const drop = toneDropRange[0] + (toneDropRange[1] - toneDropRange[0]) * factor;
  const targetTone = Math.max(minTone, cardTone - drop);
  let out = solveGlassHex(cardHex, '#000000', targetTone, 0.04);
  let actualTone = Hct.fromInt(safeArgb(out)).tone;
  if (actualTone < minTone && cardTone > minTone + minCardGap) {
    out = solveGlassHex(cardHex, '#000000', Math.min(cardTone - minCardGap, minTone + 0.35), 0.04);
    actualTone = Hct.fromInt(safeArgb(out)).tone;
  }
  if (cardTone - actualTone < minCardGap && cardTone - minCardGap >= 5.0) {
    out = solveGlassHex(cardHex, '#000000', cardTone - minCardGap, 0.04);
  }
  return out;
}

export function buildDarkSurfacesForRollMode(
  surfaceMode: RollSurfaceMode,
  params: {
    darkSurfaceHue: number;
    darkSurfaceChroma: number;
    darkGroupedToneRange: readonly [number, number];
    darkCardGapRange: readonly [number, number];
  },
): {
  darkPageHex: string;
  darkCardHex: string;
  darkTertHex: string;
  darkGroupedTone: number;
  darkCardTone: number;
  darkCustomBgTone: number;
} {
  const { darkSurfaceHue, darkSurfaceChroma, darkGroupedToneRange, darkCardGapRange } = params;

  switch (surfaceMode) {
    case 'vividGlass': {
      let darkGroupedTone = Math.round(
        randomRange(darkGroupedToneRange[0], darkGroupedToneRange[1]),
      );
      const darkPageHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkGroupedTone),
        darkSurfaceHue,
        darkSurfaceChroma,
        darkGroupedTone,
      );
      const darkCardHex = solveGlassHex(darkPageHex, '#000000', randomRange(9, 13));
      const darkTertHex = solveDarkTertiaryHex(darkCardHex, Math.random());

      darkGroupedTone = Hct.fromInt(safeArgb(darkPageHex)).tone;
      const darkCardTone = Hct.fromInt(safeArgb(darkCardHex)).tone;
      return {
        darkPageHex,
        darkCardHex,
        darkTertHex,
        darkGroupedTone,
        darkCardTone,
        darkCustomBgTone: clamp(darkCardTone, 6, 14),
      };
    }

    case 'deepRecessed': {
      let darkGroupedTone = Math.round(
        randomRange(darkGroupedToneRange[0], darkGroupedToneRange[1]),
      );
      const darkPageHex = ensureDarkSecondarySafe(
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
      const darkCardHex = solveGlassHex(darkPageHex, '#000000', targetRecessedCardTone);
      const darkTertHex = solveDarkTertiaryHex(darkCardHex, Math.random());
      darkGroupedTone = Hct.fromInt(safeArgb(darkPageHex)).tone;
      const darkCardTone = Hct.fromInt(safeArgb(darkCardHex)).tone;
      return {
        darkPageHex,
        darkCardHex,
        darkTertHex,
        darkGroupedTone,
        darkCardTone,
        darkCustomBgTone: clamp(darkCardTone, 8, 14),
      };
    }

    case 'oledBlack':
    case 'deepTinted':
    case 'softNeutral':
    case 'tintedMist':
    case 'whitePageInverted': {
      let darkGroupedTone = Math.round(
        randomRange(darkGroupedToneRange[0], darkGroupedToneRange[1]),
      );
      let darkCardTone = clamp(
        darkGroupedTone + Math.round(randomRange(darkCardGapRange[0], darkCardGapRange[1])),
        8,
        PALETTE_POLICY.surface.darkTintedPage.cardMaxTone,
      );
      const darkCustomBgTone = clamp(darkCardTone - 1, 2, 16);

      let darkPageHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma, darkGroupedTone),
        darkSurfaceHue,
        darkSurfaceChroma,
        darkGroupedTone,
      );
      const darkCardHex = ensureDarkSecondarySafe(
        formatSurfaceHctHex(darkSurfaceHue, darkSurfaceChroma * 0.88, darkCardTone),
        darkSurfaceHue,
        darkSurfaceChroma * 0.88,
        darkCardTone,
      );
      const darkTertHex = solveDarkTertiaryHex(darkCardHex, Math.random());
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
      return {
        darkPageHex,
        darkCardHex,
        darkTertHex,
        darkGroupedTone,
        darkCardTone,
        darkCustomBgTone,
      };
    }

    default:
      return assertNever(surfaceMode, 'RollSurfaceMode');
  }
}

export function buildLightSurfacesForArchetype(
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
  switch (archetype) {
    case 'nativeWhite': {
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

    case 'crispPrint': {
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

    case 'tintedCanvas': {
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
      const targetCardTone = randomRange(95.4, 96.8);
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

    case 'editorialPaper': {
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
      const targetCardTone = clamp(lightGroupedTone + randomRange(10.0, 12.2), 95.2, 96.6);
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

    case 'recessedTinted': {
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
        randomRange(95.5, 97.0),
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

    case 'frostedGlass': {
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

    default:
      return assertNever(archetype, 'LightSurfaceArchetype');
  }
}
