import type { Suit } from '@durok/engine';

/** Our own suit outlines on a 24x24 grid. Each suit has a distinct shape, so colour is never the only cue. */
const PATHS: Record<Suit, string> = {
  hearts:
    'M12 21.6C10.9 20.6 2 14.4 2 8.2 2 5 4.4 2.6 7.4 2.6c1.9 0 3.6 1.1 4.6 2.7 1-1.6 2.7-2.7 4.6-2.7 3 0 5.4 2.4 5.4 5.6 0 6.2-8.9 12.4-10 13.4Z',
  diamonds: 'M12 1.5Q15.6 7.3 20.6 12 15.6 16.7 12 22.5 8.4 16.7 3.4 12 8.4 7.3 12 1.5Z',
  spades:
    'M12 1.6c1 1.1 10 7.3 10 12.6 0 3-2.3 5-4.8 5-1.6 0-3-.8-3.9-2 .2 2.2 1.1 4 2.7 5.4H8c1.6-1.4 2.5-3.2 2.7-5.4-.9 1.2-2.3 2-3.9 2C4.3 19.2 2 17.2 2 14.2 2 8.9 11 2.7 12 1.6Z',
  clubs:
    'M7.4 6.8a4.6 4.6 0 1 1 9.2 0 4.6 4.6 0 1 1-9.2 0ZM1.8 14.2a4.6 4.6 0 1 1 9.2 0 4.6 4.6 0 1 1-9.2 0ZM13 14.2a4.6 4.6 0 1 1 9.2 0 4.6 4.6 0 1 1-9.2 0ZM9 12.4a3 3 0 1 1 6 0 3 3 0 1 1-6 0ZM12 13c0 4.2.9 7.1 3 9.4H9c2.1-2.3 3-5.2 3-9.4Z',
};

export function SuitIcon({ suit, className }: { suit: Suit; className?: string }) {
  return (
    <svg className={['suit', className ?? ''].filter(Boolean).join(' ')} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[suit]} />
    </svg>
  );
}
