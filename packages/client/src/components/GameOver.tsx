import { useEffect, useRef } from 'react';
import type { GameResult, PlayerId } from '@durok/engine';

interface GameOverProps {
  result: GameResult;
  you: PlayerId;
  nameOf: (id: PlayerId) => string;
  onPlayAgain: () => void;
  onLeave: () => void;
}

export function GameOver({ result, you, nameOf, onPlayAgain, onLeave }: GameOverProps) {
  const again = useRef<HTMLButtonElement>(null);
  useEffect(() => again.current?.focus(), []);

  const headline =
    result.durak === null ? "It's a draw!" : result.durak === you ? 'You are the durak!' : `${nameOf(result.durak)} is the durak!`;

  return (
    <div className="overlay">
      <section className="panel dialog" role="dialog" aria-modal="true" aria-labelledby="game-over-heading">
        <h2 id="game-over-heading">{headline}</h2>
        {result.finishOrder.length > 0 && (
          <>
            <p className="muted">Went out, in order:</p>
            <ol className="finish-order">
              {result.finishOrder.map((id) => (
                <li key={id}>{id === you ? 'You' : nameOf(id)}</li>
              ))}
            </ol>
          </>
        )}
        <div className="actions">
          <button ref={again} type="button" className="primary" onClick={onPlayAgain}>
            Play again
          </button>
          <button type="button" onClick={onLeave}>
            Leave room
          </button>
        </div>
      </section>
    </div>
  );
}
