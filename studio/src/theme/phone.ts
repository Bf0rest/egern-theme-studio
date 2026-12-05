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
  const tabBar = colors.tabBarBackground[mode];

  // iOS 系统语义文本严格跟随当前深/浅外观固定（不随自定义底色反转）。
  const ink = dark ? '#FFFFFF' : '#000000';
  const ink2 = dark ? 'rgba(235, 235, 245, 0.60)' : 'rgba(60, 60, 67, 0.60)';
  const ink3 = dark ? 'rgba(235, 235, 245, 0.30)' : 'rgba(60, 60, 67, 0.30)';

  const tabBarBackground = tabBar
    ? withAlpha(tabBar, dark ? 0.74 : 0.82)
    : dark
      ? 'rgba(36, 36, 40, 0.74)'
      : 'rgba(250, 250, 254, 0.82)';

  const style: PhoneStyle = {
    '--page-bg': page,
    '--root-bg': rootBg,
    '--card-bg': card,
    '--tertiary-bg': tertiary,
    '--tabbar-bg': tabBarBackground,
    '--accent': accent,
    '--indigo': indigo,
    '--page-ink': ink,
    '--page-ink-2': ink2,
    '--page-ink-3': ink3,
    '--card-ink': ink,
    '--card-ink-2': ink2,
    '--card-ink-3': ink3,
    '--tabbar-ink': ink,
    '--tabbar-ink-2': dark ? 'rgba(255, 255, 255, 0.96)' : 'rgba(13, 13, 14, 0.94)',
    '--tabbar-pill': dark ? 'rgba(0, 0, 0, 0.26)' : 'rgba(118, 118, 138, 0.16)',
    '--glass-btn-bg': dark ? 'rgba(38, 38, 42, 0.72)' : 'rgba(255, 255, 255, 0.82)',
    '--glass-rim-shadow': dark
      ? 'inset 0 0.75px 0 rgba(255, 255, 255, 0.34), inset 0 -0.5px 0 rgba(255, 255, 255, 0.12), inset 0.5px 0 0 rgba(255, 255, 255, 0.14), inset -0.5px 0 0 rgba(255, 255, 255, 0.14), 0 8px 22px rgba(0, 0, 0, 0.38)'
      : 'inset 0 0.75px 0 rgba(255, 255, 255, 0.92), inset 0 -0.5px 0 rgba(255, 255, 255, 0.65), 0 0 0 0.5px rgba(0, 0, 0, 0.07), 0 6px 18px rgba(0, 0, 0, 0.08)',
    '--scrim-bg': withAlpha(page, dark ? 0.78 : 0.84),
    '--root-scrim-bg': withAlpha(rootBg, dark ? 0.78 : 0.84),
    '--conn-fill': dark
      ? 'rgba(120, 120, 128, 0.28)'
      : 'rgba(118, 118, 128, 0.14)',
    '--indigo-chart': withAlpha(indigo, CHART_ALPHA),
    '--indigo-pill': withAlpha(indigo, dark ? 0.35 : 0.26),
    '--indigo-track': withAlpha(indigo, dark ? 0.2 : 0.14),
    '--separator': dark
      ? 'rgba(235, 235, 245, 0.135)'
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
