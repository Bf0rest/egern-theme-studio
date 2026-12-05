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
  'M0 78 C3 78 5 72 8 72 C11 72 13 78 18 78 L32 78 C36 78 39 58 43 2 C46 2 48 64 53 68 C57 68 60 22 66 20 C70 20 72 72 75 72 C78 72 80 1 83 1 C86 1 88 76 92 76 C95 76 97 44 100 44 C103 44 106 76 110 76 C113 76 115 30 118 30 C121 30 123 78 128 78 L142 78 C146 78 148 26 151 26 C154 26 156 64 159 64 C162 64 164 49 167 49 C170 49 175 68 179 68 C182 68 184 62 186 62 C188 62 190 73 193 73 C196 73 198 63 200 63 C202 63 204 78 210 78 L224 78 C230 78 235 65 240 65 C246 65 249 42 254 42 C259 42 262 74 266 74 C270 74 273 41 278 41 C283 41 286 71 289 71 C292 71 294 56 297 56 C300 56 303 78 310 78 L320 78';
const UP_LINE =
  'M0 79 C3 79 5 75 8 75 C11 75 13 79 18 79 L32 79 C36 79 39 65 43 65 C47 65 50 78 55 78 C60 78 63 72 67 72 C71 72 74 78 80 78 C85 78 90 75 95 75 C100 75 104 79 112 79 L142 79 C146 79 149 69 152 69 C156 69 159 75 162 75 C166 75 169 70 173 70 C177 70 181 78 188 78 L226 79 C234 79 240 74 247 74 C254 74 260 79 270 79 L320 79';

const DOWN_AREA = `${DOWN_LINE} L320 79.5 L0 79.5 Z`;
const UP_AREA = `${UP_LINE} L320 79.5 L0 79.5 Z`;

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
            viewBox="0 0 320 80"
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
              x2="320"
              y2="0.5"
              className="network-ref-line"
              vectorEffect="non-scaling-stroke"
            />
            <path d={DOWN_AREA} fill="url(#netDownloadFill)" />
            <path d={UP_AREA} fill="url(#netUploadFill)" />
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
            {DNS_DATA.map((slice) => (
              <path
                key={slice.color}
                d={slicePath(slice.start, slice.start + slice.value)}
                fill={`var(--${slice.color}-chart)`}
                stroke="var(--root-bg)"
                strokeWidth="1.4"
                data-token={slice.color}
              />
            ))}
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
