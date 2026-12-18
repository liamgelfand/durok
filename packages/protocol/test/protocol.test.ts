import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, createGame, legalActions, mulberry32, viewFor } from '@durok/engine';
import {
  ActionSchema,
  CreateRoomRequestSchema,
  RoomSettingsSchema,
  RulesConfigSchema,
  decodeClientMessage,
  decodeServerMessage,
  encodeMessage,
  parseClientMessage,
  parseServerMessage,
  type ServerMessage,
} from '../src/index.js';

describe('room settings', () => {
  it('fills omitted rules with the engine defaults', () => {
    expect(RoomSettingsSchema.parse({})).toEqual(DEFAULT_RULES);
    expect(RoomSettingsSchema.parse({ transfer: true, players: 4 })).toEqual({
      ...DEFAULT_RULES,
      transfer: true,
      players: 4,
    });
  });

  it('accepts every valid toggle combination', () => {
    for (const throwIn of [true, false]) {
      for (const transfer of [true, false]) {
        for (const deckSize of [36, 52]) {
          for (let players = 2; players <= 6; players++) {
            const rules = { throwIn, transfer, deckSize, players, maxAttackCards: 6 };
            expect(RulesConfigSchema.safeParse(rules).success).toBe(true);
          }
        }
      }
    }
  });

  it.each([
    { players: 1 },
    { players: 7 },
    { players: 3.5 },
    { deckSize: 40 },
    { maxAttackCards: 0 },
    { maxAttackCards: 7 },
    { throwIn: 'yes' },
    { transfer: 1 },
    { unknownRule: true },
  ])('rejects %o', (settings) => {
    expect(RoomSettingsSchema.safeParse(settings).success).toBe(false);
  });

  it('requires every field in a full RulesConfig', () => {
    expect(RulesConfigSchema.safeParse({ throwIn: true }).success).toBe(false);
  });
});

