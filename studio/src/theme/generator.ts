export type {
  AdjustCategoryColorsInput,
  CategoryColorSnapshot,
  CategoryPalette,
  CustomSemanticLockKey,
  GeneratedPalette,
  GenerateInput,
  LightCompositionStyle,
  LightSurfaceArchetype,
  PaletteIntensity,
  PaletteStrategy,
  RollScope,
  RollThemeResult,
  SeedSource,
  SemanticStyle,
  SlotAnchor,
  SlotAnchors,
  SurfaceStyle,
  ThemeRecipeSnapshot,
} from './generator/types';
export { stripStructure } from './generator/types';
export {
  combineRollFingerprintDistances,
  rollFingerprintDistance,
  rollFingerprintModeDistance,
  surfaceFingerprint,
  themeToRollFingerprint,
  type RollVisualFingerprint,
} from './generator/colorMath';
export {
  adjustCategoryColors,
  createPanelSession,
  generatePalette,
  pickDistinctPanelVariation,
  resetPanelRollHistory,
  type PanelSession,
} from './generator/panelEngine';
export {
  createRollSession,
  resetRollHistory,
  resolveExportThemeName,
  rollFullThemeWithRecipe,
  rollThemeForMood,
  type RollSession,
} from './generator/rollEngine';
export {
  isSemanticStrategy,
  PANEL_STRATEGY_OPTIONS,
  PANEL_STRATEGY_REGISTRY,
  ROLL_STRATEGY_REGISTRY,
  SURFACE_STYLE_OPTIONS,
  SURFACE_STYLE_REGISTRY,
  type PanelStrategyOption,
  type PanelStrategySpec,
  type RollStrategySpec,
  type SurfaceStyleOption,
} from './generator/strategies';
