import { useState } from 'react';
import type { RoomState, RulesPatch } from '@durok/protocol';
import { startBlocker } from '../play.js';
import { SettingsPanel } from './SettingsPanel.js';

interface LobbyProps {
  room: RoomState;
  /** URL that opens the join form for this room. */
  link: string;
  onReady: (ready: boolean) => void;
  onStart: () => void;
  onUpdateSettings: (patch: RulesPatch) => void;
  onLeave: () => void;
}

export function Lobby({ room, link, onReady, onStart, onUpdateSettings, onLeave }: LobbyProps) {
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === room.you;
  const me = room.players.find((p) => p.id === room.you);
  const blocker = startBlocker(room);

  async function share() {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'durok', text: `Join my Durak game, room ${room.code}`, url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Share sheet dismissed or clipboard blocked; the code is on screen anyway.
    }
  }

  return (
    <main className="screen lobby">
      <section className="panel room-code" aria-labelledby="room-heading">
        <div>
          <h1 id="room-heading">
            <span className="room-code__label">Room</span> <span className="code">{room.code}</span>
          </h1>
          <p className="role-line">
            {isHost ? "You're the host: set the rules and start the game." : 'You joined as a guest. The host sets the rules.'}
          </p>
        </div>
        <button type="button" className="pill" onClick={share}>
          {copied ? 'Link copied' : 'Share invite link'}
        </button>
      </section>

      <section className="panel" aria-labelledby="players-heading">
        <h2 id="players-heading">
          Players ({room.players.length}/{room.settings.players})
        </h2>
        <ul className="players">
          {room.players.map((p) => (
            <li key={p.id} className={p.connected ? '' : 'offline'}>
              <span className="player-name">
                {p.name}
                {p.id === room.you && ' (you)'}
                {p.id === room.hostId && <span className="badge">host</span>}
                {!p.connected && <span className="badge badge--muted">offline</span>}
              </span>
              <span className={`ready-chip${p.ready ? ' ready-chip--ready' : ''}`}>{p.ready ? 'Ready' : 'Not ready'}</span>
            </li>
          ))}
        </ul>
        <div className="actions">
          <button type="button" className={`pill${me?.ready ? '' : ' pill--primary'}`} onClick={() => onReady(!me?.ready)}>
            {me?.ready ? 'Not ready' : "I'm ready"}
          </button>
          {isHost && (
            <button type="button" className="pill pill--primary" disabled={blocker !== null} aria-describedby="start-hint" onClick={onStart}>
              Start game
            </button>
          )}
        </div>
        <p id="start-hint" className="muted" role="status">
          {blocker ?? (isHost ? 'Everyone is ready.' : 'Everyone is ready. Waiting for the host to start.')}
        </p>
      </section>

      <SettingsPanel settings={room.settings} editable={isHost} seated={room.players.length} onChange={onUpdateSettings} />

      <button type="button" className="link-button" onClick={onLeave}>
        Leave room
      </button>
    </main>
  );
}
