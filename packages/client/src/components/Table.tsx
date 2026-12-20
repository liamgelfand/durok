import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { cardKey, type Action, type Card, type PlayerId, type PlayerView } from '@durok/engine';
import type { RoomPlayer } from '@durok/protocol';
import { handOverlap, opponentSeats, type Seat } from '../layout.js';
import {
  canPass,
  canTake,
  canTransfer,
  cardName,
  cardOptions,
  isPlayable,
  sortHand,
  statusLine,
  tapAction,
  turnInfo,
} from '../play.js';
import { CardBack, PlayingCard } from './PlayingCard.js';
import { SuitIcon } from './SuitIcon.js';

interface TableProps {
  view: PlayerView;
  legalActions: readonly Action[];
  /** Room players, for names and connection state. */
  players: readonly RoomPlayer[];
  onAction: (action: Action) => void;
  /** Extra controls shown beside the deck, such as the display settings. */
  menu?: ReactNode;
}

/** Space between hand cards when they fit without overlapping, in pixels. */
const HAND_GAP = 4;

/** Overlap of the hand cards so the row always fits its container (see `handOverlap`). */
function useHandOverlap(ref: RefObject<HTMLElement | null>, count: number): number {
  const [overlap, setOverlap] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const first = element.firstElementChild;
      if (!(first instanceof HTMLElement)) return;
      const style = getComputedStyle(element);
      const available = element.clientWidth - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0');
      setOverlap(available > 0 ? handOverlap(count, first.offsetWidth, available, HAND_GAP) : 0);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, count]);
  return overlap;
}

