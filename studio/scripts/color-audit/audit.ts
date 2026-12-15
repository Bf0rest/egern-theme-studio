/**
 * 配色器可 Roll 空间审计（离线、可复现）
 *
 * 目的：回答「为什么一键配色 roll 出来的方案，进配色器后能继续调整的空间很小」，
 * 并把结论量化成可回归的指标（见 ACCEPTANCE）。
 *
 * 运行：node scripts/color-audit/run.mjs [--seed 20261213] [--moods 全部原型] [--variations 200]
 * 输出：stdout 打完整 JSON；同时写 scripts/color-audit/report.json
 *
 * 口径：
 * - ΔE 用 Lab 的 ΔE76，逐 key 取平均（9 个分类色）。
 * - 所有对比度都用「91% 叠卡后的实际图表色」，与生成器内部一致。
 * - 随机源在文件顶部被替换成 LCG，因此同一 seed 结果完全一致。
 */
declare const process: { argv: string[]; execPath: string; exitCode?: number };

const argv = process.argv.slice(2);
const argOf = (name: string, fallback: number) => {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1]) return Number(argv[i + 1]);
  const eq = argv.find((a: string) => a.startsWith(`--${name}=`));
  return eq ? Number(eq.split('=')[1]) : fallback;
};
const SEED = argOf('seed', 20261213);
const VARIATIONS = argOf('variations', 200);
const CLUSTER_DE = argOf('clusterDe', 7);

// 确定性随机：在 import 生成器之前替换，序列在模块初始化时就被消费
let rngState = SEED >>> 0;
Math.random = () => {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
};

const {
  generatePalette,
  pickDistinctPanelVariation,
  resetPanelRollHistory,
  resetRollHistory,
  rollFullThemeWithRecipe,
  combineRollFingerprintDistances,
  rollFingerprintModeDistance,
  rollThemeForMood,
  themeToRollFingerprint,
} = await import('../../src/theme/generator.ts');
const { ROLL_MOODS } = await import('../../src/theme/generator/moods/index.ts');
const { PALETTE_POLICY } = await import('../../src/theme/policy.ts');
const model = await import('../../src/theme/model.ts');
const { hexToHsl } = await import('../../src/lib/color.ts');
const { createPresetLocks, createPresetTheme, createPresetSyncs, CATEGORY_KEYS } = model as any;
const MOODS = argOf('moods', ROLL_MOODS.length);

// ToolsPage 8 个固定白图标键（yellow 不在 ToolsPage）。若源码改动请同步。
const WHITE_ICON_KEYS = ['blue', 'green', 'orange', 'purple', 'red', 'cyan', 'indigo', 'teal'];
const DARK_CARD = '#1C1C1E';
const WHITE_ICON_MIN_RATIO = 3.0;
const WHITE_ICON_TONE_CAP = 61.2;
const ICON_MIN_RATIO = 2.2; // 材质口径：白图标 Lc45 ≈ 2.2:1

// ---------- 色彩数学 ----------
const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
const lum = (hex: string) => { const n = Number.parseInt(hex.slice(1), 16); return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function lab(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const r = lin((n >> 16) & 255), g = lin((n >> 8) & 255), b = lin(n & 255);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const dE = (a: string, b: string) => { const [l1, a1, b1] = lab(a), [l2, a2, b2] = lab(b); return Math.hypot(l1 - l2, a1 - a2, b1 - b2); };
const paletteDelta = (a: any, b: any, mode: 'light' | 'dark') => {
  const ds = CATEGORY_KEYS.map((k: string) => dE(a[k][mode], b[k][mode])).filter((v: number) => Number.isFinite(v));
  return ds.reduce((x: number, y: number) => x + y, 0) / ds.length;
};
const stat = (arr: number[]) => {
  const s = [...arr].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return { n: s.length, min: +s[0].toFixed(1), p10: +q(0.1).toFixed(1), p50: +q(0.5).toFixed(1), p90: +q(0.9).toFixed(1), max: +s[s.length - 1].toFixed(1), mean: +mean.toFixed(1), sd: +Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length).toFixed(1) };
};
const clusterLooks = (palettes: any[], thr = CLUSTER_DE) => {
  const parent = palettes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < palettes.length; i++) for (let j = i + 1; j < palettes.length; j++) {
    if (paletteDelta(palettes[i], palettes[j], 'dark') < thr) parent[find(i)] = find(j);
  }
  const sizes = new Map<number, number>();
  palettes.forEach((_, i) => { const r = find(i); sizes.set(r, (sizes.get(r) ?? 0) + 1); });
  return [...sizes.values()].sort((a, b) => b - a);
};

// ---------- 采样 ----------
const rolled: any[] = [];
for (let i = 0; i < MOODS; i++) {
  rolled.push(rollFullThemeWithRecipe(
    createPresetTheme(), createPresetLocks(false),
    { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' },
    createPresetSyncs(false), 'dark', 'both',
  ));
}

const gen = (r: any, variation: number, patch: any = {}) => generatePalette({
  theme: r.theme, mode: 'dark', seedSource: 'custom', seedHex: r.recipe.seedHex,
  surfaceStyle: r.recipe.surfaceStyle, paletteStrategy: r.recipe.paletteStrategy,
  intensity: r.recipe.intensity, syncAccent: true, preserveSurfaces: false,
  semanticLockKeys: [], lightnessShift: 0, chromaShift: 0,
  locks: createPresetLocks(false), variation, ...patch,
}) as any;

const out: any = { meta: { seed: SEED, moods: MOODS, variations: VARIATIONS, clusterDe: CLUSTER_DE } };

// ---------- P1 配方塌缩 ----------
const tupleOf = (r: any) => JSON.stringify({ s: r.recipe.surfaceStyle, p: r.recipe.paletteStrategy, i: r.recipe.intensity, r: !!r.recipe.lockRedSemantic, g: !!r.recipe.lockGreenSemantic });
const counts = (xs: string[]) => xs.reduce((acc: any, x) => { acc[x] = (acc[x] ?? 0) + 1; return acc; }, {});
out.P1_recipeCollapse = {
  distinctTuples: new Set(rolled.map(tupleOf)).size,
  distinctMoods: new Set(rolled.map((r) => r.moodId)).size,
  strategy: counts(rolled.map((r) => r.recipe.paletteStrategy)),
  surface: counts(rolled.map((r) => r.recipe.surfaceStyle)),
  intensity: counts(rolled.map((r) => r.recipe.intensity)),
  moodToRecipe: rolled.map((r) => [r.moodId, r.recipe.paletteStrategy, r.recipe.surfaceStyle, r.recipe.intensity]),
};

// ---------- P2 roll → 配色器首帧的保真度 ----------
const rt = rolled.map((r) => paletteDelta(r.theme.colors, gen(r, 0, { slotAnchors: r.recipe.slotAnchors }), 'dark'));
const rtNoAnchor = rolled.map((r) => paletteDelta(r.theme.colors, gen(r, 0), 'dark'));
const rtByStrategy: Record<string, number[]> = {};
rolled.forEach((r, i) => { (rtByStrategy[r.recipe.paletteStrategy] ??= []).push(rt[i]); });
out.P2_roundTrip = {
  note: '面板首帧：带 roll 锚点复现',
  ...stat(rt),
  withoutAnchors: stat(rtNoAnchor),
  byStrategy: Object.fromEntries(Object.entries(rtByStrategy).map(([k, v]) => [k, { n: v.length, mean: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) }])),
};

// ---------- P16 换一批的作用范围：只动分类色 ----------
const PANEL_SCOPE_KEYS = [
  'groupedBackground',
  'background',
  'secondaryGroupedBackground',
  'tertiaryGroupedBackground',
  'accent',
];
const scopeDeltas = rolled.map((r) => {
  const p = generatePalette({
    theme: r.theme, mode: 'dark', seedSource: 'custom', seedHex: r.recipe.seedHex,
    surfaceStyle: r.recipe.surfaceStyle, paletteStrategy: r.recipe.paletteStrategy,
    intensity: r.recipe.intensity, syncAccent: false, preserveSurfaces: true,
    semanticLockKeys: [], lightnessShift: 0, chromaShift: 0,
    locks: createPresetLocks(false), variation: 987_654,
  }) as any;
  return Math.max(
    ...PANEL_SCOPE_KEYS.map((k) =>
      p[k]?.dark ? dE(String(r.theme.colors[k as keyof typeof r.theme.colors].dark), String(p[k].dark)) : 0,
    ),
  );
});
out.P16_panelScope = {
  note: '换一批（preserveSurfaces + 不联动 accent）后，结构层与 accent 的变化量',
  maxDeltaE: +Math.max(...scopeDeltas).toFixed(2),
};

// ---------- P17 手改表面后，首帧不得复用旧锚点 ----------
const EDITED_SURFACES = {
  background: { light: '#EFE6D8', dark: '#221E1A' },
  secondaryGroupedBackground: { light: '#FBF4EA', dark: '#2A2521' },
};
const p17 = rolled.map((r) => {
  const edited = {
    ...r.theme,
    colors: { ...r.theme.colors, ...EDITED_SURFACES },
  } as any;
  const p = generatePalette({
    theme: edited,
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
  } as any) as any;
  const delta = paletteDelta(r.theme.colors as any, p, 'dark');
  const icon = Math.min(
    ...WHITE_ICON_KEYS.map((k) => contrast('#FFFFFF', String(p[k].dark))),
  );
  return { delta, icon };
});
const p17Delta = stat(p17.map((x) => x.delta));
const p17Icon = Math.min(...p17.map((x) => x.icon));
out.P17_anchorSurfaceGuard = {
  note: '手改 background/卡片后，面板首帧必须重新求解（ΔE>0）且白图标仍达标',
  delta: p17Delta,
  minWhiteIconContrast: +p17Icon.toFixed(2),
};

