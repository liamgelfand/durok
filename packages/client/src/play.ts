import {
  MIN_PLAYERS,
  SUITS,
  cardKey,
  sameCard,
  type Action,
  type Card,
  type PlayerId,
  type PlayerView,
  type Suit,
} from '@durok/engine';
import type { RoomState } from '@durok/protocol';

/** What one card in your hand can do right now, from the server's legal actions. */
export interface CardOptions {
  readonly attack: boolean;
  readonly transfer: boolean;
  /** Table indexes this card can beat. */
  readonly defendTargets: readonly number[];
}

export function cardOptions(legal: readonly Action[], card: Card): CardOptions {
  let attack = false;
  let transfer = false;
  const defendTargets: number[] = [];
  for (const action of legal) {
    if (action.type === 'take' || action.type === 'pass' || !sameCard(action.card, card)) continue;
    if (action.type === 'attack') attack = true;
    else if (action.type === 'transfer') transfer = true;
    else defendTargets.push(action.target);
  }
  return { attack, transfer, defendTargets };
}

export const isPlayable = (options: CardOptions): boolean =>
  options.attack || options.transfer || options.defendTargets.length > 0;

/**
 * The action to send when a card is tapped, or null when the player must choose (several targets, or a
 * transfer, which always goes through the Transfer button so it is never played by accident).
 */
export function tapAction(options: CardOptions, card: Card): Action | null {
  if (options.transfer) return null;
  const choices = (options.attack ? 1 : 0) + options.defendTargets.length;
  if (choices !== 1) return null;
  if (options.attack) return { type: 'attack', card };
  return { type: 'defend', card, target: options.defendTargets[0] as number };
}

export const canTake = (legal: readonly Action[]): boolean => legal.some((a) => a.type === 'take');
export const canPass = (legal: readonly Action[]): boolean => legal.some((a) => a.type === 'pass');
export const canTransfer = (legal: readonly Action[]): boolean => legal.some((a) => a.type === 'transfer');

// ---------------------------------------------------------------------------
// Labels

export const SUIT_SYMBOLS: Record<Suit, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };
const RANK_NAMES: Record<number, string> = { 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' };

export const isRed = (suit: Suit): boolean => suit === 'hearts' || suit === 'diamonds';

/** Corner label such as "10" or "Q". */
export const rankLabel = (card: Card): string => cardKey(card).slice(0, -1);

/** Spoken name such as "Queen of hearts". */
export const cardName = (card: Card): string => `${RANK_NAMES[card.rank] ?? String(card.rank)} of ${card.suit}`;

/** Hand order: by suit with the trumps grouped last, then by rank within each suit. */
export function sortHand(hand: readonly Card[], trump: Suit): Card[] {
  const suitOrder = (suit: Suit) => (suit === trump ? SUITS.length : SUITS.indexOf(suit));
  return [...hand].sort((a, b) => suitOrder(a.suit) - suitOrder(b.suit) || a.rank - b.rank);
}

// ---------------------------------------------------------------------------
// Whose turn

export interface TurnInfo {
  /** Players who can act now. */
  readonly waitingOn: readonly PlayerId[];
  readonly message: string;
}

/** Summarises the bout for the status line, from the public view only. */
export function turnInfo(view: PlayerView, nameOf: (id: PlayerId) => string): TurnInfo {
  const name = (id: PlayerId) => (id === view.you ? 'You' : nameOf(id));
  if (view.result) return { waitingOn: [], message: 'Game over' };
  const active = view.players.filter((p) => !p.out).map((p) => p.id);
  const attackers = view.rules.throwIn
    ? active.filter((id) => id !== view.defender && !view.passed.includes(id))
    : active.filter((id) => id === view.attacker && !view.passed.includes(id));

  if (view.table.length === 0) {
    return { waitingOn: [view.attacker], message: `${name(view.attacker)} ${view.attacker === view.you ? 'lead' : 'leads'} the attack` };
  }
  if (view.taking) {
    return { waitingOn: attackers, message: `${name(view.defender)} ${view.defender === view.you ? 'are' : 'is'} taking; attackers may add cards` };
  }
  if (view.table.some((pair) => pair.defense === null)) {
    return { waitingOn: [view.defender], message: `${name(view.defender)} must beat the attack or take` };
  }
  return { waitingOn: attackers, message: 'All beaten: attackers may add cards or say done' };
}

/** The one-line status shown above your hand: what you should do, or whom you are waiting for. */
export function statusLine(view: PlayerView, legal: readonly Action[], nameOf: (id: PlayerId) => string): string {
  if (view.result) return 'Game over';
  if (legal.length > 0) {
    const unbeaten = view.table.filter((pair) => pair.defense === null);
    if (view.defender === view.you && !view.taking && unbeaten[0]) {
      return unbeaten.length === 1 ? `Defend: beat the ${cardName(unbeaten[0].attack)}` : `Defend: beat ${unbeaten.length} cards`;
    }
    if (view.table.length === 0) return 'Your turn: attack';
    if (view.taking) return `Your turn: ${nameOf(view.defender)} is taking, add cards or say done`;
    return 'Your turn: add cards or say done';
  }
  const turn = turnInfo(view, nameOf);
  const others = turn.waitingOn.filter((id) => id !== view.you);
  return others.length > 0 ? `Waiting for ${others.map(nameOf).join(', ')}…` : turn.message;
}

/** A short reason a tapped card cannot be played right now, for the toast after an illegal tap. */
export function illegalReason(view: PlayerView, legal: readonly Action[], card: Card): string {
  if (view.result) return 'The game is over';
  if (legal.length === 0) return 'Not your turn yet';
  const name = cardName(card);
  if (view.defender === view.you && !view.taking) {
    return view.table.some((pair) => pair.defense === null)
      ? `The ${name} can't beat that card: use a higher card of the same suit, or a trump`
      : `The ${name} can't be played now`;
  }
  if (view.table.length === 0) return `The ${name} can't lead`;
  if (view.table.length >= view.rules.maxAttackCards) return 'The table is full';
  return `The ${name} doesn't match a rank on the table`;
}

// ---------------------------------------------------------------------------
// Lobby

/** Why the host cannot start yet, or null when they can. The server needs 2+ players, all ready. */
export function startBlocker(room: RoomState): string | null {
  if (room.players.length < MIN_PLAYERS) return `Need at least ${MIN_PLAYERS} players to start`;
  const waiting = room.players.filter((p) => !p.ready).map((p) => (p.id === room.you ? 'you' : p.name));
  if (waiting.length > 0) return `Waiting for ${waiting.join(', ')} to get ready`;
  return null;
}
