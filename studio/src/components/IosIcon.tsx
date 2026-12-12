import { memo, useMemo } from 'react';
import waveformRaw from 'framework7-icons/svg/waveform.svg?raw';
import airplaneRaw from 'framework7-icons/svg/airplane.svg?raw';
import tray2Raw from 'framework7-icons/svg/tray_2.svg?raw';
import gearRaw from 'framework7-icons/svg/gear.svg?raw';
import gaugeRaw from 'framework7-icons/svg/gauge.svg?raw';

import ellipsisCircleRaw from 'framework7-icons/svg/ellipsis_circle.svg?raw';
import plusRaw from 'framework7-icons/svg/plus.svg?raw';
import arrowUpRaw from 'framework7-icons/svg/arrow_up.svg?raw';
import arrowDownRaw from 'framework7-icons/svg/arrow_down.svg?raw';
import globeRaw from 'framework7-icons/svg/globe.svg?raw';
import docTextRaw from 'framework7-icons/svg/doc_text.svg?raw';
import squareFavoritesAltRaw from 'framework7-icons/svg/square_favorites_alt.svg?raw';
import dotRadiowavesRaw from 'framework7-icons/svg/dot_radiowaves_left_right.svg?raw';
import pencilRaw from 'framework7-icons/svg/pencil.svg?raw';
import arrowUpArrowDownRaw from 'framework7-icons/svg/arrow_up_arrow_down.svg?raw';
import lockOpenRaw from 'framework7-icons/svg/lock_open.svg?raw';
import scopeRaw from 'framework7-icons/svg/scope.svg?raw';
import chevronRightRaw from 'framework7-icons/svg/chevron_right.svg?raw';
import chevronLeftRaw from 'framework7-icons/svg/chevron_left.svg?raw';
import checkmarkRaw from 'framework7-icons/svg/checkmark.svg?raw';
import chevronUpChevronDownRaw from 'framework7-icons/svg/chevron_up_chevron_down.svg?raw';
import searchRaw from 'framework7-icons/svg/search.svg?raw';
import lockRaw from 'framework7-icons/svg/lock.svg?raw';
import circleRaw from 'framework7-icons/svg/circle.svg?raw';

const ICONS = {
  waveform: waveformRaw,
  airplane: airplaneRaw,
  tray_2: tray2Raw,
  gear: gearRaw,
  gauge: gaugeRaw,
  square_favorites_alt: squareFavoritesAltRaw,
  ellipsis_circle: ellipsisCircleRaw,
  plus: plusRaw,
  arrow_up: arrowUpRaw,
  arrow_down: arrowDownRaw,
  globe: globeRaw,
  doc_text: docTextRaw,
  dot_radiowaves_left_right: dotRadiowavesRaw,
  pencil: pencilRaw,
  arrow_up_arrow_down: arrowUpArrowDownRaw,
  lock_open: lockOpenRaw,
  scope: scopeRaw,
  chevron_right: chevronRightRaw,
  chevron_left: chevronLeftRaw,
  checkmark: checkmarkRaw,
  chevron_up_chevron_down: chevronUpChevronDownRaw,
  search: searchRaw,
  lock: lockRaw,
  circle: circleRaw,
} as const;

export type IosIconName = keyof typeof ICONS;

interface IosIconProps {
  name: IosIconName;
  size?: number;
  className?: string;
}

const VIEWBOX_OVERRIDES: Partial<Record<IosIconName, string>> = {
  // 原始 SVG 纵向偏移 +1.67，修正 viewBox 使中心圆点严格居中
  dot_radiowaves_left_right: '0 1.67 56 56',
  // '<' 视觉重心偏右，略微左移使圆形按钮内观感居中
  chevron_left: '1.8 0 56 56',
  // waveform 上下留白明显大于其余 Tab 图标，略收紧 viewBox 对齐视觉体量
  waveform: '4 4 48 48',
};

/**
 * framework7-icons 的 SVG 均只含无 fill 的 path（viewBox 56×56）。
 * 通过 ?raw 内联后显式补上 fill="currentColor"，由父级决定 tint。
 */
export const IosIcon = memo(function IosIcon({
  name,
  size = 20,
  className,
}: IosIconProps) {
  const svg = useMemo(() => {
    let raw = (ICONS[name] ?? ICONS.circle).replace(
      '<svg ',
      '<svg fill="currentColor" focusable="false" aria-hidden="true" ',
    );
    const viewBoxOverride = VIEWBOX_OVERRIDES[name];
    if (viewBoxOverride) {
      raw = raw.replace(/viewBox="[^"]+"/, `viewBox="${viewBoxOverride}"`);
    }
    return raw;
  }, [name]);
  return (
    <span
      className={`f7-icon${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size }}
      data-f7-icon={name}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
});
