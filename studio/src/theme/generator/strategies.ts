import { Hct } from '@material/material-color-utilities';
import type { CategoryKey, Mode } from '../model';
import type {
  LightCompositionStyle,
  LightSurfaceArchetype,
  PaletteIntensity,
  PaletteStrategy,
  SurfaceStyle,
} from './types';
import type {
  RollCategoryStrategy,
  RollMoodProfile,
  RollSurfaceMode,
} from './moods/types';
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
  MONO_CONTRAST_STEPS,
  MULTI_CLUSTER_OFFSETS,
  MULTI_HUE_CONTRAST_STEPS,
  SEMANTIC_BANDS,
  SLOT_CHROMA_SCALES,
  SPLIT_COMP_LEG_ORDER,
  SPLIT_COMP_SPREADS,
  TETRADIC_ANGLES,
  TETRADIC_LEG_ORDER,
  TETRADIC_SPREADS,
  TRIADIC_LEG_ORDER,
  TRIADIC_SPREADS,
  WARM_COOL_MASK,
  WARM_COOL_OFFSETS,
  type IntensityProfile,
} from './paletteSpecs';
import {
  clamp,
  normalizeHue,
  randomRange,
} from './colorMath';

export interface PolineAnchor {
  hue: number;
  chroma: number;
  toneShift: number;
}

/** 编译期穷举守卫：任一联合类型分支漏接时由 tsc 报错，并在运行期显式抛出。 */
export function assertNever(value: never, context: string): never {
  throw new Error(`未处理的${context}分支：${String(value)}`);
}

// ---------- 结构层注册表与 Roll → Panel 表面映射 ----------

export interface SurfaceStyleOption {
  value: SurfaceStyle;
  label: string;
  hint: string;
}

export const SURFACE_STYLE_REGISTRY: Readonly<Record<SurfaceStyle, SurfaceStyleOption>> = {
  keep: {
    value: 'keep',
    label: '保持底色',
    hint: '仅调整分类色与主色，不改动现有背景与卡片底色',
  },
  highContrast: {
    value: 'highContrast',
    label: '极简反差',
    hint: '深色极暗 OLED / 浅色莫兰迪石页与纯白卡片',
  },
  standard: {
    value: 'standard',
    label: '标准微染',
    hint: '基于主色相派生轻微色偏的深浅层级底面',
  },
  softMist: {
    value: 'softMist',
    label: '柔和雾纸',
    hint: '低彩度雾灰与暖白纸面质感的舒缓底面',
  },
  deepTinted: {
    value: 'deepTinted',
    label: '深邃有色',
    hint: '深色中暗有色底 / 浅色中浅莫兰迪彩底与柔白纸卡',
  },
  vividGlass: {
    value: 'vividGlass',
    label: '鲜艳玻璃',
    hint: '深色彩色玻璃与浅色淡彩雾玻璃通透层次',
  },
};

export const SURFACE_STYLE_ORDER: readonly SurfaceStyle[] = [
  'keep',
  'highContrast',
  'standard',
  'softMist',
  'deepTinted',
  'vividGlass',
];

export const SURFACE_STYLE_OPTIONS: readonly SurfaceStyleOption[] = SURFACE_STYLE_ORDER.map(
  (key) => SURFACE_STYLE_REGISTRY[key],
);

export const ROLL_SURFACE_MODE_TO_PANEL_STYLE: Readonly<Record<RollSurfaceMode, SurfaceStyle>> = {
  vividGlass: 'vividGlass',
  oledBlack: 'highContrast',
  whitePageInverted: 'highContrast',
  softNeutral: 'softMist',
  deepTinted: 'deepTinted',
  deepRecessed: 'deepTinted',
  tintedMist: 'standard',
};

export const LIGHT_ARCHETYPE_TO_PANEL_STYLE: Readonly<
  Record<LightSurfaceArchetype, SurfaceStyle>
> = {
  nativeWhite: 'keep',
  crispPrint: 'highContrast',
  tintedCanvas: 'deepTinted',
  editorialPaper: 'softMist',
  frostedGlass: 'vividGlass',
  recessedTinted: 'standard',
};

export const LIGHT_COMPOSITION_TO_PANEL_STRATEGY: Readonly<
  Record<LightCompositionStyle, PaletteStrategy | null>
> = {
  inkPaper: 'focalPop',
  risoDuoInk: 'duoAccent',
  gouacheEditorial: 'analogous',
  daylightJewel: null,
};

// ---------- 共享色轮几何基元 ----------

