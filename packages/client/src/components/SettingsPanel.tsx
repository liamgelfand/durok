import { MAX_ATTACK_CARDS, MAX_PLAYERS, MIN_PLAYERS, type RulesConfig } from '@durok/engine';
import type { RulesPatch } from '@durok/protocol';

interface SettingsPanelProps {
  settings: RulesConfig;
  /** Only the host may change the rules; everyone else sees them read-only. */
  editable: boolean;
  /** Players already seated: the seat limit cannot go below this. */
  seated: number;
  onChange: (patch: RulesPatch) => void;
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export function SettingsPanel({ settings, editable, seated, onChange }: SettingsPanelProps) {
  if (!editable) {
    return (
      <section className="panel" aria-labelledby="settings-heading">
        <h2 id="settings-heading">Rules</h2>
        <p className="muted">Only the host can change these.</p>
        <dl className="rules">
          <dt>Throw-in</dt>
          <dd>{settings.throwIn ? 'On' : 'Off'}</dd>
          <dt>Transfer</dt>
          <dd>{settings.transfer ? 'On' : 'Off'}</dd>
          <dt>Max players</dt>
          <dd>{settings.players}</dd>
          <dt>Deck</dt>
          <dd>{settings.deckSize} cards</dd>
          <dt>Max cards per attack</dt>
          <dd>{settings.maxAttackCards}</dd>
        </dl>
      </section>
    );
  }

  return (
    <section className="panel" aria-labelledby="settings-heading">
      <h2 id="settings-heading">Rules</h2>
      <div className="field field--check">
        <input
          id="rule-throw-in"
          type="checkbox"
          checked={settings.throwIn}
          onChange={(e) => onChange({ throwIn: e.target.checked })}
        />
        <label htmlFor="rule-throw-in">
          Throw-in <span className="muted">(others may add cards of a rank on the table)</span>
        </label>
      </div>
      <div className="field field--check">
        <input
          id="rule-transfer"
          type="checkbox"
          checked={settings.transfer}
          onChange={(e) => onChange({ transfer: e.target.checked })}
        />
        <label htmlFor="rule-transfer">
          Transfer <span className="muted">(defender may pass the attack on with the same rank)</span>
        </label>
      </div>
      <div className="field">
        <label htmlFor="rule-players">Max players</label>
        <select id="rule-players" value={settings.players} onChange={(e) => onChange({ players: Number(e.target.value) })}>
          {range(MIN_PLAYERS, MAX_PLAYERS).map((n) => (
            <option key={n} value={n} disabled={n < seated}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="rule-deck">Deck</label>
        <select
          id="rule-deck"
          value={settings.deckSize}
          onChange={(e) => onChange({ deckSize: Number(e.target.value) === 52 ? 52 : 36 })}
        >
          <option value={36}>36 cards (6 to Ace)</option>
          <option value={52}>52 cards (2 to Ace)</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="rule-max-attack">Max cards per attack</label>
        <select
          id="rule-max-attack"
          value={settings.maxAttackCards}
          onChange={(e) => onChange({ maxAttackCards: Number(e.target.value) })}
        >
          {range(1, MAX_ATTACK_CARDS).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}
