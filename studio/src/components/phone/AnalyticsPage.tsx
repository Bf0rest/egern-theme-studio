import type { CategoryKey } from '../../theme/model';
import { IosIcon } from '../IosIcon';
import type { ConnectionFilter } from './ConnectionsPage';

interface AnalyticsPageProps {
  onOpenConnections?: (filter?: ConnectionFilter) => void;
}

interface PolicyDatum {
  color: CategoryKey;
  label: string;
  value: number;
}

const POLICY_DATA: readonly PolicyDatum[] = [
  { color: 'blue', label: 'DIRECT', value: 48 },
  { color: 'green', label: 'AI', value: 2 },
  { color: 'orange', label: '通用策略', value: 2 },
  { color: 'purple', label: 'AppStore', value: 2 },
  { color: 'red', label: 'Meta', value: 12 },
  { color: 'cyan', label: 'Google', value: 3 },
  { color: 'indigo', label: 'YouTube', value: 5 },
  { color: 'teal', label: 'Telegram', value: 20 },
  { color: 'yellow', label: 'Other', value: 6 },
];

interface RuleDatum {
  hits: string;
  name: string;
  target: string;
  progress: number;
}

const RULE_DATA: readonly RuleDatum[] = [
  { hits: '1.1K', name: 'CN_Domain', target: 'DIRECT', progress: 84 },
  { hits: '408', name: 'Meta', target: 'Meta', progress: 63 },
  { hits: '232', name: 'CN', target: 'DIRECT', progress: 48 },
  { hits: '93', name: 'AI', target: 'AI', progress: 28 },
];

interface HostDatum {
  host: string;
  color: CategoryKey;
  width: number;
  size: string;
}

const HOST_DATA: readonly HostDatum[] = [
  { host: '1.1.1.1', color: 'blue', width: 42, size: '2.2 MB' },
  { host: '8.8.8.8', color: 'green', width: 39, size: '2.1 MB' },
  { host: 'cdn.example.com', color: 'orange', width: 38, size: '2.1 MB' },
  { host: 'api.github.com', color: 'purple', width: 17, size: '781 KB' },
  { host: 'edge-static-01.example.net', color: 'red', width: 13, size: '635 KB' },
];

interface DnsDatum {
  color: CategoryKey;
  label: string;
  countText: string;
  value: number;
  start: number;
}

const DNS_DATA: readonly DnsDatum[] = [
  { color: 'blue', label: 'Bootstrap', countText: '5 (8.93%)', value: 8.93, start: 0 },
  { color: 'green', label: 'Upstreams01', countText: '43 (76.79%)', value: 76.79, start: 8.93 },
  { color: 'orange', label: 'Upstreams02', countText: '8 (14.29%)', value: 14.29, start: 85.72 },
];

const DOWN_LINE =
  'M0 78 C3 78 5 72 8.5 72 C11.5 72 14 78 19 78 L34 78 C38 78 41 3.5 45 3.5 C48.5 3.5 51 68 56 68 C60 68 64 20 70 20 C74 20 76 72 79 72 C82 72 84.5 2.5 87.5 2.5 C90.5 2.5 93 76 97 76 C100 76 102.5 44 105.5 44 C109 44 112 76 116 76 C119.5 76 121.5 30 124.5 30 C128 30 130 78 135 78 L150 78 C154 78 156.5 26 159.5 26 C162.5 26 165 64 168 64 C171 64 173.5 49 176.5 49 C180 49 185 68 189 68 C192 68 194 62 196.5 62 C198.5 62 201 73 204 73 C207 73 209 63 211 63 C213.5 63 215.5 78 222 78 L236.5 78 C243 78 248 65 253.5 65 C260 65 263 42 268 42 C273.5 42 276.5 74 281 74 C285 74 288.5 41 293.5 41 C299 41 302 71 305 71 C308.5 71 310.5 56 314 56 C317 56 320 78 327.5 78 L338 78';
const UP_LINE =
  'M0 79 C3 79 5 75 8.5 75 C11.5 75 14 79 19 79 L34 79 C38 79 41 65 45.5 65 C49.5 65 53 78 58 78 C63.5 78 66.5 72 71 72 C75 72 78 78 84.5 78 C90 78 95 75 100.5 75 C105.5 75 110 79 118.5 79 L150 79 C154 79 157.5 69 160.5 69 C165 69 168 75 171 75 C175.5 75 178.5 70 183 70 C187 70 191 78 198.5 78 L238.5 79 C247 79 253.5 74 261 74 C268.5 74 274.5 79 285 79 L338 79';

