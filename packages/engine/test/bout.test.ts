import { describe, expect, it } from 'vitest';
import { applyAction, cardKey, legalActions } from '../src/index.js';
import { act, attack, deepFreeze, defend, hand, pass, rejectCode, scenario, take } from './helpers.js';

// Two-player base: a attacks b, trump is spades, deck has cards to redraw.
const twoPlayer = () =>
  scenario({
    hands: {
      a: ['7H', '7D', '9C', 'JH', 'QD', 'AS'],
      b: ['8H', 'KH', '6S', '9D', '7C', '10C'],
    },
    attacker: 'a',
    trump: 'spades',
    deck: ['6D', '6C', '8D', '8C', '10S'],
  });

describe('leading an attack', () => {
  it('only the attacker may lead, with any card', () => {
    const s = twoPlayer();
    expect(rejectCode(s, 'b', attack('8H'))).toBe('not_your_turn');
    expect(rejectCode(s, 'a', attack('8H'))).toBe('card_not_in_hand');
    const s2 = act(s, 'a', attack('JH'));
    expect(s2.table).toEqual([{ attack: { suit: 'hearts', rank: 11 }, defense: null }]);
    expect(hand(s2, 'a')).not.toContain('JH');
  });

  it('nobody can defend, take or pass before the bout starts', () => {
    const s = twoPlayer();
    expect(rejectCode(s, 'b', take)).toBe('invalid_action');
    expect(rejectCode(s, 'a', pass)).toBe('invalid_action');
    expect(rejectCode(s, 'b', defend('KH', 0))).toBe('invalid_action');
    expect(legalActions(s, 'b')).toEqual([]);
    expect(legalActions(s, 'a').map((x) => x.type)).toEqual(Array(6).fill('attack'));
  });

  it('rejects unknown players and actions', () => {
    const s = twoPlayer();
    expect(rejectCode(s, 'zed', attack('7H'))).toBe('unknown_player');
    expect(rejectCode(s, 'a', { type: 'nope' } as never)).toBe('invalid_action');
  });

  it('never mutates the previous state', () => {
    const s = deepFreeze(twoPlayer());
    const s2 = act(s, 'a', attack('7H'));
    const s3 = act(s2, 'b', defend('8H', 0));
    act(s3, 'a', pass);
    expect(s.table).toEqual([]);
    expect(hand(s, 'a')).toHaveLength(6);
  });
});

describe('defending', () => {
  const attacked = () => act(twoPlayer(), 'a', attack('7H'));

  it('beats with a higher card of the same suit', () => {
    const s = act(attacked(), 'b', defend('8H', 0));
    expect(s.table[0]?.defense).toEqual({ suit: 'hearts', rank: 8 });
    expect(hand(s, 'b')).not.toContain('8H');
  });

  it('beats a non-trump with any trump', () => {
    const s = act(attacked(), 'b', defend('6S', 0));
    expect(s.table[0]?.defense).toEqual({ suit: 'spades', rank: 6 });
  });

  it('cannot beat with a lower card or an off-suit non-trump', () => {
    const s = act(act(attacked(), 'a', attack('7D')), 'b', defend('8H', 0));
    expect(rejectCode(s, 'b', defend('7C', 1))).toBe('illegal_card');
    const low = scenario({ hands: { a: ['9H'], b: ['8H', '6S'] }, attacker: 'a', trump: 'spades', deck: ['7D'] });
    expect(rejectCode(act(low, 'a', attack('9H')), 'b', defend('8H', 0))).toBe('illegal_card');
  });

  it('a trump attack can only be beaten by a higher trump', () => {
    const s = scenario({ hands: { a: ['8S', '9C'], b: ['AH', '7S', '9S'] }, attacker: 'a', trump: 'spades' });
    const s2 = act(s, 'a', attack('8S'));
    expect(rejectCode(s2, 'b', defend('AH', 0))).toBe('illegal_card');
    expect(rejectCode(s2, 'b', defend('7S', 0))).toBe('illegal_card');
    act(s2, 'b', defend('9S', 0));
  });

  it('rejects bad targets, already-beaten cards and non-defenders', () => {
    const s = attacked();
    expect(rejectCode(s, 'b', defend('8H', 1))).toBe('invalid_action');
    expect(rejectCode(s, 'b', defend('8H', -1))).toBe('invalid_action');
    expect(rejectCode(s, 'a', defend('JH', 0))).toBe('not_your_turn');
    const beaten = act(s, 'b', defend('8H', 0));
    expect(rejectCode(beaten, 'b', defend('KH', 0))).toBe('invalid_action');
  });

  it('legalActions lists exactly the defences that beat', () => {
    const defences = legalActions(attacked(), 'b')
      .filter((x) => x.type === 'defend')
      .map((x) => (x.type === 'defend' ? cardKey(x.card) : ''));
    expect(defences.sort()).toEqual(['6S', '8H', 'KH']);
  });
});

