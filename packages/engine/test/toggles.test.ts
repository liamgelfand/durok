import { describe, expect, it } from 'vitest';
import { legalActions } from '../src/index.js';
import { act, attack, defend, hand, pass, rejectCode, scenario, take, transfer } from './helpers.js';

const matrix = [
  { throwIn: true, transfer: true },
  { throwIn: true, transfer: false },
  { throwIn: false, transfer: true },
  { throwIn: false, transfer: false },
];

describe.each(matrix)('toggles throwIn=$throwIn transfer=$transfer', (rules) => {
  // a attacks b; c sits after b and also holds a 7.
  const start = () =>
    act(
      scenario({
        hands: {
          a: ['7H', '9C', 'QD', 'KC', '10D', 'JC'],
          b: ['8H', '7D', '6C', 'AH', 'KD', '9D'],
          c: ['7C', '8D', '6D', 'JD', 'QC', 'AC'],
        },
        attacker: 'a',
        trump: 'spades',
        deck: ['8C', '10C', '6S'],
        rules,
      }),
      'a',
      attack('7H'),
    );

  it('neighbour throw-in is allowed only with throwIn', () => {
    const s = start();
    if (rules.throwIn) {
      expect(act(s, 'c', attack('7C')).table).toHaveLength(2);
      expect(legalActions(s, 'c')).toContainEqual(attack('7C'));
    } else {
      expect(rejectCode(s, 'c', attack('7C'))).toBe('rule_disabled');
      expect(legalActions(s, 'c')).toEqual([]);
    }
  });

  it('transfer is allowed only with transfer', () => {
    const s = start();
    if (rules.transfer) {
      const t = act(s, 'b', transfer('7D'));
      expect([t.attacker, t.defender]).toEqual(['b', 'c']);
      expect(legalActions(s, 'b')).toContainEqual(transfer('7D'));
    } else {
      expect(rejectCode(s, 'b', transfer('7D'))).toBe('rule_disabled');
      expect(legalActions(s, 'b').some((x) => x.type === 'transfer')).toBe(false);
    }
  });

  it('a bout ends once every allowed adder has passed', () => {
    let s = act(start(), 'b', defend('8H', 0));
    expect(rejectCode(s, 'b', pass)).toBe('not_your_turn');
    if (!rules.throwIn) expect(rejectCode(s, 'c', pass)).toBe('not_your_turn');
    s = act(s, 'a', pass);
    if (rules.throwIn) {
      expect(s.table).toHaveLength(1);
      s = act(s, 'c', pass);
    }
    expect(s.table).toEqual([]);
    expect(s.discard).toHaveLength(2);
    expect([s.attacker, s.defender]).toEqual(['b', 'c']);
  });

  it('a pick-up skips the defender', () => {
    let s = act(start(), 'b', take);
    s = act(s, 'a', pass);
    if (rules.throwIn) s = act(s, 'c', pass);
    expect(hand(s, 'b')).toContain('7H');
    expect([s.attacker, s.defender]).toEqual(['c', 'a']);
  });
});

