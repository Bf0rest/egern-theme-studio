import {
  Blend,
  Hct,
  TemperatureCache,
} from '@material/material-color-utilities';
import type { CategoryKey, Mode } from '../model';
import { CATEGORY_KEYS, normalizeHex } from '../model';
import { PALETTE_POLICY } from '../policy';
import type {
  CustomSemanticLockKey,
  GeneratedPalette,
  GenerateInput,
  SemanticStyle,
  SurfaceContext,
} from './types';
import {
  CHROMATIC_MONO_CHROMA_MULT,
  CHROMATIC_MONO_HUE_SLOTS,
  DUO_ACCENT_MASK,
  DUO_ACCENT_SPREADS,
  FOCAL_ANCHOR_OFFSETS,
  FOCAL_POP_OFFSETS,
  FOCAL_POP_SLOTS,
  INDUSTRIAL_CHROMA_MULT,
  INTENSITY_PROFILES,
  MONO_CONTRAST_STEPS,
  MULTI_CLUSTER_OFFSETS,
  MULTI_HUE_CONTRAST_STEPS,
  OKABE_ITO_SPECS,
  SEMANTIC_BANDS,
  SEMANTIC_STYLE_CONFIG,
  SLOT_CHROMA_SCALES,
  SPLIT_COMP_LEG_ORDER,
  SPLIT_COMP_SPREADS,
  TOOLS_WHITE_ICON_KEYS,
  TRIADIC_LEG_ORDER,
  TRIADIC_SPREADS,
  WARM_COOL_MASK,
  WARM_COOL_OFFSETS,
} from './paletteSpecs';
import {
  cardMinRatio,
  chamferLab,
  clamp,
  clampFinalRedHue,
  deflectHueBand,
  enforcePaletteDistinctness,
  formatCategoryHexForHierarchy,
  formatHctHexAtTargetContrast,
  harmonizeRedAnchor,
  hexToLab,
  ladderTone,
  ladderToneForVariation,
  normalizeHue,
  pseudoRandom,
  resolveSurfaceContext,
  resolveToneWindow,
  safeArgb,
  samplePolineAnchors,
  solveDarkAccentHex,
  solveLightAccentHex,
  surfaceFingerprint,
} from './colorMath';
import { deriveSurfacesForStyle } from './surfaces';

