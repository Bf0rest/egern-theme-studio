/**
 * 使用场景回归（离线、可复现）
 *
 * 目的：把配色器的真实用法逐条跑一遍，记录每条路径上"谁变了、谁没变、数值多少"。
 * 与 audit.ts 的分工：audit 关心"空间有多大"，这里关心"用户按下去之后发生什么"。
 *
 * 运行：node scripts/color-audit/scenarios.mjs [--seed 20261213]
 * 产物：scripts/color-audit/scenarios.json + stdout 的表格
 */
declare const process: { argv: string[]; exitCode?: number };

export {};

const argv = process.argv.slice(2);
const argOf = (name: string, fallback: number) => {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1]) return Number(argv[i + 1]);
  const eq = argv.find((a: string) => a.startsWith(`--${name}=`));
  return eq ? Number(eq.split('=')[1]) : fallback;
};
const SEED = argOf('seed', 20261213);

let rngState = SEED >>> 0;
Math.random = () => {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
};

const gen = await import('../../src/theme/generator.ts');
const model = await import('../../src/theme/model.ts');
const { hexToHsl } = await import('../../src/lib/color.ts');
const solve = await import('../../src/theme/solverContext.ts');
const mcu = await import('@material/material-color-utilities');
const { generatePalette, pickDistinctPanelVariation, resetPanelRollHistory, rollFullThemeWithRecipe, rollThemeForMood, stripStructure, surfaceFingerprint } = gen as any;
const { ROLL_MOODS } = await import('../../src/theme/generator/moods/index.ts');
const { createPresetLocks, createPresetTheme, createPresetSyncs, CATEGORY_KEYS } = model as any;