const DOWN_AREA = `${DOWN_LINE} L338 79.5 L0 79.5 Z`;
const UP_AREA = `${UP_LINE} L338 79.5 L0 79.5 Z`;

function slicePath(startPercent: number, endPercent: number): string {
  const cx = 56;
  const cy = 56;
  const radius = 50;
  const startAngle = (startPercent / 100) * Math.PI * 2 - Math.PI / 2;
  const endAngle = (endPercent / 100) * Math.PI * 2 - Math.PI / 2;
  const x0 = cx + radius * Math.cos(startAngle);
  const y0 = cy + radius * Math.sin(startAngle);
  const x1 = cx + radius * Math.cos(endAngle);
  const y1 = cy + radius * Math.sin(endAngle);
  const largeArc = endPercent - startPercent > 50 ? 1 : 0;
  return `M ${cx} ${cy} L ${x0.toFixed(3)} ${y0.toFixed(3)} A ${radius} ${radius} 0 ${largeArc} 1 ${x1.toFixed(3)} ${y1.toFixed(3)} Z`;
}

function dividerEndpoint(percent: number): { x: number; y: number } {
  const angle = (percent / 100) * Math.PI * 2 - Math.PI / 2;
  return {
    x: 56 + 50 * Math.cos(angle),
    y: 56 + 50 * Math.sin(angle),
  };
}

