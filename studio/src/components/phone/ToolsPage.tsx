import { Braces } from 'lucide-react';
import type { CategoryKey } from '../../theme/model';
import type { IosIconName } from '../IosIcon';
import { IosIcon } from '../IosIcon';

interface ToolDatum {
  color: CategoryKey;
  title: string;
  icon: IosIconName | 'braces';
}

const TOOLS: readonly ToolDatum[] = [
  { color: 'blue', title: 'Proxy', icon: 'globe' },
  { color: 'green', title: 'Module', icon: 'doc_text' },
  { color: 'orange', title: 'DNS Traffic Control', icon: 'dot_radiowaves_left_right' },
  { color: 'purple', title: 'Scripts', icon: 'braces' },
  { color: 'red', title: 'Rewrite', icon: 'pencil' },
  { color: 'cyan', title: 'Map Local', icon: 'arrow_up_arrow_down' },
  { color: 'indigo', title: 'MITM', icon: 'lock_open' },
  { color: 'teal', title: 'HTTP Captures', icon: 'scope' },
];

export function ToolsPage() {
  return (
    <div className="phone-page tools-page">
      <div className="tool-card-list">
        {TOOLS.map((tool) => (
          <article
            className="ios-card tool-card"
            key={tool.color}
            data-token="secondaryGroupedBackground"
          >
            <span
              className="tool-square"
              style={{ background: `var(--${tool.color})` }}
              data-token={tool.color}
              aria-hidden="true"
            >
              {tool.icon === 'braces' ? (
                <Braces size={16} strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <IosIcon name={tool.icon} size={16} />
              )}
            </span>
            <span className="tool-title">{tool.title}</span>
            <span className="tool-chevron" aria-hidden="true">
              <IosIcon name="chevron_right" size={13} />
            </span>
          </article>
        ))}
      </div>
    </div>
  );
}
