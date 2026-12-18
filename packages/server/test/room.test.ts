import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, mulberry32, randomInt, viewFor, type GameState } from '@durok/engine';
import {
  CLOSE_LEFT,
  CLOSE_REPLACED,
  MAX_MESSAGE_LENGTH,
  RATE_LIMIT_BURST,
  ROOM_IDLE_MS,
} from '../src/room.js';
import { CODE, Harness, errorCode, type FakeSocket } from './harness.js';

const game = (h: Harness): GameState => {
  if (!h.room.data.game) throw new Error('no game');
  return h.room.data.game;
};

describe('joining and reconnecting', () => {
  it('seats players, makes the first one host and tells everyone', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    const session = ann.last('session');
    expect(session).toEqual({ type: 'session', code: CODE, playerId: 'p1', token: expect.any(String) });
    const bo = h.join('Bo');

    const room = ann.last('room_state')?.room;
    expect(room).toMatchObject({ code: CODE, you: 'p1', hostId: 'p1', status: 'lobby' });
    expect(room?.players).toEqual([
      { id: 'p1', name: 'Ann', ready: false, connected: true },
      { id: 'p2', name: 'Bo', ready: false, connected: true },
    ]);
    expect(bo.last('room_state')?.room.you).toBe('p2');
  });

  it('never sends one player’s token to anyone else', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    const bo = h.join('Bo');
    bo.say({ type: 'set_ready', ready: true });
    expect(bo.wire.join('\n')).not.toContain(ann.token);
    expect(ann.wire.join('\n')).not.toContain(bo.token);
  });

  it('rejects a wrong room code, duplicate names, double joins and a full room', () => {
    const h = new Harness({ ...DEFAULT_RULES, players: 2 });
    const ann = h.join('Ann');
    expect(errorCode(h.connect().say({ type: 'join_room', code: 'ZZZZZ', name: 'Cy' }))).toBe('room_not_found');
    expect(errorCode(h.connect().say({ type: 'join_room', code: CODE, name: ' ann ' }))).toBe('name_taken');
    expect(errorCode(ann.say({ type: 'join_room', code: CODE, name: 'Again' }))).toBe('already_in_room');
    h.join('Bo');
    expect(errorCode(h.connect().say({ type: 'join_room', code: CODE, name: 'Cy' }))).toBe('room_full');
  });

  it('enforces the maximum name length', () => {
    const h = new Harness();
    expect(errorCode(h.connect().say({ type: 'join_room', code: CODE, name: 'x'.repeat(25) }))).toBe('invalid_message');
    expect(errorCode(h.connect().say({ type: 'join_room', code: CODE, name: '   ' }))).toBe('invalid_message');
  });

  it('marks a dropped player disconnected and gives the seat back on rejoin', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    const bo = h.join('Bo');
    const token = bo.token;
    h.disconnect(bo);
    expect(ann.last('room_state')?.room.players[1]).toMatchObject({ name: 'Bo', connected: false });

    const again = h.connect();
    const reply = again.say({ type: 'rejoin_room', code: CODE.toLowerCase(), token });
    expect(reply[0]).toEqual({ type: 'session', code: CODE, playerId: 'p2', token });
    expect(again.last('room_state')?.room.you).toBe('p2');
    expect(ann.last('room_state')?.room.players[1]).toMatchObject({ name: 'Bo', connected: true });
    expect(h.room.data.players).toHaveLength(2);
  });

  it('closes the older connection when a seat is reclaimed', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    const tab = h.connect();
    tab.say({ type: 'rejoin_room', code: CODE, token: ann.token });
    expect(ann.closed?.code).toBe(CLOSE_REPLACED);
    expect(tab.last('room_state')?.room.players).toEqual([{ id: 'p1', name: 'Ann', ready: false, connected: true }]);
  });

  it('rejects unknown tokens', () => {
    const h = new Harness();
    h.join('Ann');
    expect(errorCode(h.connect().say({ type: 'rejoin_room', code: CODE, token: 'y'.repeat(32) }))).toBe('invalid_token');
  });

  it('sends the current game view to a player who rejoins mid-game', () => {
    const h = new Harness();
    const [, bo] = h.startGame('Ann', 'Bo') as [FakeSocket, FakeSocket];
    const token = bo.token;
    h.disconnect(bo);
    const again = h.connect();
    again.say({ type: 'rejoin_room', code: CODE, token });
    expect(again.view).toEqual(viewFor(game(h), 'p2'));
  });

  it('refuses new players once a game is running', () => {
    const h = new Harness();
    h.startGame('Ann', 'Bo');
    expect(errorCode(h.connect().say({ type: 'join_room', code: CODE, name: 'Cy' }))).toBe('game_in_progress');
  });
});

