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

type ScenarioScope = 'all' | 'moods' | 'pool' | 'panel';

const argv = process.argv.slice(2);
const argOf = (name: string, fallback: number) => {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1]) return Number(argv[i + 1]);
  const eq = argv.find((a: string) => a.startsWith(`--${name}=`));
  return eq ? Number(eq.split('=')[1]) : fallback;
};
const strArgOf = (name: string, fallback: string) => {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1];
  const eq = argv.find((a: string) => a.startsWith(`--${name}=`));
  return eq ? eq.split('=')[1] : fallback;
};
const SEED = argOf('seed', 20261213);
const rawScope = strArgOf('scope', 'all');
if (rawScope !== 'all' && rawScope !== 'moods' && rawScope !== 'pool' && rawScope !== 'panel') {
  throw new Error(`未知的 --scope 参数：${rawScope}（可选 all | moods | pool | panel）`);
}
const SCOPE: ScenarioScope = rawScope;
const MOOD_FILTER = strArgOf('mood', '');
const shouldRun = (scope: Exclude<ScenarioScope, 'all'>) => SCOPE === 'all' || SCOPE === scope;

let rngState = SEED >>> 0;
Math.random = () => {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
};

const gen = await import('../../src/theme/generator.ts');
const strategies = await import('../../src/theme/generator/strategies.ts');
const model = await import('../../src/theme/model.ts');
const { hexToHsl } = await import('../../src/lib/color.ts');
const solve = await import('../../src/theme/solverContext.ts');
const mcu = await import('@material/material-color-utilities');
const {
  adjustCategoryColors,
  createRollSession,
  generatePalette,
  PANEL_STRATEGY_OPTIONS,
  PANEL_STRATEGY_REGISTRY,
  pickDistinctPanelVariation,
  resetPanelRollHistory,
  rollFullThemeWithRecipe,
  rollThemeForMood,
  ROLL_STRATEGY_REGISTRY,
  stripStructure,
  SURFACE_STYLE_OPTIONS,
  SURFACE_STYLE_REGISTRY,
  surfaceFingerprint,
} = gen as any;
const { ROLL_SURFACE_MODE_TO_PANEL_STYLE } = strategies as any;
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
const record = (
  id: string,
  scope: Exclude<ScenarioScope, 'all'>,
  title: string,
  expect: string,
  measured: Record<string, any>,
  verdict: string,
) => {
  rows.push({ id, scope, title, expect, measured, verdict });
};

// ---------- S1 roll 完打开配色器 ----------
if (shouldRun('panel')) {
  const r = roll();
  const out = genFrom(r);
  record(
    'S1',
    'panel',
    '一键配色 → 打开配色器（首帧）',
    '9 色与 roll 结果几乎一致（ΔE ≈ 0）',
    { deltaToRoll: +paletteDelta(r.theme.colors, out).toFixed(1), context: solve.resolveSolveContext({ colors: r.theme.colors, mode: 'dark', anchors: r.recipe.slotAnchors, recipeSeedHex: r.recipe.seedHex }).kind },
    paletteDelta(r.theme.colors, out) <= 3 ? 'PASS' : 'FAIL',
  );
}

