import { describe, expect, it } from 'vitest';
import { roomCodeFromLocation, roomPath, urlFor } from '../src/route.js';
import { shareLink } from '../src/config.js';

const at = (pathname: string, search = '') => ({ pathname, search });

describe('route', () => {
  it('builds room paths and share links', () => {
    expect(roomPath('ABCD')).toBe('/room/ABCD');
    expect(shareLink('ABCD', { origin: 'https://durok.example' })).toBe('https://durok.example/room/ABCD');
  });

  it('reads the code from /room/CODE and from legacy ?room=CODE links', () => {
    expect(roomCodeFromLocation(at('/room/abcd'))).toBe('ABCD');
    expect(roomCodeFromLocation(at('/room/ABCD/'))).toBe('ABCD');
    expect(roomCodeFromLocation(at('/', '?room=abcd'))).toBe('ABCD');
    expect(roomCodeFromLocation(at('/'))).toBe('');
    expect(roomCodeFromLocation(at('/other'))).toBe('');
  });

  it('only asks for a URL change when needed', () => {
    expect(urlFor('ABCD', at('/'))).toBe('/room/ABCD');
    expect(urlFor('ABCD', at('/', '?room=ABCD'))).toBe('/room/ABCD');
    expect(urlFor('ABCD', at('/room/ABCD'))).toBeNull();
    expect(urlFor(null, at('/room/ABCD'))).toBe('/');
    expect(urlFor(null, at('/'))).toBeNull();
  });
});
