import { beforeEach, describe, expect, it } from 'vitest';
import { RoomClient, backoffDelay, type SocketLike } from '../src/client.js';
import { loadSession, type KeyValueStorage } from '../src/session.js';
import { CLOSE_REPLACED, MAX_RECONNECT_ATTEMPTS } from '../src/state.js';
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
    setTimeout: (callback, ms) => {
      const timer = { callback, ms };
      timers.push(timer);
      return timer;
    },
    clearTimeout: (handle) => {
      timers = timers.filter((timer) => timer !== handle);
    },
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

  it('clears the stored session when the room or seat is gone', () => {
    makeClient().join('ABCDE', 'Ann');
    latest().open();
    latest().receive({ type: 'session', code: 'ABCDE', playerId: 'p1', token: TOKEN });
    expect(loadSession(storage)).not.toBeNull();

    const refreshed = makeClient();
    refreshed.resume();
    latest().open();
    latest().receive({ type: 'error', code: 'invalid_token', message: 'That seat is no longer available' });
    expect(refreshed.getState().status).toBe('idle');
    expect(refreshed.getState().error?.message).toBe('That game is no longer available.');
    expect(loadSession(storage)).toBeNull();
  });

  it('stops retrying after a bounded number of attempts and retries on demand', () => {
    makeClient().join('ABCDE', 'Ann');
    latest().open();
    latest().receive({ type: 'session', code: 'ABCDE', playerId: 'p1', token: TOKEN });
    const client = makeClient();
    client.resume();
    for (let i = 0; i < MAX_RECONNECT_ATTEMPTS - 1; i++) {
      latest().drop();
      expect(client.getState().status).toBe('reconnecting');
      timers.shift()?.callback();
    }
    latest().drop();
    expect(client.getState().status).toBe('unreachable');
    expect(timers).toHaveLength(0);
    expect(loadSession(storage)).not.toBeNull();

    const before = sockets.length;
    client.reconnectNow();
    expect(sockets).toHaveLength(before + 1);
    expect(client.getState()).toMatchObject({ status: 'connecting', attempt: 0 });
  });

  it('treats a connection that never opens as failed', () => {
    makeClient().join('ABCDE', 'Ann');
    latest().open();
    latest().receive({ type: 'session', code: 'ABCDE', playerId: 'p1', token: TOKEN });
    const client = makeClient();
    client.resume();
    expect(timers).toHaveLength(1);
    timers[0]?.callback();
    expect(client.getState().status).toBe('reconnecting');
    expect(latest().closed).toBe(true);
  });

  it('leaves from any state, offline, and forgets the session', () => {
    makeClient().join('ABCDE', 'Ann');
    latest().open();
    latest().receive({ type: 'session', code: 'ABCDE', playerId: 'p1', token: TOKEN });
    const client = makeClient();
    client.resume();
    latest().drop();
    expect(client.getState().status).toBe('reconnecting');
    client.leave();
    expect(client.getState().status).toBe('idle');
    expect(loadSession(storage)).toBeNull();
    expect(timers).toHaveLength(0);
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
