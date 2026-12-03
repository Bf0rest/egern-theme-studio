import { useState } from 'react';
import { IosIcon } from '../IosIcon';
import type { Mode } from '../../theme/model';

interface SettingsPageProps {
  mode: Mode;
  onToggleMode?: () => void;
}

type ThemeOptionId = 'default' | 'vibrant';

export function SettingsPage({ mode, onToggleMode }: SettingsPageProps) {
  const [selectedTheme, setSelectedTheme] = useState<ThemeOptionId>('default');

  return (
    <div className="phone-page settings-page">
      <h1 className="large-title">Appearance</h1>

      <h2 className="settings-section-heading">Mode</h2>
      <div
        className="ios-card settings-card settings-card--single"
        data-token="secondaryGroupedBackground"
      >
        <button
          type="button"
          className="settings-row"
          onClick={onToggleMode}
          aria-label={`切换深浅模式，当前 ${mode === 'dark' ? 'Dark' : 'Light'}`}
        >
          <span className="settings-row-label">Mode</span>
          <span className="settings-picker-value">
            <span>{mode === 'dark' ? 'Dark' : 'Light'}</span>
            <IosIcon name="chevron_up_chevron_down" size={14} />
          </span>
        </button>
      </div>

      <h2 className="settings-section-heading">Color Theme</h2>
      <div
        className="ios-card settings-card"
        data-token="secondaryGroupedBackground"
      >
        <button
          type="button"
          className="settings-row"
          aria-pressed={selectedTheme === 'default'}
          onClick={() => setSelectedTheme('default')}
        >
          <span className="settings-row-label">Default</span>
          {selectedTheme === 'default' ? (
            <span className="settings-check" data-token="accent">
              <IosIcon name="checkmark" size={17} />
            </span>
          ) : null}
        </button>

        <div className="settings-divider" aria-hidden="true" />

        <button
          type="button"
          className="settings-row"
          aria-pressed={selectedTheme === 'vibrant'}
          onClick={() => setSelectedTheme('vibrant')}
        >
          <span className="settings-row-label">Vibrant</span>
          {selectedTheme === 'vibrant' ? (
            <span className="settings-check" data-token="accent">
              <IosIcon name="checkmark" size={17} />
            </span>
          ) : null}
        </button>

        <div className="settings-divider" aria-hidden="true" />

        <button
          type="button"
          className="settings-row settings-row--action"
          data-token="accent"
        >
          Add Custom Theme
        </button>
      </div>

      <div className="page-safe-spacer" />
    </div>
  );
}
