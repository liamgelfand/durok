export const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'] as const;
export type Suit = (typeof SUITS)[number];

/** 11 = Jack, 12 = Queen, 13 = King, 14 = Ace. */
export const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;
export type Rank = (typeof RANKS)[number];

export interface Card {
  readonly suit: Suit;
  readonly rank: Rank;
}

export type DeckSize = 36 | 52;

/** Builds an ordered (unshuffled) deck: 6..Ace for 36 cards, 2..Ace for 52. */
export function createDeck(size: DeckSize): Card[] {
  const minRank = size === 36 ? 6 : 2;
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      if (rank >= minRank) deck.push({ suit, rank });
    }
  }
  return deck;
}

export function sameCard(a: Card, b: Card): boolean {
  return a.suit === b.suit && a.rank === b.rank;
}

const RANK_LABELS: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const SUIT_LABELS: Record<Suit, string> = { clubs: 'C', diamonds: 'D', hearts: 'H', spades: 'S' };

/** Short, unique label such as "10H" or "AS". */
export function cardKey(card: Card): string {
  return `${RANK_LABELS[card.rank] ?? String(card.rank)}${SUIT_LABELS[card.suit]}`;
}

/** Does `defense` beat `attack`? Higher card of the same suit, or any trump over a non-trump. */
export function beats(attack: Card, defense: Card, trump: Suit): boolean {
  if (defense.suit === attack.suit) return defense.rank > attack.rank;
  return defense.suit === trump;
}
