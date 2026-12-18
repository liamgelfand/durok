import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  beats,
  cardKey,
  createDeck,
  createGame,
  mulberry32,
  resolveRules,
  shuffle,
  validateRules,
  type Card,
} from '../src/index.js';
import { allCards, c, cards } from './helpers.js';

describe('cards', () => {
  it('builds 36- and 52-card decks of unique cards', () => {
    const small = createDeck(36);
    const big = createDeck(52);
    expect(small).toHaveLength(36);
    expect(big).toHaveLength(52);
    expect(new Set(small.map(cardKey)).size).toBe(36);
    expect(new Set(big.map(cardKey)).size).toBe(52);
    expect(Math.min(...small.map((x) => x.rank))).toBe(6);
    expect(Math.min(...big.map((x) => x.rank))).toBe(2);
  });

  it('beats: higher card of the same suit', () => {
    expect(beats(c('7H'), c('9H'), 'spades')).toBe(true);
    expect(beats(c('9H'), c('7H'), 'spades')).toBe(false);
    expect(beats(c('9H'), c('9H'), 'spades')).toBe(false);
  });

  it('beats: any trump over a non-trump, never an off-suit non-trump', () => {
    expect(beats(c('AH'), c('6S'), 'spades')).toBe(true);
    expect(beats(c('7H'), c('AD'), 'spades')).toBe(false);
    expect(beats(c('7S'), c('AH'), 'spades')).toBe(false);
  });

  it('beats: trump over trump only by rank', () => {
    expect(beats(c('7S'), c('8S'), 'spades')).toBe(true);
    expect(beats(c('8S'), c('7S'), 'spades')).toBe(false);
  });

  it('cardKey labels face cards', () => {
    expect(cards('10H', 'JC', 'QD', 'KS', 'AS').map(cardKey)).toEqual(['10H', 'JC', 'QD', 'KS', 'AS']);
  });
});

describe('rng', () => {
  it('mulberry32 is reproducible and in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('shuffle is a seeded permutation and does not mutate its input', () => {
    const deck = createDeck(36);
    const copy = deck.slice();
    const s1 = shuffle(deck, mulberry32(7));
    const s2 = shuffle(deck, mulberry32(7));
    expect(deck).toEqual(copy);
    expect(s1).toEqual(s2);
    expect(s1).not.toEqual(deck);
    expect(new Set(s1.map(cardKey))).toEqual(new Set(deck.map(cardKey)));
  });
});

describe('rules config', () => {
  it('has the documented defaults', () => {
    expect(DEFAULT_RULES).toEqual({ throwIn: true, transfer: false, players: 2, deckSize: 36, maxAttackCards: 6 });
    expect(resolveRules({ transfer: true })).toEqual({ ...DEFAULT_RULES, transfer: true });
  });

  it('accepts every valid combination', () => {
    for (const throwIn of [true, false]) {
      for (const transfer of [true, false]) {
        for (const deckSize of [36, 52] as const) {
          for (let players = 2; players <= 6; players++) {
            expect(validateRules({ throwIn, transfer, deckSize, players, maxAttackCards: 6 })).toEqual([]);
          }
        }
      }
    }
  });

  it('rejects out-of-range values', () => {
    expect(validateRules(resolveRules({ players: 1 }))).toHaveLength(1);
    expect(validateRules(resolveRules({ players: 7 }))).toHaveLength(1);
    expect(validateRules(resolveRules({ players: 2.5 }))).toHaveLength(1);
    expect(validateRules(resolveRules({ deckSize: 40 as 36 }))).toHaveLength(1);
    expect(validateRules(resolveRules({ maxAttackCards: 0 }))).toHaveLength(1);
    expect(validateRules(resolveRules({ maxAttackCards: 7 }))).toHaveLength(1);
    expect(validateRules(resolveRules({ throwIn: 'yes' as unknown as boolean }))).toHaveLength(1);
  });
});

