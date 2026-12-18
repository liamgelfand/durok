import { describe, expect, it } from 'vitest';
import { cardKey, createDeck, handOf, resolveRules, type GameState } from '../src/index.js';
import { allCards } from './helpers.js';
import { playRandomGame } from './simulate.js';

const SEEDS_PER_CONFIG = 15;

function checkInvariants(state: GameState, fullDeck: Set<string>): void {
  const keys = allCards(state).map(cardKey);
  // Card conservation: every card exactly once, nothing created or lost.
  expect(keys.length).toBe(fullDeck.size);
  expect(new Set(keys)).toEqual(fullDeck);
  // Attack limits.
  expect(state.table.length).toBeLessThanOrEqual(state.rules.maxAttackCards);
  const unbeaten = state.table.filter((p) => !p.defense).length;
  if (!state.result) expect(unbeaten).toBeLessThanOrEqual(handOf(state, state.defender).length);
  // Roles are distinct players still in the game.
  if (!state.result) {
    expect(state.attacker).not.toBe(state.defender);
    expect(state.out).not.toContain(state.attacker);
    expect(state.out).not.toContain(state.defender);
  }
}

const configs = [true, false].flatMap((throwIn) =>
  [true, false].flatMap((transfer) =>
    ([36, 52] as const).flatMap((deckSize) =>
      [2, 3, 4, 5, 6].map((players) => resolveRules({ throwIn, transfer, deckSize, players })),
    ),
  ),
);

describe('random seeded games', () => {
  it.each(configs.map((rules) => ({ rules, label: JSON.stringify(rules) })))(
    'terminate and conserve cards: $label',
    ({ rules }) => {
      const fullDeck = new Set(createDeck(rules.deckSize).map(cardKey));
      let transfers = 0;
      let throwIns = 0;
      for (let seed = 1; seed <= SEEDS_PER_CONFIG; seed++) {
        let prev: GameState | null = null;
        const { state } = playRandomGame(rules, seed * 7919 + rules.players, {
          onState: (s) => {
            checkInvariants(s, fullDeck);
            const before: GameState | null = prev;
            if (before && before.table.length > 0 && s.table.length > before.table.length) {
              // A card was added to a running bout: by the defender (transfer) or by someone else.
              const adder = s.players.find((p, i) => p.hand.length < (before.players[i]?.hand.length ?? 0));
              if (s.defender !== before.defender) transfers++;
              else if (adder && adder.id !== s.attacker) throwIns++;
            }
            prev = s;
          },
        });
        expect(state.result, `seed ${seed} did not finish`).not.toBeNull();
        const result = state.result!;
        // Everybody is either out or the durak.
        const ids = state.players.map((p) => p.id);
        const accounted = [...result.finishOrder, ...(result.durak ? [result.durak] : [])];
        expect(accounted.sort()).toEqual(ids.slice().sort());
        if (result.durak) expect(handOf(state, result.durak).length).toBeGreaterThan(0);
        expect(state.deck).toHaveLength(0);
      }
      // The random games really exercise the toggled rules (and never break them).
      if (rules.transfer) expect(transfers).toBeGreaterThan(0);
      else expect(transfers).toBe(0);
      if (rules.throwIn && rules.players > 2) expect(throwIns).toBeGreaterThan(0);
      if (!rules.throwIn) expect(throwIns).toBe(0);
    },
  );

  it('is deterministic for a given seed', () => {
    const rules = resolveRules({ players: 4, transfer: true });
    expect(playRandomGame(rules, 123)).toEqual(playRandomGame(rules, 123));
  });
});
