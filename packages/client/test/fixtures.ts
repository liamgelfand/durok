import { DEFAULT_RULES, MAX_PLAYERS, type Card, type PlayerView } from '@durok/engine';
import type { RoomPlayer, RoomState } from '@durok/protocol';

export const TOKEN = 'token-0123456789abcdef';

export function player(id: string, overrides: Partial<RoomPlayer> = {}): RoomPlayer {
  return { id, name: id.toUpperCase(), ready: false, connected: true, ...overrides };
}

export function room(overrides: Partial<RoomState> = {}): RoomState {
  return {
    code: 'ABCDE',
    you: 'p1',
    hostId: 'p1',
    settings: { ...DEFAULT_RULES, players: MAX_PLAYERS },
    players: [player('p1'), player('p2')],
    status: 'lobby',
    ...overrides,
  };
}

export const card = (rank: Card['rank'], suit: Card['suit']): Card => ({ rank, suit });

/** p1 defends against a 9 of clubs from p2, holding cards that beat it, one that does not, and a transfer card. */
export function defendingView(overrides: Partial<PlayerView> = {}): PlayerView {
  return {
    you: 'p1',
    hand: [card(10, 'clubs'), card(6, 'spades'), card(7, 'hearts'), card(9, 'diamonds')],
    players: [
      { id: 'p1', handCount: 4, out: false },
      { id: 'p2', handCount: 5, out: false },
      { id: 'p3', handCount: 6, out: false },
    ],
    rules: { ...DEFAULT_RULES, players: 3, transfer: true },
    deckCount: 12,
    trumpCard: card(13, 'spades'),
    trumpSuit: 'spades',
    discardCount: 0,
    table: [{ attack: card(9, 'clubs'), defense: null }],
    attacker: 'p2',
    defender: 'p1',
    passed: [],
    taking: false,
    result: null,
    bout: 1,
    ...overrides,
  };
}
