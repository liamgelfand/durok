import { expect } from 'vitest';
import {
  applyAction,
  cardKey,
  resolveRules,
  type Action,
  type Card,
  type GameState,
  type PlayerId,
  type Rank,
  type RulesConfig,
  type Suit,
  type TablePair,
} from '../src/index.js';

const SUIT_CODES: Record<string, Suit> = { C: 'clubs', D: 'diamonds', H: 'hearts', S: 'spades' };
const RANK_CODES: Record<string, Rank> = { J: 11, Q: 12, K: 13, A: 14 };

/** Parses a card code such as "6S", "10H" or "AD". */
export function c(code: string): Card {
  const suit = SUIT_CODES[code.slice(-1).toUpperCase()];
  const rankText = code.slice(0, -1).toUpperCase();
  const rank = RANK_CODES[rankText] ?? (Number(rankText) as Rank);
  if (!suit || !(rank >= 2 && rank <= 14)) throw new Error(`bad card code ${code}`);
  return { suit, rank };
}

export const cards = (...codes: string[]): Card[] => codes.map(c);

export interface ScenarioOptions {
  /** Hands in seating order (object key order). */
  hands: Record<PlayerId, string[]>;
  attacker: PlayerId;
  defender?: PlayerId;
  trump: Suit;
  /** Remaining deck, top first. When non-empty, the last card is the trump card. */
  deck?: string[];
  rules?: Partial<RulesConfig>;
  table?: Array<[string, string | null]>;
  out?: PlayerId[];
}

/** Builds a mid-game state directly, for scenario tests. */
export function scenario(opts: ScenarioOptions): GameState {
  const ids = Object.keys(opts.hands);
  const deck = (opts.deck ?? []).map(c);
  const table: TablePair[] = (opts.table ?? []).map(([a, d]) => ({ attack: c(a), defense: d ? c(d) : null }));
  const trumpCard = deck[deck.length - 1] ?? { suit: opts.trump, rank: 6 };
  const out = opts.out ?? [];
  const next = (id: PlayerId): PlayerId => {
    const seat = ids.indexOf(id);
    for (let step = 1; step < ids.length; step++) {
      const candidate = ids[(seat + step) % ids.length] as PlayerId;
      if (!out.includes(candidate)) return candidate;
    }
    return id;
  };
  return {
    rules: resolveRules({ players: ids.length, ...opts.rules }),
    players: ids.map((id) => ({ id, hand: (opts.hands[id] ?? []).map(c) })),
    deck,
    trumpCard,
    trumpSuit: opts.trump,
    discard: [],
    table,
    attacker: opts.attacker,
    defender: opts.defender ?? next(opts.attacker),
    passed: [],
    taking: false,
    out,
    result: null,
    bout: 1,
  };
}

/** Applies an action that must succeed. */
export function act(state: GameState, player: PlayerId, action: Action): GameState {
  const result = applyAction(state, player, action);
  if (!result.ok) throw new Error(`${player} ${JSON.stringify(action)} rejected: ${result.error.message}`);
  return result.state;
}

/** Applies an action that must fail, and returns its error code. */
export function rejectCode(state: GameState, player: PlayerId, action: Action): string {
  const result = applyAction(state, player, action);
  expect(result.ok, `${player} ${JSON.stringify(action)} should be rejected`).toBe(false);
  return result.ok ? '' : result.error.code;
}

export const attack = (code: string): Action => ({ type: 'attack', card: c(code) });
export const defend = (code: string, target: number): Action => ({ type: 'defend', card: c(code), target });
export const transfer = (code: string): Action => ({ type: 'transfer', card: c(code) });
export const take: Action = { type: 'take' };
export const pass: Action = { type: 'pass' };

export function hand(state: GameState, id: PlayerId): string[] {
  return (state.players.find((p) => p.id === id)?.hand ?? []).map(cardKey);
}

/** Every card in the game, wherever it is. */
export function allCards(state: GameState): Card[] {
  return [
    ...state.players.flatMap((p) => p.hand),
    ...state.deck,
    ...state.discard,
    ...state.table.flatMap((p) => (p.defense ? [p.attack, p.defense] : [p.attack])),
  ];
}

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}