// ---------- S2 手改背景/卡片后打开 ----------
if (shouldRun('panel')) {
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
    'panel',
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
if (shouldRun('panel')) {
  const r = roll();
  const edited = {
    ...r.theme,
    colors: { ...r.theme.colors, background: { light: '#EFE6D8', dark: '#221E1A' }, secondaryGroupedBackground: { light: '#FBF4EA', dark: '#2A2521' } },
  };
  const a = genFrom(r, { theme: edited });
  const b = genFrom(r, { theme: edited, variation: 424242 });
  record(
    'S3',
    'panel',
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
if (shouldRun('panel')) {
  const r = roll();
  const base = genFrom(r);
  const nextLaw = r.recipe.paletteStrategy === 'analogous' ? 'triadic' : 'analogous';
  const next = genFrom(r, { paletteStrategy: nextLaw });
  record(
    'S4',
    'panel',
    '只改配色法则（跨法则切换）',
    '分类色变、结构层与 accent 不动',
    { categoryDelta: +paletteDelta(base, next).toFixed(1), structDelta: +structDelta(r.theme, next).toFixed(2) },
    paletteDelta(base, next) > 5 && structDelta(r.theme, next) === 0 ? 'PASS' : 'FAIL',
  );
}

// ---------- S5 配色器语义档：红是否相衬（roll 已不产语义红绿） ----------
if (shouldRun('panel')) {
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
    'panel',
    '配色器「语义自然」档：红是否相衬',
    '红色相 p50 落在 2–14°；彩度 p90 ≤ 全盘中位 ×1.1',
    { redHueP50: +med(hue).toFixed(1), redChromaRatioP90: +[...ratio].sort((a, b) => a - b)[27].toFixed(2) },
    med(hue) >= 2 && med(hue) <= 14 && [...ratio].sort((a, b) => a - b)[27] <= 1.1 ? 'PASS' : 'FAIL',
  );
}

// ---------- S6 导入别人的主题（没有配方） ----------
if (shouldRun('panel')) {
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
    'panel',
    '导入主题（无配方）→ 用自身 accent 推主色',
    'free 态；种子贴合 accent；9 色可读',
    { context: ctx.kind, hueGap: +hueGap.toFixed(1), worstWhiteIcon: +worstWhiteIcon(out).toFixed(2) },
    ctx.kind === 'free' && hueGap <= 12 && worstWhiteIcon(out) >= 2.2 ? 'PASS' : 'FAIL',
  );
}

// ---------- S7 同色系连按 5 次换一批 ----------
if (shouldRun('panel')) {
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
    'panel',
    '同色系法则连按 5 次换一批',
    '盘内 9 色最小 ΔE ≥ 6；批次之间确有差异',
    { inPaletteWorstMin: +Math.min(...inPaletteMin).toFixed(1), acrossMedian: +across[Math.floor(across.length / 2)].toFixed(1), acrossMin: +across[0].toFixed(1) },
    Math.min(...inPaletteMin) >= 6 && across[0] >= 3 ? 'PASS' : 'FAIL',
  );
}

// ---------- S8 锁住红再换一批 ----------
if (shouldRun('panel')) {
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
    'panel',
    '锁住红 → 换一批',
    '红不被写入（保持主题原值），其余分类色变化',
    { redWritten: redWrittenA || redWrittenB, redInTheme: String(r.theme.colors.red.dark), otherDelta: +otherDelta.toFixed(1) },
    !redWrittenA && !redWrittenB && otherDelta > 1 ? 'PASS' : 'FAIL',
  );
}

// ---------- S9 明度滑杆 +5 ----------
if (shouldRun('panel')) {
  const r = roll();
  const base = genFrom(r);
  const shifted = genFrom(r, { lightnessShift: 5 });
  record(
    'S9',
    'panel',
    '明度滑杆 +5',
    '锚点失效、按推导重解；对比度仍达标',
    { deltaToBase: +paletteDelta(base, shifted).toFixed(1), worstWhiteIcon: +worstWhiteIcon(shifted).toFixed(2) },
    paletteDelta(base, shifted) >= 3 && worstWhiteIcon(shifted) >= 2.2 ? 'PASS' : 'FAIL',
  );
}

