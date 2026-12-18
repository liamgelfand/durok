import { DurableObject } from 'cloudflare:workers';
import type { PlayerId, RulesConfig } from '@durok/engine';
import { encodeMessage, type ServerMessage } from '@durok/protocol';
import { cryptoRng, randomPlayerId, randomToken } from './random.js';
import { CLOSE_EXPIRED, Room, createRoomData, type RoomData, type RoomSocket } from './room.js';
import type { Env } from './env.js';

const STORAGE_KEY = 'room';
/** Cap on simultaneous sockets, seated or not, per room. */
const MAX_SOCKETS = 16;

interface Attachment {
  playerId: PlayerId | null;
}

/** Adapts a hibernatable WebSocket; the seat lives in the attachment so it survives hibernation. */
class HibernatableSocket implements RoomSocket {
  constructor(readonly ws: WebSocket) {}

  get playerId(): PlayerId | null {
    return (this.ws.deserializeAttachment() as Attachment | null)?.playerId ?? null;
  }

  bind(playerId: PlayerId | null): void {
    this.ws.serializeAttachment({ playerId } satisfies Attachment);
  }

  send(message: ServerMessage): void {
    try {
      this.ws.send(encodeMessage(message));
    } catch {
      // Already closing; the close handler will tidy up.
    }
  }

  close(code: number, reason: string): void {
    try {
      this.ws.close(code, reason);
    } catch {
      // Already closed.
    }
  }
}

/**
 * One Durable Object per room (SQLite-backed, as the free plan requires). Thin adapter: the rules of the room
 * live in `Room`; this class persists `RoomData`, owns the sockets and runs the idle-cleanup alarm.
 */
export class GameRoom extends DurableObject<Env> {
  private room: Room | null = null;
  private readonly sockets = new WeakMap<WebSocket, HibernatableSocket>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Runs again after hibernation or eviction, so state is always reloaded from storage.
    ctx.blockConcurrencyWhile(async () => {
      const data = await ctx.storage.get<RoomData>(STORAGE_KEY);
      if (data) this.room = this.load(data);
    });
  }

  /** RPC from the Worker: claims this object for a new room. False if the code is already in use. */
  async init(code: string, settings: RulesConfig): Promise<boolean> {
    if (this.room) return false;
    this.room = this.load(createRoomData(code, settings, Date.now()));
    await this.save();
    return true;
  }

  override async fetch(request: Request): Promise<Response> {
    if (!this.room) return Response.json({ error: { code: 'room_not_found', message: 'No such room' } }, { status: 404 });
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) {
      return Response.json({ error: { code: 'room_full', message: 'Too many connections' } }, { status: 503 });
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ playerId: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (!this.room) {
      ws.close(CLOSE_EXPIRED, 'Room no longer exists');
      return;
    }
    if (this.room.handleMessage(this.wrap(ws), message)) await this.save();
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    if (this.room?.handleClose(this.wrap(ws))) await this.save();
    this.wrap(ws).close(code === 1005 ? 1000 : code, reason);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    if (this.room?.handleClose(this.wrap(ws))) await this.save();
  }

  override async alarm(): Promise<void> {
    if (!this.room) return;
    if (Date.now() < this.room.expiresAt) {
      await this.ctx.storage.setAlarm(this.room.expiresAt);
      return;
    }
    this.room.closeAll(CLOSE_EXPIRED, 'Room closed after inactivity');
    this.room = null;
    await this.ctx.storage.deleteAll();
  }

  private load(data: RoomData): Room {
    return new Room(data, {
      sockets: () => this.ctx.getWebSockets().map((ws) => this.wrap(ws)),
      now: () => Date.now(),
      // Shuffles draw straight from the CSPRNG; nothing from clients is involved.
      newRng: cryptoRng,
      newPlayerId: randomPlayerId,
      newToken: randomToken,
    });
  }

  private wrap(ws: WebSocket): HibernatableSocket {
    let socket = this.sockets.get(ws);
    if (!socket) {
      socket = new HibernatableSocket(ws);
      this.sockets.set(ws, socket);
    }
    return socket;
  }

  private async save(): Promise<void> {
    if (!this.room) return;
    await this.ctx.storage.put(STORAGE_KEY, this.room.data);
    // Activity pushes the expiry back; the alarm handler re-arms itself until the room is really idle.
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(this.room.expiresAt);
  }
}