describe('throw-in', () => {
  const fourPlayers = (throwIn: boolean) =>
    act(
      scenario({
        hands: { a: ['7H', '9C'], b: ['8H', 'AD', 'KD'], c: ['7C', '6D'], d: ['7D', '6C'] },
        attacker: 'a',
        trump: 'spades',
        rules: { throwIn },
        deck: ['8C', '10C', 'QC', '6S'],
      }),
      'a',
      attack('7H'),
    );

  it('any other player still in the game may throw in, not only the neighbours', () => {
    const s = fourPlayers(true);
    expect(act(s, 'c', attack('7C')).table).toHaveLength(2);
    expect(act(s, 'd', attack('7D')).table).toHaveLength(2);
  });

  it('without throw-in only the attacker may add', () => {
    const s = fourPlayers(false);
    expect(rejectCode(s, 'c', attack('7C'))).toBe('rule_disabled');
    expect(rejectCode(s, 'd', attack('7D'))).toBe('rule_disabled');
  });

  it('players with no cards do not need to pass', () => {
    let s = scenario({
      hands: { a: ['7H', '9C'], b: ['8H', 'AD'], c: [] },
      attacker: 'a',
      trump: 'spades',
      deck: ['8C', '10C', 'QC', 'KC', 'AC', '6S'],
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', defend('8H', 0));
    s = act(s, 'a', pass);
    expect(s.table).toEqual([]);
  });

  it('a thrower that passed may still add later, which resets the passes', () => {
    let s = fourPlayers(true);
    s = act(s, 'c', pass);
    s = act(s, 'c', attack('7C'));
    expect(s.passed).toEqual([]);
  });
});

describe('transfer', () => {
  const base = (hands: Record<string, string[]>, extra: { maxAttackCards?: number; throwIn?: boolean } = {}) =>
    scenario({
      hands,
      attacker: 'a',
      trump: 'spades',
      rules: { transfer: true, ...extra },
      deck: ['6H', '6D', '6C', '6S'],
    });

  const threeHands = {
    a: ['7H', '7S', '9C', 'QD', 'KC', 'JC'],
    b: ['7D', '8H', 'AH', 'KD', '9D', '10H'],
    c: ['7C', '8D', 'JD', 'QC', 'AC', '10D'],
  };

  it('passes the attack on: the defender becomes the attacker and the next player defends', () => {
    let s = act(base(threeHands), 'a', attack('7H'));
    s = act(s, 'b', transfer('7D'));
    expect(s.attacker).toBe('b');
    expect(s.defender).toBe('c');
    expect(s.table.map((p) => p.defense)).toEqual([null, null]);
    expect(hand(s, 'b')).not.toContain('7D');
    expect(rejectCode(s, 'b', defend('8H', 0))).toBe('not_your_turn');
    // c defends; the previous attacker may still throw in.
    s = act(s, 'c', defend('8D', 1));
    expect(legalActions(s, 'a')).toContainEqual(attack('7S'));
  });

  it('is illegal when the next player holds fewer cards than the attack would contain', () => {
    const hands = { ...threeHands, c: ['7C'] };
    const s = act(base(hands), 'a', attack('7H'));
    expect(rejectCode(s, 'b', transfer('7D'))).toBe('limit_reached');
    expect(legalActions(s, 'b').some((x) => x.type === 'transfer')).toBe(false);
  });

  it('is legal when the next player holds exactly enough cards', () => {
    const hands = { ...threeHands, c: ['7C', '8D'] };
    const s = act(act(base(hands), 'a', attack('7H')), 'b', transfer('7D'));
    expect(s.defender).toBe('c');
  });

  it('is illegal once a card has been beaten this bout', () => {
    let s = act(base(threeHands), 'a', attack('7H'));
    s = act(s, 'c', attack('7C'));
    s = act(s, 'b', defend('8H', 0));
    expect(rejectCode(s, 'b', transfer('7D'))).toBe('invalid_action');
  });

  it('needs a card of the attacking rank', () => {
    const s = act(base(threeHands), 'a', attack('7H'));
    expect(rejectCode(s, 'b', transfer('8H'))).toBe('illegal_card');
    expect(rejectCode(s, 'b', transfer('7S'))).toBe('card_not_in_hand');
  });

  it('cannot be made after deciding to take, or by anyone but the defender', () => {
    const s = act(base(threeHands), 'a', attack('7H'));
    expect(rejectCode(s, 'c', transfer('7C'))).toBe('not_your_turn');
    expect(rejectCode(act(s, 'b', take), 'b', transfer('7D'))).toBe('invalid_action');
  });

  it('respects maxAttackCards', () => {
    const s = act(base(threeHands, { maxAttackCards: 1 }), 'a', attack('7H'));
    expect(rejectCode(s, 'b', transfer('7D'))).toBe('limit_reached');
  });

  it('chains around the table', () => {
    let s = act(base(threeHands), 'a', attack('7H'));
    s = act(s, 'b', transfer('7D'));
    s = act(s, 'c', transfer('7C'));
    expect([s.attacker, s.defender]).toEqual(['c', 'a']);
    s = act(s, 'a', transfer('7S'));
    expect([s.attacker, s.defender]).toEqual(['a', 'b']);
    expect(s.table).toHaveLength(4);
    // b gives up; a and c are done; b picks up and is skipped.
    s = act(s, 'b', take);
    s = act(s, 'a', pass);
    s = act(s, 'c', pass);
    expect(hand(s, 'b')).toEqual(expect.arrayContaining(['7H', '7D', '7C', '7S']));
    expect([s.attacker, s.defender]).toEqual(['c', 'a']);
  });

  it('a successful defence after a transfer makes the final defender the next attacker', () => {
    const hands = { ...threeHands, c: ['9H', '8D', 'JD', 'QC', 'AC', '10D'] };
    let s = act(base(hands), 'a', attack('7H'));
    s = act(s, 'b', transfer('7D'));
    s = act(s, 'c', defend('9H', 0));
    s = act(s, 'c', defend('8D', 1));
    s = act(s, 'b', pass);
    s = act(s, 'a', pass);
    expect(s.discard).toHaveLength(4);
    expect([s.attacker, s.defender]).toEqual(['c', 'a']);
    // Redraw: b (attacker after the transfer) first, then a, then c (defender) last.
    expect(hand(s, 'b')).toContain('6H');
    expect(hand(s, 'a')).toContain('6D');
    expect(hand(s, 'c')).toEqual(expect.arrayContaining(['6C', '6S']));
  });

  it('in a two-player game it goes back to the attacker', () => {
    let s = scenario({
      hands: { a: ['7H', '9C', 'QD'], b: ['7D', '8H', 'AH'] },
      attacker: 'a',
      trump: 'spades',
      rules: { transfer: true },
      deck: ['6H', '6S'],
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', transfer('7D'));
    expect([s.attacker, s.defender]).toEqual(['b', 'a']);
  });

  it('skips players who are out', () => {
    let s = scenario({
      hands: { a: ['7H', '9C'], b: ['7D', '8H'], c: [], d: ['8D', 'JD'] },
      attacker: 'a',
      trump: 'spades',
      rules: { transfer: true },
      out: ['c'],
    });
    s = act(s, 'a', attack('7H'));
    s = act(s, 'b', transfer('7D'));
    expect(s.defender).toBe('d');
  });

  it('without throw-in only the transferring player adds to the new attack', () => {
    let s = act(base(threeHands, { throwIn: false }), 'a', attack('7H'));
    s = act(s, 'b', transfer('7D'));
    s = act(s, 'c', defend('8D', 1));
    expect(rejectCode(s, 'a', attack('7S'))).toBe('rule_disabled');
    expect(legalActions(s, 'b')).toContainEqual(attack('8H'));
  });
});