function duoAccentBaseHue(seedHue: number, slot: number, duoPoleGap: number): number {
  const pole = DUO_ACCENT_MASK[slot] === 1 ? normalizeHue(seedHue + duoPoleGap) : seedHue;
  return normalizeHue(pole + DUO_ACCENT_SPREADS[slot]);
}

function focalPopSlotHue(
  seedHue: number,
  focalPopHue: number,
  slot: number,
): { isFocal: boolean; baseHue: number } {
  const isFocal = FOCAL_POP_SLOTS.has(slot);
  const baseHue = isFocal
    ? normalizeHue(focalPopHue + (FOCAL_POP_OFFSETS[slot] ?? 0))
    : normalizeHue(seedHue + FOCAL_ANCHOR_OFFSETS[slot]);
  return { isFocal, baseHue };
}

function triadicBaseHue(seedHue: number, slot: number): number {
  const leg = TRIADIC_LEG_ORDER[slot];
  return normalizeHue(seedHue + leg * 120 + TRIADIC_SPREADS[slot]);
}

function splitCompBaseHue(seedHue: number, slot: number): number {
  const leg = SPLIT_COMP_LEG_ORDER[slot];
  const legAngle = leg === 0 ? 0 : leg === 1 ? 150 : 210;
  return normalizeHue(seedHue + legAngle + SPLIT_COMP_SPREADS[slot]);
}

function warmCoolBaseHue(
  seedHue: number,
  warmCoolSurfaceHue: number,
  slot: number,
): number {
  const anchorHue = WARM_COOL_MASK[slot] === 1 ? warmCoolSurfaceHue : seedHue;
  return normalizeHue(anchorHue + WARM_COOL_OFFSETS[slot]);
}

function chromaticMonoBaseHue(seedHue: number, slot: number): number {
  return normalizeHue(seedHue + CHROMATIC_MONO_HUE_SLOTS[slot]);
}

function multiClusterBaseHue(
  seedHue: number,
  clusterDirection: number,
  slot: number,
): number {
  return normalizeHue(seedHue + clusterDirection * MULTI_CLUSTER_OFFSETS[slot]);
}

// ---------- Panel（配色面板）策略注册表 ----------

export interface PanelStrategyOption {
  value: PaletteStrategy;
  label: string;
  hint: string;
}

export interface PanelStrategySpec extends PanelStrategyOption {
  isSemantic: boolean;
  isMonoLike: boolean;
  deflectMuddySeedHue: boolean;
  lightDistinctnessMinChromaFloor?: number;
  accentChromaMode: 'industrial' | 'default';
}

export const PANEL_STRATEGY_REGISTRY: Readonly<Record<PaletteStrategy, PanelStrategySpec>> = {
  semantic: {
    value: 'semantic',
    label: '语义自然',
    hint: '保留 9 个分类各自色名语义并融入当前主色氛围',
    isSemantic: true,
    isMonoLike: false,
    deflectMuddySeedHue: false,
    accentChromaMode: 'default',
  },
  chromaticMono: {
    value: 'chromaticMono',
    label: '同色系',
    hint: '围绕主色相展开单色明暗与彩度层次',
    isSemantic: false,
    isMonoLike: true,
    deflectMuddySeedHue: true,
    accentChromaMode: 'default',
  },
  industrial: {
    value: 'industrial',
    label: '低彩工业',
    hint: '围绕主色相展开克制低彩度的金属工业层次',
    isSemantic: false,
    isMonoLike: true,
    deflectMuddySeedHue: false,
    accentChromaMode: 'industrial',
  },
  duoAccent: {
    value: 'duoAccent',
    label: '双极撞色',
    hint: '主色与对冲副色构成双极撞色聚焦层次',
    isSemantic: false,
    isMonoLike: false,
    deflectMuddySeedHue: false,
    accentChromaMode: 'default',
  },
  focalPop: {
    value: 'focalPop',
    label: '焦点跳色',
    hint: '6 格克制锚色托起 3 格高饱和焦点跳色',
    isSemantic: false,
    isMonoLike: false,
    deflectMuddySeedHue: false,
    lightDistinctnessMinChromaFloor: 8,
    accentChromaMode: 'default',
  },
  analogous: {
    value: 'analogous',
    label: '邻近色',
    hint: '基于 HCT 色温提纯展开鲜艳通透的邻近和谐色盘',
    isSemantic: false,
    isMonoLike: false,
    deflectMuddySeedHue: false,
    accentChromaMode: 'default',
  },
  triadic: {
    value: 'triadic',
    label: '三色均衡',
    hint: 'Itten 120° 等距三色轮均衡搭配',
    isSemantic: false,
    isMonoLike: false,
    deflectMuddySeedHue: false,
    accentChromaMode: 'default',
  },
  splitComplementary: {
    value: 'splitComplementary',
    label: '分裂互补',
    hint: 'Itten ±150° 柔和对比撞色',
    isSemantic: false,
    isMonoLike: false,
    deflectMuddySeedHue: false,
    accentChromaMode: 'default',
  },
  warmCool: {
    value: 'warmCool',
    label: '冷暖对冲',
    hint: '冷底暖前景或暖底冷前景的电影感撞色',
    isSemantic: false,
    isMonoLike: false,
    deflectMuddySeedHue: false,
    accentChromaMode: 'default',
  },
  multiCluster: {
    value: 'multiCluster',
    label: '多簇分布',
    hint: '240° 非均匀多簇分布并保留留白呼吸感',
    isSemantic: false,
    isMonoLike: false,
    deflectMuddySeedHue: false,
    accentChromaMode: 'default',
  },
  poline: {
    value: 'poline',
    label: '极坐标',
    hint: 'Poline 极坐标锚点平滑曲线插值',
    isSemantic: false,
    isMonoLike: false,
    deflectMuddySeedHue: false,
    accentChromaMode: 'default',
  },
  colorblind: {
    value: 'colorblind',
    label: '色盲友好',
    hint: 'Okabe-Ito 色觉无障碍高辨识语义色盘',
    isSemantic: true,
    isMonoLike: false,
    deflectMuddySeedHue: false,
    accentChromaMode: 'default',
  },
};