// ---------- S10 面板产出不写结构层 ----------
if (shouldRun('panel')) {
  const r = roll();
  const raw = genFrom(r, { paletteStrategy: 'triadic', preserveSurfaces: false, surfaceStyle: 'standard' });
  const scoped: any = stripStructure(raw);
  record(
    'S10',
    'panel',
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
if (shouldRun('panel')) {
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
    'panel',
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
if (shouldRun('panel')) {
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
    'panel',
    '非语义算法明度滑杆 ±15 护栏不旁路',
    '深色白图标 ≥ 2.2，单色盘内最小 ΔE ≥ 6.5',
    { worstWhiteIcon: +worstIcon.toFixed(2), worstPairDeltaE: +worstPair.toFixed(1) },
    worstIcon >= 2.2 && worstPair >= 6.5 ? 'PASS' : 'FAIL',
  );
}

// ---------- S13 roll-v2 配方回显对齐（零退化到 semantic，覆盖新算法与深邃有色底） ----------
if (shouldRun('pool')) {
  const rolls = Array.from({ length: 30 }, () => roll());
  const strategiesSet = new Set(rolls.map((r) => String(r.recipe.paletteStrategy)));
  const surfaces = new Set(rolls.map((r) => String(r.recipe.surfaceStyle)));
  const semanticFallbacks = rolls.filter((r) => r.recipe.paletteStrategy === 'semantic').length;
  record(
    'S13',
    'pool',
    'roll-v2 30 轮配方回显对齐',
    '0 轮落回 semantic；覆盖 duoAccent/focalPop/multiCluster/deepTinted',
    {
      semanticFallbacks,
      strategies: [...strategiesSet],
      surfaces: [...surfaces],
    },
    semanticFallbacks === 0 &&
      strategiesSet.has('duoAccent') &&
      strategiesSet.has('focalPop') &&
      strategiesSet.has('multiCluster') &&
      surfaces.has('deepTinted')
      ? 'PASS'
      : 'FAIL',
  );
}

// ---------- S14 工业算法跟随主色相 & 面板换一批最远点采样连点不重复 ----------
if (shouldRun('panel')) {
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
    'panel',
    '工业算法随主色相 + 换一批最远点连点差异',
    '工业暖/冷种子 ΔE ≥ 6；duoAccent 连按 6 次换一批最小步长 ≥ 8',
    { indSeedDelta: +indSeedDelta.toFixed(1), minRollStep: +minStep.toFixed(1) },
    indSeedDelta >= 6 && minStep >= 8 ? 'PASS' : 'FAIL',
  );
}

// ---------- S15 roll 后首次改主色相 / 开红语义锁不被旧锚点吞掉 ----------
if (shouldRun('panel')) {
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
    'panel',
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
if (shouldRun('pool')) {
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
    'pool',
    '浅色黑字界面：6 类表面建筑 + 4 套编排 + 无黑泥 + 页<轨<卡',
    '覆盖 6 类表面与 4 套编排；T<32 占比 ≤ 0.05；单盘明度跨度中位 ≤ 15；页 < 轨 < 卡 违例 = 0；卡 ≥ 96.0 且 HSL L ≥ 98%、非原白页卡差 ≥ 5.5',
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
      minCardTone >= 96.0 &&
      minCardHslL >= 98 &&
      minPageCardGap >= 4.2 &&
      minTintedPageCardGap >= 5.5
      ? 'PASS'
      : 'FAIL',
  );
}

// ---------- S17 全原型回归：指定原型生成不依赖随机抽中 ----------
if (shouldRun('moods')) {
  const targetMoods = MOOD_FILTER
    ? ROLL_MOODS.filter((m: any) => m.id === MOOD_FILTER)
    : ROLL_MOODS;
  if (targetMoods.length === 0) {
    throw new Error(`未找到指定配色原型：${MOOD_FILTER}`);
  }
  const presetTheme = createPresetTheme();
  const bg = { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' };
  const forced = targetMoods.map((mood: any) =>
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
    'moods',
    '全原型强制生成（指定原型入口）',
    `指定 ${targetMoods.length} 套原型都能生成；浅色 页<轨<卡 0 违例；纸卡 HSL L ≥ 98`,
    {
      requested: targetMoods.length,
      distinctMoods,
      minWhiteIcon: +minWhiteIcon.toFixed(2),
      lightLadderViolations,
      minCardHslL,
    },
    distinctMoods === targetMoods.length && forced.every((r: any) => r.moodId) && minWhiteIcon >= 2.2 && lightLadderViolations === 0 && minCardHslL >= 98 ? 'PASS' : 'FAIL',
  );
}

// ---------- S18 配色原型注册表校验与 Roll→Panel 首帧闭环 ----------
if (shouldRun('moods')) {
  const targetMoods = MOOD_FILTER
    ? ROLL_MOODS.filter((m: any) => m.id === MOOD_FILTER)
    : ROLL_MOODS;
  if (targetMoods.length === 0) {
    throw new Error(`未找到指定配色原型：${MOOD_FILTER}`);
  }
  const uniqueIds = new Set(targetMoods.map((m: any) => m.id)).size;
  const invalidRegistryRefs = targetMoods.filter(
    (m: any) =>
      !(m.categoryStrategy in ROLL_STRATEGY_REGISTRY) ||
      !(m.surfaceMode in ROLL_SURFACE_MODE_TO_PANEL_STYLE) ||
      !Array.isArray(m.atmosphereWords) ||
      m.atmosphereWords.length === 0,
  ).length;

  const presetTheme = createPresetTheme();
  const bg = { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' };
  let minWhiteIcon = Infinity;
  let darkTertiaryViolations = 0;
  let lightLadderViolations = 0;
  let minLightCardHslL = Infinity;
  let traceContextViolations = 0;
  let sumRoundTripDelta = 0;
  let roundTripCount = 0;
  let maxRoundTripDelta = 0;

  for (const mood of targetMoods) {
    const r = rollThemeForMood(mood.id, presetTheme, createPresetLocks(false), bg, createPresetSyncs(false), 'dark', 'both');
    minWhiteIcon = Math.min(minWhiteIcon, worstWhiteIcon(r.theme.colors));

    const darkCardTone = hct(String(r.theme.colors.secondaryGroupedBackground.dark)).tone;
    const darkTertTone = hct(String(r.theme.colors.tertiaryGroupedBackground.dark)).tone;
    if (!(darkTertTone < darkCardTone && darkTertTone >= 5.0)) darkTertiaryViolations += 1;

    const lightPageTone = hct(String(r.theme.colors.groupedBackground.light)).tone;
    const lightTertTone = hct(String(r.theme.colors.tertiaryGroupedBackground.light)).tone;
    const lightCardHex = String(r.theme.colors.secondaryGroupedBackground.light);
    const lightCardTone = hct(lightCardHex).tone;
    if (!(lightPageTone < lightTertTone && lightTertTone < lightCardTone)) lightLadderViolations += 1;
    minLightCardHslL = Math.min(minLightCardHslL, hexToHsl(lightCardHex).l);

    for (const mode of ['dark', 'light'] as const) {
      const ctx = solve.resolveSolveContext({
        colors: r.theme.colors,
        mode,
        anchors: r.recipe.slotAnchors,
        recipeSeedHex: r.recipe.seedHex,
      });
      if (ctx.kind !== 'trace') traceContextViolations += 1;
      const panelOut = generatePalette({
        theme: r.theme,
        mode,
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
      }) as any;
      const rtDelta = paletteDelta(r.theme.colors, panelOut, mode);
      sumRoundTripDelta += rtDelta;
      roundTripCount += 1;
      maxRoundTripDelta = Math.max(maxRoundTripDelta, rtDelta);
    }
  }
  const meanRoundTripDelta = roundTripCount > 0 ? sumRoundTripDelta / roundTripCount : 0;

  record(
    'S18',
    'moods',
    '配色原型注册表校验与 Roll→Panel 首帧闭环',
    'ID 唯一、元数据有效、双模红线 0 违例、回写命中 trace 且均值 ΔE ≤ 4 / 峰值 ≤ 8',
    {
      checked: targetMoods.length,
      uniqueIds,
      invalidRegistryRefs,
      minWhiteIcon: +minWhiteIcon.toFixed(2),
      darkTertiaryViolations,
      lightLadderViolations,
      minLightCardHslL,
      traceContextViolations,
      meanRoundTripDelta: +meanRoundTripDelta.toFixed(2),
      maxRoundTripDelta: +maxRoundTripDelta.toFixed(2),
    },
    uniqueIds === targetMoods.length &&
      invalidRegistryRefs === 0 &&
      minWhiteIcon >= 2.2 &&
      darkTertiaryViolations === 0 &&
      lightLadderViolations === 0 &&
      minLightCardHslL >= 98 &&
      traceContextViolations === 0 &&
      meanRoundTripDelta <= 4 &&
      maxRoundTripDelta <= 8
      ? 'PASS'
      : 'FAIL',
  );
}

// ---------- S19 随机池全员可达性与自定义子集隔离契约 ----------
if (shouldRun('pool')) {
  const presetTheme = createPresetTheme();
  const bg = { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' };
  const fullSession = createRollSession(ROLL_MOODS);
  const fullReached = new Set<string>();
  for (let i = 0; i < ROLL_MOODS.length * 2; i += 1) {
    const r = fullSession.roll(presetTheme, createPresetLocks(false), bg, createPresetSyncs(false), 'dark', 'both');
    fullReached.add(r.moodId);
  }

  const miniSubset = ROLL_MOODS.slice(0, 5);
  const miniIds = new Set(miniSubset.map((m: any) => m.id));
  const miniSession = createRollSession(miniSubset);
  const miniReached = new Set<string>();
  let foreignCount = 0;
  for (let i = 0; i < 10; i += 1) {
    const r = miniSession.roll(presetTheme, createPresetLocks(false), bg, createPresetSyncs(false), 'dark', 'both');
    if (!miniIds.has(r.moodId)) foreignCount += 1;
    miniReached.add(r.moodId);
  }
  const forcedMini = miniSession.rollForMood(miniSubset[0].id, presetTheme, createPresetLocks(false), bg, createPresetSyncs(false), 'dark', 'both');
  const postForced = miniSession.roll(presetTheme, createPresetLocks(false), bg, createPresetSyncs(false), 'dark', 'both');

  record(
    'S19',
    'pool',
    '随机池全员可达性与自定义子集隔离',
    `全池 ${ROLL_MOODS.length} 套原型 2 轮抽全；5 套子集 10 抽零越界且抽全`,
    {
      fullPoolSize: ROLL_MOODS.length,
      fullReached: fullReached.size,
      miniSubsetSize: miniSubset.length,
      miniReached: miniReached.size,
      foreignCount,
      forcedOk: forcedMini.moodId === miniSubset[0].id,
      postForcedInMini: miniIds.has(postForced.moodId),
    },
    fullReached.size === ROLL_MOODS.length &&
      miniReached.size === miniSubset.length &&
      foreignCount === 0 &&
      forcedMini.moodId === miniSubset[0].id &&
      miniIds.has(postForced.moodId)
      ? 'PASS'
      : 'FAIL',
  );
}

// ---------- S20 配色面板策略与结构注册表双向覆盖契约 ----------
if (shouldRun('panel')) {
  const strategyRegKeys = Object.keys(PANEL_STRATEGY_REGISTRY).sort();
  const strategyOptKeys = PANEL_STRATEGY_OPTIONS.map((o: any) => o.value).sort();
  const surfaceRegKeys = Object.keys(SURFACE_STYLE_REGISTRY).sort();
  const surfaceOptKeys = SURFACE_STYLE_OPTIONS.map((o: any) => o.value).sort();
  const registryAligned =
    JSON.stringify(strategyRegKeys) === JSON.stringify(strategyOptKeys) &&
    JSON.stringify(surfaceRegKeys) === JSON.stringify(surfaceOptKeys);

  const base = createPresetTheme();
  const hexRe = /^#[0-9A-F]{6}$/;
  let invalidCategoryOutputs = 0;
  let minStrategyWhiteIcon = Infinity;
  for (const opt of PANEL_STRATEGY_OPTIONS) {
    for (const mode of ['dark', 'light'] as const) {
      const out = generatePalette({
        theme: base,
        mode,
        seedSource: 'custom',
        seedHex: '#5956EB',
        surfaceStyle: 'keep',
        paletteStrategy: opt.value,
        intensity: 'balanced',
        syncAccent: true,
        preserveSurfaces: true,
        semanticLockKeys: [],
        lightnessShift: 0,
        chromaShift: 0,
        locks: createPresetLocks(false),
        variation: 0,
      }) as any;
      for (const k of CATEGORY_KEYS) {
        if (!hexRe.test(String(out[k]?.[mode] ?? ''))) invalidCategoryOutputs += 1;
      }
      if (mode === 'dark') {
        minStrategyWhiteIcon = Math.min(minStrategyWhiteIcon, worstWhiteIcon(out));
      }
    }
  }

  let surfaceViolations = 0;
  let minSurfaceLightCardHslL = Infinity;
  for (const opt of SURFACE_STYLE_OPTIONS) {
    if (opt.value === 'keep') continue;
    const darkOut = generatePalette({
      theme: base,
      mode: 'dark',
      seedSource: 'custom',
      seedHex: '#5956EB',
      surfaceStyle: opt.value,
      paletteStrategy: 'semantic',
      intensity: 'balanced',
      syncAccent: false,
      preserveSurfaces: false,
      preserveCategories: true,
      semanticLockKeys: [],
      lightnessShift: 0,
      chromaShift: 0,
      locks: createPresetLocks(false),
      variation: 0,
    }) as any;
    const darkCardTone = hct(String(darkOut.secondaryGroupedBackground.dark)).tone;
    const darkTertTone = hct(String(darkOut.tertiaryGroupedBackground.dark)).tone;
    if (!(darkTertTone < darkCardTone && darkTertTone >= 5.0)) surfaceViolations += 1;

    const lightOut = generatePalette({
      theme: base,
      mode: 'light',
      seedSource: 'custom',
      seedHex: '#5956EB',
      surfaceStyle: opt.value,
      paletteStrategy: 'semantic',
      intensity: 'balanced',
      syncAccent: false,
      preserveSurfaces: false,
      preserveCategories: true,
      semanticLockKeys: [],
      lightnessShift: 0,
      chromaShift: 0,
      locks: createPresetLocks(false),
      variation: 0,
    }) as any;
    const lp = hct(String(lightOut.groupedBackground.light)).tone;
    const lt = hct(String(lightOut.tertiaryGroupedBackground.light)).tone;
    const lcHex = String(lightOut.secondaryGroupedBackground.light);
    const lc = hct(lcHex).tone;
    if (!(lp < lt && lt < lc)) surfaceViolations += 1;
    minSurfaceLightCardHslL = Math.min(minSurfaceLightCardHslL, hexToHsl(lcHex).l);
  }

  record(
    'S20',
    'panel',
    '配色面板策略与结构注册表双向覆盖',
    '算法与结构选项 1:1 对齐注册表；全算法白图标 ≥ 2.2；全结构档零违例',
    {
      registryAligned,
      strategyCount: PANEL_STRATEGY_OPTIONS.length,
      surfaceCount: SURFACE_STYLE_OPTIONS.length,
      invalidCategoryOutputs,
      minStrategyWhiteIcon: +minStrategyWhiteIcon.toFixed(2),
      surfaceViolations,
      minSurfaceLightCardHslL,
    },
    registryAligned &&
      invalidCategoryOutputs === 0 &&
      minStrategyWhiteIcon >= 2.2 &&
      surfaceViolations === 0 &&
      minSurfaceLightCardHslL >= 98
      ? 'PASS'
      : 'FAIL',
  );
}

// ---------- S21 导入自定义配色后独立微调明度 / 饱和度 ----------
if (shouldRun('panel')) {
  const importedColors: Record<string, string> = {
    blue: '#90A0D4',
    green: '#C0A35D',
    orange: '#869EBB',
    purple: '#99AB69',
    red: '#9197E7',
    cyan: '#D59D26',
    indigo: '#759EF8',
    teal: '#A6AD3E',
    yellow: '#979B4D',
  };
  const locks = createPresetLocks(false);
  locks.red = true;
  const unlockedKeys = CATEGORY_KEYS.filter((k: string) => k !== 'red');

  const brighter = adjustCategoryColors({
    baseColors: importedColors,
    mode: 'dark',
    locks,
    lightnessShift: 10,
    chromaShift: 0,
  }) as any;
  const darker = adjustCategoryColors({
    baseColors: importedColors,
    mode: 'dark',
    locks,
    lightnessShift: -10,
    chromaShift: 0,
  }) as any;
  const vivid = adjustCategoryColors({
    baseColors: importedColors,
    mode: 'dark',
    locks,
    lightnessShift: 0,
    chromaShift: 30,
  }) as any;
  const muted = adjustCategoryColors({
    baseColors: importedColors,
    mode: 'dark',
    locks,
    lightnessShift: 0,
    chromaShift: -30,
  }) as any;
  const restored = adjustCategoryColors({
    baseColors: importedColors,
    mode: 'dark',
    locks,
    lightnessShift: 0,
    chromaShift: 0,
  }) as any;

  const allOuts = [brighter, darker, vivid, muted, restored];
  const redUntouched = allOuts.every((o) => !('red' in o));
  const noStructOrAccent = allOuts.every(
    (o) => !('accent' in o) && !STRUCT_KEYS.some((k) => k in o),
  );
  const exactRestore = unlockedKeys.every(
    (k: string) => restored[k]?.dark === importedColors[k],
  );

  const hueGapDeg = (a: number, b: number) => {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  };
  let minBrighterGain = Infinity;
  let minDarkerDrop = Infinity;
  let maxHueDrift = 0;
  let chromaDecreased = true;
  for (const k of unlockedKeys) {
    const baseHct = hct(importedColors[k]);
    const bHct = hct(String(brighter[k].dark));
    const dHct = hct(String(darker[k].dark));
    const vHct = hct(String(vivid[k].dark));
    const mHct = hct(String(muted[k].dark));
    minBrighterGain = Math.min(minBrighterGain, bHct.tone - baseHct.tone);
    minDarkerDrop = Math.min(minDarkerDrop, baseHct.tone - dHct.tone);
    maxHueDrift = Math.max(
      maxHueDrift,
      hueGapDeg(baseHct.hue, bHct.hue),
      hueGapDeg(baseHct.hue, dHct.hue),
      hueGapDeg(baseHct.hue, vHct.hue),
      hueGapDeg(baseHct.hue, mHct.hue),
    );
    if (!(mHct.chroma < baseHct.chroma)) chromaDecreased = false;
  }

  record(
    'S21',
    'panel',
    '导入配色后独立微调明度/饱和度（含橄榄/黄绿无跳变）',
    '锁色不动、无结构/accent 键、±10 单调变化、色相漂移 ≤ 6°、归零逐字节还原',
    {
      redUntouched,
      noStructOrAccent,
      exactRestore,
      minBrighterGain: +minBrighterGain.toFixed(1),
      minDarkerDrop: +minDarkerDrop.toFixed(1),
      maxHueDrift: +maxHueDrift.toFixed(1),
      chromaDecreased,
    },
    redUntouched &&
      noStructOrAccent &&
      exactRestore &&
      minBrighterGain > 5 &&
      minDarkerDrop > 5 &&
      maxHueDrift <= 6 &&
      chromaDecreased
      ? 'PASS'
      : 'FAIL',
  );
}

const summary = {
  seed: SEED,
  scope: SCOPE,
  generatedAt: new Date().toISOString(),
  pass: rows.filter((r) => r.verdict === 'PASS').length,
  total: rows.length,
  rows,
};
console.log(JSON.stringify(summary, null, 2));
process.exitCode = summary.pass === summary.total ? 0 : 1;
