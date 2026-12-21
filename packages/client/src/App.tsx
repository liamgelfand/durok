import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PlayerId } from '@durok/engine';
import type { RoomClient } from './client.js';
import type { PrefsStore } from './prefs.js';
import { useReducedMotion } from './motion/reduced.js';
import { useSequenced } from './motion/useSequenced.js';
import { shareLink } from './config.js';
import { resetAppData } from './reset.js';
import { urlFor } from './route.js';
import { screenFor } from './state.js';
import { ConnectionBar } from './components/ConnectionBar.js';
import { GameOver } from './components/GameOver.js';
import { Home } from './components/Home.js';
import { Lobby } from './components/Lobby.js';
import { Preferences } from './components/Preferences.js';
import { Table } from './components/Table.js';

interface AppProps {
  client: RoomClient;
  prefs: PrefsStore;
  inviteCode: string;
}

const PACE = { stepMs: 260, maxBacklog: 3 } as const;
const PACE_REDUCED = { stepMs: 0, maxBacklog: 1 } as const;

export function App({ client, prefs, inviteCode }: AppProps) {
  const state = useSyncExternalStore(client.subscribe, client.getState);
  const display = useSyncExternalStore(prefs.subscribe, prefs.getState);
  const [creating, setCreating] = useState(false);
  const reduced = useReducedMotion();
  // Rapid server updates replay in order, a beat apart; with reduced motion they show immediately.
  const { shown: game, catchUp } = useSequenced(state.game, reduced ? PACE_REDUCED : PACE);

  useEffect(() => {
    client.resume();
    // Retry straight away when the network or the tab comes back instead of waiting out the backoff.
    const wake = () => {
      if (document.visibilityState !== 'visible') return;
      const { status } = client.getState();
      if (status === 'reconnecting' || status === 'unreachable') client.reconnectNow();
    };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [client]);

  // Keep the address bar on the room we are in: /room/CODE inside one, / after leaving (a failed join leaves it alone).
  const code = state.room?.code ?? state.session?.code ?? null;
  const wasInRoom = useRef(false);
  useEffect(() => {
    if (!code && !wasInRoom.current) return;
    wasInRoom.current = code !== null;
    const url = urlFor(code, window.location);
    if (url) window.history.replaceState(null, '', url);
  }, [code]);
  // Browser back to a non-room URL while in a room acts like leaving it.
  useEffect(() => {
    const onPop = () => {
      const current = client.getState().room?.code;
      if (current && urlFor(current, window.location)) client.leave();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [client]);

  const screen = screenFor(state);
  const { room, result } = state;
  const nameOf = (id: PlayerId) => room?.players.find((p) => p.id === id)?.name ?? 'A player who left';
  const leave = () => {
    client.leave();
    // Always back to the start, even if the address bar was still on a dead /room/CODE.
    window.history.replaceState(null, '', '/');
  };
  const reset = () => {
    client.leave();
    void resetAppData();
  };
  const menu = <Preferences prefs={display} onChange={(patch) => prefs.update(patch)} onResetData={reset} />;

  async function create(name: string) {
    setCreating(true);
    await client.createRoom(name);
    setCreating(false);
  }

  return (
    <LazyMotion features={domMax}>
    <MotionConfig reducedMotion="user">
    <div
      className={`app${display.fourColor ? ' four-color' : ''}`}
      // Input always acts on the newest state: skip any animation backlog before the tap or key press is handled.
      onPointerDownCapture={catchUp}
      onKeyDownCapture={catchUp}
    >
      <ConnectionBar status={state.status} attempt={state.attempt} onRetry={() => client.reconnectNow()} onLeave={leave} />

      {state.error && (
        <div className="toast" role="alert">
          <span>{state.error.message}</span>
          <button type="button" className="small-button" aria-label="Dismiss message" onClick={() => client.dismissError()}>
            ✕
          </button>
        </div>
      )}

      {screen !== 'table' && <div className="topbar">{menu}</div>}

      {screen === 'home' && (
        <Home
          initialName={client.savedName}
          initialCode={inviteCode}
          busy={creating}
          onCreate={(name) => void create(name)}
          onJoin={(code, name) => client.join(code, name)}
        />
      )}

      {screen === 'joining' && (
        <main className="screen joining">
          <p role="status">
            {state.session ? `Rejoining room ${state.session.code}…` : `Joining room ${state.pending?.code ?? ''}…`}
          </p>
          <button type="button" className="pill" onClick={leave}>
            Cancel
          </button>
        </main>
      )}

      {screen === 'lobby' && room && (
        <Lobby
          room={room}
          link={shareLink(room.code)}
          onReady={(ready) => client.setReady(ready)}
          onStart={() => client.startGame()}
          onUpdateSettings={(patch) => client.updateSettings(patch)}
          onLeave={leave}
        />
      )}

      {screen === 'table' && room && (
        <>
          {game ? (
            <Table
              view={game.view}
              legalActions={game.legalActions}
              players={room.players}
              onAction={(action) => client.act(action)}
              menu={menu}
              onLeave={leave}
              muted={display.muted}
            />
          ) : (
            <main className="screen">
              <button type="button" className="pill pill--ghost" onClick={leave}>
                Leave
              </button>
            </main>
          )}
          {result && (
            <GameOver
              result={result}
              you={room.you}
              nameOf={nameOf}
              onPlayAgain={() => {
                client.setReady(true);
                client.dismissResult();
              }}
              onLeave={leave}
            />
          )}
        </>
      )}
    </div>
    </MotionConfig>
    </LazyMotion>
  );
}
