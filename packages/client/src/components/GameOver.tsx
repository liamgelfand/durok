import { useEffect, useRef } from 'react';
import type { GameResult, PlayerId } from '@durok/engine';

interface GameOverProps {
  result: GameResult;
  you: PlayerId;
  nameOf: (id: PlayerId) => string;
  onPlayAgain: () => void;
  onLeave: () => void;
}

/** The end-of-game sheet. It stays until the player chooses to play again or leave. */
export function GameOver({ result, you, nameOf, onPlayAgain, onLeave }: GameOverProps) {
  const again = useRef<HTMLButtonElement>(null);
  useEffect(() => again.current?.focus(), []);

  const name = (id: PlayerId) => (id === you ? 'You' : nameOf(id));
  const headline = result.durak === null ? "It's a draw" : result.durak === you ? "You're the durak" : 'You won';
  const outcome = result.durak === null ? 'Everyone went out together.' : `Durak: ${name(result.durak)}`;

  return (
    <div className="overlay">
      <section className="panel sheet" role="dialog" aria-modal="true" aria-labelledby="game-over-heading">
        <h2 id="game-over-heading" className="sheet__headline">
          {headline}
        </h2>
        <p className={`sheet__outcome${result.durak === you ? ' sheet__outcome--lost' : ''}`}>{outcome}</p>
        {(result.finishOrder.length > 0 || result.durak !== null) && (
          <ol className="results">
            {result.finishOrder.map((id) => (
              <li key={id}>{name(id)}</li>
            ))}
            {result.durak !== null && (
              <li className="results__durak">
                {name(result.durak)} <span className="badge badge--attacker">Durak</span>
              </li>
            )}
          </ol>
        )}
        <div className="actions actions--stack">
          <button ref={again} type="button" className="pill pill--primary" onClick={onPlayAgain}>
            Play again
          </button>
          <button type="button" className="pill pill--ghost" onClick={onLeave}>
            Leave
          </button>
        </div>
      </section>
    </div>
  );
}
