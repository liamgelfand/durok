import { SUITS } from '@durok/engine';
import type { Prefs } from '../prefs.js';
import { SuitIcon } from './SuitIcon.js';

interface PreferencesProps {
  prefs: Prefs;
  onChange: (patch: Partial<Prefs>) => void;
  className?: string;
  /** Shows a "Reset app data" button that runs this. */
  onResetData?: () => void;
}

/** A small gear menu with this device's display settings. */
export function Preferences({ prefs, onChange, className, onResetData }: PreferencesProps) {
  return (
    <details className={['prefs', className ?? ''].filter(Boolean).join(' ')}>
      <summary className="icon-button" aria-label="Display settings">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path
            fillRule="evenodd"
            d="M10.3 2h3.4l.5 2.6 1.8.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.8 2.6.5v3.4l-2.6.5-.8 1.8 1.5 2.2-2.4 2.4-2.2-1.5-1.8.8-.5 2.6h-3.4l-.5-2.6-1.8-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.8L2 13.7v-3.4l2.6-.5.8-1.8-1.5-2.2 2.4-2.4 2.2 1.5 1.8-.8ZM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z" />
        </svg>
      </summary>
      <div className="prefs__panel panel">
        <div className="field field--check">
          <input
            id="pref-four-color"
            type="checkbox"
            checked={prefs.fourColor}
            onChange={(e) => onChange({ fourColor: e.target.checked })}
          />
          <label htmlFor="pref-four-color">Four-colour suits</label>
        </div>
        <div className="field field--check">
          <input id="pref-muted" type="checkbox" checked={prefs.muted} onChange={(e) => onChange({ muted: e.target.checked })} />
          <label htmlFor="pref-muted">Mute sound and vibration</label>
        </div>
        <p className="prefs__preview" aria-hidden="true">
          {SUITS.map((suit) => (
            <SuitIcon key={suit} suit={suit} className={`suit--${suit}`} />
          ))}
        </p>
        {onResetData && (
          <button type="button" className="small-button" onClick={onResetData}>
            Reset app data
          </button>
        )}
      </div>
    </details>
  );
}
