import { describe, expect, it } from 'vitest';
import { applyAction, legalActions } from '../src/index.js';
import { act, attack, defend, hand, pass, rejectCode, scenario, take } from './helpers.js';

describe('redraw order', () => {
  it('attacker first, then the others clockwise, defender last', () => {
    // b attacks c; seats a, b, c, d. Expected draw order: b, d, a, c.
    let s = scenario({
      hands: {
        a: ['6C', '7C', '8C', '9C', '10C'],
        b: ['7H', 'JC', 'QC', 'KC', 'AC', '6D'],
        c: ['8H', '7D', '8D', '9D', '10D', 'JD'],
        d: ['QD', 'KD', 'AD', '6H', '9H'],
      },
      attacker: 'b',
      trump: 'spades',
      deck: ['6S', '7S', '8S', '9S', '10S'],
    });
    s = act(s, 'b', attack('7H'));
    s = act(s, 'c', defend('8H', 0));
    s = act(s, 'b', pass);
    s = act(s, 'd', pass);
    s = act(s, 'a', pass);
    expect(hand(s, 'b')).toContain('6S');
    expect(hand(s, 'd')).toContain('7S');
    expect(hand(s, 'a')).toContain('8S');
    expect(hand(s, 'c')).toContain('9S');
    expect(s.deck).toHaveLength(1);
    for (const id of ['a', 'b', 'c', 'd']) expect(hand(s, id)).toHaveLength(6);
  });

  it('the defender gets nothing when the deck runs out first', () => {
    let s = scenario({
      hands: { a: ['7H', '9C'], b: ['8H', 'AD'], c: ['JD'] },
      attacker: 'a',
      trump: 'spades',
      deck: ['6S', '7S', '8S', '9S', '10S', 'JS'],
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', take);
    s = act(s, 'c', pass);
    s = act(s, 'a', pass);
    // a draws 5 (to 6 cards), c draws the last one, b (defender) none.
    expect(hand(s, 'a')).toHaveLength(6);
    expect(hand(s, 'c')).toEqual(['JD', 'JS']);
    expect(hand(s, 'b')).toEqual(['8H', 'AD', '7H']);
    expect(s.deck).toEqual([]);
  });

  it('players never draw above six cards', () => {
    let s = scenario({
      hands: { a: ['7H', '9C', 'QD', 'KC', '10D', 'JC'], b: ['6H', 'AD', 'AC', 'AH', 'KD', 'KH'] },
      attacker: 'a',
      trump: 'spades',
      deck: ['6S', '7S', '8S'],
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', take);
    s = act(s, 'a', pass);
    expect(hand(s, 'a')).toHaveLength(6);
    expect(hand(s, 'b')).toHaveLength(7);
    expect(s.deck).toHaveLength(2);
  });
});

describe('elimination and the durak', () => {
  it('a player with no cards once the deck is empty is out; the game continues', () => {
    let s = scenario({
      hands: { a: ['7H'], b: ['8H', 'AD'], c: ['JD', '6C'] },
      attacker: 'a',
      trump: 'spades',
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', defend('8H', 0));
    s = act(s, 'c', pass);
    expect(s.out).toEqual(['a']);
    expect(s.result).toBeNull();
    expect([s.attacker, s.defender]).toEqual(['b', 'c']);
    expect(rejectCode(s, 'a', pass)).toBe('not_your_turn');
    expect(legalActions(s, 'a')).toEqual([]);
  });

  it('a defender who goes out hands the attack to the next player', () => {
    let s = scenario({
      hands: { a: ['7H', '9C'], b: ['8H'], c: ['JD', '6C'] },
      attacker: 'a',
      trump: 'spades',
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', defend('8H', 0)); // b has no cards left, so the attack limit ends the bout
    expect(s.out).toEqual(['b']);
    expect([s.attacker, s.defender]).toEqual(['c', 'a']);
  });

  it('the last player holding cards is the durak', () => {
    let s = scenario({ hands: { a: ['7H'], b: ['6H', 'AD'] }, attacker: 'a', trump: 'spades' });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', take);
    expect(s.result).toEqual({ durak: 'b', finishOrder: ['a'] });
    expect(rejectCode(s, 'b', take)).toBe('game_over');
    expect(legalActions(s, 'b')).toEqual([]);
  });

  it('records the finish order across bouts', () => {
    let s = scenario({
      hands: { a: ['7H'], b: ['8H', '9D'], c: ['10D', '6C'] },
      attacker: 'a',
      trump: 'spades',
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', defend('8H', 0));
    s = act(s, 'c', pass);
    // b attacks c with the last card; c beats it and keeps 6C.
    s = act(s, 'b', attack('9D'));
    s = act(s, 'c', defend('10D', 0));
    expect(s.result).toEqual({ durak: 'c', finishOrder: ['a', 'b'] });
  });

  it('is a draw when the last players go out at the same time', () => {
    let s = scenario({ hands: { a: ['7H'], b: ['8H'] }, attacker: 'a', trump: 'spades' });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', defend('8H', 0));
    expect(s.result).toEqual({ durak: null, finishOrder: ['a', 'b'] });
  });

  it('is a draw in a bigger game when everyone left goes out at once', () => {
    let s = scenario({
      hands: { a: [], b: ['7H'], c: ['8H', '8C'], d: ['7C'] },
      attacker: 'b',
      trump: 'spades',
      out: ['a'],
    });
    s = act(s, 'b', attack('7H'));
    s = act(s, 'd', attack('7C'));
    s = act(s, 'c', defend('8H', 0));
    s = act(s, 'c', defend('8C', 1));
    expect(s.result).toEqual({ durak: null, finishOrder: ['a', 'b', 'd', 'c'] });
  });

  it('no action is accepted once the game is over', () => {
    let s = scenario({ hands: { a: ['7H'], b: ['8H'] }, attacker: 'a', trump: 'spades' });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', defend('8H', 0));
    expect(applyAction(s, 'a', pass).ok).toBe(false);
  });
});
