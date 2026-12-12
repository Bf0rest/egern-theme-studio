/**
 * 配色输出快照：用于"纯重构零变化"验证。
 * 固定 LCG 随机源 + 固定输入，导出每一次 roll / 面板变体的完整色值。
 * 用法：node scripts/color-audit/snapshot.mjs --out before.json
 */
declare const process: { argv: string[]; stdout: { write: (s: string) => void } };

let rngState = 20261213;
Math.random = () => {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
};

const { generatePalette, rollFullThemeWithRecipe } = await import('../../src/theme/generator.ts');
const { createPresetLocks, createPresetTheme, createPresetSyncs } = await import('../../src/theme/model.ts');

const KEYS = ['groupedBackground', 'background', 'secondaryGroupedBackground', 'tertiaryGroupedBackground', 'accent',
  'blue', 'green', 'orange', 'purple', 'red', 'cyan', 'indigo', 'teal', 'yellow'];

const out: any = { rolls: [], panel: [] };

for (let i = 0; i < 120; i++) {
  const r = rollFullThemeWithRecipe(
    createPresetTheme(), createPresetLocks(false),
    { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' },
    createPresetSyncs(false), 'dark', 'both',
  );
  out.rolls.push({
    mood: r.moodId,
    colors: Object.fromEntries(KEYS.map((k) => [k, [(r.theme.colors as any)[k].light, (r.theme.colors as any)[k].dark]])),
  });
}

const base = rollFullThemeWithRecipe(
  createPresetTheme(), createPresetLocks(false),
  { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' },
  createPresetSyncs(false), 'dark', 'both',
);
for (const style of ['standard', 'softMist', 'highContrast', 'vividGlass'] as const) {
  for (const law of ['semantic', 'analogous', 'triadic', 'chromaticMono', 'industrial'] as const) {
    for (const mode of ['light', 'dark'] as const) {
      for (const variation of [0, 3, 17]) {
        const p = generatePalette({
          theme: base.theme, mode, seedSource: 'custom', seedHex: base.recipe.seedHex,
          surfaceStyle: style, paletteStrategy: law, intensity: base.recipe.intensity,
          syncAccent: true, preserveSurfaces: false, semanticLockKeys: [],
          lightnessShift: 0, chromaShift: 0, locks: createPresetLocks(false), variation,
        } as any);
        out.panel.push({
          style, law, mode, variation,
          colors: Object.fromEntries(KEYS.map((k) => [k, (p as any)[k]?.[mode] ?? null])),
        });
      }
    }
  }
}

process.stdout.write(JSON.stringify(out, null, 1));

export {};
