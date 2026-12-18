import { mulberry32, type PlayerId, type PlayerView, type RulesConfig } from '@durok/engine';
import { encodeMessage, parseServerMessage, type ServerMessage } from '@durok/protocol';
import { DEFAULT_ROOM_SETTINGS, Room, createRoomData, type RoomSocket } from '../src/room.js';

export const CODE = 'ABCDE';

/** In-memory stand-in for a hibernatable WebSocket. Records what the room sends, as it would go over the wire. */
export class FakeSocket implements RoomSocket {
  playerId: PlayerId | null = null;
  readonly sent: ServerMessage[] = [];
  /** Raw wire text, to check nothing secret leaks. */
  readonly wire: string[] = [];
  closed: { code: number; reason: string } | null = null;

  constructor(private readonly harness: Harness) {}

  bind(playerId: PlayerId | null): void {
    this.playerId = playerId;
  }

  send(message: ServerMessage): void {
    const raw = encodeMessage(message);
    const parsed = parseServerMessage(JSON.parse(raw));
    if (!parsed.ok) throw new Error(`room sent an invalid message: ${parsed.error}`);
    this.wire.push(raw);
    this.sent.push(parsed.message);
  }

  close(code: number, reason: string): void {
    this.closed = { code, reason };
    this.harness.disconnect(this);
  }

  /** Sends a client message (object or raw text) and returns what this socket received in reply. */
  say(message: unknown): ServerMessage[] {
    const before = this.sent.length;
    const raw = typeof message === 'string' || message instanceof ArrayBuffer ? message : JSON.stringify(message);
    this.harness.room.handleMessage(this, raw);
    return this.sent.slice(before);
  }

  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    for (let i = this.sent.length - 1; i >= 0; i--) {
      const message = this.sent[i] as ServerMessage;
      if (message.type === type) return message as Extract<ServerMessage, { type: T }>;
    }
    return undefined;
  }

  get token(): string {
    const session = this.last('session');
    if (!session) throw new Error('no session');
    return session.token;
  }

  get view(): PlayerView {
    const view = this.last('game_view')?.view;
    if (!view) throw new Error('no game view');
    return view;
  }
}

export class Harness {
  readonly sockets = new Set<FakeSocket>();
  readonly room: Room;
  time = 1_000_000;
  private ids = 0;

  constructor(settings: RulesConfig = DEFAULT_ROOM_SETTINGS, seed = 1) {
    this.room = new Room(createRoomData(CODE, settings, this.time), {
      sockets: () => this.sockets,
      now: () => this.time,
      newRng: () => mulberry32(seed),
      newPlayerId: () => `p${++this.ids}`,
      newToken: () => `token-${this.ids}-${'x'.repeat(24)}`,
    });
  }

  connect(): FakeSocket {
    const socket = new FakeSocket(this);
    this.sockets.add(socket);
    return socket;
  }

  /** The connection drops (as the runtime would report it). */
  disconnect(socket: FakeSocket): void {
    if (!this.sockets.delete(socket)) return;
    this.room.handleClose(socket);
  }

  join(name: string): FakeSocket {
    const socket = this.connect();
    const reply = socket.say({ type: 'join_room', code: CODE, name });
    if (!reply.some((m) => m.type === 'session')) throw new Error(`join failed: ${JSON.stringify(reply)}`);
    return socket;
  }

  /** Joins `names` in order (the first is host), readies everyone and starts the game. */
  startGame(...names: string[]): FakeSocket[] {
    const sockets = names.map((name) => this.join(name));
    for (const socket of sockets) socket.say({ type: 'set_ready', ready: true });
    const reply = sockets[0]?.say({ type: 'start_game' }) ?? [];
    if (reply.some((m) => m.type === 'error')) throw new Error(`start failed: ${JSON.stringify(reply)}`);
    return sockets;
  }
}

export const errorCode = (messages: readonly ServerMessage[]): string | undefined =>
  messages.find((m): m is Extract<ServerMessage, { type: 'error' }> => m.type === 'error')?.code;