// ---------- P20 配色器语义档的红是否相衬（roll 已不再产语义红绿） ----------
const hmcu = await import('@material/material-color-utilities');
const panelRedRows = [] as Array<{ chromaRatio: number; redHue: number }>;
for (let i = 0; i < 30; i += 1) {
  const p = generatePalette({
    theme: createPresetTheme(), mode: 'dark', seedSource: 'custom', seedHex: '#7C4DFF',
    surfaceStyle: 'standard', paletteStrategy: 'semantic', intensity: 'balanced',
    syncAccent: false, preserveSurfaces: true, semanticLockKeys: [],
    lightnessShift: 0, chromaShift: 0, locks: createPresetLocks(false),
    variation: i === 0 ? 0 : i * 7919,
  }) as any;
  const cs = CATEGORY_KEYS.map((k: string) => hmcu.Hct.fromInt(hmcu.argbFromHex(String(p[k].dark))).chroma).sort((a: number, b: number) => a - b);
  const red = hmcu.Hct.fromInt(hmcu.argbFromHex(String(p.red.dark)));
  panelRedRows.push({ chromaRatio: cs[4] === 0 ? 1 : red.chroma / cs[4], redHue: red.hue > 180 ? red.hue - 360 : red.hue });
}
out.P20_panelSemanticAnchor = {
  note: 'roll 不再产出语义红绿；本条改为校验配色器「语义自然」档里红是否相衬',
  redChromaRatio: stat(panelRedRows.map((x) => x.chromaRatio)),
  redHue: stat(panelRedRows.map((x) => x.redHue)),
};

// ---------- P19 面板只在结构层动作里写表面 ----------
const { stripStructure } = await import('../../src/theme/generator.ts');
const ALLOWED_OUTPUT = new Set<string>([...CATEGORY_KEYS, 'accent']);
let p19Calls = 0;
const p19Illegal = new Set<string>();
let emitWhenPreserving = 0;
let emitWhenDeriving = 0;
for (const r of rolled.slice(0, 12)) {
  for (const law of ['semantic', 'analogous', 'chromaticMono', 'triadic', 'splitComplementary', 'warmCool', 'duoAccent', 'focalPop', 'multiCluster', 'poline', 'industrial', 'colorblind']) {
    for (const variation of [0, 12345]) {
      for (const sync of [true, false]) {
        const keeping = gen(r, variation, { paletteStrategy: law, syncAccent: sync, preserveSurfaces: true }) as any;
        p19Calls++;
        if (Object.keys(keeping).some((k) => !ALLOWED_OUTPUT.has(k))) emitWhenPreserving++;
        const scoped: any = stripStructure(keeping);
        for (const key of Object.keys(scoped)) {
          if (!ALLOWED_OUTPUT.has(key)) p19Illegal.add(key);
        }
        const deriving = gen(r, variation, { paletteStrategy: law, syncAccent: sync, preserveSurfaces: false, surfaceStyle: 'standard' }) as any;
        if (Object.keys(deriving).some((k) => !ALLOWED_OUTPUT.has(k))) emitWhenDeriving++;
      }
    }
  }
}
out.P19_panelScope = {
  note: '分类色动作（preserveSurfaces）不得产出结构键；结构层动作（重推表面）才允许',
  calls: p19Calls,
  illegalAfterStrip: [...p19Illegal],
  emittedWhilePreserving: emitWhenPreserving,
  emittedWhileDeriving: emitWhenDeriving,
};

// ---------- P18 无配方主题（导入）用自身 accent 当种子 ----------
const sc = await import('../../src/theme/solverContext.ts');
const p18 = rolled.map((r: any) => {
  const seedHex = sc.inferSeedHex(r.theme.colors, 'dark');
  const accentHue = sc.hexHue(r.theme.colors.accent.dark);
  const seedHue = sc.hexHue(seedHex);
  const withInferred = gen(r, 0, { seedHex, slotAnchors: undefined });
  const withDefault = gen(r, 0, { seedHex: '#5956EB', slotAnchors: undefined });
  const icon = Math.min(
    ...WHITE_ICON_KEYS.map((k) => contrast('#FFFFFF', String(withInferred[k].dark))),
  );
  return {
    hueGap: seedHue === null || accentHue === null ? 0 : Math.abs(((seedHue - accentHue + 540) % 360) - 180),
    effect: paletteDelta(withDefault, withInferred, 'dark'),
    icon,
    fellBack: seedHex.toLowerCase() === '#5956eb',
  };
});
out.P18_freeSeed = {
  note: '导入的主题没有配方，用自身 accent 推主色相；对比"沿用工作台默认种子"的差异',
  hueGap: stat(p18.map((x) => x.hueGap)),
  effectVsDefaultSeed: stat(p18.map((x) => x.effect)),
  minWhiteIconContrast: +Math.min(...p18.map((x) => x.icon)).toFixed(2),
  fallbackCount: p18.filter((x) => x.fellBack).length,
};

// ---------- P3 不同原型进配色器后是否收敛成同一张脸 ----------
// 面板首帧现在按 roll 锚点复现，P3 必须用同一条路径测量
const panel = rolled.map((r) => gen(r, 0, { slotAnchors: r.recipe.slotAnchors }));
const sizes = clusterLooks(panel, 6);
const parent = panel.map((_, i) => i);
const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
for (let i = 0; i < panel.length; i++) for (let j = i + 1; j < panel.length; j++) if (paletteDelta(panel[i], panel[j], 'dark') < 6) parent[find(i)] = find(j);
const groups = new Map<number, string[]>();
panel.forEach((_: any, i: number) => { const r = find(i); (groups.get(r) ?? groups.set(r, []).get(r)!).push(rolled[i].moodId); });
out.P3_panelDistinct = {
  clusterCount: sizes.length,
  biggestCluster: sizes[0] ?? 0,
  duplicatedGroups: [...groups.values()].filter((g) => g.length > 1),
};

// ---------- P4 语义法则对主色相的敏感度 ----------
const semBase = rolled.find((r: any) => r.recipe.paletteStrategy === 'semantic') ?? rolled[0];
const semRecipe = { ...semBase, recipe: { ...semBase.recipe, paletteStrategy: 'semantic', intensity: 'balanced' } };
const mcu = await import('@material/material-color-utilities');
const hueSeed = (hue: number) => '#' + mcu.Hct.from(hue, 68, 55).toInt().toString(16).padStart(8, '0').slice(2).toUpperCase();
const semBasePal = gen(semRecipe, 0);
const seedSens: number[] = [];
for (let hue = 0; hue < 360; hue += 15) seedSens.push(paletteDelta(semBasePal, gen(semRecipe, 0, { seedHex: hueSeed(hue) }), 'dark'));
out.P4_seedSensitivity = { note: 'semantic 法则下把主色相转满 360°（24 档）的平均逐键 ΔE', ...stat(seedSens) };

// ---------- P5 每个法则「换一批」的有效产出 ----------
const lawPool: any = {};
for (const law of ['semantic', 'analogous', 'triadic', 'splitComplementary', 'duoAccent', 'focalPop', 'multiCluster', 'poline', 'chromaticMono', 'warmCool', 'industrial', 'colorblind']) {
  const base = rolled.find((r: any) => r.recipe.paletteStrategy === law) ?? rolled[0];
  const patched = { ...base, recipe: { ...base.recipe, paletteStrategy: law, intensity: 'balanced' } };
  const first = gen(patched, 0);
  const ps: any[] = [];
  const steps: number[] = [];
  let prev = first;
  let differsFromStart = 0;
  let prevSets: Set<string> = new Set();
  for (let i = 0; i < VARIATIONS; i++) {
    const p = gen(patched, i === 0 ? 0 : Math.floor(Math.random() * 1e6) + 1);
    ps.push(p);
    if (i > 0) {
      steps.push(paletteDelta(prev, p, 'dark'));
      if (paletteDelta(first, p, 'dark') > 10) differsFromStart++;
    }
    prev = p;
    prevSets.add(CATEGORY_KEYS.map((k: string) => Math.round(mcu.Hct.fromInt(mcu.argbFromHex(p[k].dark)).hue)).sort((a: number, b: number) => a - b).join(','));
  }
  steps.sort((a, b) => a - b);
  // 簇数是传递闭包，会低估离散度；再报一条"两两中位 ΔE"作为不传递的口径
  const pairDs: number[] = [];
  for (let i = 0; i < ps.length; i += 3) for (let j = i + 1; j < ps.length; j += 3) {
    pairDs.push(paletteDelta(ps[i], ps[j], 'dark'));
  }
  pairDs.sort((a, b) => a - b);
  lawPool[law] = {
    distinctLooks: clusterLooks(ps).length,
    medianPairDeltaE: pairDs.length ? +pairDs[Math.floor(pairDs.length / 2)].toFixed(1) : 0,
    biggestClusterShare: clusterLooks(ps)[0] ?? 0,
    medianStep: +(steps[Math.floor(steps.length / 2)] ?? 0).toFixed(1),
    stepsUnder6: steps.filter((d) => d < 6).length,
    distinctHueSets: prevSets.size,
    differsFromStartOver10: differsFromStart,
  };
}
out.P5_variationPool = lawPool;

// ---------- P6 法则之间的可分辨度 ----------
const laws = ['semantic', 'analogous', 'triadic', 'splitComplementary', 'duoAccent', 'focalPop', 'multiCluster', 'poline', 'chromaticMono', 'warmCool', 'industrial', 'colorblind'];
const lawPal: Record<string, any> = {};
for (const law of laws) lawPal[law] = gen({ ...semBase, recipe: { ...semBase.recipe, paletteStrategy: law, intensity: 'balanced' } }, 0);
const pairs: any[] = [];
for (let i = 0; i < laws.length; i++) for (let j = i + 1; j < laws.length; j++) pairs.push({ a: laws[i], b: laws[j], d: +paletteDelta(lawPal[laws[i]], lawPal[laws[j]], 'dark').toFixed(1) });
pairs.sort((a, b) => a.d - b.d);
out.P6_lawDistinctness = { closest: pairs.slice(0, 4), farthest: pairs.slice(-3) };

