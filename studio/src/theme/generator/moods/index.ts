export {
  CHARACTER_TIERS,
  ROLL_TIER_POOL,
  type CharacterTierConfig,
  type LightProfileMapping,
  type RollCategoryStrategy,
  type RollCharacterTier,
  type RollMoodProfile,
  type RollSurfaceMode,
  type RollVisualFamily,
  type SurfaceHueRelation,
} from './types';
export { PRESET_MOODS } from './presets';
export { ARTIST_MOODS } from './artists';

import { ARTIST_MOODS } from './artists';
import { PRESET_MOODS } from './presets';
import type { LightProfileMapping, RollMoodProfile } from './types';

export const ROLL_MOODS: readonly RollMoodProfile[] = [
  ...PRESET_MOODS,
  ...ARTIST_MOODS,
];

export const LIGHT_PROFILE_BY_MOOD: Readonly<Record<string, LightProfileMapping>> =
  Object.fromEntries(ROLL_MOODS.map((m) => [m.id, m.lightProfile]));

export const MOOD_ATMOSPHERE_WORDS: Readonly<Record<string, readonly string[]>> =
  Object.fromEntries(ROLL_MOODS.map((m) => [m.id, m.atmosphereWords]));
