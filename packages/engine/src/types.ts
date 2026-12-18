import type { Card, Suit } from './cards.js';
import type { RulesConfig } from './rules.js';

export type PlayerId = string;

export interface PlayerState {
  readonly id: PlayerId;
  readonly hand: readonly Card[];
}

export interface TablePair {
  readonly attack: Card;
  readonly defense: Card | null;
}

export interface GameResult {
  /** The player left holding cards, or null for a draw (everyone went out at once). */
  readonly durak: PlayerId | null;
  /** Players in the order they went out. */
  readonly finishOrder: readonly PlayerId[];
}

export interface GameState {
  readonly rules: RulesConfig;
  /** Seating order; play passes clockwise, i.e. to increasing index. */
  readonly players: readonly PlayerState[];
  /** Draw pile, index 0 is the top. The last card is the face-up trump card while it remains. */
  readonly deck: readonly Card[];
  readonly trumpCard: Card;
  readonly trumpSuit: Suit;
  /** Beaten cards, face down. */
  readonly discard: readonly Card[];
  readonly table: readonly TablePair[];
  /** Main attacker of the current bout (after a transfer, the player who transferred). */
  readonly attacker: PlayerId;
  readonly defender: PlayerId;
  /** Players who have declared they are done adding cards since the table last changed. */
  readonly passed: readonly PlayerId[];
  /** The defender has given up and will pick up once the attackers finish adding cards. */
  readonly taking: boolean;
  /** Players who have gone out, in order. */
  readonly out: readonly PlayerId[];
  /** Set once the game is over. */
  readonly result: GameResult | null;
  /** 1-based bout counter. */
  readonly bout: number;
}

export type Action =
  /** Lead the first card of a bout, or add (throw in) a card whose rank is already on the table. */
  | { readonly type: 'attack'; readonly card: Card }
  /** Beat the attack card at `target` (index into the table). */
  | { readonly type: 'defend'; readonly card: Card; readonly target: number }
  /** Pass the attack to the next player by adding a card of the attacking rank. */
  | { readonly type: 'transfer'; readonly card: Card }
  /** Defender gives up and will pick up the table. */
  | { readonly type: 'take' }
  /** An attacker is done adding cards for now. */
  | { readonly type: 'pass' };

export type ActionType = Action['type'];

export const ACTION_ERROR_CODES = [
  'game_over',
  'unknown_player',
  'not_your_turn',
  'card_not_in_hand',
  'illegal_card',
  'limit_reached',
  'rule_disabled',
  'invalid_action',
] as const;
export type ActionErrorCode = (typeof ACTION_ERROR_CODES)[number];

export interface ActionError {
  readonly code: ActionErrorCode;
  readonly message: string;
}

export type ActionResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly error: ActionError };

export interface PublicPlayer {
  readonly id: PlayerId;
  readonly handCount: number;
  readonly out: boolean;
}

/** What one player is allowed to see. Other hands and the deck order are hidden. */
export interface PlayerView {
  readonly you: PlayerId;
  /** Your own hand; empty if `you` is not seated in this game. */
  readonly hand: readonly Card[];
  readonly players: readonly PublicPlayer[];
  readonly rules: RulesConfig;
  readonly deckCount: number;
  /** The face-up trump card while it is still in the deck, otherwise null. */
  readonly trumpCard: Card | null;
  readonly trumpSuit: Suit;
  readonly discardCount: number;
  readonly table: readonly TablePair[];
  readonly attacker: PlayerId;
  readonly defender: PlayerId;
  readonly passed: readonly PlayerId[];
  readonly taking: boolean;
  readonly result: GameResult | null;
  readonly bout: number;
}
