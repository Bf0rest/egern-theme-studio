import { Circle } from 'lucide-react';
import { IosIcon } from '../IosIcon';

interface NodeDatum {
  name: string;
  mode: string;
  selected?: boolean;
}

const NODES: readonly NodeDatum[] = [
  { name: 'Auto-01', mode: 'Smart', selected: true },
  { name: 'Auto-02', mode: 'Smart' },
  { name: 'Node-A', mode: 'Smart' },
  { name: 'Node-B', mode: 'Smart' },
  { name: 'Node-C', mode: 'Smart' },
  { name: 'Fallback', mode: 'Select' },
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
            <Circle size={18} strokeWidth={1.8} />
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
              <span className="node-latency">{node.mode}</span>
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
              <Circle size={17} strokeWidth={1.8} />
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
