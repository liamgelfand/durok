import { useEffect, useState, useSyncExternalStore } from 'react';
import type { PlayerId } from '@durok/engine';
import type { RoomClient } from './client.js';
import { shareLink } from './config.js';
import { screenFor } from './state.js';
import { ConnectionBar } from './components/ConnectionBar.js';
import { GameOver } from './components/GameOver.js';
import { Home } from './components/Home.js';
import { Lobby } from './components/Lobby.js';
import { Table } from './components/Table.js';

export function App({ client, inviteCode }: { client: RoomClient; inviteCode: string }) {
  const state = useSyncExternalStore(client.subscribe, client.getState);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    client.resume();
    // Retry straight away when the network or the tab comes back instead of waiting out the backoff.
    const wake = () => {
      if (document.visibilityState === 'visible' && client.getState().status === 'reconnecting') client.reconnectNow();
    };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [client]);

  const screen = screenFor(state);
  const { room, game, result } = state;
  const nameOf = (id: PlayerId) => room?.players.find((p) => p.id === id)?.name ?? 'A player who left';
  const leave = () => client.leave();

  async function create(name: string) {
    setCreating(true);
    await client.createRoom(name);
    setCreating(false);
  }

  return (
    <div className="app">
      <ConnectionBar status={state.status} attempt={state.attempt} onRetry={() => client.reconnectNow()} onLeave={leave} />

      {state.error && (
        <div className="toast" role="alert">
          <span>{state.error.message}</span>
          <button type="button" className="small-button" aria-label="Dismiss message" onClick={() => client.dismissError()}>
            ✕
          </button>
        </div>
      )}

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
          <button type="button" onClick={leave}>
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
            />
          ) : (
            <main className="screen" />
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
  );
}
