/**
 * How far each card in the hand overlaps the one before it so that `count` cards of `cardWidth` fit in `available`
 * pixels. Negative values are a gap: cards sit `gap` apart when there is room for that, closer when there is not.
 */
export function handOverlap(count: number, cardWidth: number, available: number, gap = 0): number {
  if (count < 2) return -gap;
  return Math.max(-gap, (count * cardWidth - available) / (count - 1));
}

export type SeatSide = 'top' | 'left' | 'right';

export interface Seat {
  readonly side: SeatSide;
  /** Horizontal position of a top seat across the table, from 0 (left) to 1 (right). Side seats use 0 or 1. */
  readonly x: number;
}

const left: Seat = { side: 'left', x: 0 };
const right: Seat = { side: 'right', x: 1 };
const top = (x: number): Seat => ({ side: 'top', x });

/**
 * Where each opponent sits, in seating order starting with the player after you, going round the table clockwise:
 * up your left edge, across the top, down your right edge. 1 opponent: top centre. 2: top left and top right.
 * 3: left, top, right. 4 or 5: left, a top row of 2 or 3, right.
 */
export function opponentSeats(count: number): Seat[] {
  switch (count) {
    case 0:
      return [];
    case 1:
      return [top(0.5)];
    case 2:
      return [top(0.22), top(0.78)];
    case 3:
      return [left, top(0.5), right];
    case 4:
      return [left, top(0.3), top(0.7), right];
    case 5:
      return [left, top(0.2), top(0.5), top(0.8), right];
    default:
      return Array.from({ length: count }, (_, i) => top((i + 0.5) / count));
  }
}
