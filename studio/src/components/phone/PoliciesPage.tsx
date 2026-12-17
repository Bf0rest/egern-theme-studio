import { IosIcon } from '../IosIcon';

interface NodeDatum {
  name: string;
  mode: string;
  latency: string;
  status: 'ok' | 'timeout';
  selected?: boolean;
}

const NODES: readonly NodeDatum[] = [
  { name: 'Auto-01', mode: 'Smart', latency: '81 ms', status: 'ok', selected: true },
  { name: 'Auto-02', mode: 'Smart', latency: '77 ms', status: 'ok' },
  { name: 'Node-A', mode: 'Smart', latency: '124 ms', status: 'ok' },
  { name: 'Node-B', mode: 'VLESS', latency: '222 ms', status: 'ok' },
  { name: 'Node-C', mode: 'Snell', latency: 'Timeout', status: 'timeout' },
  { name: 'Fallback', mode: 'Select', latency: '79 ms', status: 'ok' },
];

interface PolicyCardDatum {
  name: string;
  selected: string;
}

const COLLAPSED_POLICIES: readonly PolicyCardDatum[] = [
  { name: 'Relay', selected: 'Auto-01' },
  { name: 'Direct', selected: 'DIRECT' },
  { name: 'Media', selected: 'Auto-02' },
  { name: 'Streaming', selected: 'Node-A' },
  { name: 'Search', selected: 'Node-B' },
];

export function PoliciesPage() {
  return (
    <div className="phone-page policies-page">
      <h1 className="large-title">Policies</h1>

      <article className="ios-card policy-card" data-token="secondaryGroupedBackground">
        <div className="policy-card-head">
          <span className="neutral-badge" aria-hidden="true">
            <IosIcon name="circle" size={18} />
          </span>
          <div className="policy-card-titles">
            <span className="policy-card-title">Proxy</span>
            <span className="policy-card-sub">Auto-01</span>
          </div>
          <span
            className="gauge-icon"
            data-token="accent"
            role="img"
            aria-label="延迟测速"
          >
            <IosIcon name="gauge" size={26} />
          </span>
        </div>

        <div className="node-grid">
          {NODES.map((node) => (
            <div
              className={`node-cell${node.selected ? ' is-selected' : ''}`}
              key={node.name}
              data-token={node.selected ? 'indigo' : 'tertiaryGroupedBackground'}
            >
              <span className="node-name">{node.name}</span>
              <div className="node-meta">
                <span className="node-mode">{node.mode}</span>
                <span
                  className={`node-latency node-latency--${node.status}`}
                  data-token={node.status === 'ok' ? 'green' : 'red'}
                >
                  {node.latency}
                </span>
              </div>
            </div>
          ))}
        </div>
      </article>

      <div className="collapsed-policy-list">
        {COLLAPSED_POLICIES.map((policy) => (
          <article
            className="ios-card collapsed-policy"
            key={policy.name}
            data-token="secondaryGroupedBackground"
          >
            <span className="neutral-badge" aria-hidden="true">
              <IosIcon name="circle" size={18} />
            </span>
            <div className="collapsed-policy-titles">
              <span className="policy-card-title">{policy.name}</span>
              <span className="policy-card-sub">{policy.selected}</span>
            </div>
          </article>
        ))}
      </div>

      <div className="page-safe-spacer" aria-hidden="true" />
    </div>
  );
}
