import { describe, expect, it } from 'vitest';
import type { RulesConfig } from '@durok/engine';
import { handleRequest, parseOrigins, type RoomDirectory } from '../src/http.js';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, generateRoomCode } from '../src/random.js';
import { DEFAULT_ROOM_SETTINGS } from '../src/room.js';

const ORIGIN = 'https://durok.example';

class FakeRooms implements RoomDirectory {
  readonly rooms = new Map<string, RulesConfig>();
  readonly connected: string[] = [];

  async create(code: string, settings: RulesConfig): Promise<boolean> {
    if (this.rooms.has(code)) return false;
    this.rooms.set(code, settings);
    return true;
  }

  async connect(code: string): Promise<Response> {
    this.connected.push(code);
    return new Response('upgraded');
  }
}

function setup(codes: string[] = ['ABCDE']) {
  const rooms = new FakeRooms();
  let next = 0;
  const send = (path: string, init: RequestInit = {}) =>
    handleRequest(new Request(`https://api.example${path}`, init), {
      rooms,
      allowedOrigins: [ORIGIN],
      generateCode: () => codes[next++ % codes.length] as string,
    });
  return { rooms, send };
}

const upgrade = (origin?: string): RequestInit => ({
  headers: { Upgrade: 'websocket', ...(origin ? { Origin: origin } : {}) },
});

describe('worker routes', () => {
  it('reports health', async () => {
    const response = await setup().send('/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('creates a room with default settings', async () => {
    const { rooms, send } = setup();
    const response = await send('/rooms', { method: 'POST' });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ code: 'ABCDE' });
    expect(rooms.rooms.get('ABCDE')).toEqual(DEFAULT_ROOM_SETTINGS);
  });

  it('creates a room with custom settings and rejects invalid ones', async () => {
    const { rooms, send } = setup();
    const body = JSON.stringify({ settings: { transfer: true, players: 4 } });
    expect((await send('/rooms', { method: 'POST', body })).status).toBe(201);
    expect(rooms.rooms.get('ABCDE')).toEqual({ ...DEFAULT_ROOM_SETTINGS, transfer: true, players: 4 });

    for (const bad of ['{nope', JSON.stringify({ settings: { players: 9 } }), JSON.stringify({ seed: 1 })]) {
      expect((await send('/rooms', { method: 'POST', body: bad })).status).toBe(400);
    }
    expect((await send('/rooms', { method: 'POST', body: 'x'.repeat(5000) })).status).toBe(413);
  });

  it('retries when a code is taken and gives up eventually', async () => {
    const { send } = setup(['AAAAA', 'AAAAA', 'BBBBB']);
    await send('/rooms', { method: 'POST' });
    expect(await (await send('/rooms', { method: 'POST' })).json()).toEqual({ code: 'BBBBB' });

    const stuck = setup(['AAAAA']);
    await stuck.send('/rooms', { method: 'POST' });
    expect((await stuck.send('/rooms', { method: 'POST' })).status).toBe(503);
  });

  it('routes WebSocket upgrades to the room, case-insensitively', async () => {
    const { rooms, send } = setup();
    const response = await send('/rooms/abcde/ws', upgrade(ORIGIN));
    expect(await response.text()).toBe('upgraded');
    expect(rooms.connected).toEqual(['ABCDE']);
  });

  it('rejects non-upgrade requests, bad codes and foreign origins', async () => {
    const { rooms, send } = setup();
    expect((await send('/rooms/ABCDE/ws')).status).toBe(426);
    expect((await send('/rooms/AB!/ws', upgrade())).status).toBe(404);
    expect((await send('/rooms/ABCDE/ws', upgrade('https://evil.example'))).status).toBe(403);
    expect((await send('/rooms/ABCDE/ws', { method: 'POST' })).status).toBe(405);
    expect(rooms.connected).toEqual([]);
  });

  it('answers unknown routes with 404 and wrong methods with 405', async () => {
    const { send } = setup();
    expect((await send('/nope')).status).toBe(404);
    expect((await send('/rooms')).status).toBe(405);
  });
});

describe('CORS', () => {
  it('answers preflight requests for the allowed origin only', async () => {
    const { send } = setup();
    const ok = await send('/rooms', { method: 'OPTIONS', headers: { Origin: ORIGIN } });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(ok.headers.get('Access-Control-Allow-Methods')).toContain('POST');

    const other = await send('/rooms', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('adds CORS headers to normal responses', async () => {
    const response = await setup().send('/rooms', { method: 'POST', headers: { Origin: ORIGIN } });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });

  it('parses the origin list from the environment', () => {
    expect(parseOrigins(' https://a.example, https://b.example ,')).toEqual(['https://a.example', 'https://b.example']);
    expect(parseOrigins(undefined)).toEqual([]);
  });
});

describe('room codes', () => {
  it('are short, upper case and free of ambiguous letters', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      for (const char of code) expect(ROOM_CODE_ALPHABET).toContain(char);
    }
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[IO01]/);
  });
});
