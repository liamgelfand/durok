import type { Action } from '@durok/engine';
import {
  CreateRoomResponseSchema,
  decodeServerMessage,
  encodeMessage,
  type ClientMessage,
  type RulesPatch,
} from '@durok/protocol';
import { roomSocketUrl } from './config.js';
import { loadName, loadSession, saveName, saveSession, type KeyValueStorage } from './session.js';
import { initialState, reduce, type ClientEvent, type ClientState } from './state.js';

/** The parts of the browser WebSocket the client uses, so tests can pass a fake. */
export interface SocketLike {
  readonly readyState: number;
  onopen: ((event: unknown) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface ClientDeps {
  serverUrl: string;
  createSocket(url: string): SocketLike;
  storage: KeyValueStorage | null;
  fetch: typeof fetch;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const OPEN = 1;
const MAX_BACKOFF_MS = 15_000;
/** How long an attempt may take to open before it counts as failed: 8 s, plus 3 s per failed attempt (slow networks, cold rooms). */
function connectTimeout(attempt: number): number {
  return 8_000 + 3_000 * attempt;
}

/** Delay before reconnect attempt `attempt` (1-based): 0.5 s doubling up to 15 s. */
export function backoffDelay(attempt: number): number {
  return Math.min(MAX_BACKOFF_MS, 500 * 2 ** Math.max(0, attempt - 1));
}

/**
 * Owns the room connection: a small store over `reduce` (for `useSyncExternalStore`) plus the side effects,
 * i.e. the socket, the join/rejoin handshake, reconnecting with backoff and persisting the session.
 */
export class RoomClient {
  private state: ClientState = initialState;
  private readonly listeners = new Set<() => void>();
  private socket: SocketLike | null = null;
  private retryTimer: unknown = null;
  private connectTimer: unknown = null;

  constructor(private readonly deps: ClientDeps) {}

  readonly getState = (): ClientState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get savedName(): string {
    return loadName(this.deps.storage);
  }

  /** Rejoins the stored session, if any. Call once on startup. */
  resume(): void {
    const session = loadSession(this.deps.storage);
    if (!session || this.state.status !== 'idle') return;
    this.dispatch({ type: 'resume', session });
    this.connect();
  }

  async createRoom(name: string): Promise<void> {
    let code: string;
    try {
      const response = await this.deps.fetch(`${this.deps.serverUrl}/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const parsed = CreateRoomResponseSchema.safeParse(await response.json());
      if (!response.ok || !parsed.success) throw new Error(`HTTP ${response.status}`);
      code = parsed.data.code;
    } catch {
      this.dispatch({ type: 'fail', message: 'Could not create a room. Is the server reachable?' });
      return;
    }
    this.join(code, name);
  }

  join(code: string, name: string): void {
    saveName(this.deps.storage, name.trim());
    this.closeSocket();
    this.dispatch({ type: 'join', code: code.trim().toUpperCase(), name: name.trim() });
    this.connect();
  }

  setReady(ready: boolean): void {
    this.send({ type: 'set_ready', ready });
  }

  updateSettings(settings: RulesPatch): void {
    this.send({ type: 'update_settings', settings });
  }

  startGame(): void {
    this.send({ type: 'start_game' });
  }

  act(action: Action): void {
    this.send({ type: 'game_action', action });
  }

  leave(): void {
    this.send({ type: 'leave_room' });
    this.dispatch({ type: 'leave' });
    this.closeSocket();
    // Works offline and from any state, even if the reducer had nothing left to change.
    saveSession(this.deps.storage, null);
  }

  /** Reconnects immediately, e.g. from a "Retry" button, after coming back online, or to take the seat back. */
  reconnectNow(): void {
    const { status } = this.state;
    if (status !== 'reconnecting' && status !== 'replaced' && status !== 'unreachable') return;
    this.dispatch({ type: 'retry' });
    this.connect();
  }

  dismissError(): void {
    this.dispatch({ type: 'dismiss_error' });
  }

  dismissResult(): void {
    this.dispatch({ type: 'dismiss_result' });
  }

  private dispatch(event: ClientEvent): void {
    const previous = this.state;
    this.state = reduce(previous, event);
    if (this.state.session !== previous.session) saveSession(this.deps.storage, this.state.session);
    if (this.state.status === 'idle' && previous.status !== 'idle') this.closeSocket();
    if (this.state !== previous) for (const listener of this.listeners) listener();
  }

  private send(message: ClientMessage): void {
    if (this.socket?.readyState === OPEN) this.socket.send(encodeMessage(message));
  }

  private connect(): void {
    this.closeSocket();
    const code = this.state.session?.code ?? this.state.pending?.code;
    if (!code) return;
    const socket = this.deps.createSocket(roomSocketUrl(this.deps.serverUrl, code));
    this.socket = socket;
    let opened = false;

    socket.onopen = () => {
      if (socket !== this.socket) return;
      opened = true;
      this.clearConnectTimer();
      this.dispatch({ type: 'socket_open' });
      const { session, pending } = this.state;
      if (session) this.send({ type: 'rejoin_room', code: session.code, token: session.token });
      else if (pending) this.send({ type: 'join_room', code: pending.code, name: pending.name });
    };

    socket.onmessage = (event) => {
      if (socket !== this.socket || typeof event.data !== 'string') return;
      const decoded = decodeServerMessage(event.data);
      if (decoded.ok) this.dispatch({ type: 'server', message: decoded.message });
    };

    const closed = (code: number) => {
      if (socket !== this.socket) return;
      this.socket = null;
      this.clearConnectTimer();
      this.dispatch({ type: 'socket_closed', code, opened });
      if (this.state.status === 'reconnecting') {
        this.retryTimer = this.deps.setTimeout(() => {
          this.retryTimer = null;
          this.connect();
        }, backoffDelay(this.state.attempt));
      }
    };
    socket.onclose = (event) => closed(event.code);

    // A connection that neither opens nor closes would otherwise stall the UI forever.
    this.connectTimer = this.deps.setTimeout(() => {
      this.connectTimer = null;
      if (opened || socket !== this.socket) return;
      socket.onclose = null;
      try {
        socket.close();
      } catch {
        // Already closed.
      }
      closed(1006);
    }, connectTimeout(this.state.attempt));

    // A failed connection also fires `close`, which does the work.
    socket.onerror = () => {};
  }

  /** Drops the current socket (without reacting to its close) and any pending retry. */
  private clearConnectTimer(): void {
    if (this.connectTimer !== null) {
      this.deps.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private closeSocket(): void {
    this.clearConnectTimer();
    if (this.retryTimer !== null) {
      this.deps.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onerror = null;
      socket.onclose = null;
      try {
        socket.close(1000, 'Client closed');
      } catch {
        // Already closed.
      }
    }
  }
}

/** A client wired to the browser. */
export function browserClient(serverUrl: string, storage: KeyValueStorage | null): RoomClient {
  return new RoomClient({
    serverUrl,
    storage,
    createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
    fetch: (input, init) => fetch(input, init),
    setTimeout: (callback, ms) => window.setTimeout(callback, ms),
    clearTimeout: (handle) => window.clearTimeout(handle as number),
  });
}