describe('adding cards', () => {
  it('only ranks already on the table, including beating cards', () => {
    let s = act(twoPlayer(), 'a', attack('7H'));
    expect(rejectCode(s, 'a', attack('9C'))).toBe('illegal_card');
    s = act(s, 'a', attack('7D'));
    s = act(s, 'b', defend('9D', 1));
    s = act(s, 'a', attack('9C')); // 9 is on the table now via the defence
    expect(s.table).toHaveLength(3);
  });

  it('the defender cannot add attack cards', () => {
    const s = act(twoPlayer(), 'a', attack('7H'));
    expect(rejectCode(s, 'b', attack('7C'))).toBe('not_your_turn');
  });

  it('caps the attack at maxAttackCards', () => {
    let s = scenario({
      hands: { a: ['7H', '7D', '7C'], b: ['8H', '8D', '8C', '9H', '9D', '9C'] },
      attacker: 'a',
      trump: 'spades',
      rules: { maxAttackCards: 2 },
      deck: ['6D'],
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'a', attack('7D'));
    expect(rejectCode(s, 'a', attack('7C'))).toBe('limit_reached');
    // Once capped nobody needs to pass: beating everything ends the bout.
    expect(rejectCode(s, 'a', pass)).toBe('invalid_action');
    s = act(s, 'b', defend('8H', 0));
    s = act(s, 'b', defend('8D', 1));
    expect(s.table).toEqual([]);
    expect(s.discard).toHaveLength(4);
  });

  it('never puts more unbeaten cards down than the defender can answer', () => {
    let s = scenario({
      hands: { a: ['7H', '7D', '7C', '7S'], b: ['8H', 'AD'] },
      attacker: 'a',
      trump: 'spades',
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'a', attack('7D'));
    expect(rejectCode(s, 'a', attack('7C'))).toBe('limit_reached');
    expect(legalActions(s, 'a')).toEqual([]);
  });

  it('counts the defender hand as it shrinks', () => {
    // b holds 3 cards; after beating one, 2 remain, so at most 2 more unbeaten cards.
    let s = scenario({
      hands: { a: ['7H', '7D', '7C', '9C', '6H'], b: ['9H', 'AC', 'KD'] },
      attacker: 'a',
      trump: 'spades',
      deck: ['6C'],
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', defend('9H', 0));
    s = act(s, 'a', attack('7D'));
    s = act(s, 'a', attack('7C'));
    expect(s.table).toHaveLength(3);
    // 9 is on the table, but b only has two cards for the two unbeaten attacks.
    expect(rejectCode(s, 'a', attack('9C'))).toBe('limit_reached');
    s = act(s, 'b', defend('KD', 1));
    expect(rejectCode(s, 'a', attack('9C'))).toBe('limit_reached');
  });
});

describe('ending a bout', () => {
  it('beaten cards are discarded once the attacker passes, and the defender attacks next', () => {
    let s = act(twoPlayer(), 'a', attack('7H'));
    s = act(s, 'b', defend('8H', 0));
    expect(s.table).toHaveLength(1);
    s = act(s, 'a', pass);
    expect(s.table).toEqual([]);
    expect(s.discard.map(cardKey)).toEqual(['7H', '8H']);
    expect(s.attacker).toBe('b');
    expect(s.defender).toBe('a');
    expect(s.bout).toBe(2);
  });

  it('a pass before everything is beaten must be repeated after the table changes', () => {
    let s = act(twoPlayer(), 'a', attack('7H'));
    s = act(s, 'a', pass);
    expect(s.passed).toEqual(['a']);
    expect(rejectCode(s, 'a', pass)).toBe('invalid_action');
    s = act(s, 'b', defend('8H', 0));
    expect(s.passed).toEqual([]);
    expect(s.table).toHaveLength(1);
    s = act(s, 'a', pass);
    expect(s.table).toEqual([]);
  });

  it('the defender cannot take when everything is beaten', () => {
    let s = act(twoPlayer(), 'a', attack('7H'));
    s = act(s, 'b', defend('8H', 0));
    expect(rejectCode(s, 'b', take)).toBe('invalid_action');
  });

  it('after taking, attackers may still add cards, then the defender picks everything up and is skipped', () => {
    let s = act(twoPlayer(), 'a', attack('7H'));
    s = act(s, 'a', attack('7D'));
    s = act(s, 'b', defend('9D', 1));
    s = act(s, 'b', take);
    expect(s.taking).toBe(true);
    expect(rejectCode(s, 'b', defend('8H', 0))).toBe('invalid_action');
    expect(rejectCode(s, 'b', take)).toBe('invalid_action');
    s = act(s, 'a', attack('9C'));
    expect(s.table).toHaveLength(3);
    s = act(s, 'a', pass);
    expect(s.table).toEqual([]);
    expect(s.discard).toEqual([]);
    expect(hand(s, 'b').sort()).toEqual(['10C', '6S', '7C', '7D', '7H', '8H', '9C', '9D', 'KH'].sort());
    // b picked up, so a attacks again (b is skipped).
    expect(s.attacker).toBe('a');
    expect(s.defender).toBe('b');
  });

  it('picks up immediately when nobody can add any more', () => {
    let s = scenario({ hands: { a: ['7H', '9C'], b: ['6H'] }, attacker: 'a', trump: 'spades', deck: ['6D', '6C'] });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', take);
    expect(s.table).toEqual([]);
    expect(hand(s, 'b')).toContain('7H');
  });

  it('applyAction reports an error object rather than throwing', () => {
    const result = applyAction(twoPlayer(), 'b', attack('8H'));
    expect(result).toEqual({ ok: false, error: { code: 'not_your_turn', message: expect.any(String) } });
  });
});
