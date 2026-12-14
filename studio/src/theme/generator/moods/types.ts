import type { CategoryKey } from '../../model';
import type {
  LightCompositionStyle,
  LightSurfaceArchetype,
  PaletteStrategy,
} from '../types';

export type RollCategoryStrategy =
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

export type RollSurfaceMode =
  | 'oledBlack'
  | 'deepTinted'
  | 'deepRecessed'
  | 'softNeutral'
  | 'tintedMist'
  | 'vividGlass'
  | 'whitePageInverted';

export type RollVisualFamily =
  | 'duo'
  | 'focal'
  | 'arc'
  | 'triad'
  | 'mono'
  | 'curated'
  | 'multi';
export type SurfaceHueRelation = 'same' | 'neutral' | 'contrast';


export type RollCharacterTier = 'inkDeep' | 'mutedMorandi' | 'balanced' | 'vividPop';

export interface CharacterTierConfig {
  tier: RollCharacterTier;
  darkToneAnchor: number;
  lightToneAnchor: number;
  chromaMult: [number, number];
  chromaFloor: number;
  chromaCeil: number;
  lightAccentRange: [number, number];
}

export const CHARACTER_TIERS: Record<RollCharacterTier, CharacterTierConfig> = {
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

export const ROLL_TIER_POOL: readonly RollCharacterTier[] = [
  'inkDeep',
  'mutedMorandi',
  'balanced',
  'vividPop',
];

export interface LightProfileMapping {
  surface: LightSurfaceArchetype;
  composition: LightCompositionStyle;
}

export interface RollMoodProfile {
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
  /** 同画作多组槽位排布（保持真实颜料池不变，仅轮换槽位主次以保证多次 roll 既保留画作既视感又不撞脸） */
  curatedVariants?: ReadonlyArray<Readonly<Record<CategoryKey, number>>>;
  /** 覆盖 curated 默认 ±28° 旋转上限（大师色盘收紧至 ±6° 守住标志性色彩） */
  curatedGroupRotation?: number;
  /** 限制该原型允许抽取的质感档（如莫兰迪防抽到 vividPop、星月夜/马蒂斯防抽到 mutedMorandi） */
  allowedTiers?: readonly RollCharacterTier[];
  /** 可选：配合 curatedFocalHues，让非焦点槽位保留低彩建筑灰（如蒙德里安 3 原色 + 6 中性灰） */
  curatedNeutralChroma?: readonly [number, number];
  /** 可选：高彩原色焦点色相（与 curatedNeutralChroma 配套使用，±14° 内视为原色槽位） */
  curatedFocalHues?: readonly number[];
  /** 可选：覆盖回写面板时的策略映射（如蒙德里安映射到 focalPop） */
  recipeStrategyOverride?: PaletteStrategy;
  heroHues?: readonly number[];
  /** 浅色黑字界面表面建筑与构图映射 */
  lightProfile: LightProfileMapping;
  /** 导出 JSON 英文命名时使用的氛围词库 */
  atmosphereWords: readonly string[];
}
