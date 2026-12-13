import { Hct, argbFromHex } from '@material/material-color-utilities';
import type { Mode, ThemeState } from './model';
import { surfaceFingerprint, type SlotAnchors } from './generator';

/**
 * 配色器每一次求解都属于三种状态之一：
 * - trace：来自一次一键配色（有锚点且表面没被手改）→ 首帧原样复现
 * - derived：有配方（种子可靠）但表面被改过，或锚点已失效 → 按当前表面重解
 * - free：没有任何配方（导入 / 他人主题）→ 从主题自身的 accent 反推主色相
 */
export type SolveKind = 'trace' | 'derived' | 'free';

export interface SolveContext {
  kind: SolveKind;
  /** 主色相（HCT hue），面板的滑杆与法则都围绕它展开 */
  seedHue: number;
  /** 只有 trace 才非空：可直接复现的锚点 */
  anchors: SlotAnchors | null;
}

const FALLBACK_SEED_HEX = '#5956EB';
/** 低于这个彩度的色相没有意义（灰的近 hue 是噪声） */
const MIN_HUE_CHROMA = 6;

export function hexHue(hex: string | null | undefined): number | null {
  if (!hex) return null;
  try {
    const hct = Hct.fromInt(argbFromHex(hex));
    return Number.isFinite(hct.hue) ? hct.hue : null;
  } catch {
    return null;
  }
}

/**
 * 无配方时的主色推断：accent → groupedBackground → background。
 * 只在彩度足够时采用，避免把纯灰色相当主色。
 */
export function inferSeedHex(colors: ThemeState['colors'], mode: Mode): string {
  const candidates = [
    colors.accent?.[mode],
    colors.groupedBackground?.[mode],
    colors.background?.[mode],
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const hue = hexHue(candidate);
    if (hue === null) continue;
    try {
      if (Hct.fromInt(argbFromHex(candidate)).chroma >= MIN_HUE_CHROMA) {
        return candidate;
      }
    } catch {
      // 非法 hex：跳过
    }
  }
  return FALLBACK_SEED_HEX;
}

export function resolveSolveContext(args: {
  colors: ThemeState['colors'];
  mode: Mode;
  anchors?: SlotAnchors | null;
  /** 配方的种子（有配方时传 controls.customSeed）；无配方传 null */
  recipeSeedHex?: string | null;
}): SolveContext {
  const { colors, mode, anchors, recipeSeedHex } = args;
  const accentHue = hexHue(colors.accent?.[mode]);

  const anchorSeedMatches =
    !anchors?.seedHex ||
    (typeof recipeSeedHex === 'string' &&
      anchors.seedHex.toUpperCase() === recipeSeedHex.trim().toUpperCase());

  if (
    anchors &&
    anchors.surfacesHash === surfaceFingerprint(colors) &&
    anchorSeedMatches
  ) {
    return { kind: 'trace', seedHue: accentHue ?? 254, anchors };
  }

  if (recipeSeedHex) {
    return {
      kind: 'derived',
      seedHue: hexHue(recipeSeedHex) ?? accentHue ?? 254,
      anchors: null,
    };
  }

  return {
    kind: 'free',
    seedHue: hexHue(inferSeedHex(colors, mode)) ?? accentHue ?? 254,
    anchors: null,
  };
}