// ---------- 色彩数学 ----------
const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const lum = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
function lab(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const r = lin((n >> 16) & 255);
  const g = lin((n >> 8) & 255);
  const b = lin(n & 255);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const dE = (a: string, b: string) => {
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
};
const paletteDelta = (a: any, b: any, mode = 'dark') =>
  CATEGORY_KEYS.reduce((sum: number, k: string) => sum + dE(String(a[k][mode]), String(b[k][mode])), 0) / 9;
const hct = (hex: string) => mcu.Hct.fromInt(mcu.argbFromHex(hex));

const roll = () =>
  rollFullThemeWithRecipe(
    createPresetTheme(),
    createPresetLocks(false),
    { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' },
    createPresetSyncs(false),
    'dark',
    'both',
  );

const genFrom = (r: any, patch: any = {}) =>
  generatePalette({
    theme: patch.theme ?? r.theme,
    mode: 'dark',
    seedSource: 'custom',
    seedHex: r.recipe.seedHex,
    surfaceStyle: r.recipe.surfaceStyle,
    paletteStrategy: r.recipe.paletteStrategy,
    intensity: r.recipe.intensity,
    syncAccent: false,
    preserveSurfaces: true,
    semanticLockKeys: [],
    lightnessShift: 0,
    chromaShift: 0,
    locks: createPresetLocks(false),
    variation: 0,
    slotAnchors: r.recipe.slotAnchors,
    ...patch,
  }) as any;

const STRUCT_KEYS = [
  'groupedBackground',
  'background',
  'secondaryGroupedBackground',
  'tertiaryGroupedBackground',
  'tabBarBackground',
];
const structDelta = (theme: any, out: any) =>
  Math.max(
    0,
    ...STRUCT_KEYS.map((k) => {
      const a = theme.colors[k]?.dark;
      const b = out[k]?.dark;
      if (!b || !a || b === null || a === null) return 0;
      return dE(String(a), String(b));
    }),
  );
const worstWhiteIcon = (out: any) =>
  Math.min(...['blue', 'green', 'orange', 'purple', 'red', 'cyan', 'indigo', 'teal'].map((k) => contrast('#FFFFFF', String(out[k].dark))));
const redHueNorm = (hex: string) => {
  const h = hct(hex).hue;
  return h > 180 ? h - 360 : h;
};

const rows: any[] = [];
const record = (id: string, title: string, expect: string, measured: Record<string, any>, verdict: string) => {
  rows.push({ id, title, expect, measured, verdict });
};

// ---------- S1 roll 完打开配色器 ----------
{
  const r = roll();
  const out = genFrom(r);
  record(
    'S1',
    '一键配色 → 打开配色器（首帧）',
    '9 色与 roll 结果几乎一致（ΔE ≈ 0）',
    { deltaToRoll: +paletteDelta(r.theme.colors, out).toFixed(1), context: solve.resolveSolveContext({ colors: r.theme.colors, mode: 'dark', anchors: r.recipe.slotAnchors, recipeSeedHex: r.recipe.seedHex }).kind },
    paletteDelta(r.theme.colors, out) <= 3 ? 'PASS' : 'FAIL',
  );
}

// ---------- S2 手改背景/卡片后打开 ----------
{
  const r = roll();
  const edited = {
    ...r.theme,
    colors: {
      ...r.theme.colors,
      background: { light: '#EFE6D8', dark: '#221E1A' },
      secondaryGroupedBackground: { light: '#FBF4EA', dark: '#2A2521' },
    },
  };
  const ctx = solve.resolveSolveContext({ colors: edited.colors, mode: 'dark', anchors: r.recipe.slotAnchors, recipeSeedHex: r.recipe.seedHex });
  const out = genFrom(r, { theme: edited });
  record(
    'S2',
    '先手改背景/卡片，再打开配色器',
    '锚点作废（derived），按新表面重解，白图标仍达标',
    {
      context: ctx.kind,
      seedChanged: surfaceFingerprint(edited.colors) !== r.recipe.slotAnchors.surfacesHash,
      deltaToRoll: +paletteDelta(r.theme.colors, out).toFixed(1),
      worstWhiteIcon: +worstWhiteIcon(out).toFixed(2),
    },
    ctx.kind === 'derived' && worstWhiteIcon(out) >= 2.2 ? 'PASS' : 'FAIL',
  );
}

// ---------- S3 手改表面后换一批 ----------
{
  const r = roll();
  const edited = {
    ...r.theme,
    colors: { ...r.theme.colors, background: { light: '#EFE6D8', dark: '#221E1A' }, secondaryGroupedBackground: { light: '#FBF4EA', dark: '#2A2521' } },
  };
  const a = genFrom(r, { theme: edited });
  const b = genFrom(r, { theme: edited, variation: 424242 });
  record(
    'S3',
    '手改表面 → 换一批',
    '分类色变、结构层与 accent 一个字节都不动',
    {
      categoryDelta: +paletteDelta(a, b).toFixed(1),
      structDelta: +structDelta(edited, b).toFixed(2),
      accentInOutput: 'accent' in b,
    },
    paletteDelta(a, b) > 5 && structDelta(edited, b) === 0 && !('accent' in b) ? 'PASS' : 'FAIL',
  );
}

// ---------- S4 只改配色法则 ----------
{
  const r = roll();
  const base = genFrom(r);
  const nextLaw = r.recipe.paletteStrategy === 'analogous' ? 'triadic' : 'analogous';
  const next = genFrom(r, { paletteStrategy: nextLaw });
  record(
    'S4',
    '只改配色法则（跨法则切换）',
    '分类色变、结构层与 accent 不动',
    { categoryDelta: +paletteDelta(base, next).toFixed(1), structDelta: +structDelta(r.theme, next).toFixed(2) },
    paletteDelta(base, next) > 5 && structDelta(r.theme, next) === 0 ? 'PASS' : 'FAIL',
  );
}

// ---------- S5 配色器语义档：红是否相衬（roll 已不产语义红绿） ----------
{
  const hue: number[] = [];
  const ratio: number[] = [];
  for (let i = 0; i < 30; i += 1) {
    const p = generatePalette({
      theme: createPresetTheme(), mode: 'dark', seedSource: 'custom', seedHex: '#7C4DFF',
      surfaceStyle: 'standard', paletteStrategy: 'semantic', intensity: 'balanced',
      syncAccent: false, preserveSurfaces: true, semanticLockKeys: [],
      lightnessShift: 0, chromaShift: 0, locks: createPresetLocks(false),
      variation: i === 0 ? 0 : i * 7919,
    }) as any;
    hue.push(redHueNorm(String(p.red.dark)));
    const cs = CATEGORY_KEYS.map((k: string) => hct(String(p[k].dark)).chroma).sort((x: number, y: number) => x - y);
    ratio.push(hct(String(p.red.dark)).chroma / cs[4]);
  }
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  record(
    'S5',
    '配色器「语义自然」档：红是否相衬',
    '红色相 p50 落在 2–14°；彩度 p90 ≤ 全盘中位 ×1.1',
    { redHueP50: +med(hue).toFixed(1), redChromaRatioP90: +[...ratio].sort((a, b) => a - b)[27].toFixed(2) },
    med(hue) >= 2 && med(hue) <= 14 && [...ratio].sort((a, b) => a - b)[27] <= 1.1 ? 'PASS' : 'FAIL',
  );
}

// ---------- S6 导入别人的主题（没有配方） ----------
{
  const r = roll();
  const imported = { ...r.theme, name: 'Imported' };
  const ctx = solve.resolveSolveContext({ colors: imported.colors, mode: 'dark', anchors: null, recipeSeedHex: null });
  const out = generatePalette({
    theme: imported,
    mode: 'dark',
    seedSource: 'custom',
    seedHex: solve.inferSeedHex(imported.colors, 'dark'),
    surfaceStyle: 'standard',
    paletteStrategy: 'semantic',
    intensity: 'balanced',
    syncAccent: false,
    preserveSurfaces: true,
    semanticLockKeys: [],
    lightnessShift: 0,
    chromaShift: 0,
    locks: createPresetLocks(false),
    variation: 0,
  }) as any;
  const seedHex = solve.inferSeedHex(imported.colors, 'dark');
  const hueGap = Math.abs(((solve.hexHue(seedHex) ?? 0) - (solve.hexHue(String(imported.colors.accent.dark)) ?? 0) + 540) % 360 - 180);
  record(
    'S6',
    '导入主题（无配方）→ 用自身 accent 推主色',
    'free 态；种子贴合 accent；9 色可读',
    { context: ctx.kind, hueGap: +hueGap.toFixed(1), worstWhiteIcon: +worstWhiteIcon(out).toFixed(2) },
    ctx.kind === 'free' && hueGap <= 12 && worstWhiteIcon(out) >= 2.2 ? 'PASS' : 'FAIL',
  );
}

// ---------- S7 同色系连按 5 次换一批 ----------
{
  const r = roll();
  const pals = [0, 111, 222, 333, 444].map((v) => genFrom(r, { paletteStrategy: 'chromaticMono', variation: v }));
  const inPaletteMin: number[] = [];
  pals.forEach((p) => {
    const ds: number[] = [];
    for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) ds.push(dE(String(p[CATEGORY_KEYS[i]].dark), String(p[CATEGORY_KEYS[j]].dark)));
    inPaletteMin.push(Math.min(...ds));
  });
  const across: number[] = [];
  for (let i = 0; i < pals.length; i++) for (let j = i + 1; j < pals.length; j++) across.push(paletteDelta(pals[i], pals[j]));
  across.sort((a, b) => a - b);
  record(
    'S7',
    '同色系法则连按 5 次换一批',
    '盘内 9 色最小 ΔE ≥ 6；批次之间确有差异',
    { inPaletteWorstMin: +Math.min(...inPaletteMin).toFixed(1), acrossMedian: +across[Math.floor(across.length / 2)].toFixed(1), acrossMin: +across[0].toFixed(1) },
    Math.min(...inPaletteMin) >= 6 && across[0] >= 3 ? 'PASS' : 'FAIL',
  );
}

// ---------- S8 锁住红再换一批 ----------
{
  const r = roll();
  const locks = createPresetLocks(false);
  locks.red = true;
  const a = genFrom(r, { locks });
  const b = genFrom(r, { locks, variation: 987654 });
  // 锁住的键根本不进产出（主题里保留原值），所以看"有没有被写"
  const redWrittenA = 'red' in a;
  const redWrittenB = 'red' in b;
  const others = CATEGORY_KEYS.filter((k: string) => k !== 'red');
  const otherDelta =
    others.reduce((sum: number, k: string) => sum + dE(String(a[k].dark), String(b[k].dark)), 0) / others.length;
  record(
    'S8',
    '锁住红 → 换一批',
    '红不被写入（保持主题原值），其余分类色变化',
    { redWritten: redWrittenA || redWrittenB, redInTheme: String(r.theme.colors.red.dark), otherDelta: +otherDelta.toFixed(1) },
    !redWrittenA && !redWrittenB && otherDelta > 1 ? 'PASS' : 'FAIL',
  );
}

// ---------- S9 明度滑杆 +5 ----------
{
  const r = roll();
  const base = genFrom(r);
  const shifted = genFrom(r, { lightnessShift: 5 });
  record(
    'S9',
    '明度滑杆 +5',
    '锚点失效、按推导重解；对比度仍达标',
    { deltaToBase: +paletteDelta(base, shifted).toFixed(1), worstWhiteIcon: +worstWhiteIcon(shifted).toFixed(2) },
    paletteDelta(base, shifted) >= 3 && worstWhiteIcon(shifted) >= 2.2 ? 'PASS' : 'FAIL',
  );
}

// ---------- S10 面板产出不写结构层 ----------
{
  const r = roll();
  const raw = genFrom(r, { paletteStrategy: 'triadic', preserveSurfaces: false, surfaceStyle: 'standard' });
  const scoped: any = stripStructure(raw);
  record(
    'S10',
    '分类色动作的产出裁剪',
    '裁剪后只剩 9 色 + accent；重推表面时才写结构键',
    {
      rawHasStructure: STRUCT_KEYS.some((k) => k in raw),
      scopedKeys: Object.keys(scoped).filter((k) => !CATEGORY_KEYS.includes(k)),
      scopedHasStructure: STRUCT_KEYS.some((k) => k in scoped),
    },
    !STRUCT_KEYS.some((k) => k in scoped) ? 'PASS' : 'FAIL',
  );
}

// ---------- S11 改结构层只写结构键，不动分类色；accent 仅在联动开启时写入 ----------
{
  const r = roll();
  const off = genFrom(r, {
    surfaceStyle: 'softMist',
    preserveSurfaces: false,
    preserveCategories: true,
    syncAccent: false,
  });
  const on = genFrom(r, {
    surfaceStyle: 'softMist',
    preserveSurfaces: false,
    preserveCategories: true,
    syncAccent: true,
  });
  const offCats = CATEGORY_KEYS.some((k: string) => k in off);
  const onCats = CATEGORY_KEYS.some((k: string) => k in on);
  record(
    'S11',
    '结构层控件只写表面（accent 随开关）',
    '9 分类色不入产出；syncAccent=false 不写 accent，true 才写',
    {
      offHasCategories: offCats,
      offHasAccent: 'accent' in off,
      offHasStructure: STRUCT_KEYS.some((k) => k in off),
      onHasCategories: onCats,
      onHasAccent: 'accent' in on,
    },
    !offCats && !('accent' in off) && STRUCT_KEYS.some((k) => k in off) && !onCats && 'accent' in on
      ? 'PASS'
      : 'FAIL',
  );
}

// ---------- S12 非语义算法明度滑杆 ±15 仍守住白图标 ≥ 2.2 与 ΔE 去重 ----------
{
  const r = roll();
  let worstIcon = Infinity;
  let worstPair = Infinity;
  for (const shift of [-15, 15]) {
    const out = genFrom(r, {
      paletteStrategy: 'chromaticMono',
      lightnessShift: shift,
    });
    worstIcon = Math.min(worstIcon, worstWhiteIcon(out));
    for (let i = 0; i < 9; i++) {
      for (let j = i + 1; j < 9; j++) {
        worstPair = Math.min(worstPair, dE(String(out[CATEGORY_KEYS[i]].dark), String(out[CATEGORY_KEYS[j]].dark)));
      }
    }
  }
  record(
    'S12',
    '非语义算法明度滑杆 ±15 护栏不旁路',
    '深色白图标 ≥ 2.2，单色盘内最小 ΔE ≥ 6.5',
    { worstWhiteIcon: +worstIcon.toFixed(2), worstPairDeltaE: +worstPair.toFixed(1) },
    worstIcon >= 2.2 && worstPair >= 6.5 ? 'PASS' : 'FAIL',
  );
}

// ---------- S13 roll-v2 配方回显对齐（零退化到 semantic，覆盖新算法与深邃有色底） ----------
{
  const rolls = Array.from({ length: 30 }, () => roll());
  const strategies = new Set(rolls.map((r) => String(r.recipe.paletteStrategy)));
  const surfaces = new Set(rolls.map((r) => String(r.recipe.surfaceStyle)));
  const semanticFallbacks = rolls.filter((r) => r.recipe.paletteStrategy === 'semantic').length;
  record(
    'S13',
    'roll-v2 30 轮配方回显对齐',
    '0 轮落回 semantic；覆盖 duoAccent/focalPop/multiCluster/deepTinted',
    {
      semanticFallbacks,
      strategies: [...strategies],
      surfaces: [...surfaces],
    },
    semanticFallbacks === 0 &&
      strategies.has('duoAccent') &&
      strategies.has('focalPop') &&
      strategies.has('multiCluster') &&
      surfaces.has('deepTinted')
      ? 'PASS'
      : 'FAIL',
  );
}

// ---------- S14 工业算法跟随主色相 & 面板换一批最远点采样连点不重复 ----------
{
  const base = createPresetTheme();
  const indWarm = generatePalette({
    theme: base, mode: 'dark', seedSource: 'custom', seedHex: '#E06D3B',
    surfaceStyle: 'keep', paletteStrategy: 'industrial', intensity: 'balanced',
    syncAccent: true, preserveSurfaces: true, semanticLockKeys: [],
    lightnessShift: 0, chromaShift: 0, locks: createPresetLocks(false), variation: 0,
  }) as any;
  const indCool = generatePalette({
    theme: base, mode: 'dark', seedSource: 'custom', seedHex: '#3B82E0',
    surfaceStyle: 'keep', paletteStrategy: 'industrial', intensity: 'balanced',
    syncAccent: true, preserveSurfaces: true, semanticLockKeys: [],
    lightnessShift: 0, chromaShift: 0, locks: createPresetLocks(false), variation: 0,
  }) as any;
  const indSeedDelta = paletteDelta(indWarm, indCool, 'dark');

  resetPanelRollHistory();
  const steps: number[] = [];
  let prev: any = null;
  for (let i = 0; i < 6; i += 1) {
    const { updates } = pickDistinctPanelVariation({
      theme: base, mode: 'dark', seedSource: 'custom', seedHex: '#5956EB',
      surfaceStyle: 'keep', paletteStrategy: 'duoAccent', intensity: 'balanced',
      syncAccent: false, preserveSurfaces: true, semanticLockKeys: [],
      lightnessShift: 0, chromaShift: 0, locks: createPresetLocks(false),
    });
    if (prev) steps.push(paletteDelta(prev, updates, 'dark'));
    prev = updates;
  }
  const minStep = Math.min(...steps);
  record(
    'S14',
    '工业算法随主色相 + 换一批最远点连点差异',
    '工业暖/冷种子 ΔE ≥ 6；duoAccent 连按 6 次换一批最小步长 ≥ 8',
    { indSeedDelta: +indSeedDelta.toFixed(1), minRollStep: +minStep.toFixed(1) },
    indSeedDelta >= 6 && minStep >= 8 ? 'PASS' : 'FAIL',
  );
}

// ---------- S15 roll 后首次改主色相 / 开红语义锁不被旧锚点吞掉 ----------
{
  const r = roll();
  const ctxChanged = solve.resolveSolveContext({
    colors: r.theme.colors,
    mode: 'dark',
    anchors: r.recipe.slotAnchors,
    recipeSeedHex: '#E06D3B',
  });
  const seedChangedOut = genFrom(r, { seedHex: '#E06D3B' });
  const deltaOnSeedChange = paletteDelta(r.theme.colors, seedChangedOut, 'dark');

  const lockedRedOut = genFrom(r, { semanticLockKeys: ['red'] });
  const lockedRedHue = redHueNorm(String(lockedRedOut.red.dark));
  record(
    'S15',
    'roll 后改主色相 / 开语义锁不被旧锚点吞掉',
    '改种子退回 derived 且 ΔE ≥ 15；开红锁立刻进入朱红走廊',
    {
      contextAfterSeedChange: ctxChanged.kind,
      deltaOnSeedChange: +deltaOnSeedChange.toFixed(1),
      lockedRedHue: +lockedRedHue.toFixed(1),
      rollRedHex: String(r.theme.colors.red.dark),
      lockedRedHex: String(lockedRedOut.red.dark),
    },
    ctxChanged.kind === 'derived' &&
      deltaOnSeedChange >= 15 &&
      lockedRedHue >= -10 &&
      lockedRedHue <= 35
      ? 'PASS'
      : 'FAIL',
  );
}

// ---------- S16 黑字界面浅色：5 类表面建筑 + 4 套编排 + 无黑泥 + 同盘明度统一 ----------
{
  const lightRolls = Array.from({ length: 30 }, () =>
    rollFullThemeWithRecipe(
      createPresetTheme(),
      createPresetLocks(false),
      { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' },
      createPresetSyncs(false),
      'light',
      'light',
    ),
  );
  const archetypes = new Set(lightRolls.map((r) => String(r.lightSurfaceArchetype ?? '')));
  const compositions = new Set(lightRolls.map((r) => String(r.lightComposition ?? '')));
  const allTones: number[] = [];
  const spans: number[] = [];
  let ladderViolations = 0;
  let minCardTone = Infinity;
  let minCardHslL = Infinity;
  let minPageCardGap = Infinity;
  let minTintedPageCardGap = Infinity;
  for (const r of lightRolls) {
    const pageTone = mcu.Hct.fromInt(mcu.argbFromHex(String(r.theme.colors.groupedBackground.light))).tone;
    const tertTone = mcu.Hct.fromInt(mcu.argbFromHex(String(r.theme.colors.tertiaryGroupedBackground.light))).tone;
    const cardHex = String(r.theme.colors.secondaryGroupedBackground.light);
    const cardTone = mcu.Hct.fromInt(mcu.argbFromHex(cardHex)).tone;
    if (!(pageTone < tertTone && tertTone < cardTone)) ladderViolations += 1;
    minCardTone = Math.min(minCardTone, cardTone);
    minCardHslL = Math.min(minCardHslL, hexToHsl(cardHex).l);
    const gap = Math.abs(cardTone - pageTone);
    minPageCardGap = Math.min(minPageCardGap, gap);
    if (String(r.lightSurfaceArchetype ?? '') !== 'nativeWhite') {
      minTintedPageCardGap = Math.min(minTintedPageCardGap, gap);
    }
    const rowTones = CATEGORY_KEYS.map(
      (k) => mcu.Hct.fromInt(mcu.argbFromHex(String(r.theme.colors[k].light))).tone,
    );
    allTones.push(...rowTones);
    spans.push(Math.max(...rowTones) - Math.min(...rowTones));
  }
  spans.sort((a, b) => a - b);
  const muddyShare = +(allTones.filter((t) => t < 32).length / allTones.length).toFixed(3);
  const spanMedian = +spans[Math.floor(spans.length / 2)].toFixed(1);
  record(
    'S16',
    '浅色黑字界面：6 类表面建筑 + 4 套编排 + 无黑泥 + 页<轨<卡',
    '覆盖 6 类表面与 4 套编排；T<32 占比 ≤ 0.05；单盘明度跨度中位 ≤ 15；页 < 轨 < 卡 违例 = 0；卡 ≥ 94.2 且 HSL L ≥ 95%、非原白页卡差 ≥ 5.5',
    {
      archetypeCount: archetypes.size,
      compositionCount: compositions.size,
      muddyUnder32Share: muddyShare,
      inPaletteSpanMedian: spanMedian,
      ladderViolations,
      minCardTone: +minCardTone.toFixed(1),
      minCardHslL,
      minPageCardGap: +minPageCardGap.toFixed(1),
      minTintedPageCardGap: +minTintedPageCardGap.toFixed(1),
    },
    archetypes.size >= 6 &&
      compositions.size >= 4 &&
      muddyShare <= 0.05 &&
      spanMedian <= 15 &&
      ladderViolations === 0 &&
      minCardTone >= 94.2 &&
      minCardHslL >= 95 &&
      minPageCardGap >= 4.2 &&
      minTintedPageCardGap >= 5.5
      ? 'PASS'
      : 'FAIL',
  );
}

// ---------- S17 大师预览/全原型：指定原型生成不依赖随机抽中 ----------
{
  const presetTheme = createPresetTheme();
  const bg = { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' };
  const forced = ROLL_MOODS.map((mood: any) =>
    rollThemeForMood(mood.id, presetTheme, createPresetLocks(false), bg, createPresetSyncs(false), 'dark', 'both'),
  );
  const distinctMoods = new Set(forced.map((r: any) => r.moodId)).size;
  let minWhiteIcon = Infinity;
  let lightLadderViolations = 0;
  let minCardHslL = Infinity;
  for (const r of forced) {
    minWhiteIcon = Math.min(minWhiteIcon, worstWhiteIcon(r.theme.colors));
    const pageTone = mcu.Hct.fromInt(mcu.argbFromHex(String(r.theme.colors.groupedBackground.light))).tone;
    const tertTone = mcu.Hct.fromInt(mcu.argbFromHex(String(r.theme.colors.tertiaryGroupedBackground.light))).tone;
    const cardHex = String(r.theme.colors.secondaryGroupedBackground.light);
    const cardTone = mcu.Hct.fromInt(mcu.argbFromHex(cardHex)).tone;
    if (!(pageTone < tertTone && tertTone < cardTone)) lightLadderViolations += 1;
    minCardHslL = Math.min(minCardHslL, hexToHsl(cardHex).l);
  }
  record(
    'S17',
    '全原型强制生成（大师预览入口）',
    `指定 ${ROLL_MOODS.length} 套原型都能生成；浅色 页<轨<卡 0 违例；纸卡 HSL L ≥ 95`,
    {
      requested: ROLL_MOODS.length,
      distinctMoods,
      minWhiteIcon: +minWhiteIcon.toFixed(2),
      lightLadderViolations,
      minCardHslL,
    },
    distinctMoods === ROLL_MOODS.length && forced.every((r: any) => r.moodId) && minWhiteIcon >= 2.2 && lightLadderViolations === 0 && minCardHslL >= 95 ? 'PASS' : 'FAIL',
  );
}

const summary = {
  seed: SEED,
  generatedAt: new Date().toISOString(),
  pass: rows.filter((r) => r.verdict === 'PASS').length,
  total: rows.length,
  rows,
};
console.log(JSON.stringify(summary, null, 2));
process.exitCode = summary.pass === summary.total ? 0 : 1;