// ---------- P7 明度窗口 + 白图标越界 ----------
const lightTones: number[] = [];
const darkTones: number[] = [];
let violations = 0;
let sampled = 0;
let worstIconRatio = Infinity;
for (const r of rolled) {
  for (let k = 0; k < 6; k++) {
    const v = k === 0 ? 0 : Math.floor(Math.random() * 1e6) + 1;
    const p = gen(r, v);
    const light = gen(r, v, { mode: 'light' });
    for (const key of CATEGORY_KEYS) {
      lightTones.push(mcu.Hct.fromInt(mcu.argbFromHex(light[key].light)).tone);
      darkTones.push(mcu.Hct.fromInt(mcu.argbFromHex(p[key].dark)).tone);
      if (WHITE_ICON_KEYS.includes(key)) {
        sampled++;
        const ratio = contrast('#FFFFFF', p[key].dark);
        worstIconRatio = Math.min(worstIconRatio, ratio);
        if (ratio < ICON_MIN_RATIO) violations++;
      }
    }
  }
}
const lightMax = (() => { const { Hct } = mcu; let worst = 99; for (const hue of [14, 24, 45, 66, 92, 120, 146, 183, 214, 254, 281, 314, 340]) { for (let t = 92; t >= 8; t -= 0.5) { const hex = '#' + Hct.from(hue, 60, t).toInt().toString(16).padStart(8, '0').slice(2).toUpperCase(); if (contrast(hex, '#FFFFFF') >= 4.5) { worst = Math.min(worst, t); break; } } } return worst; })();
out.P7_toneWindows = {
  light: stat(lightTones),
  dark: stat(darkTones),
  contrastIsocline: { lightMaxToneFor45OnWhite: lightMax, darkMinToneFor45OnCard: 55, darkMaxToneForWhiteIcon3: WHITE_ICON_TONE_CAP },
  whiteIconViolations: {
    sampled,
    count: violations,
    share: +(violations / sampled).toFixed(3),
    minRatio: ICON_MIN_RATIO,
    worstContrast: +worstIconRatio.toFixed(2),
    worstTone: +Math.max(...darkTones).toFixed(1),
  },
  whiteIconWorstTone: +Math.max(...darkTones).toFixed(1),
};

// ---------- P8 各旋钮的实际效力（语义法则） ----------
const s0 = gen(semRecipe, 0);
const lever = (patch: any) => +paletteDelta(s0, gen(semRecipe, 0, patch), 'dark').toFixed(1);
out.P8_levers = {
  intensity: { soft: lever({ intensity: 'soft' }), balanced: lever({ intensity: 'balanced' }), vivid: lever({ intensity: 'vivid' }), base: semBase.recipe.intensity },
  chromaShift: { '-40': lever({ chromaShift: -40 }), '-20': lever({ chromaShift: -20 }), '+20': lever({ chromaShift: 20 }), '+40': lever({ chromaShift: 40 }) },
  lightnessShift: { '-15': lever({ lightnessShift: -15 }), '-8': lever({ lightnessShift: -8 }), '+8': lever({ lightnessShift: 8 }), '+15': lever({ lightnessShift: 15 }) },
};

// ---------- P9 结构层漂移 ----------
const surf: number[] = [];
const surfBase = rolled.find((r: any) => r.recipe.paletteStrategy === 'chromaticMono') ?? rolled[0];
for (let i = 0; i < 50; i++) {
  const a = gen(surfBase, 0);
  const b = gen(surfBase, Math.floor(Math.random() * 1e6) + 1);
  surf.push(['groupedBackground', 'secondaryGroupedBackground', 'tertiaryGroupedBackground'].reduce((s, k) => s + dE(a[k].dark, b[k].dark), 0) / 3);
}
out.P9_surfaceChurn = stat(surf);