function generateSemanticColor(
  key: CategoryKey,
  mode: Mode,
  style: SemanticStyle,
  accentArgb: number | null,
  surfaces: SurfaceContext,
  familyTilt: number,
  lightnessShift: number,
  chromaShift: number,
  variation: number,
  zoneShift = 0,
  chromaScale = 1,
  toneSpread = 0,
  toneFraction = 0,
): string {
  const chromaMult = 1 + chromaShift / 100;
  // 正彩度微调在色域边缘会饱和，把富余量转成一点压深（同 tone 下能容纳更多彩度）
  const chromaToneBias = chromaShift > 0 ? -Math.min(3.2, chromaShift * 0.085) : 0;

  // 色盲友好档：基于 Okabe & Ito (2008) 标准防混淆色相，不经 Blend.harmonize 偏移色相，
  // 并针对卡片/连接页/轨道/工具页层级求解。
  if (style === 'colorblind') {
    const spec = OKABE_ITO_SPECS[key];
    const toneNoise =
      variation === 0
        ? 0
        : (pseudoRandom(`cb:t:${key}:${mode}`, variation + 13) - 0.5) * 14;
    const chromaNoise =
      variation === 0
        ? 0
        : (pseudoRandom(`cb:c:${key}:${mode}`, variation + 29) - 0.5) * 10;
    // 色盲档色相必须钉在 Okabe-Ito 的安全角上，只允许 ±4° 的微漂
    const hueNoise =
      variation === 0
        ? 0
        : (pseudoRandom(`cb:h:${key}:${mode}`, variation + 47) - 0.5) * 12;

    const baseTone = mode === 'dark' ? spec.darkTone : spec.lightTone;
    const targetTone = clamp(
      baseTone + lightnessShift + toneNoise + toneSpread + chromaToneBias,
      16,
      90,
    );
    const targetChroma = clamp(
      (spec.chroma + chromaNoise) * chromaMult * chromaScale,
      18,
      92,
    );

    return formatCategoryHexForHierarchy(
      key,
      normalizeHue(spec.hue + hueNoise),
      targetChroma,
      targetTone,
      surfaces,
      mode,
      false,
    );
  }

  const band = SEMANTIC_BANDS[key];
  const config = SEMANTIC_STYLE_CONFIG[style];

  const hueNoise =
    variation === 0
      ? 0
      : pseudoRandom(`sem:h:${key}:${mode}:${style}`, variation) - 0.5;
  const toneNoise =
    variation === 0
      ? 0
      : pseudoRandom(`sem:t:${key}:${mode}:${style}`, variation + 13) - 0.5;
  const chromaNoise =
    variation === 0
      ? 0
      : pseudoRandom(`sem:c:${key}:${mode}:${style}`, variation + 29) - 0.5;

  // red/green 是语义锚，不参与走廊平移
  const anchored = key === 'red' || key === 'green';
  const shift = anchored ? 0 : zoneShift;
  const halfSpan = (band.max - band.min) * 0.42 * config.hueJitterFactor;
  const rawHue = clamp(
    band.center + familyTilt * config.hueJitterFactor + hueNoise * 2 * halfSpan,
    band.min + shift,
    band.max + shift,
  );

  let targetHue = rawHue;
  if (accentArgb !== null) {
    const harmonized = Hct.fromInt(
      Blend.harmonize(Hct.from(rawHue, config.chroma, 60).toInt(), accentArgb),
    );
    const hueDiff = ((harmonized.hue - rawHue + 540) % 360) - 180;
    targetHue = clamp(
      rawHue + hueDiff * config.accentHarmonizeWeight,
      band.min + shift,
      band.max + shift,
    );
  }

  const baseTone = mode === 'dark' ? config.darkTone : config.lightTone;
  const targetTone = clamp(
    baseTone +
      band.toneOffset +
      lightnessShift +
      toneNoise * config.jitterTone * 2 +
      toneSpread +
      chromaToneBias,
    18,
    90,
  );

  const targetChroma = Math.max(
    key === 'red' ? 44 : 10,
    (config.chroma * band.chromaScale + chromaNoise * config.jitterChroma * 2) *
      chromaMult *
      chromaScale,
  );

  // 语义档的明度直接落在窗口内的"分数位置"上：legacy→window 的线性映射会把
  // 靠近区间顶的 baseTone 全部压到天花板，导致每批的明度骨架完全一样。
  const toneWin = resolveToneWindow(surfaces, mode, TOOLS_WHITE_ICON_KEYS.has(key));
  if (toneWin) {
    const baseFrac = mode === 'dark' ? 0.45 : 0.5;
    const frac = clamp(baseFrac + toneFraction, 0.05, 0.95);
    const windowTone = clamp(
      toneWin.lo + (toneWin.hi - toneWin.lo) * frac + chromaToneBias,
      toneWin.lo,
      toneWin.hi,
    );
    return formatCategoryHexForHierarchy(
      key,
      targetHue,
      targetChroma,
      windowTone,
      surfaces,
      mode,
      key === 'red',
      toneWin,
      true,
    );
  }

  // 拿不到可行窗口时（例如面板沿用了 roll 的深色卡片），仍在 baseTone 周围做相对阶梯，
  // 否则同批 9 色会全部落在同一个 tone 上（明度骨架塌成一条线）。
  return formatCategoryHexForHierarchy(
    key,
    targetHue,
    targetChroma,
    clamp(targetTone + toneFraction * 12, 20, 88),
    surfaces,
    mode,
    key === 'red',
    null,
  );
}

/**
 * 按底面质感（标准微染 / 极简反差 / 柔和雾纸 / 鲜艳玻璃）与主色相派生完整三层表面。
 * variation === 0 时取居中的确定性阶梯，Roll 时在安全区间内产生细腻变化。

/**
 * 自定义模式下开启「红 / 绿语义锁」时的槽位求解：
 * 严守各自语义走廊，按当前基准色轻度色温调和、按方案自适应彩度，并走同一套 Leonardo 目标对比度求解器。
 */
