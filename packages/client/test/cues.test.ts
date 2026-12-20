import { afterEach, describe, expect, it, vi } from 'vitest';
import { cueFor } from '../src/motion/cues.js';
import { signal } from '../src/feedback.js';
import { illegalReason } from '../src/play.js';
import { card, defendingView } from './fixtures.js';

afterEach(() => vi.unstubAllGlobals());

describe('cueFor', () => {
  const base = defendingView();

  it('deals when the first view arrives with a hand', () => {
    expect(cueFor(null, base)).toBe('deal');
  });

  it('plays when a card lands on the table', () => {
    const next = { ...base, table: [...base.table, { attack: card(9, 'hearts'), defense: null }] };
    expect(cueFor(base, next)).toBe('play');
    const defended = { ...base, table: [{ ...base.table[0]!, defense: card(10, 'clubs') }] };
    expect(cueFor(base, defended)).toBe('play');
  });

  it('takes when the table empties into your hand', () => {
    const next = { ...base, table: [], hand: [...base.hand, card(9, 'clubs')] };
    expect(cueFor({ ...base, taking: true }, next)).toBe('take');
  });

  it('takes (not deals) when the bout ends with a take and the bout counter moves on', () => {
    const taking = { ...base, taking: true };
    const next = { ...base, taking: false, bout: base.bout + 1, table: [], hand: [...base.hand, card(9, 'clubs')] };
    expect(cueFor(taking, next)).toBe('take');
  });

  it('deals when a defended bout ends and the hand is refilled', () => {
    const next = { ...base, bout: base.bout + 1, table: [], hand: [...base.hand, card(9, 'clubs')] };
    expect(cueFor(base, next)).toBe('deal');
  });

  it('says win or lose when the game ends, once', () => {
    const lost = { ...base, result: { durak: base.you, finishOrder: [] } };
    const won = { ...base, result: { durak: 'p2', finishOrder: [base.you] } };
    expect(cueFor(base, lost)).toBe('lose');
    expect(cueFor(base, won)).toBe('win');
    expect(cueFor(won, won)).toBeNull();
  });

  it('stays quiet when nothing changed', () => {
    expect(cueFor(base, { ...base })).toBeNull();
  });
});

describe('signal', () => {
  it('vibrates unless muted, and copes with no vibrate support', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    signal('play', true);
    expect(vibrate).not.toHaveBeenCalled();
    signal('play', false);
    expect(vibrate).toHaveBeenCalledTimes(1);
    vi.stubGlobal('navigator', {});
    expect(() => signal('play', false)).not.toThrow();
  });
});

describe('illegalReason', () => {
  const view = defendingView();
  it('explains why a card cannot be played', () => {
    expect(illegalReason(view, [], card(7, 'hearts'))).toBe('Not your turn yet');
    expect(illegalReason(view, [{ type: 'take' }], card(7, 'hearts'))).toMatch(/can't beat/);
    const attacking = { ...view, defender: 'p2', attacker: view.you };
    expect(illegalReason(attacking, [{ type: 'pass' }], card(7, 'hearts'))).toMatch(/doesn't match a rank/);
  });
});