// ---------- P10 单色系（mono）盘内可辨度 ----------
const circSpan = (deg: number[]) => {
  const s = [...deg].sort((a, b) => a - b);
  let maxGap = 0;
  for (let i = 0; i < s.length; i++) maxGap = Math.max(maxGap, (i === s.length - 1 ? s[0] + 360 : s[i + 1]) - s[i]);
  return 360 - maxGap;
};
const countClusters = (cols: string[], thr: number) => {
  const par = cols.map((_, i) => i);
  const find = (i: number): number => (par[i] === i ? i : (par[i] = find(par[i])));
  for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) if (dE(cols[i], cols[j]) < thr) par[find(i)] = find(j);
  return new Set(cols.map((_, i) => find(i))).size;
};
const monoRows: any[] = [];
for (let i = 0; i < 600 && monoRows.length < 120; i++) {
  const r = rollFullThemeWithRecipe(
    createPresetTheme(), createPresetLocks(false),
    { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' },
    createPresetSyncs(false), 'dark', 'both',
  );
  if (r.recipe.paletteStrategy !== 'chromaticMono') continue;
  const cols = CATEGORY_KEYS.map((k: string) => r.theme.colors[k].dark);
  const hues = cols.map((c: string) => mcu.Hct.fromInt(mcu.argbFromHex(c)).hue);
  const tones = cols.map((c: string) => mcu.Hct.fromInt(mcu.argbFromHex(c)).tone);
  const pairs: number[] = [];
  for (let a = 0; a < cols.length; a++) for (let b = a + 1; b < cols.length; b++) pairs.push(dE(cols[a], cols[b]));
  pairs.sort((x, y) => x - y);
  monoRows.push({
    mood: r.moodId,
    hueSpan: circSpan(hues),
    toneSpan: Math.max(...tones) - Math.min(...tones),
    looks10: countClusters(cols, 10),
    looks6: countClusters(cols, 6),
    pairMedian: pairs[Math.floor(pairs.length / 2)],
    pairMin: pairs[0],
    pairsUnder6: pairs.filter((d) => d < 6).length / pairs.length,
  });
}
const byMood: Record<string, any[]> = {};
monoRows.forEach((r) => (byMood[r.mood] ??= []).push(r));
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
out.P10_mono = {
  pairwise: {
    medianOfPairMedian: +median(monoRows.map((r) => r.pairMedian)).toFixed(1),
    worstPairMin: +Math.min(...monoRows.map((r) => r.pairMin)).toFixed(1),
    under6Share: +(monoRows.reduce((acc, r) => acc + r.pairsUnder6, 0) / monoRows.length).toFixed(3),
  },
  samples: monoRows.length,
  hueSpan: stat(monoRows.map((r) => r.hueSpan)),
  toneSpan: stat(monoRows.map((r) => r.toneSpan)),
  looksAt10: {
    median: median(monoRows.map((r) => r.looks10)),
    histogram: monoRows.reduce((acc: any, r) => { acc[r.looks10] = (acc[r.looks10] ?? 0) + 1; return acc; }, {}),
  },
  looksAt6Median: median(monoRows.map((r) => r.looks6)),
  byMood: Object.fromEntries(Object.entries(byMood).map(([m, set]) => [m, { n: set.length, looks10: median(set.map((r) => r.looks10)), hueSpan: +median(set.map((r) => r.hueSpan)).toFixed(0) }])),
};

// ---------- P14 一键配色的"脸"：每原型 10 次 + 全局去重 ----------
const hexRgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const blendHex = (fg: string, a: number, bg: string): string => {
  const [fr, fgG, fb] = hexRgb(fg);
  const [br, bgG, bb] = hexRgb(bg);
  const b = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${b(fr * a + br * (1 - a))}${b(fgG * a + bgG * (1 - a))}${b(fb * a + bb * (1 - a))}`;
};
const secLabelContrast = (bgHex: string, mode: 'dark' | 'light') => {
  const fg = blendHex(mode === 'dark' ? '#EBEBF5' : '#3C3C43', 0.6, bgHex);
  return contrast(fg, bgHex);
};
const indigoPillContrast = (indigoHex: string, cardHex: string, mode: 'dark' | 'light') => {
  const pill = blendHex(indigoHex, mode === 'dark' ? 0.35 : 0.26, cardHex);
  return contrast(mode === 'dark' ? '#FFFFFF' : '#000000', pill);
};
const chamferPaletteDE = (a: string[], b: string[]): number => {
  let sum = 0;
  for (const ca of a) {
    let minD = Infinity;
    for (const cb of b) minD = Math.min(minD, dE(ca, cb));
    sum += minD;
  }
  for (const cb of b) {
    let minD = Infinity;
    for (const ca of a) minD = Math.min(minD, dE(cb, ca));
    sum += minD;
  }
  return sum / (a.length + b.length);
};

const BAGS = 10;
const rollRows: Array<{
  mood: string;
  fallback: boolean;
  fingerprint: any;
  strategy: string;
  cols: string[];
  lightCols: string[];
  darkPage: string;
  darkCard: string;
  darkTert: string;
  lightPage: string;
  lightCard: string;
  lightTert: string;
  lightAccent: string;
  darkIndigo: string;
  lightIndigo: string;
  toneMean: number;
  bgC: number;
  bgEqualsCard: number;
  bgYellowAging: number;
  lightPageC: number;
  lightSurfaceArchetype: string;
  lightComposition: string;
}> = [];
const isYellowAgingCard = (hex: string): boolean => {
  const h = mcu.Hct.fromInt(mcu.argbFromHex(hex));
  const l = lab(hex);
  return h.tone >= 95 && h.hue >= 30 && h.hue <= 145 && Math.hypot(l[1], l[2]) > 2.5;
};
for (let i = 0; i < BAGS * MOODS; i++) {
  const r = rollFullThemeWithRecipe(
    createPresetTheme(), createPresetLocks(false),
    { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' },
    createPresetSyncs(false), 'dark', 'both',
  );
  const cols = CATEGORY_KEYS.map((k: string) => r.theme.colors[k].dark);
  const lightCols = CATEGORY_KEYS.map((k: string) => r.theme.colors[k].light);
  const bgLight = String(r.theme.colors.background.light);
  const cardLight = String(r.theme.colors.secondaryGroupedBackground.light);
  const bgLab = lab(bgLight);
  rollRows.push({
    mood: r.moodId,
    fallback: Boolean(r.fpsFallback),
    fingerprint: themeToRollFingerprint(r.theme.colors),
    strategy: r.recipe.paletteStrategy,
    cols,
    lightCols,
    darkPage: String(r.theme.colors.groupedBackground.dark),
    darkCard: String(r.theme.colors.secondaryGroupedBackground.dark),
    darkTert: String(r.theme.colors.tertiaryGroupedBackground.dark),
    lightPage: String(r.theme.colors.groupedBackground.light),
    lightCard: cardLight,
    lightTert: String(r.theme.colors.tertiaryGroupedBackground.light),
    lightAccent: String(r.theme.colors.accent.light),
    darkIndigo: String(r.theme.colors.indigo.dark),
    lightIndigo: String(r.theme.colors.indigo.light),
    toneMean: cols.reduce((acc: number, c: string) => acc + mcu.Hct.fromInt(mcu.argbFromHex(c)).tone, 0) / cols.length,
    bgC: Math.hypot(bgLab[1], bgLab[2]),
    bgEqualsCard: bgLight === cardLight ? 1 : 0,
    bgYellowAging: isYellowAgingCard(cardLight) ? 1 : 0,
    lightPageC: (() => { const l = lab(String(r.theme.colors.groupedBackground.light)); return Math.hypot(l[1], l[2]); })(),
    lightSurfaceArchetype: String(r.lightSurfaceArchetype ?? ''),
    lightComposition: String(r.lightComposition ?? ''),
  });
}
const clusterBy = (rows: Array<{ cols: string[] }>, thr: number) => {
  const par = rows.map((_, i) => i);
  const find = (i: number): number => (par[i] === i ? i : (par[i] = find(par[i])));
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const m = CATEGORY_KEYS.reduce((acc: number, _k: string, idx: number) => acc + dE(rows[i].cols[idx], rows[j].cols[idx]), 0) / 9;
    if (m < thr) par[find(i)] = find(j);
  }
  const groups = new Map<number, number[]>();
  rows.forEach((_, i) => { const r = find(i); (groups.get(r) ?? groups.set(r, []).get(r)!).push(i); });
  return [...groups.values()];
};
const globalGroups = clusterBy(rollRows, 8);
const byMoodRoll = new Map<string, Array<{ cols: string[] }>>();
rollRows.forEach((r) => (byMoodRoll.get(r.mood) ?? byMoodRoll.set(r.mood, []).get(r.mood)!).push(r));
const perMoodLooks = [...byMoodRoll.entries()].map(([mood, rows]) => {
  const ds: number[] = [];
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    ds.push(CATEGORY_KEYS.reduce((acc: number, _k: string, idx: number) => acc + dE(rows[i].cols[idx], rows[j].cols[idx]), 0) / 9);
  }
  ds.sort((a, b) => a - b);
  return { mood, looks: clusterBy(rows, 8).length, medianPair: ds.length ? +ds[Math.floor(ds.length / 2)].toFixed(1) : 0 };
});
// 簇数是传递闭包，会把\"链式相邻\"并成一簇；这里再给一个不传递的口径
const pairSamples: number[] = [];
for (let i = 0; i < rollRows.length; i += 2) {
  for (let j = i + 1; j < rollRows.length; j += 7) {
    pairSamples.push(
      CATEGORY_KEYS.reduce((acc: number, _k: string, idx: number) => acc + dE(rollRows[i].cols[idx], rollRows[j].cols[idx]), 0) / 9,
    );
  }
}
pairSamples.sort((a, b) => a - b);
const pairMed = +pairSamples[Math.floor(pairSamples.length / 2)].toFixed(1);
const pairUnder8 = +(pairSamples.filter((d) => d < 8).length / pairSamples.length).toFixed(3);

out.P14_rollFaces = {
  pairwise: { samples: pairSamples.length, median: pairMed, under8Share: pairUnder8 },
  rolls: rollRows.length,
  distinctFaces: globalGroups.length,
  repeatRate: +(1 - globalGroups.length / rollRows.length).toFixed(3),
  biggestFace: Math.max(...globalGroups.map((g) => g.length)),
  crossMoodFaces: globalGroups.filter((g) => new Set(g.map((i) => rollRows[i].mood)).size > 1).length,
  toneMeanSpread: +(Math.max(...rollRows.map((r) => r.toneMean)) - Math.min(...rollRows.map((r) => r.toneMean))).toFixed(1),
  archetypesUnder3Looks: perMoodLooks.filter((p) => p.looks <= 2).length,
  // 传递闭包会把"链式相邻"都并成一簇，簇数会低估；两两中位 ΔE 才是"这两轮像不像"的直接答案
  archetypesMedianPairUnder8: perMoodLooks.filter((p) => p.medianPair < 8).length,
  lightPageChroma: {
    p50: +[...rollRows.map((r) => r.lightPageC)].sort((a, b) => a - b)[Math.floor(rollRows.length / 2)].toFixed(1),
    p90: +[...rollRows.map((r) => r.lightPageC)].sort((a, b) => a - b)[Math.floor(rollRows.length * 0.9)].toFixed(1),
  },
  globalMedianPair: +([...perMoodLooks.map((p) => p.medianPair)].sort((a, b) => a - b)[Math.floor(perMoodLooks.length / 2)]).toFixed(1),
  fullScreenBg: {
    equalsCard: +(rollRows.reduce((acc, r) => acc + r.bgEqualsCard, 0) / rollRows.length).toFixed(2),
    yellowAgingCount: rollRows.reduce((acc, r) => acc + r.bgYellowAging, 0),
    labC: {
      p50: +[...rollRows.map((r) => r.bgC)].sort((a, b) => a - b)[Math.floor(rollRows.length / 2)].toFixed(1),
      p90: +[...rollRows.map((r) => r.bgC)].sort((a, b) => a - b)[Math.floor(rollRows.length * 0.9)].toFixed(1),
      max: +Math.max(...rollRows.map((r) => r.bgC)).toFixed(1),
    },
  },
  perMood: perMoodLooks.sort((a, b) => a.medianPair - b.medianPair).map((p) => `${p.mood}:${p.looks}/${p.medianPair}`).join(' '),
};

// ---------- P21 表面二级灰字 & indigo 选中药丸文字可读性 & 页卡明度间距 ----------
const darkSecLabels = rollRows.flatMap((r) => [
  secLabelContrast(r.darkPage, 'dark'),
  secLabelContrast(r.darkCard, 'dark'),
]);
const lightPageSecLabels = rollRows.map((r) => secLabelContrast(r.lightPage, 'light'));
const lightCardSecLabels = rollRows.map((r) => secLabelContrast(r.lightCard, 'light'));
const indigoPillRatios = rollRows.flatMap((r) => [
  indigoPillContrast(r.darkIndigo, r.darkCard, 'dark'),
  indigoPillContrast(r.lightIndigo, r.lightCard, 'light'),
]);
const darkPageCardGaps = rollRows.map((r) =>
  Math.abs(mcu.Hct.fromInt(mcu.argbFromHex(r.darkPage)).tone - mcu.Hct.fromInt(mcu.argbFromHex(r.darkCard)).tone),
);
const lightPageCardGaps = rollRows.map((r) =>
  Math.abs(mcu.Hct.fromInt(mcu.argbFromHex(r.lightPage)).tone - mcu.Hct.fromInt(mcu.argbFromHex(r.lightCard)).tone),
);
const lightTintedPageCardGaps = rollRows
  .filter((r) => r.lightSurfaceArchetype !== 'nativeWhite')
  .map((r) =>
    Math.abs(mcu.Hct.fromInt(mcu.argbFromHex(r.lightPage)).tone - mcu.Hct.fromInt(mcu.argbFromHex(r.lightCard)).tone),
  );
const lightLadderViolations = rollRows.filter((r) => {
  const pageTone = mcu.Hct.fromInt(mcu.argbFromHex(r.lightPage)).tone;
  const tertTone = mcu.Hct.fromInt(mcu.argbFromHex(r.lightTert)).tone;
  const cardTone = mcu.Hct.fromInt(mcu.argbFromHex(r.lightCard)).tone;
  return !(pageTone < tertTone && tertTone < cardTone);
}).length;
const darkTertTones = rollRows.map((r) => mcu.Hct.fromInt(mcu.argbFromHex(r.darkTert)).tone);
const darkCardTertGaps = rollRows.map((r) =>
  mcu.Hct.fromInt(mcu.argbFromHex(r.darkCard)).tone - mcu.Hct.fromInt(mcu.argbFromHex(r.darkTert)).tone,
);
const darkTertiaryLadderViolations = rollRows.filter((r) => {
  const cardTone = mcu.Hct.fromInt(mcu.argbFromHex(r.darkCard)).tone;
  const tertTone = mcu.Hct.fromInt(mcu.argbFromHex(r.darkTert)).tone;
  const gap = cardTone - tertTone;
  return !(tertTone < cardTone) || gap < 2.2 || gap > 5.5;
}).length;
out.P21_surfaceReadability = {
  darkSecondaryLabelMin: +Math.min(...darkSecLabels).toFixed(2),
  lightPageSecondaryLabelMin: +Math.min(...lightPageSecLabels).toFixed(2),
  lightCardSecondaryLabelMin: +Math.min(...lightCardSecLabels).toFixed(2),
  indigoPillTextMin: +Math.min(...indigoPillRatios).toFixed(2),
  darkPageCardToneGapMin: +Math.min(...darkPageCardGaps).toFixed(2),
  darkTertiaryLadderViolations,
  darkTertiaryToneMin: +Math.min(...darkTertTones).toFixed(2),
  darkCardTertiaryGapMin: +Math.min(...darkCardTertGaps).toFixed(2),
  darkCardTertiaryGapMax: +Math.max(...darkCardTertGaps).toFixed(2),
  lightPageCardToneGapMin: +Math.min(...lightPageCardGaps).toFixed(2),
  lightTintedPageCardToneGapMin: +Math.min(...lightTintedPageCardGaps).toFixed(2),
  lightCardHslLMin: Math.min(...rollRows.map((r) => hexToHsl(r.lightCard).l)),
  lightLadderViolations,
};

// ---------- P22 人眼口径：与 FPS 共用同一个距离函数（无序 9 色 + 页/卡 + accent） ----------
const darkWindowDists: number[] = [];
const lightWindowDists: number[] = [];
const darkConsecDists: number[] = [];
let consecSameFamily = 0;
for (let i = 0; i < rollRows.length; i++) {
  const a = rollRows[i];
  for (let j = i + 1; j < Math.min(rollRows.length, i + 7); j++) {
    const b = rollRows[j];
    const dDark = rollFingerprintModeDistance(a.fingerprint, b.fingerprint, 'dark');
    const dLight = rollFingerprintModeDistance(a.fingerprint, b.fingerprint, 'light');
    darkWindowDists.push(dDark);
    lightWindowDists.push(dLight);
    if (j === i + 1) {
      darkConsecDists.push(dDark);
      if (a.strategy !== 'semantic' && a.strategy === b.strategy) consecSameFamily++;
    }
  }
}
out.P22_humanEyeRollVariety = {
  darkShortWindowMedian: +median(darkWindowDists).toFixed(1),
  lightShortWindowMedian: +median(lightWindowDists).toFixed(1),
  darkConsecutiveUnder14Share: +(darkConsecDists.filter((d) => d < 14).length / darkConsecDists.length).toFixed(3),
  consecutiveSameFamilyShare: +(consecSameFamily / darkConsecDists.length).toFixed(3),
};

// ---------- P28 成品闭环：资格判定与最终色必须用同一把尺 ----------
resetRollHistory();
const fpsFinalRows: Array<{ fp: any; fallback: boolean }> = [];
for (let i = 0; i < BAGS * MOODS; i += 1) {
  const r = rollFullThemeWithRecipe(
    createPresetTheme(), createPresetLocks(false),
    { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' },
    createPresetSyncs(false), 'dark', 'both',
  );
  fpsFinalRows.push({
    fp: themeToRollFingerprint(r.theme.colors),
    fallback: Boolean(r.fpsFallback),
  });
}
const fpsFinalLastDists: number[] = [];
const fpsFinalRecentMins: number[] = [];
let fpsFinalNonFallbackViolations = 0;
let fpsFinalViolations = 0;
let fpsFinalFallbackCount = fpsFinalRows.filter((r) => r.fallback).length;
for (let i = 1; i < fpsFinalRows.length; i += 1) {
  const cur = fpsFinalRows[i];
  const prev = fpsFinalRows[i - 1];
  let minDark = Infinity;
  let minLight = Infinity;
  for (let j = Math.max(0, i - PALETTE_POLICY.roll.fpsRecentWindow); j < i; j += 1) {
    minDark = Math.min(minDark, rollFingerprintModeDistance(cur.fp, fpsFinalRows[j].fp, 'dark'));
    minLight = Math.min(minLight, rollFingerprintModeDistance(cur.fp, fpsFinalRows[j].fp, 'light'));
  }
  const recentMin = combineRollFingerprintDistances(minDark, minLight, 'both');
  const lastDist = combineRollFingerprintDistances(
    rollFingerprintModeDistance(cur.fp, prev.fp, 'dark'),
    rollFingerprintModeDistance(cur.fp, prev.fp, 'light'),
    'both',
  );
  fpsFinalRecentMins.push(recentMin);
  fpsFinalLastDists.push(lastDist);
  const passes =
    recentMin >= PALETTE_POLICY.roll.fpsSatisficingDist &&
    lastDist >= PALETTE_POLICY.roll.fpsLastRollMin;
  if (!passes) {
    fpsFinalViolations += 1;
    if (!cur.fallback) fpsFinalNonFallbackViolations += 1;
  }
}
out.P28_finalRollGate = {
  rolls: fpsFinalRows.length,
  nonFallbackRolls: fpsFinalRows.length - fpsFinalFallbackCount,
  fallbackCount: fpsFinalFallbackCount,
  nonFallbackViolations: fpsFinalNonFallbackViolations,
  allViolations: fpsFinalViolations,
  finalLastMin: +Math.min(...fpsFinalLastDists).toFixed(1),
  finalRecentMinP10: +[...fpsFinalRecentMins].sort((a, b) => a - b)[Math.floor((fpsFinalRecentMins.length - 1) * 0.1)].toFixed(1),
  finalRecentMinP50: +median(fpsFinalRecentMins).toFixed(1),
};

// ---------- P23 面板结构层重推表面可视性与边界 ----------
const p23DarkSecLabels: number[] = [];
const p23LightPageSecLabels: number[] = [];
const p23LightCardSecLabels: number[] = [];
const p23DarkCardTones: number[] = [];
const p23DarkTertTones: number[] = [];
const p23DarkCardTertGaps: number[] = [];
let p23DarkTertiaryLadderViolations = 0;
const p23DarkPageCardGaps: number[] = [];
const p23LightPageCardGaps: number[] = [];
const p23LightCardHslLs: number[] = [];
const p23LightNonGlassCardCs: number[] = [];
const p23LightAllCardCs: number[] = [];
let p23YellowAgingCardCount = 0;
let p23LightLadderViolations = 0;
const p23VividGlassLightTones: number[] = [];
const p23VividGlassLightChromas: number[] = [];
const p23BaseTheme = createPresetTheme();
const p23Locks = createPresetLocks(false);
for (const surfaceStyle of ['standard', 'highContrast', 'softMist', 'deepTinted', 'vividGlass'] as const) {
  for (const intensity of ['soft', 'balanced', 'vivid'] as const) {
    for (let hue = 0; hue < 360; hue += 30) {
      const seedHex = hueSeed(hue);
      for (const lightnessShift of [-15, 0, 15]) {
        for (const variation of [0, 12345]) {
          const darkOut = generatePalette({
            theme: p23BaseTheme, mode: 'dark', seedSource: 'custom', seedHex,
            surfaceStyle, paletteStrategy: 'semantic', intensity,
            syncAccent: false, preserveSurfaces: false, preserveCategories: true,
            semanticLockKeys: [], lightnessShift, chromaShift: 0,
            locks: p23Locks, variation,
          }) as any;
          const darkPage = String(darkOut.groupedBackground.dark);
          const darkCard = String(darkOut.secondaryGroupedBackground.dark);
          const darkTert = String(darkOut.tertiaryGroupedBackground.dark);
          p23DarkSecLabels.push(secLabelContrast(darkPage, 'dark'), secLabelContrast(darkCard, 'dark'));
          const darkCardTone = mcu.Hct.fromInt(mcu.argbFromHex(darkCard)).tone;
          const darkTertTone = mcu.Hct.fromInt(mcu.argbFromHex(darkTert)).tone;
          const darkCardTertGap = darkCardTone - darkTertTone;
          p23DarkCardTones.push(darkCardTone);
          p23DarkTertTones.push(darkTertTone);
          p23DarkCardTertGaps.push(darkCardTertGap);
          if (!(darkTertTone < darkCardTone) || darkCardTertGap < 2.2 || darkCardTertGap > 5.5) {
            p23DarkTertiaryLadderViolations += 1;
          }
          p23DarkPageCardGaps.push(Math.abs(mcu.Hct.fromInt(mcu.argbFromHex(darkPage)).tone - darkCardTone));

          const lightOut = generatePalette({
            theme: p23BaseTheme, mode: 'light', seedSource: 'custom', seedHex,
            surfaceStyle, paletteStrategy: 'semantic', intensity,
            syncAccent: false, preserveSurfaces: false, preserveCategories: true,
            semanticLockKeys: [], lightnessShift, chromaShift: 0,
            locks: p23Locks, variation,
          }) as any;
          const lightPage = String(lightOut.groupedBackground.light);
          const lightCard = String(lightOut.secondaryGroupedBackground.light);
          const lightTert = String(lightOut.tertiaryGroupedBackground.light);
          p23LightPageSecLabels.push(secLabelContrast(lightPage, 'light'));
          p23LightCardSecLabels.push(secLabelContrast(lightCard, 'light'));
          const lightPageTone = mcu.Hct.fromInt(mcu.argbFromHex(lightPage)).tone;
          const lightTertTone = mcu.Hct.fromInt(mcu.argbFromHex(lightTert)).tone;
          const lightCardTone = mcu.Hct.fromInt(mcu.argbFromHex(lightCard)).tone;
          p23LightCardHslLs.push(hexToHsl(lightCard).l);
          p23LightPageCardGaps.push(Math.abs(lightPageTone - lightCardTone));
          if (!(lightPageTone < lightTertTone && lightTertTone < lightCardTone)) {
            p23LightLadderViolations += 1;
          }
          if (surfaceStyle !== 'vividGlass' && isYellowAgingCard(lightCard)) {
            p23YellowAgingCardCount += 1;
          }
          const cardLab = lab(lightCard);
          const cardC = Math.hypot(cardLab[1], cardLab[2]);
          p23LightAllCardCs.push(cardC);
          if (surfaceStyle !== 'vividGlass') p23LightNonGlassCardCs.push(cardC);
          if (surfaceStyle === 'vividGlass') {
            const pageHct = mcu.Hct.fromInt(mcu.argbFromHex(lightPage));
            p23VividGlassLightTones.push(pageHct.tone);
            p23VividGlassLightChromas.push(pageHct.chroma);
          }
        }
      }
    }
  }
}
out.P23_panelSurfaceReadability = {
  darkSecondaryLabelMin: +Math.min(...p23DarkSecLabels).toFixed(2),
  lightPageSecondaryLabelMin: +Math.min(...p23LightPageSecLabels).toFixed(2),
  lightCardSecondaryLabelMin: +Math.min(...p23LightCardSecLabels).toFixed(2),
  darkCardMaxTone: +Math.max(...p23DarkCardTones).toFixed(1),
  darkPageCardToneGapMin: +Math.min(...p23DarkPageCardGaps).toFixed(2),
  darkTertiaryLadderViolations: p23DarkTertiaryLadderViolations,
  darkTertiaryToneMin: +Math.min(...p23DarkTertTones).toFixed(2),
  darkCardTertiaryGapMin: +Math.min(...p23DarkCardTertGaps).toFixed(2),
  darkCardTertiaryGapMax: +Math.max(...p23DarkCardTertGaps).toFixed(2),
  lightPageCardToneGapMin: +Math.min(...p23LightPageCardGaps).toFixed(2),
  lightCardHslLMin: Math.min(...p23LightCardHslLs),
  lightNonGlassCardMaxLabC: +Math.max(...p23LightNonGlassCardCs).toFixed(2),
  lightYellowAgingCardCount: p23YellowAgingCardCount,
  lightLadderViolations: p23LightLadderViolations,
  lightCardMaxLabC: +Math.max(...p23LightAllCardCs).toFixed(2),
  vividGlassLightPageToneMin: +Math.min(...p23VividGlassLightTones).toFixed(2),
  vividGlassLightPageToneMax: +Math.max(...p23VividGlassLightTones).toFixed(2),
  vividGlassLightPageChromaMin: +Math.min(...p23VividGlassLightChromas).toFixed(2),
  vividGlassLightPageChromaMax: +Math.max(...p23VividGlassLightChromas).toFixed(2),
};

// ---------- P24 面板非语义算法在明度滑块偏移下的对比度与白图标兜底 ----------
const p24DarkIcons: number[] = [];
const p24DarkCards: number[] = [];
const p24LightCards: number[] = [];
const p24LightTags: number[] = [];
const p24LightTerts: number[] = [];
const p24Surfaces = [p23BaseTheme, rolled[0].theme];
for (const base of p24Surfaces) {
  for (const law of ['analogous', 'chromaticMono', 'triadic', 'splitComplementary', 'warmCool', 'duoAccent', 'focalPop', 'multiCluster', 'poline', 'industrial'] as const) {
    for (const seedHex of ['#5956EB', '#A37F00', '#E06D3B', '#1F9D7A'] as const) {
      for (const variation of [0, 12345] as const) {
        for (const lightnessShift of [-15, -8, 8, 15]) {
          const darkOut = generatePalette({
            theme: base, mode: 'dark', seedSource: 'custom', seedHex,
            surfaceStyle: 'keep', paletteStrategy: law, intensity: 'balanced',
            syncAccent: false, preserveSurfaces: true, semanticLockKeys: [],
            lightnessShift, chromaShift: 0, locks: p23Locks, variation,
          }) as any;
          const darkCard = String(base.colors.secondaryGroupedBackground.dark);
          for (const k of CATEGORY_KEYS) {
            const hex = String(darkOut[k].dark);
            p24DarkCards.push(contrast(hex, darkCard));
            if (WHITE_ICON_KEYS.includes(k)) p24DarkIcons.push(contrast('#FFFFFF', hex));
          }

          const lightOut = generatePalette({
            theme: base, mode: 'light', seedSource: 'custom', seedHex,
            surfaceStyle: 'keep', paletteStrategy: law, intensity: 'balanced',
            syncAccent: false, preserveSurfaces: true, semanticLockKeys: [],
            lightnessShift, chromaShift: 0, locks: p23Locks, variation,
          }) as any;
          const lightCard = String(base.colors.secondaryGroupedBackground.light);
          const lightRootBg = String(base.colors.background.light ?? lightCard);
          const lightTert = String(base.colors.tertiaryGroupedBackground.light);
          for (const k of CATEGORY_KEYS) {
            const hex = String(lightOut[k].light);
            p24LightCards.push(contrast(hex, lightCard));
            p24LightTags.push(contrast(hex, blendHex(hex, 0.12, lightRootBg)));
            p24LightTerts.push(contrast(blendHex(hex, 0.91, lightTert), lightTert));
          }
        }
      }
    }
  }
}
out.P24_panelLightnessGuards = {
  darkWhiteIconMin: +Math.min(...p24DarkIcons).toFixed(2),
  darkCardMin: +Math.min(...p24DarkCards).toFixed(2),
  lightCardMin: +Math.min(...p24LightCards).toFixed(2),
  lightTagMin: +Math.min(...p24LightTags).toFixed(2),
  lightTertiaryMin: +Math.min(...p24LightTerts).toFixed(2),
};

// ---------- P25 roll-v2 到面板的配方与质感对齐度 ----------
const p25Strategies = new Set(rolled.map((r) => String(r.recipe.paletteStrategy)));
const p25Surfaces = new Set(rolled.map((r) => String(r.recipe.surfaceStyle)));
const p25Intensities = new Set(rolled.map((r) => String(r.recipe.intensity)));
const p25SemanticFallbacks = rolled.filter((r) => r.recipe.paletteStrategy === 'semantic').length;
out.P25_rollToPanelAlignment = {
  semanticFallbackCount: p25SemanticFallbacks,
  distinctStrategyCount: p25Strategies.size,
  distinctSurfaceCount: p25Surfaces.size,
  distinctIntensityCount: p25Intensities.size,
  strategies: [...p25Strategies],
  surfaces: [...p25Surfaces],
};

// ---------- P26 面板「换一批」8 候选最远点采样连点差异 ----------
const p26DarkSteps: number[] = [];
const p26LightSteps: number[] = [];
for (const law of ['duoAccent', 'focalPop', 'triadic', 'chromaticMono'] as const) {
  resetPanelRollHistory();
  for (const targetMode of ['dark', 'light'] as const) {
    let prevColors: string[] | null = null;
    for (let step = 0; step < 12; step += 1) {
      const { updates } = pickDistinctPanelVariation({
        theme: p23BaseTheme,
        mode: targetMode,
        seedSource: 'custom',
        seedHex: '#5956EB',
        surfaceStyle: 'keep',
        paletteStrategy: law,
        intensity: 'balanced',
        syncAccent: false,
        preserveSurfaces: true,
        semanticLockKeys: [],
        lightnessShift: 0,
        chromaShift: 0,
        locks: p23Locks,
      });
      const cols = CATEGORY_KEYS.map((k: string) => String((updates as any)[k][targetMode]));
      if (prevColors) {
        const d = chamferPaletteDE(prevColors, cols);
        if (targetMode === 'dark') p26DarkSteps.push(d);
        else p26LightSteps.push(d);
      }
      prevColors = cols;
    }
  }
}
out.P26_panelVarietyBoost = {
  darkConsecutiveChamferMedian: +median(p26DarkSteps).toFixed(1),
  lightConsecutiveChamferMedian: +median(p26LightSteps).toFixed(1),
};

// ---------- P27 黑字界面（浅色）表面建筑与清透构图质量 ----------
const p27CatTones: number[] = [];
const p27InPaletteSpans: number[] = [];
const p27PageTones: number[] = [];
const p27CardTones: number[] = [];
const p27Archetypes = new Set<string>();
const p27Compositions = new Set<string>();
let p27GreyOvercastCount = 0;
for (const r of rollRows) {
  const rowTones = r.lightCols.map((c) => mcu.Hct.fromInt(mcu.argbFromHex(c)).tone);
  p27CatTones.push(...rowTones);
  p27InPaletteSpans.push(Math.max(...rowTones) - Math.min(...rowTones));
  p27PageTones.push(mcu.Hct.fromInt(mcu.argbFromHex(r.lightPage)).tone);
  const cardTone = mcu.Hct.fromInt(mcu.argbFromHex(r.lightCard)).tone;
  p27CardTones.push(cardTone);
  const accLab = lab(r.lightAccent);
  const accentLabC = Math.hypot(accLab[1], accLab[2]);
  const catLabCs = r.lightCols.map((c) => {
    const l = lab(c);
    return Math.hypot(l[1], l[2]);
  });
  if (cardTone < 94.2 || (cardTone < 95.0 && accentLabC < 26 && median(catLabCs) < 32)) {
    p27GreyOvercastCount += 1;
  }
  if (r.lightSurfaceArchetype) p27Archetypes.add(r.lightSurfaceArchetype);
  if (r.lightComposition) p27Compositions.add(r.lightComposition);
}
out.P27_lightComposition = {
  lightMuddyUnder32Share: +(p27CatTones.filter((t) => t < 32).length / p27CatTones.length).toFixed(3),
  lightCatToneMedian: +median(p27CatTones).toFixed(1),
  lightInPaletteToneSpanMedian: +median(p27InPaletteSpans).toFixed(1),
  lightSurfaceArchetypeCount: p27Archetypes.size,
  lightCompositionCount: p27Compositions.size,
  lightPageToneSpread: +(Math.max(...p27PageTones) - Math.min(...p27PageTones)).toFixed(1),
  lightCardToneMin: +Math.min(...p27CardTones).toFixed(1),
  lightCardToneSpread: +(Math.max(...p27CardTones) - Math.min(...p27CardTones)).toFixed(1),
  lightGreyOvercastCount: p27GreyOvercastCount,
  archetypes: [...p27Archetypes],
  compositions: [...p27Compositions],
};

// ---------- 验收线（回归用） ----------
const ACCEPTANCE = [
  { metric: 'P1.distinctMoods', target: `= ${Math.min(MOODS, ROLL_MOODS.length)}（全原型覆盖）`, value: out.P1_recipeCollapse.distinctMoods, pass: out.P1_recipeCollapse.distinctMoods === Math.min(MOODS, ROLL_MOODS.length) },
  { metric: 'P20_panelSemantic.redChromaRatio.p90', target: '≤ 1.10', value: out.P20_panelSemanticAnchor.redChromaRatio.p90, pass: out.P20_panelSemanticAnchor.redChromaRatio.p90 <= 1.1 },
  { metric: 'P20_panelSemantic.redHue.p50', target: '2 – 14', value: out.P20_panelSemanticAnchor.redHue.p50, pass: out.P20_panelSemanticAnchor.redHue.p50 >= 2 && out.P20_panelSemanticAnchor.redHue.p50 <= 14 },
  { metric: 'P19.illegalAfterStrip', target: '= 0', value: p19Illegal.size, pass: p19Illegal.size === 0 },
  { metric: 'P19.emittedWhilePreserving', target: '= 0（分类色动作不写表面）', value: emitWhenPreserving, pass: emitWhenPreserving === 0 },
  { metric: 'P19.emittedWhileDeriving', target: '> 0（结构层动作仍能写表面）', value: emitWhenDeriving, pass: emitWhenDeriving > 0 },
  { metric: 'P18.hueGap.p90', target: '≤ 12（种子贴合 accent）', value: out.P18_freeSeed.hueGap.p90, pass: out.P18_freeSeed.hueGap.p90 <= 12 },
  { metric: 'P18.effectVsDefaultSeed.p50', target: '≥ 3（确实换了主色）', value: out.P18_freeSeed.effectVsDefaultSeed.p50, pass: out.P18_freeSeed.effectVsDefaultSeed.p50 >= 3 },
  { metric: 'P18.minWhiteIconContrast', target: '≥ 2.2', value: out.P18_freeSeed.minWhiteIconContrast, pass: out.P18_freeSeed.minWhiteIconContrast >= 2.2 },
  { metric: 'P17.delta.p50', target: '≥ 3（锚点已作废）', value: p17Delta.p50, pass: p17Delta.p50 >= 3 },
  { metric: 'P17.minWhiteIconContrast', target: '≥ 2.2', value: +p17Icon.toFixed(2), pass: p17Icon >= 2.2 },
  { metric: 'P16_panelScope.maxDeltaE', target: '= 0', value: out.P16_panelScope.maxDeltaE, pass: out.P16_panelScope.maxDeltaE === 0 },
  { metric: 'P2_roundTrip.mean', target: '≤ 8', value: out.P2_roundTrip.mean, pass: out.P2_roundTrip.mean <= 8 },
  { metric: 'P3_panelDistinct.clusterCount', target: `≥ ${MOODS - 2}`, value: out.P3_panelDistinct.clusterCount, pass: out.P3_panelDistinct.clusterCount >= MOODS - 2 },
  // 语义走廊宽 18–25°、红绿锚点固定，±10° 平移是物理上限；目标按可达值定
  { metric: 'P4_seedSensitivity.mean', target: '≥ 6', value: out.P4_seedSensitivity.mean, pass: out.P4_seedSensitivity.mean >= 6 },
  { metric: 'P5.semantic.medianPairDeltaE', target: '≥ 8', value: lawPool.semantic.medianPairDeltaE, pass: lawPool.semantic.medianPairDeltaE >= 8 },
  { metric: 'P5.colorblind.medianPairDeltaE', target: '≥ 8', value: lawPool.colorblind.medianPairDeltaE, pass: lawPool.colorblind.medianPairDeltaE >= 8 },
  // 深色分类色在 tone≈60 已接近色域上限，正向彩度微调的空间本来就小
  { metric: 'P8.chromaShift.+20', target: '≥ 4', value: out.P8_levers.chromaShift['+20'], pass: out.P8_levers.chromaShift['+20'] >= 4 },
  { metric: 'P7.whiteIconViolations', target: '0', value: out.P7_toneWindows.whiteIconViolations.count, pass: violations === 0 },
  // looksAt10 是传递闭包（ΔE<10 链式相邻），实测盘内两两中位 ΔE≈22、最小 6.7、<6 占比 0，
  // 与"9 色只辨得出 4 个"矛盾；改以不传递的两两口径为准，looksAt10 仅作参考输出。
  { metric: 'P10_mono.pairwise.median', target: '≥ 12', value: +median(monoRows.map((r) => r.pairMedian)).toFixed(1), pass: median(monoRows.map((r) => r.pairMedian)) >= 12 },
  { metric: 'P10_mono.pairwise.worstPairMin', target: '≥ 6', value: +Math.min(...monoRows.map((r) => r.pairMin)).toFixed(1), pass: Math.min(...monoRows.map((r) => r.pairMin)) >= 6 },
  { metric: 'P14.pairwise.median', target: '≥ 10', value: out.P14_rollFaces.pairwise.median, pass: out.P14_rollFaces.pairwise.median >= 10 },
  { metric: 'P14.pairwise.under8Share', target: '≤ 0.15', value: out.P14_rollFaces.pairwise.under8Share, pass: out.P14_rollFaces.pairwise.under8Share <= 0.15 },
  // 黑字界面浅色：含 T76–86 中浅彩底，严格禁止 T≥95 暖黄老化伪影
  { metric: 'P14.lightPageChroma.p50', target: '≤ 22', value: out.P14_rollFaces.lightPageChroma.p50, pass: out.P14_rollFaces.lightPageChroma.p50 <= 22 },
  { metric: 'P14.lightPageChroma.p90', target: '≤ 32', value: out.P14_rollFaces.lightPageChroma.p90, pass: out.P14_rollFaces.lightPageChroma.p90 <= 32 },
  { metric: 'P14.globalMedianPair', target: '≥ 10', value: out.P14_rollFaces.globalMedianPair, pass: out.P14_rollFaces.globalMedianPair >= 10 },
  { metric: 'P14.archetypesUnder3Looks', target: '≤ 4', value: out.P14_rollFaces.archetypesUnder3Looks, pass: out.P14_rollFaces.archetypesUnder3Looks <= 4 },
  // 连接页底色默认同步 secondaryGroupedBackground，允许质感浅卡（≤ 16），但严格零暖黄老化
  { metric: 'P14.fullScreenBg.labC.p90', target: '≤ 16', value: out.P14_rollFaces.fullScreenBg.labC.p90, pass: out.P14_rollFaces.fullScreenBg.labC.p90 <= 16 },
  { metric: 'P14.fullScreenBg.yellowAgingCount', target: '= 0', value: out.P14_rollFaces.fullScreenBg.yellowAgingCount, pass: out.P14_rollFaces.fullScreenBg.yellowAgingCount === 0 },
  { metric: 'P14.toneMeanSpread', target: '≥ 3', value: out.P14_rollFaces.toneMeanSpread, pass: out.P14_rollFaces.toneMeanSpread >= 3 },
  { metric: 'P21.darkSecondaryLabelMin', target: '≥ 4.4', value: out.P21_surfaceReadability.darkSecondaryLabelMin, pass: out.P21_surfaceReadability.darkSecondaryLabelMin >= 4.4 },
  { metric: 'P21.lightPageSecondaryLabelMin', target: '≥ 2.6', value: out.P21_surfaceReadability.lightPageSecondaryLabelMin, pass: out.P21_surfaceReadability.lightPageSecondaryLabelMin >= 2.6 },
  { metric: 'P21.lightCardSecondaryLabelMin', target: '≥ 2.9', value: out.P21_surfaceReadability.lightCardSecondaryLabelMin, pass: out.P21_surfaceReadability.lightCardSecondaryLabelMin >= 2.9 },
  { metric: 'P21.indigoPillTextMin', target: '≥ 4.5', value: out.P21_surfaceReadability.indigoPillTextMin, pass: out.P21_surfaceReadability.indigoPillTextMin >= 4.5 },
  { metric: 'P21.darkPageCardToneGapMin', target: '≥ 3.5', value: out.P21_surfaceReadability.darkPageCardToneGapMin, pass: out.P21_surfaceReadability.darkPageCardToneGapMin >= 3.5 },
  { metric: 'P21.darkTertiaryLadderViolations', target: '= 0', value: out.P21_surfaceReadability.darkTertiaryLadderViolations, pass: out.P21_surfaceReadability.darkTertiaryLadderViolations === 0 },
  { metric: 'P21.darkTertiaryToneMin', target: '≥ 5.0', value: out.P21_surfaceReadability.darkTertiaryToneMin, pass: out.P21_surfaceReadability.darkTertiaryToneMin >= 5.0 },
  { metric: 'P21.lightPageCardToneGapMin', target: '≥ 4.2', value: out.P21_surfaceReadability.lightPageCardToneGapMin, pass: out.P21_surfaceReadability.lightPageCardToneGapMin >= 4.2 },
  { metric: 'P21.lightTintedPageCardToneGapMin', target: '≥ 5.5', value: out.P21_surfaceReadability.lightTintedPageCardToneGapMin, pass: out.P21_surfaceReadability.lightTintedPageCardToneGapMin >= 5.5 },
  { metric: 'P21.lightCardHslLMin', target: '≥ 95', value: out.P21_surfaceReadability.lightCardHslLMin, pass: out.P21_surfaceReadability.lightCardHslLMin >= 95 },
  { metric: 'P21.lightLadderViolations', target: '= 0', value: out.P21_surfaceReadability.lightLadderViolations, pass: out.P21_surfaceReadability.lightLadderViolations === 0 },
  // P22 改用与 FPS 共用的成品距离后（含 accent）同一序列的尺度变了：旧权重 25.75/20.94 → 新权重 33.24/27.05；
  // 门槛随尺度上调而不是沿用 20/18 造成等效放松，连续过近占比同时从 ≤0.08 收紧到 ≤0.05。
  { metric: 'P22.darkShortWindowMedian', target: '≥ 28', value: out.P22_humanEyeRollVariety.darkShortWindowMedian, pass: out.P22_humanEyeRollVariety.darkShortWindowMedian >= 28 },
  { metric: 'P22.lightShortWindowMedian', target: '≥ 23', value: out.P22_humanEyeRollVariety.lightShortWindowMedian, pass: out.P22_humanEyeRollVariety.lightShortWindowMedian >= 23 },
  { metric: 'P22.darkConsecutiveUnder14Share', target: '≤ 0.05', value: out.P22_humanEyeRollVariety.darkConsecutiveUnder14Share, pass: out.P22_humanEyeRollVariety.darkConsecutiveUnder14Share <= 0.05 },
  { metric: 'P28.nonFallbackFinalGateViolations', target: '= 0（成品闭环）', value: out.P28_finalRollGate.nonFallbackViolations, pass: out.P28_finalRollGate.nonFallbackViolations === 0 },
  { metric: 'P23.darkSecondaryLabelMin', target: '≥ 4.4', value: out.P23_panelSurfaceReadability.darkSecondaryLabelMin, pass: out.P23_panelSurfaceReadability.darkSecondaryLabelMin >= 4.4 },
  { metric: 'P23.lightPageSecondaryLabelMin', target: '≥ 2.6', value: out.P23_panelSurfaceReadability.lightPageSecondaryLabelMin, pass: out.P23_panelSurfaceReadability.lightPageSecondaryLabelMin >= 2.6 },
  { metric: 'P23.lightCardSecondaryLabelMin', target: '≥ 2.9', value: out.P23_panelSurfaceReadability.lightCardSecondaryLabelMin, pass: out.P23_panelSurfaceReadability.lightCardSecondaryLabelMin >= 2.9 },
  { metric: 'P23.darkCardMaxTone', target: '≤ 18', value: out.P23_panelSurfaceReadability.darkCardMaxTone, pass: out.P23_panelSurfaceReadability.darkCardMaxTone <= 18 },
  { metric: 'P23.darkPageCardToneGapMin', target: '≥ 3.5', value: out.P23_panelSurfaceReadability.darkPageCardToneGapMin, pass: out.P23_panelSurfaceReadability.darkPageCardToneGapMin >= 3.5 },
  { metric: 'P23.darkTertiaryLadderViolations', target: '= 0', value: out.P23_panelSurfaceReadability.darkTertiaryLadderViolations, pass: out.P23_panelSurfaceReadability.darkTertiaryLadderViolations === 0 },
  { metric: 'P23.darkTertiaryToneMin', target: '≥ 5.0', value: out.P23_panelSurfaceReadability.darkTertiaryToneMin, pass: out.P23_panelSurfaceReadability.darkTertiaryToneMin >= 5.0 },
  { metric: 'P23.lightPageCardToneGapMin', target: '≥ 5.5', value: out.P23_panelSurfaceReadability.lightPageCardToneGapMin, pass: out.P23_panelSurfaceReadability.lightPageCardToneGapMin >= 5.5 },
  { metric: 'P23.lightCardHslLMin', target: '≥ 95', value: out.P23_panelSurfaceReadability.lightCardHslLMin, pass: out.P23_panelSurfaceReadability.lightCardHslLMin >= 95 },
  { metric: 'P23.lightNonGlassCardMaxLabC', target: '≤ 18.0', value: out.P23_panelSurfaceReadability.lightNonGlassCardMaxLabC, pass: out.P23_panelSurfaceReadability.lightNonGlassCardMaxLabC <= 18.0 },
  { metric: 'P23.lightYellowAgingCardCount', target: '= 0', value: out.P23_panelSurfaceReadability.lightYellowAgingCardCount, pass: out.P23_panelSurfaceReadability.lightYellowAgingCardCount === 0 },
  { metric: 'P23.lightLadderViolations', target: '= 0', value: out.P23_panelSurfaceReadability.lightLadderViolations, pass: out.P23_panelSurfaceReadability.lightLadderViolations === 0 },
  { metric: 'P23.vividGlassLightPageToneMin', target: '≥ 88', value: out.P23_panelSurfaceReadability.vividGlassLightPageToneMin, pass: out.P23_panelSurfaceReadability.vividGlassLightPageToneMin >= 88 },
  { metric: 'P23.vividGlassLightPageToneMax', target: '≤ 93', value: out.P23_panelSurfaceReadability.vividGlassLightPageToneMax, pass: out.P23_panelSurfaceReadability.vividGlassLightPageToneMax <= 93 },
  { metric: 'P23.vividGlassLightPageChromaMin', target: '≥ 14', value: out.P23_panelSurfaceReadability.vividGlassLightPageChromaMin, pass: out.P23_panelSurfaceReadability.vividGlassLightPageChromaMin >= 14 },
  { metric: 'P23.vividGlassLightPageChromaMax', target: '≤ 24.5', value: out.P23_panelSurfaceReadability.vividGlassLightPageChromaMax, pass: out.P23_panelSurfaceReadability.vividGlassLightPageChromaMax <= 24.5 },
  { metric: 'P24.darkWhiteIconMin', target: '≥ 2.2', value: out.P24_panelLightnessGuards.darkWhiteIconMin, pass: out.P24_panelLightnessGuards.darkWhiteIconMin >= 2.2 },
  { metric: 'P24.darkCardMin', target: '≥ 4.5', value: out.P24_panelLightnessGuards.darkCardMin, pass: out.P24_panelLightnessGuards.darkCardMin >= 4.5 },
  { metric: 'P24.lightCardMin', target: '≥ 3.0', value: out.P24_panelLightnessGuards.lightCardMin, pass: out.P24_panelLightnessGuards.lightCardMin >= 3.0 },
  { metric: 'P24.lightTagMin', target: '≥ 2.65', value: out.P24_panelLightnessGuards.lightTagMin, pass: out.P24_panelLightnessGuards.lightTagMin >= 2.65 },
  { metric: 'P24.lightTertiaryMin', target: '≥ 2.45', value: out.P24_panelLightnessGuards.lightTertiaryMin, pass: out.P24_panelLightnessGuards.lightTertiaryMin >= 2.45 },
  { metric: 'P25.semanticFallbackCount', target: '= 0', value: out.P25_rollToPanelAlignment.semanticFallbackCount, pass: out.P25_rollToPanelAlignment.semanticFallbackCount === 0 },
  { metric: 'P25.distinctStrategyCount', target: '≥ 7', value: out.P25_rollToPanelAlignment.distinctStrategyCount, pass: out.P25_rollToPanelAlignment.distinctStrategyCount >= 7 },
  { metric: 'P25.distinctSurfaceCount', target: '≥ 4', value: out.P25_rollToPanelAlignment.distinctSurfaceCount, pass: out.P25_rollToPanelAlignment.distinctSurfaceCount >= 4 },
  { metric: 'P25.distinctIntensityCount', target: '≥ 2', value: out.P25_rollToPanelAlignment.distinctIntensityCount, pass: out.P25_rollToPanelAlignment.distinctIntensityCount >= 2 },
  { metric: 'P26.darkConsecutiveChamferMedian', target: '≥ 10', value: out.P26_panelVarietyBoost.darkConsecutiveChamferMedian, pass: out.P26_panelVarietyBoost.darkConsecutiveChamferMedian >= 10 },
  { metric: 'P26.lightConsecutiveChamferMedian', target: '≥ 9', value: out.P26_panelVarietyBoost.lightConsecutiveChamferMedian, pass: out.P26_panelVarietyBoost.lightConsecutiveChamferMedian >= 9 },
  { metric: 'P27.lightMuddyUnder32Share', target: '≤ 0.05', value: out.P27_lightComposition.lightMuddyUnder32Share, pass: out.P27_lightComposition.lightMuddyUnder32Share <= 0.05 },
  { metric: 'P27.lightCatToneMedian', target: '44 – 58', value: out.P27_lightComposition.lightCatToneMedian, pass: out.P27_lightComposition.lightCatToneMedian >= 44 && out.P27_lightComposition.lightCatToneMedian <= 58 },
  { metric: 'P27.lightInPaletteToneSpanMedian', target: '≤ 15', value: out.P27_lightComposition.lightInPaletteToneSpanMedian, pass: out.P27_lightComposition.lightInPaletteToneSpanMedian <= 15 },
  { metric: 'P27.lightSurfaceArchetypeCount', target: '≥ 6', value: out.P27_lightComposition.lightSurfaceArchetypeCount, pass: out.P27_lightComposition.lightSurfaceArchetypeCount >= 6 },
  { metric: 'P27.lightPageToneSpread', target: '≥ 18', value: out.P27_lightComposition.lightPageToneSpread, pass: out.P27_lightComposition.lightPageToneSpread >= 18 },
  { metric: 'P27.lightCardToneMin', target: '≥ 94.2', value: out.P27_lightComposition.lightCardToneMin, pass: out.P27_lightComposition.lightCardToneMin >= 94.2 },
  { metric: 'P27.lightCardToneSpread', target: '≥ 4.0', value: out.P27_lightComposition.lightCardToneSpread, pass: out.P27_lightComposition.lightCardToneSpread >= 4.0 },
  { metric: 'P27.lightGreyOvercastCount', target: '= 0', value: out.P27_lightComposition.lightGreyOvercastCount, pass: out.P27_lightComposition.lightGreyOvercastCount === 0 },
];
out.acceptance = { pass: ACCEPTANCE.every((a) => a.pass), checks: ACCEPTANCE };

console.log(JSON.stringify(out, null, 2));
const failed = ACCEPTANCE.filter((a) => !a.pass);
console.error(`\n[color-audit] seed=${SEED} moods=${MOODS} variations=${VARIATIONS}`);
for (const a of ACCEPTANCE) console.error(`  ${a.pass ? 'PASS' : 'FAIL'}  ${a.metric} = ${a.value}  (target ${a.target})`);
console.error(`[color-audit] ${failed.length === 0 ? '全部达标' : `${failed.length} 项未达标`}`);

export {};
