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
export {
  combineRollFingerprintDistances,
  rollFingerprintDistance,
  rollFingerprintModeDistance,
  surfaceFingerprint,
  themeToRollFingerprint,
  type RollVisualFingerprint,
} from './generator/colorMath';
export {
  generatePalette,
  pickDistinctPanelVariation,
  resetPanelRollHistory,
} from './generator/panelEngine';
export {
  resetRollHistory,
  resolveExportThemeName,
  rollFullThemeWithRecipe,
  rollThemeForMood,
} from './generator/rollEngine';