describe('lobby permissions', () => {
  it('requires a seat for everything except joining', () => {
    const h = new Harness();
    const stranger = h.connect();
    for (const message of [
      { type: 'set_ready', ready: true },
      { type: 'start_game' },
      { type: 'update_settings', settings: { transfer: true } },
      { type: 'game_action', action: { type: 'pass' } },
      { type: 'leave_room' },
    ]) {
      expect(errorCode(stranger.say(message))).toBe('not_in_room');
    }
  });

  it('lets only the host start the game or change the rules', () => {
    const h = new Harness();
    h.join('Ann');
    const bo = h.join('Bo');
    expect(errorCode(bo.say({ type: 'start_game' }))).toBe('not_host');
    expect(errorCode(bo.say({ type: 'update_settings', settings: { transfer: true } }))).toBe('not_host');
    expect(h.room.data.settings.transfer).toBe(false);
  });

  it('broadcasts validated rule changes to everyone', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    const bo = h.join('Bo');
    ann.say({ type: 'update_settings', settings: { transfer: true, deckSize: 52 } });
    for (const socket of [ann, bo]) {
      expect(socket.last('room_state')?.room.settings).toMatchObject({ transfer: true, deckSize: 52, throwIn: true });
    }
  });

  it('rejects invalid rule changes', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    h.join('Bo');
    h.join('Cy');
    expect(errorCode(ann.say({ type: 'update_settings', settings: { deckSize: 40 } }))).toBe('invalid_message');
    expect(errorCode(ann.say({ type: 'update_settings', settings: { players: 2 } }))).toBe('invalid_settings');
    ann.say({ type: 'update_settings', settings: { players: 6 } });
    expect(h.room.data.settings.players).toBe(6);
  });

  it('only allows rule changes in the lobby', () => {
    const h = new Harness();
    const [ann] = h.startGame('Ann', 'Bo') as [FakeSocket];
    expect(errorCode(ann.say({ type: 'update_settings', settings: { transfer: true } }))).toBe('game_in_progress');
    expect(h.room.data.settings.transfer).toBe(false);
    expect(errorCode(ann.say({ type: 'set_ready', ready: false }))).toBe('game_in_progress');
  });

  it('passes host to the next player when the host leaves', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    const bo = h.join('Bo');
    ann.say({ type: 'leave_room' });
    expect(ann.closed?.code).toBe(CLOSE_LEFT);
    expect(bo.last('room_state')?.room).toMatchObject({ hostId: 'p2', players: [{ id: 'p2' }] });
    // The freed seat cannot be reclaimed.
    expect(errorCode(h.connect().say({ type: 'rejoin_room', code: CODE, token: ann.token }))).toBe('invalid_token');
  });
});

describe('starting a game', () => {
  it('needs at least two players', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    ann.say({ type: 'set_ready', ready: true });
    expect(errorCode(ann.say({ type: 'start_game' }))).toBe('not_enough_players');
  });

  it('needs everyone ready', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    const bo = h.join('Bo');
    ann.say({ type: 'set_ready', ready: true });
    expect(errorCode(ann.say({ type: 'start_game' }))).toBe('players_not_ready');
    bo.say({ type: 'set_ready', ready: true });
    expect(ann.last('room_state')?.room.players.every((p) => p.ready)).toBe(true);
    expect(errorCode(ann.say({ type: 'start_game' }))).toBeUndefined();
    expect(h.room.data.status).toBe('playing');
  });

  it('deals for the seated players, up to the seat limit', () => {
    const h = new Harness();
    h.startGame('Ann', 'Bo', 'Cy');
    expect(game(h).rules.players).toBe(3);
    expect(game(h).players.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(errorCode(h.connect().say({ type: 'start_game' }))).toBe('not_in_room');
  });
});

describe('hidden information', () => {
  it('sends each socket only its own view', () => {
    const h = new Harness();
    const sockets = h.startGame('Ann', 'Bo', 'Cy');
    const state = game(h);
    sockets.forEach((socket, i) => {
      const me = state.players[i];
      if (!me) throw new Error('missing player');
      expect(socket.view).toEqual(viewFor(state, me.id));
      const wire = socket.wire.join('\n');
      // No other hand and no undealt card (except the face-up trump) ever reaches this socket.
      const secret = [...state.players.filter((p) => p.id !== me.id).flatMap((p) => p.hand), ...state.deck.slice(0, -1)];
      for (const card of secret) expect(wire).not.toContain(JSON.stringify(card));
      expect(wire).not.toContain('"deck"');
    });
  });
});