export function AnalyticsPage({ onOpenConnections }: AnalyticsPageProps) {
  return (
    <div className="phone-page analytics-page">
      <h1 className="large-title">Analytics</h1>

      <div className="stat-grid">
        <button
          type="button"
          className="ios-card stat-card stat-card--interactive"
          data-token="secondaryGroupedBackground"
          onClick={() => onOpenConnections?.()}
        >
          <span className="stat-label">All</span>
          <strong className="stat-value tabular">332</strong>
        </button>
        <button
          type="button"
          className="ios-card stat-card stat-card--interactive"
          data-token="secondaryGroupedBackground"
          onClick={() => onOpenConnections?.('Active')}
        >
          <span className="stat-label">Active</span>
          <strong className="stat-value tabular">32</strong>
        </button>
      </div>

      <h2 className="section-heading">Network</h2>
      <article className="ios-card network-card" data-token="secondaryGroupedBackground">
        <div className="network-stats-row">
          <div className="network-stat">
            <span
              className="network-arrow"
              style={{ background: 'var(--green)' }}
              data-token="green"
            >
              <IosIcon name="arrow_up" size={10} />
            </span>
            <div className="network-stat-text">
              <strong className="tabular">10 KB/s</strong>
              <span className="tabular">1.1 MB</span>
            </div>
          </div>
          <div className="network-stat">
            <span
              className="network-arrow"
              style={{ background: 'var(--blue)' }}
              data-token="blue"
            >
              <IosIcon name="arrow_down" size={10} />
            </span>
            <div className="network-stat-text">
              <strong className="tabular">30 KB/s</strong>
              <span className="tabular">9.6 MB</span>
            </div>
          </div>
        </div>

        <div className="network-chart-wrap">
          <span className="network-peak tabular">938 KB/s</span>
          <svg
            className="network-chart"
            viewBox="0 0 338 80"
            preserveAspectRatio="none"
            role="img"
            aria-label="上传与下载速率曲线"
          >
            <defs>
              <linearGradient id="netDownloadFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.42" />
                <stop offset="100%" stopColor="var(--blue)" stopOpacity="0.04" />
              </linearGradient>
              <linearGradient id="netUploadFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--green)" stopOpacity="0.38" />
                <stop offset="100%" stopColor="var(--green)" stopOpacity="0.04" />
              </linearGradient>
            </defs>
            <path d={DOWN_AREA} fill="url(#netDownloadFill)" />
            <path d={UP_AREA} fill="url(#netUploadFill)" />
            <line
              x1="0.5"
              y1="0.5"
              x2="0.5"
              y2="79.5"
              className="network-axis-line"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1="0"
              y1="0.5"
              x2="338"
              y2="0.5"
              className="network-ref-line"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={DOWN_LINE}
              fill="none"
              stroke="var(--blue)"
              strokeWidth="1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={UP_LINE}
              fill="none"
              stroke="var(--green)"
              strokeWidth="1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </article>

      <h2 className="section-heading">Policy</h2>
      <article className="ios-card policy-card-block" data-token="secondaryGroupedBackground">
        <div className="policy-bar" aria-label="9 段策略分布">
          {POLICY_DATA.map((item) => (
            <span
              key={item.color}
              className="policy-segment"
              style={{
                width: `${item.value}%`,
                background: `var(--${item.color}-chart)`,
              }}
              data-token={item.color}
            />
          ))}
        </div>
        <div className="policy-total tabular">10.7 MB</div>
        <div className="policy-legend">
          {POLICY_DATA.map((item) => (
            <span className="policy-legend-item" key={item.color}>
              <span
                className="legend-dot"
                style={{ background: `var(--${item.color}-chart)` }}
                data-token={item.color}
              />
              <span className="legend-label">{item.label}</span>
            </span>
          ))}
        </div>
      </article>

      <h2 className="section-heading">Rule</h2>
      <div className="rule-strip">
        {RULE_DATA.map((rule) => (
          <button
            type="button"
            className="ios-card rule-card rule-card--interactive"
            key={rule.name}
            data-token="secondaryGroupedBackground"
            onClick={() => onOpenConnections?.()}
          >
            <div
              className="rule-ring-shell"
              data-token="indigo"
              aria-label={`${rule.name} 命中 ${rule.hits}`}
            >
              <svg viewBox="0 0 64 64" className="rule-ring" aria-hidden="true">
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke="var(--indigo-track)"
                  strokeWidth="5.2"
                />
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke="var(--indigo-chart)"
                  strokeWidth="5.2"
                  strokeLinecap="round"
                  pathLength={100}
                  strokeDasharray={`${rule.progress} 100`}
                  transform="rotate(-90 32 32)"
                />
              </svg>
              <span className="rule-hits tabular">{rule.hits}</span>
            </div>
            <span className="rule-name">{rule.name}</span>
            <span className="rule-target">{rule.target}</span>
          </button>
        ))}
      </div>

      <h2 className="section-heading" data-section="hostname">Hostname</h2>
      <article className="ios-card hostname-card" data-token="secondaryGroupedBackground">
        <div className="hostname-list">
          {HOST_DATA.map((item) => (
            <div className="hostname-row" key={item.host}>
              <div className="hostname-line">
                <span className="hostname-name">{item.host}</span>
                <span className="hostname-size tabular">{item.size}</span>
              </div>
              <div
                className="hostname-track"
                data-token="tertiaryGroupedBackground"
              >
                <span
                  className="hostname-fill"
                  style={{
                    width: `${item.width}%`,
                    background: `var(--${item.color}-chart)`,
                  }}
                  data-token={item.color}
                />
              </div>
            </div>
          ))}
        </div>
      </article>

      <h2 className="section-heading">DNS</h2>
      <article className="ios-card dns-card" data-token="secondaryGroupedBackground">
        <div className="dns-layout">
          <svg
            viewBox="0 0 112 112"
            className="dns-chart"
            role="img"
            aria-label="DNS 3 段饼图"
          >
            <defs>
              <clipPath id="dnsPieClip">
                <circle cx="56" cy="56" r="50" />
              </clipPath>
            </defs>
            {DNS_DATA.map((slice) => (
              <path
                key={slice.color}
                d={slicePath(slice.start, slice.start + slice.value)}
                fill={`var(--${slice.color}-chart)`}
                data-token={slice.color}
              />
            ))}
            <g clipPath="url(#dnsPieClip)">
              {DNS_DATA.map((slice) => {
                const end = dividerEndpoint(slice.start);
                return (
                  <line
                    key={slice.color}
                    x1="56"
                    y1="56"
                    x2={end.x.toFixed(3)}
                    y2={end.y.toFixed(3)}
                    stroke="var(--root-bg)"
                    strokeWidth="0.9"
                  />
                );
              })}
            </g>
          </svg>
          <div className="dns-legend">
            {DNS_DATA.map((slice) => (
              <div className="dns-legend-row" key={slice.color}>
                <span
                  className="legend-dot"
                  style={{ background: `var(--${slice.color}-chart)` }}
                  data-token={slice.color}
                />
                <span className="dns-legend-label">{slice.label}</span>
                <span className="dns-legend-count tabular">{slice.countText}</span>
              </div>
            ))}
          </div>
        </div>
      </article>

      <p className="uptime-text tabular">Uptime: 1m 23s</p>

      <div className="page-safe-spacer" aria-hidden="true" />
    </div>
  );
}
