import { describe, expect, it } from 'vitest';
import type { Action } from '@durok/engine';
import { roomSocketUrl, serverUrl } from '../src/config.js';
import { cardOptions, isPlayable, sortHand, startBlocker, statusLine, tapAction, turnInfo } from '../src/play.js';
import { serviceWorkerSource } from '../pwa.js';
import { card, defendingView, player, room } from './fixtures.js';

const legal: Action[] = [
  { type: 'defend', card: card(10, 'clubs'), target: 0 },
  { type: 'defend', card: card(6, 'spades'), target: 0 },
  { type: 'defend', card: card(6, 'spades'), target: 1 },
  { type: 'transfer', card: card(9, 'diamonds') },
  { type: 'take' },
];

describe('card playability from legal actions', () => {
  it('collects what each card can do', () => {
    expect(cardOptions(legal, card(10, 'clubs'))).toEqual({ attack: false, transfer: false, defendTargets: [0] });
    expect(cardOptions(legal, card(6, 'spades')).defendTargets).toEqual([0, 1]);
    expect(cardOptions(legal, card(9, 'diamonds')).transfer).toBe(true);
    expect(isPlayable(cardOptions(legal, card(7, 'hearts')))).toBe(false);
  });

  it('plays a card on tap only when there is exactly one non-transfer choice', () => {
    const ten = card(10, 'clubs');
    expect(tapAction(cardOptions(legal, ten), ten)).toEqual({ type: 'defend', card: ten, target: 0 });
    const six = card(6, 'spades');
    expect(tapAction(cardOptions(legal, six), six)).toBeNull();
    const nine = card(9, 'diamonds');
    expect(tapAction(cardOptions(legal, nine), nine)).toBeNull();
    const lead = card(8, 'hearts');
    expect(tapAction(cardOptions([{ type: 'attack', card: lead }], lead), lead)).toEqual({ type: 'attack', card: lead });
  });

  it('sorts the hand by suit with trumps last', () => {
    const hand = [card(6, 'spades'), card(14, 'clubs'), card(7, 'clubs'), card(10, 'hearts')];
    expect(sortHand(hand, 'clubs')).toEqual([card(10, 'hearts'), card(6, 'spades'), card(7, 'clubs'), card(14, 'clubs')]);
  });
});

describe('hand order', () => {
  it('groups the trumps together at the end, ranked within each suit', () => {
    const hand = [card(14, 'hearts'), card(6, 'diamonds'), card(9, 'hearts'), card(7, 'diamonds'), card(6, 'hearts'), card(13, 'spades')];
    expect(sortHand(hand, 'hearts')).toEqual([
      card(6, 'diamonds'),
      card(7, 'diamonds'),
      card(13, 'spades'),
      card(6, 'hearts'),
      card(9, 'hearts'),
      card(14, 'hearts'),
    ]);
  });
});

describe('status line', () => {
  const nameOf = (id: string) => (id === 'p2' ? 'Anna' : id.toUpperCase());

  it('tells the defender what to beat', () => {
    expect(statusLine(defendingView(), legal, nameOf)).toBe('Defend: beat the 9 of clubs');
  });

  it('asks the attacker to lead on an empty table', () => {
    const view = defendingView({ table: [], attacker: 'p1', defender: 'p2' });
    expect(statusLine(view, [{ type: 'attack', card: card(7, 'hearts') }], nameOf)).toBe('Your turn: attack');
  });

  it('names whom you are waiting for', () => {
    const view = defendingView({ table: [], attacker: 'p2', defender: 'p3' });
    expect(statusLine(view, [], nameOf)).toBe('Waiting for Anna…');
  });
});

describe('turn info', () => {
  const nameOf = (id: string) => id.toUpperCase();

  it('waits on the defender while an attack is unbeaten', () => {
    expect(turnInfo(defendingView(), nameOf)).toEqual({ waitingOn: ['p1'], message: 'You must beat the attack or take' });
  });

  it('waits on the attackers who have not passed once everything is beaten', () => {
    const view = defendingView({
      table: [{ attack: card(9, 'clubs'), defense: card(10, 'clubs') }],
      passed: ['p3'],
    });
    expect(turnInfo(view, nameOf).waitingOn).toEqual(['p2']);
  });
});

describe('start button gating', () => {
  it('needs two players', () => {
    expect(startBlocker(room({ players: [player('p1', { ready: true })] }))).toMatch(/at least 2/);
  });

  it('names the players who are not ready', () => {
    const r = room({ players: [player('p1', { ready: true }), player('p2'), player('p3')] });
    expect(startBlocker(r)).toBe('Waiting for P2, P3 to get ready');
  });

  it('allows a start when everyone is ready', () => {
    expect(startBlocker(room({ players: [player('p1', { ready: true }), player('p2', { ready: true })] }))).toBeNull();
  });
});

describe('config and service worker', () => {
  it('derives socket URLs from the server URL', () => {
    expect(serverUrl(undefined)).toBe('http://localhost:8787');
    expect(serverUrl('https://api.example.com/')).toBe('https://api.example.com');
    expect(roomSocketUrl('http://localhost:8787', 'ABCDE')).toBe('ws://localhost:8787/rooms/ABCDE/ws');
    expect(roomSocketUrl('https://api.example.com/durok', 'ABCDE')).toBe('wss://api.example.com/durok/rooms/ABCDE/ws');
  });

  it('precaches the shell with relative URLs and a content-based cache name', () => {
    const source = serviceWorkerSource(['index.html', 'assets/index-abc.js']);
    expect(source).toContain('["./","./index.html","./assets/index-abc.js"]');
    expect(serviceWorkerSource(['index.html', 'assets/index-def.js'])).not.toBe(source);
  });
});
