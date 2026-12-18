import { describe, expect, it } from 'vitest';
import { cardKey, createGame, mulberry32, resolveRules, viewFor, type GameState, type PlayerId } from '../src/index.js';
import { playRandomGame } from './simulate.js';

/** Collects every card-shaped object anywhere in a value. */
function cardsIn(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const v of value) cardsIn(v, found);
  } else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (typeof o.suit === 'string' && typeof o.rank === 'number') found.push(cardKey(o as never));
    else for (const v of Object.values(o)) cardsIn(v, found);
  }
  return found;
}

/** Asserts the view for `id` exposes only its own hand, the table and the face-up trump card. */
function assertNoLeak(state: GameState, id: PlayerId): void {
  const view = viewFor(state, id);
  const allowed = new Set([
    ...(state.players.find((p) => p.id === id)?.hand ?? []).map(cardKey),
    ...state.table.flatMap((p) => (p.defense ? [p.attack, p.defense] : [p.attack])).map(cardKey),
    ...(state.deck.length > 0 ? [cardKey(state.trumpCard)] : []),
  ]);
  for (const key of cardsIn(JSON.parse(JSON.stringify(view)))) expect(allowed).toContain(key);
  expect(JSON.stringify(view)).not.toMatch(/"deck"|"discard"\s*:\s*\[/);
}

describe('viewFor', () => {
  const game = () => createGame({ playerIds: ['a', 'b', 'c'], rules: { players: 3 }, rng: mulberry32(11) });

  it('shows your own hand and only counts for everyone else', () => {
    const s = game();
    const v = viewFor(s, 'a');
    expect(v.you).toBe('a');
    expect(v.hand).toEqual(s.players[0]?.hand);
    expect(v.players).toEqual([
      { id: 'a', handCount: 6, out: false },
      { id: 'b', handCount: 6, out: false },
      { id: 'c', handCount: 6, out: false },
    ]);
    expect(v.deckCount).toBe(18);
    expect(v.discardCount).toBe(0);
    expect(v.trumpCard).toEqual(s.trumpCard);
    expect(v.trumpSuit).toBe(s.trumpSuit);
    expect([v.attacker, v.defender]).toEqual([s.attacker, s.defender]);
    assertNoLeak(s, 'a');
  });

  it('gives an unseated spectator no cards at all', () => {
    const s = game();
    expect(viewFor(s, 'nobody').hand).toEqual([]);
    assertNoLeak(s, 'nobody');
  });

  it('does not share mutable references with the state', () => {
    const s = game();
    const v = viewFor(s, 'a');
    (v.hand as unknown[]).pop();
    expect(s.players[0]?.hand).toHaveLength(6);
  });

  it('never leaks hidden cards at any point of random games', () => {
    for (const players of [2, 4, 6]) {
      for (const transfer of [false, true]) {
        const rules = resolveRules({ players, transfer, deckSize: 52 });
        playRandomGame(rules, players * 31 + Number(transfer), {
          onState: (s) => {
            for (const p of s.players) assertNoLeak(s, p.id);
          },
        });
      }
    }
  });

  it('hides the trump card once it has been drawn', () => {
    const six = createGame({
      playerIds: ['a', 'b', 'c', 'd', 'e', 'f'],
      rules: { players: 6 },
      rng: mulberry32(4),
    });
    expect(viewFor(six, 'a').trumpCard).toBeNull();
    expect(viewFor(six, 'a').trumpSuit).toBe(six.trumpSuit);
    assertNoLeak(six, 'a');
  });
});
