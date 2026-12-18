import { handOf } from './game.js';
import type { GameState, PlayerId, PlayerView } from './types.js';

/** The game as `playerId` may see it: other hands are reduced to counts and the deck to its size. */
export function viewFor(state: GameState, playerId: PlayerId): PlayerView {
  return {
    you: playerId,
    hand: handOf(state, playerId).slice(),
    players: state.players.map((p) => ({ id: p.id, handCount: p.hand.length, out: state.out.includes(p.id) })),
    rules: state.rules,
    deckCount: state.deck.length,
    trumpCard: state.deck.length > 0 ? state.trumpCard : null,
    trumpSuit: state.trumpSuit,
    discardCount: state.discard.length,
    table: state.table.map((p) => ({ ...p })),
    attacker: state.attacker,
    defender: state.defender,
    passed: state.passed.slice(),
    taking: state.taking,
    result: state.result,
    bout: state.bout,
  };
}