export function Table({ view, legalActions, players, onAction, menu }: TableProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // A new view means the situation changed; drop any half-made choice.
  useEffect(() => setSelectedKey(null), [view, legalActions]);

  const nameOf = (id: PlayerId) => players.find((p) => p.id === id)?.name ?? 'Player';
  const turn = turnInfo(view, nameOf);
  const hand = sortHand(view.hand, view.trumpSuit);
  const selected = hand.find((card) => cardKey(card) === selectedKey) ?? null;
  const selectedOptions = selected ? cardOptions(legalActions, selected) : null;
  const myTurn = legalActions.length > 0;
  const isTrump = (card: Card) => card.suit === view.trumpSuit;
  const handRef = useRef<HTMLDivElement>(null);
  const overlap = useHandOverlap(handRef, hand.length);

  // Opponents in seating order, starting with the player after you.
  const seat = view.players.findIndex((p) => p.id === view.you);
  const opponents = [...view.players.slice(seat + 1), ...view.players.slice(0, Math.max(seat, 0))].filter(
    (p) => p.id !== view.you,
  );
  const seats = opponentSeats(opponents.length);
  const meOut = view.players.find((p) => p.id === view.you)?.out ?? false;
  const defending = view.defender === view.you;

  function tap(card: Card) {
    const action = tapAction(cardOptions(legalActions, card), card);
    if (action) onAction(action);
    else setSelectedKey((key) => (key === cardKey(card) ? null : cardKey(card)));
  }

  function roleBadges(id: PlayerId) {
    const badges: string[] = [];
    if (id === view.attacker) badges.push('Attacker');
    if (id === view.defender) badges.push(view.taking ? 'Taking' : 'Defender');
    if (view.passed.includes(id)) badges.push('Done');
    return badges;
  }

  const myBadges = roleBadges(view.you);
  const pileBacks = Math.min(3, Math.max(0, view.deckCount - (view.trumpCard ? 1 : 0)));
  const emptySlots = Math.max(0, view.rules.maxAttackCards - view.table.length);
  const playLabel = selected && selectedOptions?.attack ? `Play ${cardName(selected)}` : null;

  return (
    <main className={`screen table${myTurn ? ' table--my-turn' : ''}`}>
      <h1 className="visually-hidden">Game table</h1>
      <div className={`arena${seats.some((s) => s.side !== 'top') ? ' arena--sides' : ''}`}>
        <ul className="opponents" aria-label="Opponents">
          {opponents.map((p, i) => {
            const room = players.find((rp) => rp.id === p.id);
            const waiting = turn.waitingOn.includes(p.id);
            const place: Seat = seats[i] ?? { side: 'top', x: 0.5 };
            return (
              <li
                key={p.id}
                className={`opponent opponent--${place.side}${waiting ? ' opponent--turn' : ''}${p.out ? ' opponent--out' : ''}`}
                style={{ '--x': place.x } as CSSProperties}
              >
                <span className="opponent__fan" aria-hidden="true">
                  {Array.from({ length: Math.min(p.handCount, 5) }, (_, j) => (
                    <span key={j} className="mini-back" style={{ '--i': j - (Math.min(p.handCount, 5) - 1) / 2 } as CSSProperties} />
                  ))}
                </span>
                <span className="opponent__name">
                  {nameOf(p.id)}
                  {waiting && <span className="visually-hidden">, their turn</span>}
                </span>
                <span className="opponent__meta">
                  <span className="count-badge" aria-label={p.out ? 'Out of the game' : `${p.handCount} cards`}>
                    {p.out ? 'Out' : p.handCount}
                  </span>
                  {roleBadges(p.id).map((badge) => (
                    <span key={badge} className={`badge badge--${badge.toLowerCase()}`}>
                      {badge}
                    </span>
                  ))}
                  {room && !room.connected && <span className="badge badge--muted">offline</span>}
                </span>
              </li>
            );
          })}
        </ul>

        <section className="board" aria-label="Board">
          <div className="deck-area">
            <div className={`deck${view.deckCount === 0 ? ' deck--empty' : ''}`}>
              {view.trumpCard && view.deckCount > 0 && <PlayingCard card={view.trumpCard} trump className="deck__trump" />}
              <div
                className="deck__pile"
                role="img"
                aria-label={view.deckCount > 0 ? `Deck, ${view.deckCount} cards` : 'Deck empty'}
              >
                {Array.from({ length: pileBacks }, (_, i) => (
                  <CardBack key={i} className="deck__back" />
                ))}
                {view.deckCount > 0 && (
                  <span className="deck__count" aria-hidden="true">
                    {view.deckCount}
                  </span>
                )}
              </div>
            </div>
            <p className={`trump-badge suit--${view.trumpSuit}`}>
              <SuitIcon suit={view.trumpSuit} />
              <span>
                Trump<span className="visually-hidden"> {view.trumpSuit}</span>
              </span>
            </p>
            <p className="discard">Discard {view.discardCount}</p>
            {menu}
          </div>

          <ul className="pairs" aria-label={`Table, ${view.table.length} attack cards`}>
            {view.table.map((pair, index) => {
              const target = selected && selectedOptions?.defendTargets.includes(index);
              const open = pair.defense === null ? ' card--open' : '';
              return (
                <li key={index} className="pair" style={{ '--tilt': `${index % 2 === 0 ? 3 : -3}deg` } as CSSProperties}>
                  {target ? (
                    <PlayingCard
                      card={pair.attack}
                      trump={isTrump(pair.attack)}
                      className={`pair__attack card--target${open}`}
                      hint={`beat it with ${cardName(selected)}`}
                      onClick={() => onAction({ type: 'defend', card: selected, target: index })}
                    />
                  ) : (
                    <PlayingCard card={pair.attack} trump={isTrump(pair.attack)} className={`pair__attack${open}`} />
                  )}
                  {pair.defense && (
                    <PlayingCard
                      card={pair.defense}
                      trump={isTrump(pair.defense)}
                      className="pair__defense"
                      hint={`beats ${cardName(pair.attack)}`}
                    />
                  )}
                </li>
              );
            })}
            {Array.from({ length: emptySlots }, (_, i) => (
              <li key={`slot-${i}`} className="pair pair--slot" aria-hidden="true" />
            ))}
          </ul>
        </section>
      </div>

      <div className="dock">
        <div className="status-bar">
          <p className={`status${myTurn ? ' status--mine' : ''}`} aria-live="polite">
            {statusLine(view, legalActions, nameOf)}
          </p>
          {myBadges.length > 0 && (
            <p className="my-roles">
              {myBadges.map((badge) => (
                <span key={badge} className={`badge badge--${badge.toLowerCase()}`}>
                  You: {badge}
                </span>
              ))}
            </p>
          )}
          {selected && selectedOptions && selectedOptions.defendTargets.length > 0 && (
            <p className="hint">Tap a highlighted table card to beat it with {cardName(selected)}.</p>
          )}
          {canTransfer(legalActions) && !selectedOptions?.transfer && (
            <p className="hint">To transfer, select a card of the same rank, then press Transfer.</p>
          )}
        </div>

        {!meOut && !view.result && (
          <div className="controls">
            {defending ? (
              <button type="button" className="pill pill--danger" disabled={!canTake(legalActions)} onClick={() => onAction({ type: 'take' })}>
                Take
              </button>
            ) : (
              <button
                type="button"
                className={`pill${canPass(legalActions) && !playLabel ? ' pill--primary' : ''}`}
                disabled={!canPass(legalActions)}
                onClick={() => onAction({ type: 'pass' })}
              >
                Done
              </button>
            )}
            {view.rules.transfer && defending && (
              <button
                type="button"
                className={`pill${selectedOptions?.transfer ? ' pill--primary' : ''}`}
                disabled={!selected || !selectedOptions?.transfer}
                onClick={() => selected && onAction({ type: 'transfer', card: selected })}
              >
                Transfer
              </button>
            )}
            {selected && playLabel && (
              <button type="button" className="pill pill--primary" onClick={() => onAction({ type: 'attack', card: selected })}>
                {playLabel}
              </button>
            )}
          </div>
        )}

        <div
          ref={handRef}
          className="hand"
          aria-label={`Your hand, ${hand.length} cards`}
          style={{ '--overlap': `${overlap}px` } as CSSProperties}
        >
          {hand.map((card) => {
            const playable = isPlayable(cardOptions(legalActions, card));
            return (
              <PlayingCard
                key={cardKey(card)}
                card={card}
                trump={isTrump(card)}
                disabled={!playable}
                selected={cardKey(card) === selectedKey}
                className={myTurn && !playable ? 'card--dimmed' : ''}
                onClick={() => tap(card)}
              />
            );
          })}
        </div>
      </div>
    </main>
  );
}
