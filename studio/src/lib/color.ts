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
  const normalized = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(normalized)) return null;
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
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

/** 用 sRGB 通道 + alpha 表达实测混合层，绝不预混成野生实色。 */
export function withAlpha(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return 'rgba(0, 0, 0, 0)';
  const safeAlpha = Math.min(1, Math.max(0, alpha));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number(safeAlpha.toFixed(3))})`;
}

/** 仅用于工作台色卡条上的文字对比色，不用于手机预览。 */
export function contrastInk(hex: string): '#111113' | '#FFFFFF' {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#FFFFFF';
  const luma = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luma > 0.62 ? '#111113' : '#FFFFFF';
}