export const PANEL_STRATEGY_ORDER: readonly PaletteStrategy[] = [
  'semantic',
  'chromaticMono',
  'industrial',
  'duoAccent',
  'focalPop',
  'analogous',
  'triadic',
  'splitComplementary',
  'warmCool',
  'multiCluster',
  'poline',
  'colorblind',
];

export const PANEL_STRATEGY_OPTIONS: readonly PanelStrategyOption[] = PANEL_STRATEGY_ORDER.map(
  (key) => {
    const { value, label, hint } = PANEL_STRATEGY_REGISTRY[key];
    return { value, label, hint };
  },
);

export function isSemanticStrategy(strategy: PaletteStrategy): boolean {
  return PANEL_STRATEGY_REGISTRY[strategy].isSemantic;
}

export type NonSemanticPanelStrategy = Exclude<PaletteStrategy, 'semantic' | 'colorblind'>;

export interface PanelSlotContext {
  effSlot: number;
  mode: Mode;
  intensity: PaletteIntensity;
  profile: IntensityProfile;
  seedHue: number;
  sourceHct: Hct;
  analogousSet: readonly Hct[];
  analogousBaseChroma: number;
  polinePoints: readonly PolineAnchor[];
  warmCoolSurfaceHue: number;
  duoPoleGap: number;
  focalPopHue: number;
  clusterDir: number;
  panelChromaScale: number;
  chromaMult: number;
  hueJitter: number;
  chromaJitter: number;
}

export interface PanelAccentHueContext {
  seedHue: number;
  varStep: number;
  variation: number;
  duoPoleGap: number;
  focalPopHue: number;
  warmCoolSurfaceHue: number;
  analogousSet: readonly Hct[];
  polinePoints: readonly PolineAnchor[];
}

export interface PanelGeometryHandler {
  sampleSlot: (ctx: PanelSlotContext) => { hue: number; chroma: number; step: number };
  resolveSyncAccentHue: (ctx: PanelAccentHueContext) => number;
}

export const PANEL_GEOMETRY_HANDLERS: Readonly<
  Record<NonSemanticPanelStrategy, PanelGeometryHandler>
