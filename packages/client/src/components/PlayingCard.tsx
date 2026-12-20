import type { Card } from '@durok/engine';
import { cardName, rankLabel } from '../play.js';
import { SuitIcon } from './SuitIcon.js';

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

/**
 * A drawn playing card: a jumbo index (rank over suit) top left and mirrored bottom right, and one large suit in the
 * middle, or the letter plus suit for court cards. Its size comes from `--card-w` alone.
 */
export function PlayingCard({ card, trump = false, onClick, disabled = false, selected = false, hint, className }: PlayingCardProps) {
  const label = [cardName(card), trump ? 'trump' : null, hint].filter(Boolean).join(', ');
  const classes = ['card', `card--${card.suit}`, trump ? 'card--trump' : '', selected ? 'card--selected' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  const rank = rankLabel(card);
  const court = card.rank > 10 && card.rank < 14;
  const index = (
    <>
      <span className="card__rank">{rank}</span>
      <SuitIcon suit={card.suit} />
    </>
  );
  const face = (
    <span className="card__face" aria-hidden="true">
      <span className="card__index">{index}</span>
      <span className={`card__center${court ? ' card__center--court' : ''}`}>
        {court && <span className="card__court">{rank}</span>}
        <SuitIcon suit={card.suit} />
      </span>
      <span className="card__index card__index--bottom">{index}</span>
    </span>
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
