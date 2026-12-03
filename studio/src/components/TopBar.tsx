import { Copy, RotateCcw } from 'lucide-react';
import type { ThemeState } from '../theme/model';
import { ImportDialog } from './ImportDialog';

interface TopBarProps {
  onReset: () => void;
  onImport: (theme: ThemeState) => void;
  onCopy: () => void;
}

export function TopBar({ onReset, onImport, onCopy }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <span className="app-name">Egern Theme Studio</span>
      </div>

      <div className="topbar-right">
        <div
          className="grid-action-bar topbar-action-bar"
          role="group"
          aria-label="主题操作"
        >
          <button
            type="button"
            className="grid-bar-btn"
            onClick={onReset}
            title="还原默认主题"
            aria-label="还原默认主题"
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>还原</span>
          </button>

          <ImportDialog onImport={onImport} triggerClassName="grid-bar-btn" />

          <button
            type="button"
            className="grid-bar-btn is-primary"
            onClick={onCopy}
            title="一键复制主题 JSON"
            aria-label="一键复制主题 JSON"
          >
            <Copy size={14} aria-hidden="true" />
            <span>复制 JSON</span>
          </button>
        </div>
      </div>
    </header>
  );
}
