import { describe, expect, it } from 'vitest';
import { handOverlap, opponentSeats } from '../src/layout.js';

describe('hand overlap', () => {
  it('keeps the gap when the cards fit', () => {
    expect(handOverlap(4, 60, 400, 4)).toBe(-4);
    expect(handOverlap(1, 60, 40, 4)).toBe(-4);
    expect(handOverlap(0, 60, 400)).toBe(-0);
  });

  it('closes the gap before overlapping', () => {
    // 4 cards of 60 in 246: 2 px apart.
    expect(handOverlap(4, 60, 246, 4)).toBe(-2);
  });

  it('overlaps just enough for the row to fill the width', () => {
    const overlap = handOverlap(12, 66, 374, 4);
    expect(overlap).toBeCloseTo((12 * 66 - 374) / 11);
    expect(12 * 66 - 11 * overlap).toBeCloseTo(374);
  });
});

describe('opponent seats', () => {
  const layout = (players: number) => opponentSeats(players - 1).map((s) => s.side);

  it('uses the top centre for two players and the top corners for three', () => {
    expect(opponentSeats(1)).toEqual([{ side: 'top', x: 0.5 }]);
    expect(layout(3)).toEqual(['top', 'top']);
    const [a, b] = opponentSeats(2);
    expect(a!.x).toBeLessThan(0.5);
    expect(b!.x).toBeGreaterThan(0.5);
  });

  it('adds the side edges from four players', () => {
    expect(layout(4)).toEqual(['left', 'top', 'right']);
    expect(layout(5)).toEqual(['left', 'top', 'top', 'right']);
    expect(layout(6)).toEqual(['left', 'top', 'top', 'top', 'right']);
  });

  it('orders the top row left to right', () => {
    const xs = opponentSeats(5).filter((s) => s.side === 'top').map((s) => s.x);
    expect(xs).toEqual([...xs].sort((p, q) => p - q));
  });
});
