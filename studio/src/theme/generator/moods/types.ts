import type { CategoryKey } from '../../model';
import type { LightCompositionStyle, LightSurfaceArchetype } from '../types';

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
  heroHues?: readonly number[];
  /** 浅色黑字界面表面建筑与构图映射 */
  lightProfile: LightProfileMapping;
  /** 导出 JSON 英文命名时使用的氛围词库 */
  atmosphereWords: readonly string[];
}