describe('client messages', () => {
  it('parses rejoin_room and update_settings', () => {
    const token = 'x'.repeat(32);
    expect(parseClientMessage({ type: 'rejoin_room', code: 'abcde', token })).toEqual({
      ok: true,
      message: { type: 'rejoin_room', code: 'ABCDE', token },
    });
    expect(parseClientMessage({ type: 'rejoin_room', code: 'ABCDE', token: 'short' }).ok).toBe(false);
    expect(parseClientMessage({ type: 'update_settings', settings: { transfer: true } })).toEqual({
      ok: true,
      message: { type: 'update_settings', settings: { transfer: true } },
    });
    expect(parseClientMessage({ type: 'update_settings', settings: { deckSize: 40 } }).ok).toBe(false);
  });

  it('parses the create room request body', () => {
    expect(CreateRoomRequestSchema.parse({})).toEqual({});
    expect(CreateRoomRequestSchema.parse({ settings: { players: 4 } })).toEqual({ settings: { players: 4 } });
    expect(CreateRoomRequestSchema.safeParse({ settings: { players: 9 } }).success).toBe(false);
  });

  it('normalises room codes and rejects malformed ones', () => {
    expect(parseClientMessage({ type: 'join_room', code: ' ab12cd ', name: 'Bo' })).toEqual({
      ok: true,
      message: { type: 'join_room', code: 'AB12CD', name: 'Bo' },
    });
    expect(parseClientMessage({ type: 'join_room', code: 'A!', name: 'Bo' }).ok).toBe(false);
    expect(parseClientMessage({ type: 'join_room', code: 'ABCD', name: '' }).ok).toBe(false);
  });

  it('parses the lobby messages', () => {
    for (const message of [
      { type: 'set_ready', ready: true },
      { type: 'start_game' },
      { type: 'leave_room' },
    ]) {
      expect(parseClientMessage(message)).toEqual({ ok: true, message });
    }
    expect(parseClientMessage({ type: 'set_ready' }).ok).toBe(false);
  });

  it('parses every kind of game action', () => {
    const card = { suit: 'hearts', rank: 10 };
    for (const action of [
      { type: 'attack', card },
      { type: 'defend', card, target: 2 },
      { type: 'transfer', card },
      { type: 'take' },
      { type: 'pass' },
    ]) {
      expect(parseClientMessage({ type: 'game_action', action })).toEqual({
        ok: true,
        message: { type: 'game_action', action },
      });
    }
  });

  it.each([
    { type: 'attack', card: { suit: 'stars', rank: 10 } },
    { type: 'attack', card: { suit: 'hearts', rank: 1 } },
    { type: 'attack', card: { suit: 'hearts', rank: 15 } },
    { type: 'defend', card: { suit: 'hearts', rank: 10 } },
    { type: 'defend', card: { suit: 'hearts', rank: 10 }, target: -1 },
    { type: 'defend', card: { suit: 'hearts', rank: 10 }, target: 0.5 },
    { type: 'attack' },
    { type: 'cheat' },
    { type: 'take', extra: 1 },
  ])('rejects malformed action %o', (action) => {
    expect(ActionSchema.safeParse(action).success).toBe(false);
    expect(parseClientMessage({ type: 'game_action', action }).ok).toBe(false);
  });

  it('rejects unknown types, extra fields and non-objects with a readable error', () => {
    expect(parseClientMessage({ type: 'launch_missiles' }).ok).toBe(false);
    expect(parseClientMessage({ type: 'start_game', admin: true }).ok).toBe(false);
    expect(parseClientMessage(null).ok).toBe(false);
    const bad = parseClientMessage({ type: 'update_settings', settings: { players: 9 } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('settings.players');
  });

  it('decodes raw JSON, rejecting invalid JSON', () => {
    expect(decodeClientMessage('{"type":"start_game"}')).toEqual({ ok: true, message: { type: 'start_game' } });
    expect(decodeClientMessage('{not json')).toEqual({ ok: false, error: 'Message is not valid JSON' });
  });
});

describe('server messages', () => {
  const game = () => createGame({ playerIds: ['a', 'b', 'c'], rules: { players: 3, transfer: true }, rng: mulberry32(5) });

  it('accepts real engine views and legal actions', () => {
    const state = game();
    for (const id of ['a', 'b', 'c']) {
      const message: ServerMessage = { type: 'game_view', view: viewFor(state, id), legalActions: legalActions(state, id) };
      const decoded = decodeServerMessage(encodeMessage(message));
      expect(decoded).toEqual({ ok: true, message: JSON.parse(JSON.stringify(message)) });
    }
  });

  it('accepts room state, error and game over messages', () => {
    const messages = [
      {
        type: 'room_state',
        room: {
          code: 'ABCD12',
          you: 'a',
          hostId: 'a',
          settings: DEFAULT_RULES,
          players: [{ id: 'a', name: 'Ann', ready: true, connected: true }],
          status: 'lobby',
        },
      },
      { type: 'session', code: 'ABCDE', playerId: 'a', token: 't'.repeat(32) },
      { type: 'error', code: 'room_not_found', message: 'No such room' },
      { type: 'error', code: 'not_your_turn', message: 'Wait' },
      { type: 'game_over', result: { durak: 'b', finishOrder: ['a', 'c'] } },
      { type: 'game_over', result: { durak: null, finishOrder: ['a', 'b'] } },
    ];
    for (const message of messages) expect(parseServerMessage(message)).toEqual({ ok: true, message });
  });

  it('rejects unknown error codes and invalid room settings', () => {
    expect(parseServerMessage({ type: 'error', code: 'oops', message: '' }).ok).toBe(false);
    expect(
      parseServerMessage({
        type: 'room_state',
        room: { code: 'ABCD', you: 'a', hostId: 'a', settings: { ...DEFAULT_RULES, players: 8 }, players: [], status: 'lobby' },
      }).ok,
    ).toBe(false);
  });
});