function generateCustomSemanticLockedSlot(
  key: CustomSemanticLockKey,
  slot: number,
  mode: Mode,
  sourceHct: Hct,
  isMuted: boolean,
  surfaces: SurfaceContext,
  lightnessShift: number,
  chromaShift: number,
  variation: number,
): string {
  const band = SEMANTIC_BANDS[key];
  const chromaMult = 1 + chromaShift / 100;
  const hueNoise =
    variation === 0
      ? 0
      : (pseudoRandom(`cust:semlock:h:${key}:${mode}:${isMuted ? 'm' : 'n'}`, variation + 19) -
          0.5) *
        (band.max - band.min) *
        0.7;
  const rawHue = clamp(band.center + hueNoise, band.min, band.max);
  const harmonized = Hct.fromInt(
    Blend.harmonize(Hct.from(rawHue, 58, 58).toInt(), sourceHct.toInt()),
  );
  const hueDiff = ((harmonized.hue - rawHue + 540) % 360) - 180;
  const targetHue = clamp(rawHue + hueDiff * 0.45, band.min, band.max);

  const baseChroma =
    key === 'red'
      ? isMuted
        ? 44
        : Math.max(sourceHct.chroma, 58)
      : isMuted
        ? 38
        : Math.max(sourceHct.chroma * 0.92, 52);
  const minChroma = key === 'red' ? 38 : 32;
  const chroma = clamp(baseChroma * chromaMult, minChroma, 90);

  const hex = formatHctHexAtTargetContrast(
    key,
    targetHue,
    chroma,
    surfaces,
    cardMinRatio(mode),
    mode,
    lightnessShift,
    ladderTone(
      MULTI_HUE_CONTRAST_STEPS[slot],
      0.95,
      surfaces,
      mode,
      mode === 'dark' && TOOLS_WHITE_ICON_KEYS.has(key),
    ),
  );
  return key === 'red' ? clampFinalRedHue(hex) : hex;
}

