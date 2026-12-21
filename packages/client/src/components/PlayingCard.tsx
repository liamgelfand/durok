import { useRef } from 'react';
import { m, type Variants } from 'motion/react';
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
  /** Animates the card between positions: cards sharing an id fly from one place to the other (hand to table and back). */
  layoutId?: string;
  /** Lets the card play an exit animation when it leaves inside an `AnimatePresence`, shaped by its `custom` value. */
  leaves?: boolean;
  /** Where the card comes from on first appearance, as an offset in pixels. */
  from?: { x?: number; y?: number } | undefined;
  /** Marks a card that was tapped but cannot be played: it keeps focusability but is announced as unavailable. */
  unavailable?: boolean;
}

/** How a card on the table leaves: to the discard pile, or (when taken) handed over to the hand by its `layoutId`. */
export type Leave = 'discard' | 'take';

const leaveVariants: Variants = {
  exit: (leave: Leave | undefined) =>
    leave === 'discard'
      ? { opacity: 0, scale: 0.6, x: -140, y: -30, transition: { duration: 0.3, ease: 'easeIn' } }
      : { opacity: 0, transition: { duration: 0.01 } },
};

/**
 * A drawn playing card: a jumbo index (rank over suit) top left and mirrored bottom right, and one large suit in the
 * middle, or the letter plus suit for court cards. Its size comes from `--card-w` alone.
 */
export function PlayingCard({ card, trump = false, onClick, disabled = false, selected = false, hint, className, layoutId, leaves = false, from, unavailable = false }: PlayingCardProps) {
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
  // The entrance is decided once, on mount. Table re-renders right after the first paint with `from` unset (the card
  // is then "seen"); dropping `initial`/`animate` mid-flight would strand the card at its starting opacity of 0.
  const entrance = useRef(from);
  const motionProps = {
    variants: leaveVariants,
    transition: { type: 'spring' as const, stiffness: 420, damping: 36 },
    ...(layoutId ? { layoutId, layout: 'position' as const } : {}),
    ...(leaves ? { exit: 'exit' } : {}),
    ...(entrance.current ? { initial: { opacity: 0, ...entrance.current }, animate: { opacity: 1, x: 0, y: 0 } } : {}),
  };
  if (!onClick) {
    return (
      <m.div className={classes} role="img" aria-label={label} {...motionProps}>
        {face}
      </m.div>
    );
  }
  return (
    <m.button
      type="button"
      className={classes}
      aria-label={label}
      aria-pressed={selected}
      aria-disabled={unavailable || undefined}
      disabled={disabled}
      onClick={onClick}
      {...motionProps}
    >
      {face}
    </m.button>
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
