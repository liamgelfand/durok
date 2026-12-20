import type { PlayerView } from '@durok/engine';

export type Cue = 'deal' | 'play' | 'take' | 'win' | 'lose';

/** The sound and haptic cue for a change between two views of the same game, or null when nothing worth signalling happened. */
export function cueFor(prev: PlayerView | null, next: PlayerView): Cue | null {
  if (next.result && !prev?.result) return next.result.durak === next.you ? 'lose' : 'win';
  if (!prev) return next.hand.length > 0 ? 'deal' : null;
  // A take also ends the bout (and bumps `bout`), so it must be checked before the refill that follows a bout.
  if (prev.taking && prev.table.length > 0 && next.table.length === 0) return 'take';
  if (next.bout !== prev.bout && next.hand.length > prev.hand.length) return 'deal';
  const cards = (v: PlayerView) => v.table.length + v.table.filter((p) => p.defense).length;
  if (cards(next) > cards(prev)) return 'play';
  return null;
}
