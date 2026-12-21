import { describe, expect, it } from 'vitest';
import {
  CLOSE_EXPIRED,
  CLOSE_LEFT,
  CLOSE_REPLACED,
  MAX_RECONNECT_ATTEMPTS,
  initialState,
  reduce,
  screenFor,
  type ClientEvent,
  type ClientState,
} from '../src/state.js';
import { TOKEN, defendingView, room } from './fixtures.js';

const run = (events: ClientEvent[], from: ClientState = initialState) => events.reduce(reduce, from);
const session = { code: 'ABCDE', playerId: 'p1', token: TOKEN, name: 'Ann' };

describe('connection/session reducer', () => {
  it('joins, stores the session with the chosen name, and shows the lobby', () => {
    const state = run([
      { type: 'join', code: 'ABCDE', name: 'Ann' },
      { type: 'socket_open' },
      { type: 'server', message: { type: 'session', code: 'ABCDE', playerId: 'p1', token: TOKEN } },
      { type: 'server', message: { type: 'room_state', room: room() } },
    ]);
    expect(state.status).toBe('connected');
    expect(state.pending).toBeNull();
    expect(state.session).toEqual(session);
    expect(screenFor(state)).toBe('lobby');
  });

  it('reconnects with backoff on an unexpected close and keeps the session', () => {
    const joined = run([{ type: 'resume', session }, { type: 'socket_open' }]);
    const dropped = run([{ type: 'socket_closed', code: 1006, opened: true }, { type: 'socket_closed', code: 1006, opened: false }], joined);
    expect(dropped.status).toBe('reconnecting');
    expect(dropped.attempt).toBe(2);
    expect(dropped.session).toEqual(session);
    expect(reduce(dropped, { type: 'socket_open' })).toMatchObject({ status: 'connected', attempt: 0 });
  });

  it('stops auto-retrying after too many failed reconnects, and Retry starts over', () => {
    let state = run([{ type: 'resume', session }]);
    for (let i = 0; i < MAX_RECONNECT_ATTEMPTS; i++) state = reduce(state, { type: 'socket_closed', code: 1006, opened: false });
    expect(state.status).toBe('unreachable');
    expect(state.session).toEqual(session);
    expect(reduce(state, { type: 'retry' })).toMatchObject({ status: 'connecting', attempt: 0, session });
    expect(reduce(state, { type: 'leave' })).toEqual(initialState);
  });

  it('forgets the session when the room no longer exists', () => {
    const state = run([
      { type: 'resume', session },
      { type: 'socket_open' },
      { type: 'server', message: { type: 'error', code: 'room_not_found', message: 'No such room' } },
    ]);
    expect(state.session).toBeNull();
    expect(state.status).toBe('idle');
    expect(state.error?.message).toBe('That game is no longer available.');
  });

  it('gives up on a first join that never connects', () => {
    const state = run([
      { type: 'join', code: 'ZZZZZ', name: 'Ann' },
      { type: 'socket_closed', code: 1006, opened: false },
    ]);
    expect(state.status).toBe('idle');
    expect(state.error?.message).toMatch(/ZZZZZ/);
    expect(screenFor(state)).toBe('home');
  });

  it('handles the server close codes', () => {
    const joined = run([{ type: 'resume', session }, { type: 'socket_open' }]);
    expect(reduce(joined, { type: 'socket_closed', code: CLOSE_REPLACED, opened: true }).status).toBe('replaced');
    expect(reduce(joined, { type: 'socket_closed', code: CLOSE_LEFT, opened: true })).toMatchObject({ status: 'idle', session: null });
    const expired = reduce(joined, { type: 'socket_closed', code: CLOSE_EXPIRED, opened: true });
    expect(expired).toMatchObject({ status: 'idle', session: null });
    expect(expired.error?.message).toMatch(/idle/);
  });

  it('forgets the session when the token is rejected', () => {
    const state = run([
      { type: 'resume', session },
      { type: 'socket_open' },
      { type: 'server', message: { type: 'error', code: 'invalid_token', message: 'That seat is no longer available' } },
    ]);
    expect(state).toMatchObject({ status: 'idle', session: null });
    expect(state.error?.code).toBe('invalid_token');
  });

  it('returns home when a join is refused, but keeps in-room errors as notices', () => {
    const refused = run([
      { type: 'join', code: 'ABCDE', name: 'Ann' },
      { type: 'socket_open' },
      { type: 'server', message: { type: 'error', code: 'name_taken', message: 'Someone called Ann is already here' } },
    ]);
    expect(refused.status).toBe('idle');

    const inRoom = run([
      { type: 'resume', session },
      { type: 'socket_open' },
      { type: 'server', message: { type: 'room_state', room: room() } },
      { type: 'server', message: { type: 'error', code: 'not_your_turn', message: 'Wait' } },
    ]);
    expect(inRoom.status).toBe('connected');
    expect(inRoom.error?.code).toBe('not_your_turn');
  });

  it('tracks the game and its result, and clears the result for a new game', () => {
    const view = defendingView();
    const playing = run([
      { type: 'resume', session },
      { type: 'socket_open' },
      { type: 'server', message: { type: 'room_state', room: room({ status: 'playing' }) } },
      { type: 'server', message: { type: 'game_view', view, legalActions: [{ type: 'take' }] } },
    ]);
    expect(screenFor(playing)).toBe('table');
    expect(playing.game?.legalActions).toEqual([{ type: 'take' }]);

    const over = run(
      [
        { type: 'server', message: { type: 'game_over', result: { durak: 'p1', finishOrder: ['p2', 'p3'] } } },
        { type: 'server', message: { type: 'room_state', room: room({ status: 'finished' }) } },
      ],
      playing,
    );
    expect(over.result?.durak).toBe('p1');
    expect(screenFor(over)).toBe('table');
    expect(screenFor(reduce(over, { type: 'dismiss_result' }))).toBe('lobby');

    const again = reduce(over, { type: 'server', message: { type: 'room_state', room: room({ status: 'playing' }) } });
    expect(again.result).toBeNull();
    expect(again.game).toBeNull();
  });
});