> = {
  analogous: {
    sampleSlot: (ctx) => {
      const picked = ctx.analogousSet[ctx.effSlot % ctx.analogousSet.length] ?? ctx.sourceHct;
      return {
        hue: normalizeHue(picked.hue + ctx.hueJitter * 0.75),
        chroma: clamp(
          (ctx.analogousBaseChroma * SLOT_CHROMA_SCALES[ctx.effSlot] * ctx.panelChromaScale +
            ctx.chromaJitter) *
            ctx.chromaMult,
          ctx.profile.minCatChroma,
          ctx.profile.maxCatChroma,
        ),
        step: MULTI_HUE_CONTRAST_STEPS[ctx.effSlot],
      };
    },
    resolveSyncAccentHue: (ctx) =>
      ctx.variation > 0
        ? (ctx.analogousSet[ctx.varStep % ctx.analogousSet.length]?.hue ?? ctx.seedHue)
        : ctx.seedHue,
  },
  chromaticMono: {
    sampleSlot: (ctx) => ({
      hue: normalizeHue(
        chromaticMonoBaseHue(ctx.seedHue, ctx.effSlot) + ctx.hueJitter * 0.35,
      ),
      chroma: clamp(
        (ctx.profile.baseChroma *
          CHROMATIC_MONO_CHROMA_MULT[ctx.effSlot] *
          ctx.panelChromaScale +
          ctx.chromaJitter * 0.55) *
          ctx.chromaMult,
        Math.max(16, ctx.profile.minCatChroma - 4),
        ctx.profile.maxCatChroma,
      ),
      step: MONO_CONTRAST_STEPS[ctx.effSlot],
    }),
    resolveSyncAccentHue: (ctx) => ctx.seedHue,
  },
  triadic: {
    sampleSlot: (ctx) => ({
      hue: normalizeHue(triadicBaseHue(ctx.seedHue, ctx.effSlot) + ctx.hueJitter * 0.75),
      chroma: clamp(
        (Math.max(ctx.profile.baseChroma, 44) *
          SLOT_CHROMA_SCALES[ctx.effSlot] *
          ctx.panelChromaScale +
          ctx.chromaJitter) *
          ctx.chromaMult,
        ctx.profile.minCatChroma,
        ctx.profile.maxCatChroma,
      ),
      step: MULTI_HUE_CONTRAST_STEPS[ctx.effSlot],
    }),
    resolveSyncAccentHue: (ctx) => normalizeHue(ctx.seedHue + (ctx.varStep % 3) * 120),
  },
  splitComplementary: {
    sampleSlot: (ctx) => ({
      hue: normalizeHue(splitCompBaseHue(ctx.seedHue, ctx.effSlot) + ctx.hueJitter * 0.75),
      chroma: clamp(
        (Math.max(ctx.profile.baseChroma, 46) *
          SLOT_CHROMA_SCALES[ctx.effSlot] *
          ctx.panelChromaScale +
          ctx.chromaJitter) *
          ctx.chromaMult,
        ctx.profile.minCatChroma,
        ctx.profile.maxCatChroma,
      ),
      step: MULTI_HUE_CONTRAST_STEPS[ctx.effSlot],
    }),
    resolveSyncAccentHue: (ctx) => {
      const scOffsets = [150, 210, 0] as const;
      return normalizeHue(ctx.seedHue + scOffsets[ctx.varStep % 3]);
    },
  },
  warmCool: {
    sampleSlot: (ctx) => ({
      hue: normalizeHue(
        warmCoolBaseHue(ctx.seedHue, ctx.warmCoolSurfaceHue, ctx.effSlot) +
          ctx.hueJitter * 0.75,
      ),
      chroma: clamp(
        (ctx.profile.baseChroma * SLOT_CHROMA_SCALES[ctx.effSlot] * ctx.panelChromaScale +
          ctx.chromaJitter) *
          ctx.chromaMult,
        ctx.profile.minCatChroma,
        ctx.profile.maxCatChroma,
      ),
      step: MULTI_HUE_CONTRAST_STEPS[ctx.effSlot],
    }),
    resolveSyncAccentHue: (ctx) =>
      ctx.varStep % 2 === 1 ? ctx.warmCoolSurfaceHue : ctx.seedHue,
  },
  duoAccent: {
    sampleSlot: (ctx) => ({
      hue: normalizeHue(
        duoAccentBaseHue(ctx.seedHue, ctx.effSlot, ctx.duoPoleGap) + ctx.hueJitter * 0.5,
      ),
      chroma: clamp(
        (Math.max(ctx.profile.baseChroma, 44) *
          SLOT_CHROMA_SCALES[ctx.effSlot] *
          ctx.panelChromaScale +
          ctx.chromaJitter * 0.7) *
          ctx.chromaMult,
        ctx.profile.minCatChroma,
        ctx.profile.maxCatChroma,
      ),
      step: MULTI_HUE_CONTRAST_STEPS[ctx.effSlot],
    }),
    resolveSyncAccentHue: (ctx) =>
      ctx.varStep % 2 === 1 ? normalizeHue(ctx.seedHue + ctx.duoPoleGap) : ctx.seedHue,
  },
  focalPop: {
    sampleSlot: (ctx) => {
      const { isFocal, baseHue } = focalPopSlotHue(ctx.seedHue, ctx.focalPopHue, ctx.effSlot);
      if (isFocal) {
        return {
          hue: normalizeHue(baseHue + ctx.hueJitter * 0.5),
          chroma: clamp(
            (Math.max(ctx.profile.baseChroma * 1.15, 62) *
              SLOT_CHROMA_SCALES[ctx.effSlot] *
              ctx.panelChromaScale +
              ctx.chromaJitter * 0.5) *
              ctx.chromaMult,
            52,
            92,
          ),
          step: MULTI_HUE_CONTRAST_STEPS[ctx.effSlot],
        };
      }
      return {
        hue: normalizeHue(baseHue + ctx.hueJitter * 0.4),
        chroma:
          ctx.mode === 'light'
            ? clamp(
                (clamp(ctx.profile.baseChroma * 0.3, 10, 22) *
                  SLOT_CHROMA_SCALES[ctx.effSlot] +
                  ctx.chromaJitter * 0.25) *
                  ctx.chromaMult,
                8,
                24,
              )
            : clamp(
                (clamp(ctx.profile.baseChroma * 0.44, 18, 34) *
                  SLOT_CHROMA_SCALES[ctx.effSlot] +
                  ctx.chromaJitter * 0.35) *
                  ctx.chromaMult,
                14,
                42,
              ),
        step: MULTI_HUE_CONTRAST_STEPS[ctx.effSlot],
      };
    },
    resolveSyncAccentHue: (ctx) => ctx.focalPopHue,
  },
  multiCluster: {
    sampleSlot: (ctx) => ({
      hue: normalizeHue(
        multiClusterBaseHue(ctx.seedHue, ctx.clusterDir, ctx.effSlot) + ctx.hueJitter * 0.6,
      ),
      chroma: clamp(
        (ctx.profile.baseChroma * SLOT_CHROMA_SCALES[ctx.effSlot] * ctx.panelChromaScale +
          ctx.chromaJitter * 0.75) *
          ctx.chromaMult,
        ctx.profile.minCatChroma,
        ctx.profile.maxCatChroma,
      ),
      step: MULTI_HUE_CONTRAST_STEPS[ctx.effSlot],
    }),
    resolveSyncAccentHue: (ctx) =>
      ctx.variation > 0
        ? normalizeHue(
            ctx.seedHue + MULTI_CLUSTER_OFFSETS[ctx.varStep % MULTI_CLUSTER_OFFSETS.length],
          )
        : ctx.seedHue,
  },
  poline: {
    sampleSlot: (ctx) => {
      const pt = ctx.polinePoints[ctx.effSlot];
      return {
        hue: normalizeHue(pt.hue + ctx.hueJitter * 0.6),
        chroma: clamp(
          (pt.chroma * (ctx.profile.baseChroma / 58) * ctx.panelChromaScale +
            ctx.chromaJitter * 0.65) *
            ctx.chromaMult,
          ctx.profile.minCatChroma,
          ctx.profile.maxCatChroma,
        ),
        step: clamp((pt.toneShift + 5) * 0.1, 0, 1.15),
      };
    },
    resolveSyncAccentHue: (ctx) =>
      ctx.variation > 0
        ? (ctx.polinePoints[ctx.varStep % ctx.polinePoints.length]?.hue ?? ctx.seedHue)
        : ctx.seedHue,
  },
  industrial: {
    sampleSlot: (ctx) => {
      const indBase = ctx.intensity === 'soft' ? 11 : ctx.intensity === 'vivid' ? 21 : 15;
      return {
        hue: normalizeHue(ctx.seedHue + (ctx.effSlot - 4) * 7 + ctx.hueJitter * 0.45),
        chroma: clamp(
          (indBase * INDUSTRIAL_CHROMA_MULT[ctx.effSlot] + ctx.chromaJitter * 0.35) *
            ctx.chromaMult,
          4,
          26,
        ),
        step: MONO_CONTRAST_STEPS[ctx.effSlot],
      };
    },
    resolveSyncAccentHue: (ctx) => ctx.seedHue,
  },
};

