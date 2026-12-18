import type { Card } from '@durok/engine';
import { SUIT_SYMBOLS, cardName, isRed, rankLabel } from '../play.js';

interface PlayingCardProps {
  card: Card;
  /** Marks the card as a trump in its accessible name. */
  trump?: boolean;
  /** Makes the card a button. */
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  /** Extra text for the accessible name, e.g. "beat this card". */
  hint?: string;
  className?: string;
}

/** A CSS-drawn playing card: rank and suit in two corners and a large suit symbol in the middle. */
export function PlayingCard({ card, trump = false, onClick, disabled = false, selected = false, hint, className }: PlayingCardProps) {
  const label = [cardName(card), trump ? 'trump' : null, hint].filter(Boolean).join(', ');
  const classes = ['card', isRed(card.suit) ? 'card--red' : 'card--black', selected ? 'card--selected' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  const face = (
    <>
      <span className="card__corner" aria-hidden="true">
        {rankLabel(card)}
        <br />
        {SUIT_SYMBOLS[card.suit]}
      </span>
      <span className="card__pip" aria-hidden="true">
        {SUIT_SYMBOLS[card.suit]}
      </span>
      <span className="card__corner card__corner--bottom" aria-hidden="true">
        {rankLabel(card)}
        <br />
        {SUIT_SYMBOLS[card.suit]}
      </span>
    </>
  );
  if (!onClick) {
    return (
      <div className={classes} role="img" aria-label={label}>
        {face}
      </div>
    );
  }
  return (
    <button type="button" className={classes} aria-label={label} aria-pressed={selected} disabled={disabled} onClick={onClick}>
      {face}
    </button>
  );
}

export function CardBack({ className, label }: { className?: string; label?: string }) {
  return (
    <div
      className={['card', 'card--back', className ?? ''].filter(Boolean).join(' ')}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    />
  );
}