describe('createGame', () => {
  const ids = ['a', 'b', 'c'];

  it('deals 6 cards each and keeps the rest in the deck, conserving every card', () => {
    const game = createGame({ playerIds: ids, rules: { players: 3 }, rng: mulberry32(1) });
    for (const p of game.players) expect(p.hand).toHaveLength(6);
    expect(game.deck).toHaveLength(36 - 18);
    expect(new Set(allCards(game).map(cardKey)).size).toBe(36);
    expect(game.table).toEqual([]);
    expect(game.result).toBeNull();
  });

  it('takes the trump from the bottom card of the deck', () => {
    const game = createGame({ playerIds: ids, rules: { players: 3 }, rng: mulberry32(2) });
    expect(game.trumpCard).toEqual(game.deck[game.deck.length - 1]);
    expect(game.trumpSuit).toBe(game.trumpCard.suit);
  });

  it('deals the trump card to the last player when the deck is fully dealt', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'];
    const game = createGame({ playerIds: six, rules: { players: 6 }, rng: mulberry32(3) });
    expect(game.deck).toHaveLength(0);
    expect(game.players[5]?.hand).toContainEqual(game.trumpCard);
  });

  it('is reproducible for the same seed', () => {
    const g1 = createGame({ playerIds: ids, rules: { players: 3 }, rng: mulberry32(99) });
    const g2 = createGame({ playerIds: ids, rules: { players: 3 }, rng: mulberry32(99) });
    expect(g1).toEqual(g2);
  });

  it('lets the lowest trump lead, with the next player defending', () => {
    // Deal is round-robin from the top: a gets cards 0,3,6.., b gets 1,4,7.., c gets 2,5,8..
    const order = createDeck(36);
    const deck = order.filter((x) => !(x.suit === 'hearts' && (x.rank === 7 || x.rank === 9)));
    // Put 9H at a's first card, 7H at b's first card; trump card (bottom) is a heart.
    const heartsBottom = deck.filter((x) => x.suit !== 'hearts');
    const otherHearts = deck.filter((x) => x.suit === 'hearts');
    const arranged: Card[] = [c('9H'), c('7H'), ...heartsBottom, ...otherHearts.filter((x) => x.rank > 9)];
    arranged.push(...otherHearts.filter((x) => x.rank < 9 && x.rank !== 6), c('6H'));
    // 6H is the bottom card (trump), so nobody can hold a lower trump.
    expect(arranged).toHaveLength(36);
    const game = createGame({ playerIds: ids, rules: { players: 3 }, deck: arranged });
    expect(game.trumpSuit).toBe('hearts');
    expect(game.attacker).toBe('b');
    expect(game.defender).toBe('c');
  });

  it('uses the injected choice when nobody holds a trump', () => {
    // 52 cards, 2 players: put all spades at the bottom so no trump (spades) is dealt.
    const deck = [...createDeck(52).filter((x) => x.suit !== 'spades'), ...createDeck(52).filter((x) => x.suit === 'spades')];
    const game = createGame({
      playerIds: ['a', 'b'],
      rules: { deckSize: 52 },
      deck,
      pickFirstAttacker: (candidates) => candidates[1] as string,
    });
    expect(game.trumpSuit).toBe('spades');
    expect(game.players.flatMap((p) => p.hand).some((x) => x.suit === 'spades')).toBe(false);
    expect(game.attacker).toBe('b');
    expect(game.defender).toBe('a');

    const seeded = (seed: number) =>
      createGame({ playerIds: ['a', 'b'], rules: { deckSize: 52 }, deck, rng: mulberry32(seed) }).attacker;
    expect(seeded(5)).toBe(seeded(5));
  });

  it('rejects invalid setups', () => {
    expect(() => createGame({ playerIds: ['a'], rules: { players: 1 }, rng: mulberry32(1) })).toThrow();
    expect(() => createGame({ playerIds: ['a', 'b', 'c'], rules: { players: 2 }, rng: mulberry32(1) })).toThrow();
    expect(() => createGame({ playerIds: ['a', 'a'], rng: mulberry32(1) })).toThrow();
    expect(() => createGame({ playerIds: ['a', 'b'] })).toThrow();
    expect(() => createGame({ playerIds: ['a', 'b'], deck: createDeck(36).slice(1) })).toThrow();
  });
});