// ---------- Roll（一键配色）策略注册表 ----------

export interface RollSlotContext {
  mood: RollMoodProfile;
  key: CategoryKey;
  slot: number;
  seedHue: number;
  sourceHct: Hct;
  baseStyleChroma: number;
  rollChromaScale: number;
  applyTierChroma: (raw: number, fallbackFloor: number, fallbackCeil: number) => number;
  warmCoolSurfaceHue: number;
  duoPoleGap: number;
  focalPopHue: number;
  arcSpan: number;
  arcDirection: number;
  clusterDirection: number;
  groupRotation: number;
  blueprintRotation: number;
  rollAnalogousSet: readonly Hct[];
  polinePoints: readonly PolineAnchor[];
}

export interface RollSlotResult {
  targetHue: number;
  catChroma: number;
  darkBaseTone: number;
  lightBaseTone: number;
}

export interface RollStrategySpec {
  panelStrategy: PaletteStrategy;
  tierPolicy: 'all' | 'balancedOnly' | 'curatedSubset';
  bypassTierChroma: boolean;
  preserveHueFamily: boolean;
  deflectMuddySeedHue: boolean;
  inkPaperUsesSeedHue: boolean;
  inkPaperFocalUsesPopHue: boolean;
  usesWarmCoolSurfaceHue: boolean;
  accentPolicy: 'industrialSeed' | 'maxChroma' | 'nearestSeed';
  accentFocalSlotsOnly?: boolean;
  accentExcludeKeys?: readonly CategoryKey[];
  preserveRawAccentChroma?: boolean;
  forceMorandiLightAccent?: boolean;
  skipIndigoMinChromaFloor?: boolean;
  sampleSlot: (ctx: RollSlotContext) => RollSlotResult;
}

