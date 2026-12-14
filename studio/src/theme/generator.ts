export type {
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
export { surfaceFingerprint } from './generator/colorMath';
export {
  generatePalette,
  pickDistinctPanelVariation,
  resetPanelRollHistory,
} from './generator/panelEngine';
export {
  resolveExportThemeName,
  rollFullThemeWithRecipe,
} from './generator/rollEngine';
