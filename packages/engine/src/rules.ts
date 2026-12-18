import type { DeckSize } from './cards.js';

export interface RulesConfig {
  /** Non-defending players may add cards whose rank is already on the table (podkidnoy). Otherwise only the attacker adds. */
  readonly throwIn: boolean;
  /** The defender may pass the attack on with a card of the same rank before anything is beaten (perevodnoy). */
  readonly transfer: boolean;
  /** Number of seats, 2 to 6. */
  readonly players: number;
  /** 36 (6 to Ace) or 52 (2 to Ace). */
  readonly deckSize: DeckSize;
  /** Maximum attack cards in one bout (1 to 6). Also never more than the defender can answer. */
  readonly maxAttackCards: number;
}

export const HAND_SIZE = 6;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const MAX_ATTACK_CARDS = 6;

export const DEFAULT_RULES: RulesConfig = {
  throwIn: true,
  transfer: false,
  players: 2,
  deckSize: 36,
  maxAttackCards: 6,
};

/** Fills unspecified rules with defaults. Does not validate; see `validateRules`. */
export function resolveRules(partial: Partial<RulesConfig> = {}): RulesConfig {
  return { ...DEFAULT_RULES, ...partial };
}

/** Returns a list of human-readable problems; empty when the config is valid. */
export function validateRules(rules: RulesConfig): string[] {
  const errors: string[] = [];
  if (typeof rules.throwIn !== 'boolean') errors.push('throwIn must be a boolean');
  if (typeof rules.transfer !== 'boolean') errors.push('transfer must be a boolean');
  if (!Number.isInteger(rules.players) || rules.players < MIN_PLAYERS || rules.players > MAX_PLAYERS) {
    errors.push(`players must be an integer from ${MIN_PLAYERS} to ${MAX_PLAYERS}`);
  }
  if (rules.deckSize !== 36 && rules.deckSize !== 52) errors.push('deckSize must be 36 or 52');
  if (
    !Number.isInteger(rules.maxAttackCards) ||
    rules.maxAttackCards < 1 ||
    rules.maxAttackCards > MAX_ATTACK_CARDS
  ) {
    errors.push(`maxAttackCards must be an integer from 1 to ${MAX_ATTACK_CARDS}`);
  }
  if (errors.length === 0 && rules.players * HAND_SIZE > rules.deckSize) {
    errors.push(`a ${rules.deckSize}-card deck cannot deal ${HAND_SIZE} cards to ${rules.players} players`);
  }
  return errors;
}