export const ROLL_STRATEGY_REGISTRY: Readonly<Record<RollCategoryStrategy, RollStrategySpec>> = {
  duoAccent: {
    panelStrategy: 'duoAccent',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => ({
      targetHue: normalizeHue(
        duoAccentBaseHue(ctx.seedHue, ctx.slot, ctx.duoPoleGap) + randomRange(-6, 6),
      ),
      catChroma: ctx.applyTierChroma(
        ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] * ctx.rollChromaScale +
          randomRange(-6, 6),
        34,
        92,
      ),
      darkBaseTone:
        randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.45,
      lightBaseTone:
        randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.55,
    }),
  },
  focalPop: {
    panelStrategy: 'focalPop',
    tierPolicy: 'all',
    bypassTierChroma: true,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: true,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'maxChroma',
    accentFocalSlotsOnly: true,
    sampleSlot: (ctx) => {
      const { isFocal, baseHue } = focalPopSlotHue(ctx.seedHue, ctx.focalPopHue, ctx.slot);
      if (isFocal) {
        return {
          targetHue: normalizeHue(baseHue + randomRange(-6, 6)),
          catChroma: clamp(randomRange(60, 88) * SLOT_CHROMA_SCALES[ctx.slot], 54, 92),
          darkBaseTone:
            randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) + 1.2,
          lightBaseTone:
            randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) - 1.5,
        };
      }
      return {
        targetHue: normalizeHue(baseHue + randomRange(-5, 5)),
        catChroma: clamp(randomRange(18, 36) * SLOT_CHROMA_SCALES[ctx.slot], 16, 40),
        darkBaseTone:
          randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
          INDUSTRIAL_TONE_SLOTS[ctx.slot] * 0.35,
        lightBaseTone:
          randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
          INDUSTRIAL_TONE_SLOTS[ctx.slot] * 0.55,
      };
    },
  },
  analogousArc: {
    panelStrategy: 'analogous',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => ({
      targetHue: normalizeHue(
        ctx.seedHue +
          ctx.arcDirection * ANALOGOUS_ARC_POSITIONS[ctx.slot] * ctx.arcSpan +
          randomRange(-4, 4),
      ),
      catChroma: ctx.applyTierChroma(
        ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] * ctx.rollChromaScale +
          randomRange(-6, 6),
        28,
        88,
      ),
      darkBaseTone:
        randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.5,
      lightBaseTone:
        randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.6,
    }),
  },
  multiCluster: {
    panelStrategy: 'multiCluster',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => ({
      targetHue: normalizeHue(
        multiClusterBaseHue(ctx.seedHue, ctx.clusterDirection, ctx.slot) + randomRange(-7, 7),
      ),
      catChroma: ctx.applyTierChroma(
        ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] * ctx.rollChromaScale,
        30,
        92,
      ),
      darkBaseTone:
        randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
        MULTI_HUE_CONTRAST_STEPS[ctx.slot] * 0.55,
      lightBaseTone:
        randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
        MULTI_HUE_CONTRAST_STEPS[ctx.slot] * 0.65,
    }),
  },
  industrial: {
    panelStrategy: 'industrial',
    tierPolicy: 'balancedOnly',
    bypassTierChroma: true,
    preserveHueFamily: true,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: true,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'industrialSeed',
    preserveRawAccentChroma: true,
    forceMorandiLightAccent: true,
    skipIndigoMinChromaFloor: true,
    sampleSlot: (ctx) => ({
      targetHue: normalizeHue(ctx.seedHue + (ctx.slot - 4) * 8 + randomRange(-10, 10)),
      catChroma: clamp(
        ctx.baseStyleChroma * INDUSTRIAL_CHROMA_MULT[ctx.slot] + randomRange(-2, 3),
        5,
        24,
      ),
      darkBaseTone:
        (ctx.mood.darkCategoryTone[0] + ctx.mood.darkCategoryTone[1]) / 2 +
        INDUSTRIAL_TONE_SLOTS[ctx.slot] * 0.45,
      lightBaseTone:
        (ctx.mood.lightCategoryTone[0] + ctx.mood.lightCategoryTone[1]) / 2 -
        INDUSTRIAL_TONE_SLOTS[ctx.slot] * 0.75,
    }),
  },
  analogous: {
    panelStrategy: 'analogous',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => {
      const picked =
        ctx.rollAnalogousSet[ctx.slot % ctx.rollAnalogousSet.length] ?? ctx.sourceHct;
      return {
        targetHue: normalizeHue(picked.hue + randomRange(-5, 5)),
        catChroma: ctx.applyTierChroma(
          ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] + randomRange(-6, 6),
          26,
          88,
        ),
        darkBaseTone:
          randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
          ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.5,
        lightBaseTone:
          randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
          ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.6,
      };
    },
  },
  triadic: {
    panelStrategy: 'triadic',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => ({
      targetHue: normalizeHue(triadicBaseHue(ctx.seedHue, ctx.slot) + randomRange(-6, 6)),
      catChroma: ctx.applyTierChroma(
        ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] + randomRange(-7, 7),
        34,
        90,
      ),
      darkBaseTone:
        randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.4,
      lightBaseTone:
        randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.5,
    }),
  },
  splitComplementary: {
    panelStrategy: 'splitComplementary',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => ({
      targetHue: normalizeHue(splitCompBaseHue(ctx.seedHue, ctx.slot) + randomRange(-6, 6)),
      catChroma: ctx.applyTierChroma(
        ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] + randomRange(-8, 8),
        36,
        92,
      ),
      darkBaseTone:
        randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.45,
      lightBaseTone:
        randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.55,
    }),
  },
  poline: {
    panelStrategy: 'poline',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => {
      const pt = ctx.polinePoints[ctx.slot];
      return {
        targetHue: normalizeHue(pt.hue + randomRange(-5, 5)),
        catChroma: ctx.applyTierChroma(pt.chroma + randomRange(-5, 5), 28, 90),
        darkBaseTone:
          randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
          pt.toneShift * 0.25,
        lightBaseTone:
          randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
          pt.toneShift * 0.45,
      };
    },
  },
  warmCool: {
    panelStrategy: 'warmCool',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: true,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => ({
      targetHue: normalizeHue(
        warmCoolBaseHue(ctx.seedHue, ctx.warmCoolSurfaceHue, ctx.slot) + randomRange(-7, 7),
      ),
      catChroma: ctx.applyTierChroma(
        ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] + randomRange(-7, 7),
        34,
        90,
      ),
      darkBaseTone:
        randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
        ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.45,
      lightBaseTone:
        randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
        ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.5,
    }),
  },
  blueprint: {
    panelStrategy: 'chromaticMono',
    tierPolicy: 'balancedOnly',
    bypassTierChroma: true,
    preserveHueFamily: true,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: true,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => ({
      targetHue: normalizeHue(
        ctx.seedHue +
          BLUEPRINT_OFFSET_SLOTS[ctx.slot] +
          ctx.blueprintRotation +
          randomRange(-5, 5),
      ),
      catChroma: clamp(
        ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] + randomRange(-4, 4),
        16,
        46,
      ),
      darkBaseTone:
        randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
        INDUSTRIAL_TONE_SLOTS[ctx.slot] * 0.4,
      lightBaseTone:
        randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
        INDUSTRIAL_TONE_SLOTS[ctx.slot] * 0.6,
    }),
  },
  chromaticMono: {
    panelStrategy: 'chromaticMono',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: true,
    deflectMuddySeedHue: true,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'maxChroma',
    sampleSlot: (ctx) => ({
      targetHue: normalizeHue(
        chromaticMonoBaseHue(ctx.seedHue, ctx.slot) + randomRange(-4, 4),
      ),
      catChroma: ctx.applyTierChroma(
        ctx.baseStyleChroma * CHROMATIC_MONO_CHROMA_MULT[ctx.slot] + randomRange(-5, 5),
        24,
        86,
      ),
      darkBaseTone:
        randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
        INDUSTRIAL_TONE_SLOTS[ctx.slot] * 0.4,
      lightBaseTone:
        randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
        INDUSTRIAL_TONE_SLOTS[ctx.slot] * 0.65,
    }),
  },
  tetradic: {
    panelStrategy: 'multiCluster',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => {
      const legAngle = TETRADIC_ANGLES[TETRADIC_LEG_ORDER[ctx.slot]];
      return {
        targetHue: normalizeHue(
          ctx.seedHue + legAngle + TETRADIC_SPREADS[ctx.slot] + randomRange(-6, 6),
        ),
        catChroma: ctx.applyTierChroma(
          ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] + randomRange(-7, 7),
          36,
          92,
        ),
        darkBaseTone:
          randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
          ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.45,
        lightBaseTone:
          randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
          ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.5,
      };
    },
  },
  complementary: {
    panelStrategy: 'duoAccent',
    tierPolicy: 'all',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    sampleSlot: (ctx) => {
      const leg = COMPLEMENTARY_LEG_ORDER[ctx.slot];
      return {
        targetHue: normalizeHue(
          ctx.seedHue + leg * 180 + COMPLEMENTARY_SPREADS[ctx.slot] + randomRange(-6, 6),
        ),
        catChroma: ctx.applyTierChroma(
          ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] + randomRange(-7, 7),
          36,
          92,
        ),
        darkBaseTone:
          randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
          ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.45,
        lightBaseTone:
          randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
          ANALOGOUS_TONE_SLOTS[ctx.slot] * 0.5,
      };
    },
  },
  curated: {
    panelStrategy: 'multiCluster',
    tierPolicy: 'curatedSubset',
    bypassTierChroma: false,
    preserveHueFamily: false,
    deflectMuddySeedHue: false,
    inkPaperUsesSeedHue: false,
    inkPaperFocalUsesPopHue: false,
    usesWarmCoolSurfaceHue: false,
    accentPolicy: 'nearestSeed',
    accentExcludeKeys: ['red', 'yellow'],
    sampleSlot: (ctx) => {
      const band = SEMANTIC_BANDS[ctx.key];
      const curatedHue = ctx.mood.curatedHues?.[ctx.key] ?? band.center;
      const slotHueJitter = randomRange(-5, 5);
      return {
        targetHue: normalizeHue(curatedHue + ctx.groupRotation + slotHueJitter),
        catChroma: ctx.applyTierChroma(
          ctx.baseStyleChroma * SLOT_CHROMA_SCALES[ctx.slot] * ctx.rollChromaScale +
            randomRange(-5, 5),
          Math.max(22, ctx.mood.categoryChroma[0] - 4),
          92,
        ),
        darkBaseTone:
          randomRange(ctx.mood.darkCategoryTone[0], ctx.mood.darkCategoryTone[1]) +
          MULTI_HUE_CONTRAST_STEPS[ctx.slot] * 0.45,
        lightBaseTone:
          randomRange(ctx.mood.lightCategoryTone[0], ctx.mood.lightCategoryTone[1]) -
          MULTI_HUE_CONTRAST_STEPS[ctx.slot] * 0.55,
      };
    },
  },
};

export function resolvePanelStrategyForMood(
  mood: RollMoodProfile,
  rollScope: 'both' | 'dark' | 'light',
  lightComposition?: LightCompositionStyle,
): PaletteStrategy {
  if (rollScope === 'light' && lightComposition) {
    const mapped = LIGHT_COMPOSITION_TO_PANEL_STRATEGY[lightComposition];
    if (mapped) return mapped;
  }
  return ROLL_STRATEGY_REGISTRY[mood.categoryStrategy].panelStrategy;
}

export function resolvePanelSurfaceStyleForMood(
  mood: RollMoodProfile,
  rollScope: 'both' | 'dark' | 'light',
  lightArchetype?: LightSurfaceArchetype,
): SurfaceStyle {
  if (rollScope === 'light' && lightArchetype) {
    return LIGHT_ARCHETYPE_TO_PANEL_STYLE[lightArchetype];
  }
  return ROLL_SURFACE_MODE_TO_PANEL_STYLE[mood.surfaceMode];
}