describe('game actions', () => {
  it('rejects illegal actions with the engine error and keeps the state', () => {
    const h = new Harness();
    const sockets = h.startGame('Ann', 'Bo');
    const before = game(h);
    const defender = sockets.find((s) => s.view.you === before.defender) as FakeSocket;
    const attacker = sockets.find((s) => s.view.you === before.attacker) as FakeSocket;

    const defenderCard = before.players.find((p) => p.id === before.defender)?.hand[0];
    expect(errorCode(defender.say({ type: 'game_action', action: { type: 'attack', card: defenderCard } }))).toBe(
      'not_your_turn',
    );
    expect(errorCode(defender.say({ type: 'game_action', action: { type: 'take' } }))).toBe('invalid_action');
    const notMine = before.players.find((p) => p.id === before.defender)?.hand[0];
    expect(errorCode(attacker.say({ type: 'game_action', action: { type: 'attack', card: notMine } }))).toBe(
      'card_not_in_hand',
    );
    expect(game(h)).toBe(before);
  });

  it('rejects game actions outside a game', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    expect(errorCode(ann.say({ type: 'game_action', action: { type: 'pass' } }))).toBe('game_not_started');
  });

  it('plays a full two-player game through the room', () => {
    const h = new Harness(DEFAULT_RULES, 7);
    const sockets = h.startGame('Ann', 'Bo');
    const pick = mulberry32(99);
    let moves = 0;
    while (h.room.data.status === 'playing') {
      if (++moves > 2000) throw new Error('game did not finish');
      h.time += 1000; // stay under the rate limit
      // Act on what the room told each client, exactly as a real client would.
      const options = sockets.flatMap((socket) =>
        (socket.last('game_view')?.legalActions ?? []).map((action) => ({ socket, action })),
      );
      const choice = options[randomInt(pick, options.length)];
      if (!choice) throw new Error('nobody can move');
      const reply = choice.socket.say({ type: 'game_action', action: choice.action });
      expect(errorCode(reply)).toBeUndefined();
      // Every seated socket's latest view matches the engine.
      for (const socket of sockets) expect(socket.view).toEqual(viewFor(game(h), socket.view.you));
    }

    const result = game(h).result;
    expect(result).not.toBeNull();
    expect(h.room.data.status).toBe('finished');
    for (const socket of sockets) {
      expect(socket.last('game_over')?.result).toEqual(result);
      expect(socket.last('room_state')?.room.status).toBe('finished');
      expect(socket.last('game_view')?.legalActions).toEqual([]);
    }

    // A rematch needs everyone to ready up again.
    const [ann, bo] = sockets as [FakeSocket, FakeSocket];
    expect(errorCode(ann.say({ type: 'start_game' }))).toBe('players_not_ready');
    ann.say({ type: 'update_settings', settings: { transfer: true } });
    ann.say({ type: 'set_ready', ready: true });
    bo.say({ type: 'set_ready', ready: true });
    expect(errorCode(ann.say({ type: 'start_game' }))).toBeUndefined();
    expect(game(h).result).toBeNull();
    expect(game(h).rules.transfer).toBe(true);
  });

  it('ends the game with the leaver as durak when someone leaves mid-game', () => {
    const h = new Harness();
    const [ann, bo] = h.startGame('Ann', 'Bo') as [FakeSocket, FakeSocket];
    bo.say({ type: 'leave_room' });
    expect(ann.last('game_over')?.result).toEqual({ durak: 'p2', finishOrder: [] });
    expect(ann.last('room_state')?.room).toMatchObject({ status: 'finished', players: [{ id: 'p1' }] });
    expect(h.room.data.game).toBeNull();
  });
});

describe('malformed and abusive messages', () => {
  it.each([
    ['invalid JSON', '{nope'],
    ['an unknown type', { type: 'launch' }],
    ['extra fields', { type: 'start_game', admin: true }],
    ['a bad card', { type: 'game_action', action: { type: 'attack', card: { suit: 'hearts', rank: 1 } } }],
    ['a non-object', '42'],
    ['the old create_room message', { type: 'create_room', name: 'Ann' }],
  ])('rejects %s without throwing', (_label, message) => {
    const h = new Harness();
    const ann = h.join('Ann');
    const reply = ann.say(message);
    expect(reply).toEqual([{ type: 'error', code: 'invalid_message', message: expect.any(String) }]);
  });

  it('rejects binary and oversized messages', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    expect(errorCode(ann.say(new ArrayBuffer(4)))).toBe('invalid_message');
    const huge = JSON.stringify({ type: 'join_room', code: CODE, name: 'x'.repeat(MAX_MESSAGE_LENGTH) });
    expect(errorCode(ann.say(huge))).toBe('message_too_large');
  });

  it('rate-limits a flood of messages and recovers over time', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    const codes: (string | undefined)[] = [];
    for (let i = 0; i < RATE_LIMIT_BURST + 5; i++) codes.push(errorCode(ann.say({ type: 'set_ready', ready: true })));
    expect(codes.filter((c) => c === 'rate_limited')).toHaveLength(6); // the join used one token
    h.time += 2000;
    expect(errorCode(ann.say({ type: 'set_ready', ready: false }))).toBeUndefined();
  });
});

describe('idle expiry', () => {
  it('pushes the expiry back on activity', () => {
    const h = new Harness();
    const created = h.room.expiresAt;
    expect(created).toBe(h.time + ROOM_IDLE_MS);
    h.time += 1000;
    const ann = h.join('Ann');
    expect(h.room.expiresAt).toBe(created + 1000);
    // Rejected messages do not count as activity.
    h.time += 1000;
    ann.say({ type: 'start_game' });
    expect(h.room.expiresAt).toBe(created + 1000);
  });

  it('closes every connection when the room expires', () => {
    const h = new Harness();
    const ann = h.join('Ann');
    const idle = h.connect();
    h.room.closeAll(4001, 'expired');
    expect(ann.closed?.code).toBe(4001);
    expect(idle.closed?.code).toBe(4001);
  });
});
