import { normalizeHex } from '../theme/model';

export interface RgbChannels {
  r: number;
  g: number;
  b: number;
}

export interface HslChannels {
  h: number;
  s: number;
  l: number;
}

function hexToRgb(hex: string): RgbChannels | null {
  const normalized = normalizeHex(hex);
  if (!normalized) return null;
  const body = normalized.slice(1);
  return {
    r: Number.parseInt(body.slice(0, 2), 16),
    g: Number.parseInt(body.slice(2, 4), 16),
    b: Number.parseInt(body.slice(4, 6), 16),
  };
}

export function hexToHsl(hex: string): HslChannels {
  const rgb = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 };
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (delta > 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) {
      h = ((g - b) / delta) % 6;
    } else if (max === g) {
      h = (b - r) / delta + 2;
    } else {
      h = (r - g) / delta + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  return {
    h: Math.round(h) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const safeH = ((h % 360) + 360) % 360;
  const safeS = Math.min(100, Math.max(0, s)) / 100;
  const safeL = Math.min(100, Math.max(0, l)) / 100;

  const c = (1 - Math.abs(2 * safeL - 1)) * safeS;
  const x = c * (1 - Math.abs(((safeH / 60) % 2) - 1));
  const m = safeL - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (safeH < 60) {
    r = c; g = x; b = 0;
  } else if (safeH < 120) {
    r = x; g = c; b = 0;
  } else if (safeH < 180) {
    r = 0; g = c; b = x;
  } else if (safeH < 240) {
    r = 0; g = x; b = c;
  } else if (safeH < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }

  const toHex = (value: number) =>
    Math.round((value + m) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** WCAG 2.1 sRGB 单通道线性化（0-255 → 相对亮度分量）。 */
function srgbChannelToLinear(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : Math.pow((normalized + 0.055) / 1.055, 2.4);
}

/** WCAG 2.1 相对亮度，非法 HEX 按 #000000 处理。 */
export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 };
  const r = srgbChannelToLinear(rgb.r);
  const g = srgbChannelToLinear(rgb.g);
  const b = srgbChannelToLinear(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 标准 WCAG 2.1 对比度（1:1 - 21:1），任意顺序传入前景/背景结果一致。 */
export function contrastRatio(hexA: string, hexB: string): number {
  const lumaA = relativeLuminance(hexA);
  const lumaB = relativeLuminance(hexB);
  const lighter = Math.max(lumaA, lumaB);
  const darker = Math.min(lumaA, lumaB);
  return (lighter + 0.05) / (darker + 0.05);
}

/** 用 sRGB 通道 + alpha 表达实测混合层，绝不预混成野生实色。 */
export function withAlpha(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) {
    console.warn(
      `[color] withAlpha 收到无法解析的颜色 ${JSON.stringify(hex)}，已回退为原色。`,
    );
    return hex.trim().length > 0 ? hex : '#000000';
  }
  const safeAlpha = Math.min(1, Math.max(0, alpha));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number(safeAlpha.toFixed(3))})`;
}

/**
 * 仅用于工作台色卡条上的文字对比色，不用于手机预览。
 * 以真实 WCAG 对比度在白色与近黑色之间取更易读的一侧。
 */
export function contrastInk(hex: string): '#111113' | '#000000' | '#FFFFFF' {
  if (!hexToRgb(hex)) return '#FFFFFF';
  const whiteRatio = contrastRatio(hex, '#FFFFFF');
  const inkRatio = contrastRatio(hex, '#111113');
  const best = inkRatio > whiteRatio ? '#111113' : '#FFFFFF';
  if (Math.max(whiteRatio, inkRatio) >= 4.5) return best;
  // 极少数中明度色（如 #3073F1）对这两个候选的较大值仍略低于 4.5:1，
  // 此时退到纯黑以保证任意颜色都有 ≥ 4.5:1 的可读前景。
  return contrastRatio(hex, '#000000') > whiteRatio ? '#000000' : '#FFFFFF';
}
