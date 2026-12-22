import type {
  CategoryKey,
  Mode,
  ModeColor,
  ThemeLocks,
  ThemeState,
  TokenKey,
} from '../model';
import { CATEGORY_KEYS } from '../model';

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

export type CategoryColorSnapshot = Partial<Record<CategoryKey, string>>;

export interface AdjustCategoryColorsInput {
  baseColors: CategoryColorSnapshot;
  mode: Mode;
  locks: ThemeLocks;
  lightnessShift: number;
  chromaShift: number;
}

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
  /** 仅审计/诊断用：本轮没有候选达到最终成品门槛，走了历史兜底 */
  fpsFallback?: boolean;
}

export type AdoptableSemanticKey = 'red' | 'green';

export interface SurfaceContext {
  cardHex: string;
  rootBgHex: string;
  tertiaryHex: string;
}
