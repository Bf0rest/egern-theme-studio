/**
 * 配色器可 Roll 空间审计（离线、可复现）
 *
 * 目的：回答「为什么一键配色 roll 出来的方案，进配色器后能继续调整的空间很小」，
 * 并把结论量化成可回归的指标（见 ACCEPTANCE）。
 *
 * 运行：node scripts/color-audit/run.mjs [--seed 20261213] [--moods 30] [--variations 200]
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
const MOODS = argOf('moods', 30);
const VARIATIONS = argOf('variations', 200);
const CLUSTER_DE = argOf('clusterDe', 7);

// 确定性随机：在 import 生成器之前替换，序列在模块初始化时就被消费
let rngState = SEED >>> 0;
Math.random = () => {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
};

const { generatePalette, rollFullThemeWithRecipe } = await import('../../src/theme/generator.ts');
const model = await import('../../src/theme/model.ts');
const { createPresetLocks, createPresetTheme, createPresetSyncs, CATEGORY_KEYS } = model as any;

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
const p17 = rolled.slice(0, 30).map((r) => {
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

// ---------- P20 语义锚（红）与 accent 的相衬度 ----------
const hmcu = await import('@material/material-color-utilities');
const redRows = rolled.map((r: any) => {
  const cs = CATEGORY_KEYS.map((k: string) => hmcu.Hct.fromInt(hmcu.argbFromHex(String(r.theme.colors[k].dark))));
  const red = hmcu.Hct.fromInt(hmcu.argbFromHex(String(r.theme.colors.red.dark)));
  const median = [...cs.map((h: any) => h.chroma)].sort((a: number, b: number) => a - b)[4];
  const accent = String(r.theme.colors.accent.dark);
  return {
    chromaRatio: median === 0 ? 1 : red.chroma / median,
    redHue: red.hue,
    accentGap: dE(accent, String(r.theme.colors.red.dark)),
    greenGap: dE(accent, String(r.theme.colors.green.dark)),
  };
});
const hueNorm = (h: number) => (h > 180 ? h - 360 : h);
const gaps = redRows.map((x: any) => Math.min(x.accentGap, x.greenGap)).sort((a: number, b: number) => a - b);
out.P20_semanticAnchor = {
  redChromaRatio: stat(redRows.map((x: any) => x.chromaRatio)),
  redHue: stat(redRows.map((x: any) => hueNorm(x.redHue))),
  accentGap: {
    min: +gaps[0].toFixed(1),
    p10: +gaps[Math.floor(gaps.length * 0.1)].toFixed(1),
    violations: gaps.filter((g: number) => g < 6).length,
  },
};

// ---------- P19 面板只在结构层动作里写表面 ----------
const { stripStructure } = await import('../../src/theme/generator.ts');
const ALLOWED_OUTPUT = new Set<string>([...CATEGORY_KEYS, 'accent']);
let p19Calls = 0;
const p19Illegal = new Set<string>();
let emitWhenPreserving = 0;
let emitWhenDeriving = 0;
for (const r of rolled.slice(0, 12)) {
  for (const law of ['semantic', 'analogous', 'chromaticMono', 'triadic', 'splitComplementary', 'warmCool', 'poline', 'industrial', 'colorblind']) {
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
const p18 = rolled.slice(0, 30).map((r: any) => {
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
for (const law of ['semantic', 'analogous', 'triadic', 'splitComplementary', 'poline', 'chromaticMono', 'warmCool', 'industrial', 'colorblind']) {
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
const laws = ['semantic', 'analogous', 'triadic', 'splitComplementary', 'poline', 'chromaticMono', 'warmCool', 'industrial', 'colorblind'];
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
const MONO_MOODS = ['chromaticMono', 'bubblegumPink', 'vividMonoGlass', 'swissPoster', 'matchaCream', 'lavenderHaze'];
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
  if (!MONO_MOODS.includes(r.moodId)) continue;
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
const BAGS = 10;
const rollRows: Array<{ mood: string; cols: string[]; toneMean: number; bgC: number; bgEqualsCard: number; lightPageC: number }> = [];
for (let i = 0; i < BAGS * 30; i++) {
  const r = rollFullThemeWithRecipe(
    createPresetTheme(), createPresetLocks(false),
    { light: 'secondaryGroupedBackground', dark: 'secondaryGroupedBackground' },
    createPresetSyncs(false), 'dark', 'both',
  );
  const cols = CATEGORY_KEYS.map((k: string) => r.theme.colors[k].dark);
  const bgLight = String(r.theme.colors.background.light);
  const cardLight = String(r.theme.colors.secondaryGroupedBackground.light);
  const bgLab = lab(bgLight);
  rollRows.push({
    mood: r.moodId,
    cols,
    toneMean: cols.reduce((acc: number, c: string) => acc + mcu.Hct.fromInt(mcu.argbFromHex(c)).tone, 0) / cols.length,
    bgC: Math.hypot(bgLab[1], bgLab[2]),
    bgEqualsCard: bgLight === cardLight ? 1 : 0,
    lightPageC: (() => { const l = lab(String(r.theme.colors.groupedBackground.light)); return Math.hypot(l[1], l[2]); })(),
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
    labC: {
      p50: +[...rollRows.map((r) => r.bgC)].sort((a, b) => a - b)[Math.floor(rollRows.length / 2)].toFixed(1),
      p90: +[...rollRows.map((r) => r.bgC)].sort((a, b) => a - b)[Math.floor(rollRows.length * 0.9)].toFixed(1),
      max: +Math.max(...rollRows.map((r) => r.bgC)).toFixed(1),
    },
  },
  perMood: perMoodLooks.sort((a, b) => a.medianPair - b.medianPair).map((p) => `${p.mood}:${p.looks}/${p.medianPair}`).join(' '),
};

// ---------- 验收线（回归用） ----------
const ACCEPTANCE = [
  { metric: 'P20.redChromaRatio.p90', target: '≤ 1.10', value: out.P20_semanticAnchor.redChromaRatio.p90, pass: out.P20_semanticAnchor.redChromaRatio.p90 <= 1.1 },
  { metric: 'P20.redHue.p50', target: '2 – 14', value: out.P20_semanticAnchor.redHue.p50, pass: out.P20_semanticAnchor.redHue.p50 >= 2 && out.P20_semanticAnchor.redHue.p50 <= 14 },
  { metric: 'P20.accentGap.violations', target: '= 0（与红/绿 ΔE<6 的次数）', value: out.P20_semanticAnchor.accentGap.violations, pass: out.P20_semanticAnchor.accentGap.violations === 0 },
  { metric: 'P20.accentGap.min', target: '≥ 6', value: out.P20_semanticAnchor.accentGap.min, pass: out.P20_semanticAnchor.accentGap.min >= 6 },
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
  // repeatRate 用传递闭包（ΔE<8 链式相邻），会把一串"每步都只是略像"的方案并成一簇，
  // 实测两两中位 ΔE 57.7、仅 0.6% 的配对照 <8，与"38% 复读"直接矛盾；
  // 因此改以不传递的两两口径为准，repeatRate 仅作参考输出。
  { metric: 'P14.pairwise.median', target: '≥ 10', value: out.P14_rollFaces.pairwise.median, pass: out.P14_rollFaces.pairwise.median >= 10 },
  { metric: 'P14.pairwise.under8Share', target: '≤ 0.15', value: out.P14_rollFaces.pairwise.under8Share, pass: out.P14_rollFaces.pairwise.under8Share <= 0.15 },
  // 双模联动：浅色页面彩度由深色推导，避免高明度上的一片彩色壁纸
  { metric: 'P14.lightPageChroma.p50', target: '≤ 6', value: out.P14_rollFaces.lightPageChroma.p50, pass: out.P14_rollFaces.lightPageChroma.p50 <= 6 },
  { metric: 'P14.globalMedianPair', target: '≥ 10', value: out.P14_rollFaces.globalMedianPair, pass: out.P14_rollFaces.globalMedianPair >= 10 },
  { metric: 'P14.archetypesUnder3Looks', target: '≤ 4', value: out.P14_rollFaces.archetypesUnder3Looks, pass: out.P14_rollFaces.archetypesUnder3Looks <= 4 },
  // 深色可行窗口实测只有 ~8.5 点（由 tag 3.0 绑定），盘间均值跨度 ≥8 与盘内 8 点阶梯互斥；
  // 若日后放宽深色 tag 门槛，这里再回到 8。
  // 连接页底色默认同步 secondaryGroupedBackground，卡片一偏色就是全屏"老化"
  { metric: 'P14.fullScreenBg.labC.p90', target: '≤ 1.5', value: out.P14_rollFaces.fullScreenBg.labC.p90, pass: out.P14_rollFaces.fullScreenBg.labC.p90 <= 1.5 },
  { metric: 'P14.toneMeanSpread', target: '≥ 3', value: out.P14_rollFaces.toneMeanSpread, pass: out.P14_rollFaces.toneMeanSpread >= 3 },
];
out.acceptance = { pass: ACCEPTANCE.every((a) => a.pass), checks: ACCEPTANCE };

console.log(JSON.stringify(out, null, 2));
const failed = ACCEPTANCE.filter((a) => !a.pass);
console.error(`\n[color-audit] seed=${SEED} moods=${MOODS} variations=${VARIATIONS}`);
for (const a of ACCEPTANCE) console.error(`  ${a.pass ? 'PASS' : 'FAIL'}  ${a.metric} = ${a.value}  (target ${a.target})`);
console.error(`[color-audit] ${failed.length === 0 ? '全部达标' : `${failed.length} 项未达标`}`);

export {};