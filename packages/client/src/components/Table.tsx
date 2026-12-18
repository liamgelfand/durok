import { useEffect, useState, type CSSProperties } from 'react';
import { cardKey, type Action, type Card, type PlayerId, type PlayerView } from '@durok/engine';
import type { RoomPlayer } from '@durok/protocol';
import {
  SUIT_SYMBOLS,
  canPass,
  canTake,
  canTransfer,
  cardName,
  cardOptions,
  isPlayable,
  sortHand,
  tapAction,
  turnInfo,
} from '../play.js';
import { CardBack, PlayingCard } from './PlayingCard.js';

interface TableProps {
  view: PlayerView;
  legalActions: readonly Action[];
  /** Room players, for names and connection state. */
  players: readonly RoomPlayer[];
  onAction: (action: Action) => void;
}

export function Table({ view, legalActions, players, onAction }: TableProps) {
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

  // Opponents in seating order, starting with the player after you.
  const seat = view.players.findIndex((p) => p.id === view.you);
  const opponents = [...view.players.slice(seat + 1), ...view.players.slice(0, Math.max(seat, 0))].filter(
    (p) => p.id !== view.you,
  );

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

  return (
    <main className={`screen table${myTurn ? ' table--my-turn' : ''}`}>
      <h1 className="visually-hidden">Game table</h1>
      <ul className="opponents" aria-label="Opponents">
        {opponents.map((p) => {
          const room = players.find((rp) => rp.id === p.id);
          const waiting = turn.waitingOn.includes(p.id);
          return (
            <li key={p.id} className={`opponent${waiting ? ' opponent--turn' : ''}${p.out ? ' opponent--out' : ''}`}>
              <span className="opponent__name">
                {waiting && <span className="turn-dot" aria-label="Their turn" />}
                {nameOf(p.id)}
                {room && !room.connected && <span className="badge badge--muted">offline</span>}
              </span>
              <span className="opponent__cards" aria-label={p.out ? 'Out of the game' : `${p.handCount} cards`}>
                {p.out ? (
                  'Out'
                ) : (
                  <>
                    <span className="mini-backs" aria-hidden="true">
                      {Array.from({ length: Math.min(p.handCount, 6) }, (_, i) => (
                        <span key={i} className="mini-back" />
                      ))}
                    </span>
                    {p.handCount}
                  </>
                )}
              </span>
              <span className="opponent__roles">
                {roleBadges(p.id).map((badge) => (
                  <span key={badge} className={`badge badge--${badge.toLowerCase()}`}>
                    {badge}
                  </span>
                ))}
              </span>
            </li>
          );
        })}
      </ul>

      <section className="board" aria-label="Board">
        <div className="deck-area">
          {view.deckCount > 0 ? (
            <div className="deck">
              {view.trumpCard && <PlayingCard card={view.trumpCard} trump className="deck__trump" />}
              <CardBack className="deck__pile" label={`Deck, ${view.deckCount} cards`} />
              <span className="deck__count" aria-hidden="true">
                {view.deckCount}
              </span>
            </div>
          ) : (
            <p className="deck-empty">Deck empty</p>
          )}
          <p className={`trump-suit card--${view.trumpSuit === 'hearts' || view.trumpSuit === 'diamonds' ? 'red' : 'black'}`}>
            Trump <span aria-hidden="true">{SUIT_SYMBOLS[view.trumpSuit]}</span>
            <span className="visually-hidden">{view.trumpSuit}</span>
          </p>
          <p className="muted small">Discard: {view.discardCount}</p>
        </div>

        <ul className="pairs" aria-label={`Table, ${view.table.length} attack cards`}>
          {view.table.length === 0 && <li className="pairs__empty muted">No cards on the table</li>}
          {view.table.map((pair, index) => {
            const target = selected && selectedOptions?.defendTargets.includes(index);
            return (
              <li key={index} className="pair">
                {target ? (
                  <PlayingCard
                    card={pair.attack}
                    trump={isTrump(pair.attack)}
                    className="pair__attack card--target"
                    hint={`beat it with ${cardName(selected)}`}
                    onClick={() => onAction({ type: 'defend', card: selected, target: index })}
                  />
                ) : (
                  <PlayingCard card={pair.attack} trump={isTrump(pair.attack)} className="pair__attack" />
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
        </ul>
      </section>

      <div className="status-bar">
        <p className="turn" role="status">
          {myTurn && <strong>Your move. </strong>}
          {turn.message}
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

      <div className="controls">
        {canTake(legalActions) && (
          <button type="button" className="danger" onClick={() => onAction({ type: 'take' })}>
            Take
          </button>
        )}
        {canPass(legalActions) && (
          <button type="button" onClick={() => onAction({ type: 'pass' })}>
            Done
          </button>
        )}
        {view.rules.transfer && view.defender === view.you && (
          <button
            type="button"
            disabled={!selected || !selectedOptions?.transfer}
            onClick={() => selected && onAction({ type: 'transfer', card: selected })}
          >
            Transfer
          </button>
        )}
        {selected && selectedOptions?.attack && (
          <button type="button" className="primary" onClick={() => onAction({ type: 'attack', card: selected })}>
            Play {cardName(selected)}
          </button>
        )}
      </div>

      <div className="hand" aria-label={`Your hand, ${hand.length} cards`} style={{ '--n': hand.length } as CSSProperties}>
        {hand.map((card) => {
          const playable = isPlayable(cardOptions(legalActions, card));
          return (
            <PlayingCard
              key={cardKey(card)}
              card={card}
              trump={isTrump(card)}
              disabled={!playable}
              selected={cardKey(card) === selectedKey}
              onClick={() => tap(card)}
            />
          );
        })}
      </div>
    </main>
  );
}