export function generatePalette(input: GenerateInput): GeneratedPalette {
  const {
    theme,
    mode,
    seedSource,
    seedHex,
    surfaceStyle,
    paletteStrategy,
    intensity,
    syncAccent,
    preserveSurfaces = false,
    preserveCategories = false,
    semanticLockKeys = [],
    lightnessShift,
    chromaShift,
    locks,
    variation,
    slotAnchors,
  } = input;

  // 首帧延续：策略、浓淡、主色种子、明度/彩度微调都没变且未换批时，按 roll 的实际色复现，
  // 而不是用压缩配方重新推导。任何一项改变都会让 anchors 失效、回到法则推导。
  const normalizedInputSeed = normalizeHex(seedHex) ?? seedHex.toUpperCase();
  const normalizedAnchorSeed = slotAnchors?.seedHex
    ? (normalizeHex(slotAnchors.seedHex) ?? slotAnchors.seedHex.toUpperCase())
    : null;
  const anchorSeedMatch =
    !normalizedAnchorSeed ||
    (seedSource === 'custom' && normalizedInputSeed === normalizedAnchorSeed);
  const replayAnchors =
    slotAnchors &&
    slotAnchors.paletteStrategy === paletteStrategy &&
    slotAnchors.intensity === intensity &&
    slotAnchors.surfacesHash === surfaceFingerprint(theme.colors) &&
    anchorSeedMatch &&
    variation === 0 &&
    lightnessShift === 0 &&
    chromaShift === 0
      ? slotAnchors[mode]
      : undefined;
  const output: GeneratedPalette = {};
  const profile = INTENSITY_PROFILES[intensity];
  const chromaMult = 1 + chromaShift / 100;

  let surfaces = resolveSurfaceContext(theme, mode);
  const anchorWindow = resolveToneWindow(surfaces, mode, false);
  let activePageHex =
    normalizeHex(theme.colors.groupedBackground[mode] ?? '') ??
    (mode === 'dark' ? '#000000' : '#F2F2F7');

  const pageHct = Hct.fromInt(safeArgb(activePageHex));
  const fallbackAccentHex = normalizeHex(theme.colors.accent[mode] ?? '');
  const fallbackAccentHct = fallbackAccentHex
    ? Hct.fromInt(safeArgb(fallbackAccentHex))
    : null;

  let seedHue: number;
  let analogousBaseChroma: number;

  if (seedSource === 'background') {
    const cardHct = Hct.fromInt(safeArgb(surfaces.cardHex));
    const surfaceBgHct =
      pageHct.chroma >= 6
        ? pageHct
        : cardHct.chroma >= 6
          ? cardHct
          : null;
    if (surfaceBgHct) {
      seedHue = surfaceBgHct.hue;
      analogousBaseChroma =
        intensity === 'soft'
          ? clamp(surfaceBgHct.chroma * 1.5, 32, 54)
          : intensity === 'vivid'
            ? clamp(surfaceBgHct.chroma * 2.6, 58, 86)
            : clamp(surfaceBgHct.chroma * 2.1, 44, 78);
    } else {
      seedHue =
        variation === 0
          ? fallbackAccentHct && fallbackAccentHct.chroma >= 12
            ? fallbackAccentHct.hue
            : 262
          : pseudoRandom(`recipe:hue:${mode}`, variation) * 360;
      analogousBaseChroma = profile.baseChroma;
    }
  } else {
    const rawHct = Hct.fromInt(safeArgb(seedHex));
    seedHue =
      rawHct.chroma >= 6
        ? rawHct.hue
        : fallbackAccentHct && fallbackAccentHct.chroma >= 12
          ? fallbackAccentHct.hue
          : 262;
    analogousBaseChroma = profile.baseChroma;
  }

  seedHue = normalizeHue(seedHue);
  if (surfaceStyle === 'vividGlass' || paletteStrategy === 'chromaticMono') {
    seedHue = deflectHueBand(seedHue, 86, 122, 62, 144);
  }

  const isSeedWarm = seedHue < 120 || seedHue >= 300;
  const warmCoolSurfaceHue = normalizeHue(
    (isSeedWarm ? 222 : 34) +
      (pseudoRandom(`recipe:wch:${mode}`, variation) - 0.5) * 44,
  );
  const duoPoleGap =
    variation === 0
      ? 165
      : 135 + pseudoRandom(`recipe:duo:${mode}`, variation + 41) * 70;
  const focalPopHue = normalizeHue(
    seedHue +
      (variation === 0
        ? 175
        : 140 + pseudoRandom(`recipe:focal:${mode}`, variation + 43) * 80),
  );

  const shouldDeriveSurfaces =
    surfaceStyle !== 'keep' && !preserveSurfaces && seedSource !== 'background';
  if (shouldDeriveSurfaces) {
    const surfaceHue =
      paletteStrategy === 'warmCool' ? warmCoolSurfaceHue : seedHue;
    const derived = deriveSurfacesForStyle(
      surfaceStyle,
      surfaceHue,
      mode,
      intensity,
      variation,
      lightnessShift,
    );
    activePageHex = derived.pageHex;
    surfaces = {
      cardHex: derived.cardHex,
      rootBgHex: derived.cardHex,
      tertiaryHex: derived.tertiaryHex,
    };
    output.groupedBackground = { [mode]: derived.pageHex };
    output.secondaryGroupedBackground = { [mode]: derived.cardHex };
    output.tertiaryGroupedBackground = { [mode]: derived.tertiaryHex };
    output.background = { [mode]: derived.cardHex };
    output.tabBarBackground = { [mode]: null };
  }

  const sourceHct = Hct.from(seedHue, analogousBaseChroma, 55);
  const sourceArgb = sourceHct.toInt();

  const working = {} as Record<CategoryKey, string>;
  const immutable = new Set<CategoryKey>();
  const lockedSemanticSet = new Set<CategoryKey>(semanticLockKeys);

  if (!preserveCategories) {
    for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
      const key = CATEGORY_KEYS[slot];
      if (locks[key]) {
        immutable.add(key);
        working[key] = normalizeHex(theme.colors[key][mode] ?? '') ?? '#5956EB';
      }
    }

    if (paletteStrategy === 'semantic' || paletteStrategy === 'colorblind') {
      const semanticStyle: SemanticStyle =
        paletteStrategy === 'colorblind' ? 'colorblind' : intensity;
      const familyTilt =
        variation === 0
          ? 0
          : (pseudoRandom(`sem:tilt:${mode}:${intensity}`, variation) - 0.5) * 28;
      // 面板侧变异轴：每批的走廊平移（叠加主色相方向）+ 彩度包络 + 明度阶梯
      const zoneFromVariation =
        variation === 0
          ? 0
          : (pseudoRandom(`sem:zone:${mode}:${intensity}`, variation + 71) - 0.5) *
            2 *
            PALETTE_POLICY.roll.semanticZoneShift;
      const zoneFromSeed = clamp(
        ((((seedHue + 180) % 360) - 180) * 10) / 180,
        -10,
        10,
      );
      const semZoneShift = zoneFromVariation + zoneFromSeed;
      const env = PALETTE_POLICY.roll.panelChromaEnvelope;
      const semChromaScale =
        variation === 0
          ? 1
          : env[0] + pseudoRandom(`sem:env:${mode}:${intensity}`, variation + 17) * (env[1] - env[0]);
      const semToneSpreadTotal =
        variation === 0
          ? 0
          : (pseudoRandom(`sem:ladder:${mode}:${intensity}`, variation + 37) - 0.5) * 9;
      for (const key of CATEGORY_KEYS) {
        if (immutable.has(key)) continue;
        const anchor = replayAnchors?.[key];
        if (anchor) {
          working[key] = formatCategoryHexForHierarchy(
            key,
            anchor.h,
            anchor.c,
            anchor.t,
            surfaces,
            mode,
            false,
            anchorWindow,
            true,
          );
          continue;
        }
        const keyIndex = CATEGORY_KEYS.indexOf(key);
        working[key] = generateSemanticColor(
          key,
          mode,
          semanticStyle,
          sourceArgb,
          surfaces,
          familyTilt,
          lightnessShift,
          chromaShift,
          variation,
          semZoneShift,
          semChromaScale,
          (keyIndex / (CATEGORY_KEYS.length - 1) - 0.5) * semToneSpreadTotal,
          (keyIndex / (CATEGORY_KEYS.length - 1) - 0.5) * 0.45 +
            (variation === 0
              ? 0
              : (pseudoRandom(`sem:frac:${mode}:${intensity}`, variation + 59) - 0.5) * 0.5) +
            lightnessShift * 0.036,
        );
      }
      if (paletteStrategy === 'semantic' && !replayAnchors) {
        enforcePaletteDistinctness(working, surfaces, mode, immutable, {
          lockedSemanticKeys: new Set(CATEGORY_KEYS),
          preserveHueFamily: false,
          minAdjacentDeltaE: PALETTE_POLICY.distinctness.panel.adjacent.default,
          minPairDeltaE: PALETTE_POLICY.distinctness.panel.pair.default,
          targetContrast: cardMinRatio(mode),
        });
      }
    } else {
      const analogousSet =
        paletteStrategy === 'analogous'
          ? new TemperatureCache(sourceHct).analogous(9, 12)
          : [];
      const polinePoints =
        paletteStrategy === 'poline'
          ? samplePolineAnchors(seedHue, Math.max(profile.baseChroma, 48), variation)
          : [];
      const isMonoLike =
        paletteStrategy === 'chromaticMono' || paletteStrategy === 'industrial';
      const panelEnv = PALETTE_POLICY.roll.panelChromaEnvelope;
      const panelChromaScale =
        variation === 0
          ? 1
          : panelEnv[0] +
            pseudoRandom(`recipe:env:${mode}:${paletteStrategy}`, variation + 61) *
              (panelEnv[1] - panelEnv[0]);
      const clusterDir =
        variation === 0
          ? 1
          : pseudoRandom(`recipe:mcdir:${mode}`, variation + 47) < 0.5
            ? 1
            : -1;
      const slotShift =
        variation === 0
          ? 0
          : Math.floor(
              pseudoRandom(`recipe:rot:${mode}:${paletteStrategy}`, variation + 7) *
                CATEGORY_KEYS.length,
            );

      for (let slot = 0; slot < CATEGORY_KEYS.length; slot += 1) {
        const key = CATEGORY_KEYS[slot];
        const effSlot = (slot + slotShift) % CATEGORY_KEYS.length;
        if (immutable.has(key)) continue;

        if (lockedSemanticSet.has(key) && (key === 'red' || key === 'green')) {
          working[key] = generateCustomSemanticLockedSlot(
            key,
            slot,
            mode,
            sourceHct,
            isMonoLike,
            surfaces,
            lightnessShift,
            chromaShift,
            variation,
          );
          continue;
        }
        const replay = replayAnchors?.[key];
        if (replay) {
          working[key] = formatCategoryHexForHierarchy(
            key,
            replay.h,
            replay.c,
            replay.t,
            surfaces,
            mode,
            false,
            anchorWindow,
            true,
          );
          continue;
        }

        const hueJitter =
          variation === 0
            ? 0
            : (pseudoRandom(`recipe:h:${key}:${mode}:${paletteStrategy}`, variation + 17) -
                0.5) *
              26;
        const chromaJitter =
          variation === 0
            ? 0
            : (pseudoRandom(`recipe:c:${key}:${mode}:${paletteStrategy}`, variation + 29) -
                0.5) *
              22;

        let hue = seedHue;
        let chroma = profile.baseChroma;
        let step: number = MULTI_HUE_CONTRAST_STEPS[effSlot];

        if (paletteStrategy === 'analogous') {
          const picked = analogousSet[effSlot % analogousSet.length] ?? sourceHct;
          hue = normalizeHue(picked.hue + hueJitter * 0.75);
          chroma = clamp(
            (analogousBaseChroma * SLOT_CHROMA_SCALES[effSlot] * panelChromaScale + chromaJitter) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'chromaticMono') {
          hue = normalizeHue(seedHue + CHROMATIC_MONO_HUE_SLOTS[effSlot] + hueJitter * 0.35);
          chroma = clamp(
            (profile.baseChroma *
              CHROMATIC_MONO_CHROMA_MULT[effSlot] *
              panelChromaScale +
              chromaJitter * 0.55) *
              chromaMult,
            Math.max(16, profile.minCatChroma - 4),
            profile.maxCatChroma,
          );
          step = MONO_CONTRAST_STEPS[effSlot];
        } else if (paletteStrategy === 'triadic') {
          const leg = TRIADIC_LEG_ORDER[effSlot];
          hue = normalizeHue(
            seedHue + leg * 120 + TRIADIC_SPREADS[effSlot] + hueJitter * 0.75,
          );
          chroma = clamp(
            (Math.max(profile.baseChroma, 44) *
              SLOT_CHROMA_SCALES[effSlot] *
              panelChromaScale +
              chromaJitter) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'splitComplementary') {
          const leg = SPLIT_COMP_LEG_ORDER[effSlot];
          const legAngle = leg === 0 ? 0 : leg === 1 ? 150 : 210;
          hue = normalizeHue(
            seedHue + legAngle + SPLIT_COMP_SPREADS[effSlot] + hueJitter * 0.75,
          );
          chroma = clamp(
            (Math.max(profile.baseChroma, 46) *
              SLOT_CHROMA_SCALES[effSlot] *
              panelChromaScale +
              chromaJitter) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'warmCool') {
          const anchorHue = WARM_COOL_MASK[effSlot] === 1 ? warmCoolSurfaceHue : seedHue;
          hue = normalizeHue(anchorHue + WARM_COOL_OFFSETS[effSlot] + hueJitter * 0.75);
          chroma = clamp(
            (profile.baseChroma * SLOT_CHROMA_SCALES[effSlot] * panelChromaScale + chromaJitter) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'duoAccent') {
          const pole =
            DUO_ACCENT_MASK[effSlot] === 1 ? normalizeHue(seedHue + duoPoleGap) : seedHue;
          hue = normalizeHue(pole + DUO_ACCENT_SPREADS[effSlot] + hueJitter * 0.5);
          chroma = clamp(
            (Math.max(profile.baseChroma, 44) *
              SLOT_CHROMA_SCALES[effSlot] *
              panelChromaScale +
              chromaJitter * 0.7) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'focalPop') {
          const isFocal = FOCAL_POP_SLOTS.has(effSlot);
          if (isFocal) {
            hue = normalizeHue(
              focalPopHue + (FOCAL_POP_OFFSETS[effSlot] ?? 0) + hueJitter * 0.5,
            );
            chroma = clamp(
              (Math.max(profile.baseChroma * 1.15, 62) *
                SLOT_CHROMA_SCALES[effSlot] *
                panelChromaScale +
                chromaJitter * 0.5) *
                chromaMult,
              52,
              92,
            );
          } else {
            hue = normalizeHue(seedHue + FOCAL_ANCHOR_OFFSETS[effSlot] + hueJitter * 0.4);
            chroma =
              mode === 'light'
                ? clamp(
                    (clamp(profile.baseChroma * 0.3, 10, 22) * SLOT_CHROMA_SCALES[effSlot] +
                      chromaJitter * 0.25) *
                      chromaMult,
                    8,
                    24,
                  )
                : clamp(
                    (clamp(profile.baseChroma * 0.44, 18, 34) * SLOT_CHROMA_SCALES[effSlot] +
                      chromaJitter * 0.35) *
                      chromaMult,
                    14,
                    42,
                  );
          }
        } else if (paletteStrategy === 'multiCluster') {
          hue = normalizeHue(
            seedHue + clusterDir * MULTI_CLUSTER_OFFSETS[effSlot] + hueJitter * 0.6,
          );
          chroma = clamp(
            (profile.baseChroma * SLOT_CHROMA_SCALES[effSlot] * panelChromaScale +
              chromaJitter * 0.75) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
        } else if (paletteStrategy === 'poline') {
          const pt = polinePoints[effSlot];
          hue = normalizeHue(pt.hue + hueJitter * 0.6);
          chroma = clamp(
            (pt.chroma * (profile.baseChroma / 58) * panelChromaScale + chromaJitter * 0.65) *
              chromaMult,
            profile.minCatChroma,
            profile.maxCatChroma,
          );
          step = clamp((pt.toneShift + 5) * 0.1, 0, 1.15);
        } else {
          // industrial
          hue = normalizeHue(seedHue + (effSlot - 4) * 7 + hueJitter * 0.45);
          const indBase = intensity === 'soft' ? 11 : intensity === 'vivid' ? 21 : 15;
          chroma = clamp(
            (indBase * INDUSTRIAL_CHROMA_MULT[effSlot] + chromaJitter * 0.35) * chromaMult,
            4,
            26,
          );
          step = MONO_CONTRAST_STEPS[effSlot];
        }

        // 明度阶梯改为窗口内的 tone 档位（对比度只作下限），不再是"4.5 + 档位"的比值阶梯
        const ladder = ladderToneForVariation(
          step,
          isMonoLike ? 2.8 : 1.15,
          surfaces,
          mode,
          mode === 'dark' && TOOLS_WHITE_ICON_KEYS.has(key),
          paletteStrategy,
          variation,
        );
        working[key] = formatHctHexAtTargetContrast(
          key,
          hue,
          chroma,
          surfaces,
          cardMinRatio(mode),
          mode,
          lightnessShift,
          ladder,
        );
      }

      enforcePaletteDistinctness(working, surfaces, mode, immutable, {
        lockedSemanticKeys: lockedSemanticSet,
        preserveHueFamily: isMonoLike,
        minAdjacentDeltaE: isMonoLike
          ? PALETTE_POLICY.distinctness.panel.adjacent.mono
          : PALETTE_POLICY.distinctness.panel.adjacent.default,
        minPairDeltaE: isMonoLike
          ? PALETTE_POLICY.distinctness.panel.pair.mono
          : PALETTE_POLICY.distinctness.panel.pair.default,
        targetContrast: cardMinRatio(mode),
        minChromaFloor: mode === 'light' && paletteStrategy === 'focalPop' ? 8 : undefined,
      });
    }

    // 语义/色盲档：红也要跟全盘相衬（彩度贴中位、色相收在朱红区）
    // 色盲档的红由 Okabe-Ito 固定角决定，不参与相衬调整（否则会压掉批间差异）
    if (paletteStrategy === 'semantic' && !replayAnchors) {
      if (!immutable.has('red')) harmonizeRedAnchor(working);
    }

    for (const key of CATEGORY_KEYS) {
      if (immutable.has(key)) continue;
      output[key] = { [mode]: working[key] };
    }
  }

  if (syncAccent) {
    const varStep = Math.abs(Math.trunc(variation));
    let accentHue = seedHue;
    if (paletteStrategy === 'splitComplementary') {
      const scOffsets = [150, 210, 0];
      accentHue = normalizeHue(seedHue + scOffsets[varStep % 3]);
    } else if (paletteStrategy === 'triadic') {
      accentHue = normalizeHue(seedHue + (varStep % 3) * 120);
    } else if (paletteStrategy === 'duoAccent' && varStep % 2 === 1) {
      accentHue = normalizeHue(seedHue + duoPoleGap);
    } else if (paletteStrategy === 'focalPop') {
      accentHue = focalPopHue;
    } else if (paletteStrategy === 'multiCluster' && variation > 0) {
      accentHue = normalizeHue(
        seedHue + MULTI_CLUSTER_OFFSETS[varStep % MULTI_CLUSTER_OFFSETS.length],
      );
    } else if (paletteStrategy === 'warmCool' && varStep % 2 === 1) {
      accentHue = warmCoolSurfaceHue;
    } else if (paletteStrategy === 'analogous' && variation > 0) {
      const aSet = new TemperatureCache(sourceHct).analogous(9, 12);
      accentHue = aSet[varStep % aSet.length]?.hue ?? seedHue;
    } else if (paletteStrategy === 'poline' && variation > 0) {
      const pPts = samplePolineAnchors(seedHue, Math.max(profile.baseChroma, 48), variation);
      accentHue = pPts[varStep % pPts.length]?.hue ?? seedHue;
    }
    accentHue = deflectHueBand(accentHue, 88, 114, 68, 134);
    const accentChroma =
      paletteStrategy === 'industrial'
        ? clamp(22 * chromaMult, 14, 34)
        : mode === 'light' && intensity === 'soft'
          ? clamp(
              Math.max(analogousBaseChroma, profile.accentChroma) * 0.52 * chromaMult,
              28,
              46,
            )
          : clamp(
              Math.max(analogousBaseChroma, profile.accentChroma) * chromaMult,
              34,
              92,
            );
    const solvedAccent =
      mode === 'dark'
        ? solveDarkAccentHex(
            accentHue,
            accentChroma,
            clamp(57 + lightnessShift * 0.35, 51, 61),
            activePageHex,
            surfaces.cardHex,
          )
        : solveLightAccentHex(
            accentHue,
            accentChroma,
            clamp(45 + lightnessShift * 0.45, 30, 54),
            activePageHex,
            surfaces.cardHex,
          );
    output.accent = { [mode]: solvedAccent };
  }

  return output;
}

const recentPanelFingerprints: Record<Mode, Array<ReadonlyArray<[number, number, number]>>> = {
  dark: [],
  light: [],
};

export function resetPanelRollHistory(): void {
  recentPanelFingerprints.dark.length = 0;
  recentPanelFingerprints.light.length = 0;
}

/**
 * 面板「换一批」最远点采样：评估 8 个候选 variation，按 Chamfer Lab 距离挑出离最近 10 轮最远的一组，
 * 让连点「换一批」不重复也不单调；`generatePalette` 本身仍保持纯函数确定性。
 */
export function pickDistinctPanelVariation(
  input: Omit<GenerateInput, 'variation'>,
  candidateCount = 8,
): { variation: number; updates: GeneratedPalette } {
  const mode = input.mode;
  const history = recentPanelFingerprints[mode];
  const tries = history.length === 0 ? 1 : Math.max(1, candidateCount);

  let bestVariation = Math.floor(Math.random() * 1_000_000) + 1;
  let bestUpdates: GeneratedPalette = {};
  let bestFingerprint: ReadonlyArray<[number, number, number]> = [];
  let bestScore = -Infinity;

  for (let i = 0; i < tries; i += 1) {
    const variation = i === 0 ? bestVariation : Math.floor(Math.random() * 1_000_000) + 1;
    const updates = generatePalette({ ...input, variation });
    const fp = CATEGORY_KEYS.map((key) =>
      hexToLab(
        normalizeHex(updates[key]?.[mode] ?? input.theme.colors[key][mode] ?? '') ?? '#5956EB',
      ),
    );
    let score = Infinity;
    if (history.length > 0) {
      for (let h = 0; h < history.length; h += 1) {
        const recencyWeight = history.length - h <= 3 ? 0.85 : 1.0;
        const d = chamferLab(fp, history[h]) * recencyWeight;
        if (d < score) score = d;
      }
    }
    if (i === 0 || score > bestScore) {
      bestScore = score;
      bestVariation = variation;
      bestUpdates = updates;
      bestFingerprint = fp;
    }
  }

  history.push(bestFingerprint);
  if (history.length > 10) history.shift();

  return { variation: bestVariation, updates: bestUpdates };
}
