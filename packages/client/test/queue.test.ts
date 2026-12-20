import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SnapshotQueue } from '../src/motion/queue.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(stepMs = 100, maxBacklog = 3) {
  const shown: number[] = [];
  const queue = new SnapshotQueue<number>((n) => shown.push(n), { stepMs, maxBacklog });
  return { shown, queue };
}

describe('SnapshotQueue', () => {
  it('shows the first update at once and later ones one step apart, in order', () => {
    const { shown, queue } = setup();
    queue.push(1);
    queue.push(2);
    queue.push(3);
    expect(shown).toEqual([1]);
    vi.advanceTimersByTime(100);
    expect(shown).toEqual([1, 2]);
    vi.advanceTimersByTime(100);
    expect(shown).toEqual([1, 2, 3]);
  });

  it('shows an update immediately once the queue has gone idle', () => {
    const { shown, queue } = setup();
    queue.push(1);
    vi.advanceTimersByTime(500);
    queue.push(2);
    expect(shown).toEqual([1, 2]);
  });

  it('skips the oldest waiting updates beyond the backlog, keeping the newest', () => {
    const { shown, queue } = setup(100, 2);
    for (let i = 1; i <= 6; i++) queue.push(i);
    expect(queue.size).toBe(2);
    vi.advanceTimersByTime(1000);
    expect(shown).toEqual([1, 5, 6]);
  });

  it('flush jumps to the newest update and clears the queue', () => {
    const { shown, queue } = setup();
    queue.push(1);
    queue.push(2);
    queue.push(3);
    queue.flush();
    expect(shown).toEqual([1, 3]);
    vi.advanceTimersByTime(1000);
    expect(shown).toEqual([1, 3]);
  });

  it('passes everything straight through when pacing is off', () => {
    const { shown, queue } = setup(0);
    queue.push(1);
    queue.push(2);
    expect(shown).toEqual([1, 2]);
  });

  it('turning pacing off releases what was waiting', () => {
    const { shown, queue } = setup();
    queue.push(1);
    queue.push(2);
    queue.setOptions({ stepMs: 0, maxBacklog: 1 });
    expect(shown).toEqual([1, 2]);
  });

  it('dispose drops waiting updates', () => {
    const { shown, queue } = setup();
    queue.push(1);
    queue.push(2);
    queue.dispose();
    vi.advanceTimersByTime(1000);
    expect(shown).toEqual([1]);
  });
});
