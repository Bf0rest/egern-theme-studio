import { useEffect, useState } from 'react';
import { mdiAlphaPBoxOutline, mdiPoundBoxOutline } from '@mdi/js';
import type { CategoryKey } from '../../theme/model';
import { IosIcon } from '../IosIcon';

function MdiIcon({ path, size = 14 }: { path: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className="conn-meta-icon"
      focusable="false"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

export type ConnectionFilter =
  | 'HTTP'
  | 'Active'
  | 'Modified'
  | 'Failed'
  | 'Hostname';

const FILTER_CHIPS: readonly ConnectionFilter[] = [
  'HTTP',
  'Active',
  'Modified',
  'Failed',
  'Hostname',
];

type ConnectionStatus = 'active' | 'closed' | 'failed';

interface ConnectionDatum {
  id: number;
  time: string;
  policy: string;
  policyHop?: string;
  encrypted?: boolean;
  host: string;
  tag: string;
  tagColor: CategoryKey;
  latency: string;
  up: string;
  down: string;
  status: ConnectionStatus;
  isHttp?: boolean;
  isModified?: boolean;
}

const CONNECTIONS_DATA: readonly ConnectionDatum[] = [
  {
    id: 34,
    time: '11:00',
    policy: 'DIRECT',
    encrypted: true,
    host: 'api.github.com:443',
    tag: 'TLS',
    tagColor: 'indigo',
    latency: '21 ms',
    up: '7 KB',
    down: '5 KB',
    status: 'closed',
  },
  {
    id: 33,
    time: '11:00',
    policy: 'Auto-01',
    policyHop: 'Node-A',
    encrypted: true,
    host: 'cdn.example.com:443',
    tag: 'GET',
    tagColor: 'blue',
    latency: '38 ms',
    up: '3 KB',
    down: '18 KB',
    status: 'active',
    isHttp: true,
    isModified: true,
  },
  {
    id: 32,
    time: '10:59',
    policy: 'Node-B',
    host: 'time.apple.com:123',
    tag: 'UDP',
    tagColor: 'teal',
    latency: '103 ms',
    up: '48 bytes',
    down: '48 bytes',
    status: 'closed',
  },
  {
    id: 31,
    time: '10:59',
    policy: 'Auto-01',
    encrypted: true,
    host: 'edge-static.example.net:443',
    tag: 'QUIC',
    tagColor: 'purple',
    latency: '42 ms',
    up: '5 KB',
    down: '120 KB',
    status: 'active',
  },
  {
    id: 30,
    time: '10:59',
    policy: 'DIRECT',
    host: '1.1.1.1:853',
    tag: 'TCP',
    tagColor: 'blue',
    latency: '19 ms',
    up: '1.2 KB',
    down: '4.6 KB',
    status: 'closed',
  },
  {
    id: 29,
    time: '10:58',
    policy: 'Node-C',
    encrypted: true,
    host: 'auth.example.org:443',
    tag: 'TLS',
    tagColor: 'indigo',
    latency: '446 ms',
    up: '1 KB',
    down: '0 bytes',
    status: 'failed',
  },
  {
    id: 28,
    time: '10:58',
    policy: 'Node-A',
    host: 'stun.example.net:3478',
    tag: 'STUN',
    tagColor: 'green',
    latency: '64 ms',
    up: '256 bytes',
    down: '192 bytes',
    status: 'active',
  },
];

interface ConnectionsPageProps {
  initialFilter?: ConnectionFilter | null;
}

export function ConnectionsPage({ initialFilter = null }: ConnectionsPageProps) {
  const [activeFilters, setActiveFilters] = useState<ConnectionFilter[]>(() =>
    initialFilter ? [initialFilter] : [],
  );

  useEffect(() => {
    setActiveFilters(initialFilter ? [initialFilter] : []);
  }, [initialFilter]);

  const toggleFilter = (chip: ConnectionFilter) => {
    setActiveFilters((prev) =>
      prev.includes(chip) ? prev.filter((item) => item !== chip) : [...prev, chip],
    );
  };

  const rows = CONNECTIONS_DATA.filter((item) => {
    for (const filter of activeFilters) {
      if (filter === 'Active' && item.status !== 'active') return false;
      if (filter === 'Failed' && item.status !== 'failed') return false;
      if (filter === 'HTTP' && !item.isHttp) return false;
      if (filter === 'Modified' && !item.isModified) return false;
    }
    return true;
  });

  return (
    <div className="phone-page connections-page">
      <h1 className="large-title">Connections</h1>

      <div className="conn-search-bar" role="search">
        <IosIcon name="search" size={17} className="conn-search-icon" />
        <span className="conn-search-placeholder">Search</span>
      </div>

      <div className="conn-filter-strip" role="group" aria-label="连接筛选">
        {FILTER_CHIPS.map((chip) => {
          const active = activeFilters.includes(chip);
          return (
            <button
              key={chip}
              type="button"
              className={`conn-filter-chip${active ? ' is-active' : ''}`}
              data-token={active ? 'accent' : undefined}
              aria-pressed={active}
              onClick={() => toggleFilter(chip)}
            >
              {chip}
            </button>
          );
        })}
      </div>

      <div className="conn-list">
        {rows.map((item) => (
          <div className="conn-row" key={item.id}>
            <div className="conn-row-main">
              <div className="conn-meta-line">
                <span
                  className={`conn-status-dot conn-status-dot--${item.status}`}
                  data-token={
                    item.status === 'active'
                      ? 'green'
                      : item.status === 'failed'
                        ? 'red'
                        : undefined
                  }
                  aria-hidden="true"
                />
                <span className="tabular">{item.time}</span>
                <span className="conn-meta-unit tabular">
                  <MdiIcon path={mdiPoundBoxOutline} size={14} />
                  <span>{item.id}</span>
                </span>
                <span className="conn-meta-unit conn-meta-policy">
                  <MdiIcon path={mdiAlphaPBoxOutline} size={14} />
                  <span>
                    {item.policyHop
                      ? `${item.policy} → ${item.policyHop}`
                      : item.policy}
                  </span>
                </span>
                {item.encrypted ? (
                  <IosIcon name="lock" size={12} className="conn-lock-icon" />
                ) : null}
              </div>

              <div className="conn-host">{item.host}</div>

              <div className="conn-bottom-line">
                <span
                  className="conn-tag"
                  style={{
                    color: `var(--${item.tagColor})`,
                    background: `var(--${item.tagColor}-tag-bg)`,
                  }}
                  data-token={item.tagColor}
                >
                  {item.tag}
                </span>
                <span className="conn-stat tabular">{item.latency}</span>
                <span className="conn-stat tabular">↑ {item.up}</span>
                <span className="conn-stat tabular">↓ {item.down}</span>
              </div>
            </div>

            <span className="conn-chevron" aria-hidden="true">
              <IosIcon name="chevron_right" size={13} />
            </span>
          </div>
        ))}
      </div>

      <div className="page-safe-spacer" aria-hidden="true" />
    </div>
  );
}
