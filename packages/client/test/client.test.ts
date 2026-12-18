import { beforeEach, describe, expect, it } from 'vitest';
import { RoomClient, backoffDelay, type SocketLike } from '../src/client.js';
import { loadSession, type KeyValueStorage } from '../src/session.js';
import { CLOSE_REPLACED } from '../src/state.js';
import { TOKEN, room } from './fixtures.js';

class MockSocket implements SocketLike {
  readyState = 0;
  sent: unknown[] = [];
  closed = false;
  onopen: ((event: unknown) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;

  constructor(readonly url: string) {}

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
  // Test controls
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  drop(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

let sockets: MockSocket[];
let timers: Array<{ callback: () => void; ms: number }>;
let storage: KeyValueStorage;

function makeClient(): RoomClient {
  return new RoomClient({
    serverUrl: 'https://durok.example',
    storage,
    createSocket: (url) => {
      const socket = new MockSocket(url);
      sockets.push(socket);
      return socket;
    },
    fetch: async () => new Response(JSON.stringify({ code: 'KXMPT' }), { status: 201 }),
    setTimeout: (callback, ms) => timers.push({ callback, ms }),
    clearTimeout: () => {},
  });
}

const latest = () => sockets[sockets.length - 1] as MockSocket;

beforeEach(() => {
  sockets = [];
  timers = [];
  storage = memoryStorage();
});

describe('RoomClient', () => {
  it('creates a room over HTTP, joins it and stores the session', async () => {
    const client = makeClient();
    await client.createRoom('Ann');
    expect(latest().url).toBe('wss://durok.example/rooms/KXMPT/ws');
    latest().open();
    expect(latest().sent).toEqual([{ type: 'join_room', code: 'KXMPT', name: 'Ann' }]);
    latest().receive({ type: 'session', code: 'KXMPT', playerId: 'p1', token: TOKEN });
    expect(loadSession(storage)).toEqual({ code: 'KXMPT', playerId: 'p1', token: TOKEN, name: 'Ann' });
    expect(client.savedName).toBe('Ann');
  });

  it('rejoins with the stored token after a dropped connection', () => {
    const client = makeClient();
    client.join('abcde', 'Ann');
    latest().open();
    latest().receive({ type: 'session', code: 'ABCDE', playerId: 'p1', token: TOKEN });
    latest().receive({ type: 'room_state', room: room() });

    latest().drop();
    expect(client.getState().status).toBe('reconnecting');
    expect(timers).toHaveLength(1);
    expect(timers[0]?.ms).toBe(backoffDelay(1));

    timers[0]?.callback();
    expect(sockets).toHaveLength(2);
    latest().open();
    expect(latest().sent).toEqual([{ type: 'rejoin_room', code: 'ABCDE', token: TOKEN }]);
    expect(client.getState().status).toBe('connected');
  });

  it('resumes a stored session after a refresh', () => {
    makeClient().join('ABCDE', 'Ann');
    latest().open();
    latest().receive({ type: 'session', code: 'ABCDE', playerId: 'p1', token: TOKEN });

    const refreshed = makeClient();
    refreshed.resume();
    latest().open();
    expect(latest().sent).toEqual([{ type: 'rejoin_room', code: 'ABCDE', token: TOKEN }]);
  });

  it('does not fight another tab for the seat', () => {
    const client = makeClient();
    client.join('ABCDE', 'Ann');
    latest().open();
    latest().receive({ type: 'session', code: 'ABCDE', playerId: 'p1', token: TOKEN });
    latest().drop(CLOSE_REPLACED);
    expect(client.getState().status).toBe('replaced');
    expect(timers).toHaveLength(0);

    client.reconnectNow();
    expect(sockets).toHaveLength(2);
  });

  it('sends game messages and leaves cleanly', () => {
    const client = makeClient();
    client.join('ABCDE', 'Ann');
    latest().open();
    latest().receive({ type: 'session', code: 'ABCDE', playerId: 'p1', token: TOKEN });
    client.setReady(true);
    client.updateSettings({ throwIn: false });
    client.act({ type: 'take' });
    client.leave();
    expect(latest().sent.slice(1)).toEqual([
      { type: 'set_ready', ready: true },
      { type: 'update_settings', settings: { throwIn: false } },
      { type: 'game_action', action: { type: 'take' } },
      { type: 'leave_room' },
    ]);
    expect(latest().closed).toBe(true);
    expect(client.getState().status).toBe('idle');
    expect(loadSession(storage)).toBeNull();
  });

  it('ignores malformed server messages', () => {
    const client = makeClient();
    client.join('ABCDE', 'Ann');
    latest().open();
    const before = client.getState();
    latest().onmessage?.({ data: '{"type":"nonsense"}' });
    expect(client.getState()).toBe(before);
  });
});
