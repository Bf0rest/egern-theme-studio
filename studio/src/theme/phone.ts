import type { CSSProperties } from 'react';
import type { Mode, ThemeState } from './model';
import { CATEGORY_KEYS } from './model';
import { withAlpha } from '../lib/color';

export type PhoneStyle = CSSProperties & Record<`--${string}`, string>;

const CHART_ALPHA = 0.91;

function solid(value: string | null, fallback: string): string {
  return value ?? fallback;
}

export function buildPhoneStyle(theme: ThemeState, mode: Mode): PhoneStyle {
  const { colors } = theme;
  const dark = mode === 'dark';
  const page = solid(colors.groupedBackground[mode], dark ? '#000000' : '#F2F2F7');
  const rootBg = solid(colors.background[mode], dark ? '#000000' : '#FFFFFF');
  const card = solid(colors.secondaryGroupedBackground[mode], page);
  const tertiary = solid(colors.tertiaryGroupedBackground[mode], card);
  const accent = solid(colors.accent[mode], '#5956EB');
  const indigo = solid(colors.indigo[mode], accent);

  // iOS 系统语义文本严格跟随当前深/浅外观固定（不随自定义底色反转）。
  const ink = dark ? '#FFFFFF' : '#000000';
  const ink2 = dark ? 'rgba(235, 235, 245, 0.60)' : 'rgba(60, 60, 67, 0.60)';
  const ink3 = dark ? 'rgba(235, 235, 245, 0.30)' : 'rgba(60, 60, 67, 0.30)';

  const style: PhoneStyle = {
    '--page-bg': page,
    '--root-bg': rootBg,
    '--card-bg': card,
    '--tertiary-bg': tertiary,
    '--accent': accent,
    '--indigo': indigo,
    '--lg-fill': accent,
    '--lg-foreground': ink,
    '--page-ink': ink,
    '--page-ink-2': ink2,
    '--page-ink-3': ink3,
    '--card-ink': ink,
    '--card-ink-2': ink2,
    '--card-ink-3': ink3,
    '--tabbar-ink': ink,
    '--tabbar-ink-2': dark ? 'rgba(255, 255, 255, 0.96)' : 'rgba(13, 13, 14, 0.94)',
    '--tabbar-pill': dark ? 'rgba(0, 0, 0, 0.26)' : 'rgba(118, 118, 138, 0.16)',
    '--scrim-bg': withAlpha(page, dark ? 0.78 : 0.84),
    '--root-scrim-bg': withAlpha(rootBg, dark ? 0.78 : 0.84),
    '--conn-fill': dark
      ? 'rgba(120, 120, 128, 0.28)'
      : 'rgba(118, 118, 128, 0.14)',
    '--indigo-chart': withAlpha(indigo, CHART_ALPHA),
    '--indigo-pill': withAlpha(indigo, dark ? 0.35 : 0.26),
    '--indigo-track': withAlpha(indigo, dark ? 0.2 : 0.14),
    '--separator': dark
      ? 'rgba(84, 84, 88, 0.50)'
      : 'rgba(60, 60, 67, 0.123)',
    '--on-accent': '#FFFFFF',
  };

  const tagAlpha = dark ? 0.2 : 0.12;
  for (const key of CATEGORY_KEYS) {
    const color = solid(colors[key][mode], accent);
    style[`--${key}`] = color;
    style[`--${key}-chart`] = withAlpha(color, CHART_ALPHA);
    style[`--${key}-tag-bg`] = withAlpha(color, tagAlpha);
  }

  return style;
}
