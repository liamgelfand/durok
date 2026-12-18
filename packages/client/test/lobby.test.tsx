// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Lobby } from '../src/components/Lobby.js';
import { player, room } from './fixtures.js';
import type { RoomState } from '@durok/protocol';

afterEach(cleanup);

function renderLobby(state: RoomState) {
  const handlers = { onReady: vi.fn(), onStart: vi.fn(), onUpdateSettings: vi.fn(), onLeave: vi.fn() };
  render(<Lobby room={state} link={`https://durok.example/?room=${state.code}`} {...handlers} />);
  return handlers;
}

describe('lobby settings', () => {
  it('lets the host change every rule', () => {
    const handlers = renderLobby(room());
    fireEvent.click(screen.getByLabelText(/Throw-in/));
    expect(handlers.onUpdateSettings).toHaveBeenLastCalledWith({ throwIn: false });
    fireEvent.click(screen.getByLabelText(/Transfer/));
    expect(handlers.onUpdateSettings).toHaveBeenLastCalledWith({ transfer: true });
    fireEvent.change(screen.getByLabelText('Max players'), { target: { value: '4' } });
    expect(handlers.onUpdateSettings).toHaveBeenLastCalledWith({ players: 4 });
    fireEvent.change(screen.getByLabelText('Deck'), { target: { value: '52' } });
    expect(handlers.onUpdateSettings).toHaveBeenLastCalledWith({ deckSize: 52 });
    fireEvent.change(screen.getByLabelText('Max cards per attack'), { target: { value: '3' } });
    expect(handlers.onUpdateSettings).toHaveBeenLastCalledWith({ maxAttackCards: 3 });
  });

  it('does not offer a seat limit below the players already seated', () => {
    renderLobby(room({ players: [player('p1'), player('p2'), player('p3')] }));
    const select = screen.getByLabelText('Max players');
    const option = (n: string) => within(select).getByRole('option', { name: n }) as HTMLOptionElement;
    expect(option('2').disabled).toBe(true);
    expect(option('3').disabled).toBe(false);
  });

  it('shows the rules read-only to everyone else, as the server sends them', () => {
    const { rerender } = render(
      <Lobby room={room({ hostId: 'p2' })} link="" onReady={vi.fn()} onStart={vi.fn()} onUpdateSettings={vi.fn()} onLeave={vi.fn()} />,
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText('Only the host can change these.')).toBeTruthy();
    expect(screen.getByText('Throw-in').nextElementSibling?.textContent).toBe('On');

    const updated = room({ hostId: 'p2' });
    rerender(
      <Lobby
        room={{ ...updated, settings: { ...updated.settings, throwIn: false, deckSize: 52 } }}
        link=""
        onReady={vi.fn()}
        onStart={vi.fn()}
        onUpdateSettings={vi.fn()}
        onLeave={vi.fn()}
      />,
    );
    expect(screen.getByText('Throw-in').nextElementSibling?.textContent).toBe('Off');
    expect(screen.getByText('52 cards')).toBeTruthy();
  });
});

describe('start button', () => {
  it('is disabled with a reason until two or more players are all ready', () => {
    const handlers = renderLobby(room({ players: [player('p1', { ready: true }), player('p2')] }));
    const start = screen.getByRole('button', { name: 'Start game' }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    expect(screen.getByText('Waiting for P2 to get ready')).toBeTruthy();
    fireEvent.click(start);
    expect(handlers.onStart).not.toHaveBeenCalled();
  });

  it('starts once everyone is ready', () => {
    const handlers = renderLobby(room({ players: [player('p1', { ready: true }), player('p2', { ready: true })] }));
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(handlers.onStart).toHaveBeenCalledOnce();
  });

  it('is only shown to the host', () => {
    renderLobby(room({ hostId: 'p2', players: [player('p1', { ready: true }), player('p2', { ready: true })] }));
    expect(screen.queryByRole('button', { name: 'Start game' })).toBeNull();
    expect(screen.getByText(/Waiting for the host/)).toBeTruthy();
  });

  it('toggles your own ready state', () => {
    const handlers = renderLobby(room());
    fireEvent.click(screen.getByRole('button', { name: "I'm ready" }));
    expect(handlers.onReady).toHaveBeenCalledWith(true);
  });
});
