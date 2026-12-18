import {
  DEFAULT_RULES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  applyAction,
  createGame,
  legalActions,
  viewFor,
  type GameResult,
  type GameState,
  type PlayerId,
  type Rng,
  type RulesConfig,
} from '@durok/engine';
import {
  RulesConfigSchema,
  decodeClientMessage,
  type ClientMessage,
  type ErrorCode,
  type RoomState,
  type RoomStatus,
  type RulesPatch,
  type ServerMessage,
} from '@durok/protocol';

/**
 * Room settings for a new room. `players` is the seat limit: a game starts with however many (2 or more)
 * are seated, so rooms default to the maximum.
 */
export const DEFAULT_ROOM_SETTINGS: RulesConfig = { ...DEFAULT_RULES, players: MAX_PLAYERS };

/** Longest accepted client message, in UTF-16 code units. */
export const MAX_MESSAGE_LENGTH = 2048;
/** Token bucket per socket: burst size and refill per second. */
export const RATE_LIMIT_BURST = 20;
export const RATE_LIMIT_PER_SECOND = 5;
/** A room with no activity for this long is deleted. */
export const ROOM_IDLE_MS = 2 * 60 * 60 * 1000;

/** WebSocket close codes the room uses. */
export const CLOSE_LEFT = 1000;
export const CLOSE_EXPIRED = 4001;
export const CLOSE_REPLACED = 4002;

export interface Seat {
  readonly id: PlayerId;
  readonly name: string;
  /** Secret used to reclaim the seat; never broadcast. */
  readonly token: string;
  ready: boolean;
}

/** Everything persisted for a room. Plain data, so it can go straight into Durable Object storage. */
export interface RoomData {
  readonly code: string;
  readonly createdAt: number;
  lastActivity: number;
  hostId: PlayerId | null;
  settings: RulesConfig;
  /** Seating order. */
  players: Seat[];
  status: RoomStatus;
  game: GameState | null;
}

/** One client connection, as the room sees it. The Durable Object adapter wraps a hibernatable WebSocket. */
export interface RoomSocket {
  /** The seat this connection holds, if any. Must survive hibernation (WebSocket attachment). */
  readonly playerId: PlayerId | null;
  bind(playerId: PlayerId | null): void;
  send(message: ServerMessage): void;
  close(code: number, reason: string): void;
}

export interface RoomDeps {
  /** All currently open connections to this room. */
  sockets(): Iterable<RoomSocket>;
  now(): number;
  /** Fresh randomness for each new game's shuffle. */
  newRng(): Rng;
  newPlayerId(): PlayerId;
  newToken(): string;
}

export function createRoomData(code: string, settings: RulesConfig, now: number): RoomData {
  return { code, createdAt: now, lastActivity: now, hostId: null, settings, players: [], status: 'lobby', game: null };
}

/** Applies a partial rules change to `current`; returns the new rules or a list of problems. */
export function mergeRules(current: RulesConfig, patch: RulesPatch): { ok: true; rules: RulesConfig } | { ok: false; error: string } {
  const defined = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
  const result = RulesConfigSchema.safeParse({ ...current, ...defined });
  if (result.success) return { ok: true, rules: result.data };
  return { ok: false, error: result.error.issues.map((issue) => issue.message).join('; ') };
}

interface Bucket {
  tokens: number;
  at: number;
}

/**
 * The lobby and game logic of one room, independent of the Cloudflare runtime. Message handlers return
 * whether `data` changed and needs persisting; they report every problem to the sender instead of throwing.
 */
export class Room {
  private readonly buckets = new WeakMap<RoomSocket, Bucket>();

  constructor(
    readonly data: RoomData,
    private readonly deps: RoomDeps,
  ) {}

  get expiresAt(): number {
    return this.data.lastActivity + ROOM_IDLE_MS;
  }

  handleMessage(socket: RoomSocket, raw: string | ArrayBuffer): boolean {
    if (!this.takeToken(socket)) return this.fail(socket, 'rate_limited', 'Too many messages; slow down');
    if (typeof raw !== 'string') return this.fail(socket, 'invalid_message', 'Binary messages are not supported');
    if (raw.length > MAX_MESSAGE_LENGTH) {
      return this.fail(socket, 'message_too_large', `Messages are limited to ${MAX_MESSAGE_LENGTH} characters`);
    }
    const parsed = decodeClientMessage(raw);
    if (!parsed.ok) return this.fail(socket, 'invalid_message', parsed.error);
    try {
      const changed = this.dispatch(socket, parsed.message);
      if (changed) this.data.lastActivity = this.deps.now();
      return changed;
    } catch (error) {
      console.error('room message failed', error);
      return this.fail(socket, 'internal_error', 'Something went wrong');
    }
  }

  /** Call when a connection closes; tells the others the player is now disconnected. */
  handleClose(socket: RoomSocket): boolean {
    const playerId = socket.playerId;
    if (playerId === null) return false;
    socket.bind(null);
    this.broadcastRoom();
    this.data.lastActivity = this.deps.now();
    return true;
  }

  /** Closes every connection, e.g. when the room expires. */
  closeAll(code: number, reason: string): void {
    for (const socket of this.deps.sockets()) {
      socket.bind(null);
      socket.close(code, reason);
    }
  }

  private dispatch(socket: RoomSocket, message: ClientMessage): boolean {
    if (message.type === 'join_room') return this.join(socket, message.code, message.name);
    if (message.type === 'rejoin_room') return this.rejoin(socket, message.code, message.token);

    const seat = socket.playerId === null ? undefined : this.seat(socket.playerId);
    if (!seat) return this.fail(socket, 'not_in_room', 'Join the room first');
    const isHost = seat.id === this.data.hostId;
    const playing = this.data.status === 'playing';

    switch (message.type) {
      case 'set_ready':
        if (playing) return this.fail(socket, 'game_in_progress', 'The game has already started');
        seat.ready = message.ready;
        this.broadcastRoom();
        return true;

      case 'update_settings': {
        if (!isHost) return this.fail(socket, 'not_host', 'Only the host can change the rules');
        if (playing) return this.fail(socket, 'game_in_progress', 'Rules can only change in the lobby');
        const merged = mergeRules(this.data.settings, message.settings);
        if (!merged.ok) return this.fail(socket, 'invalid_settings', merged.error);
        if (merged.rules.players < this.data.players.length) {
          return this.fail(socket, 'invalid_settings', `${this.data.players.length} players are already seated`);
        }
        this.data.settings = merged.rules;
        this.broadcastRoom();
        return true;
      }

      case 'start_game':
        return this.start(socket, isHost);

      case 'game_action': {
        const game = this.data.game;
        if (!playing || !game) return this.fail(socket, 'game_not_started', 'No game is in progress');
        const result = applyAction(game, seat.id, message.action);
        if (!result.ok) return this.fail(socket, result.error.code, result.error.message);
        this.data.game = result.state;
        this.sendViews();
        if (result.state.result) this.finish(result.state.result);
        return true;
      }

      case 'leave_room':
        return this.leave(socket, seat);
    }
  }

  private join(socket: RoomSocket, code: string, name: string): boolean {
    const { data } = this;
    if (socket.playerId !== null && this.seat(socket.playerId)) {
      return this.fail(socket, 'already_in_room', 'This connection already holds a seat');
    }
    if (code !== data.code) return this.fail(socket, 'room_not_found', `This is room ${data.code}, not ${code}`);
    if (data.status === 'playing') return this.fail(socket, 'game_in_progress', 'The game has already started');
    if (data.players.length >= data.settings.players) return this.fail(socket, 'room_full', 'The room is full');
    if (data.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      return this.fail(socket, 'name_taken', `Someone called ${name} is already here`);
    }
    const seat: Seat = { id: this.deps.newPlayerId(), name, token: this.deps.newToken(), ready: false };
    data.players.push(seat);
    data.hostId ??= seat.id;
    this.attach(socket, seat);
    this.broadcastRoom();
    return true;
  }

  private rejoin(socket: RoomSocket, code: string, token: string): boolean {
    if (code !== this.data.code) return this.fail(socket, 'room_not_found', `This is room ${this.data.code}, not ${code}`);
    const seat = this.data.players.find((p) => p.token === token);
    if (!seat) return this.fail(socket, 'invalid_token', 'That seat is no longer available');
    if (socket.playerId !== null && socket.playerId !== seat.id && this.seat(socket.playerId)) {
      return this.fail(socket, 'already_in_room', 'This connection already holds a seat');
    }
    // One connection per seat: the newest wins (e.g. after a refresh the old socket may linger).
    for (const other of this.deps.sockets()) {
      if (other !== socket && other.playerId === seat.id) {
        other.bind(null);
        other.close(CLOSE_REPLACED, 'Replaced by a newer connection');
      }
    }
    this.attach(socket, seat);
    this.broadcastRoom();
    if (this.data.game) this.sendView(socket, this.data.game, seat.id);
    return true;
  }

  private start(socket: RoomSocket, isHost: boolean): boolean {
    const { data } = this;
    if (!isHost) return this.fail(socket, 'not_host', 'Only the host can start the game');
    if (data.status === 'playing') return this.fail(socket, 'game_in_progress', 'The game has already started');
    if (data.players.length < MIN_PLAYERS) {
      return this.fail(socket, 'not_enough_players', `At least ${MIN_PLAYERS} players are needed`);
    }
    const waiting = data.players.filter((p) => !p.ready);
    if (waiting.length > 0) {
      return this.fail(socket, 'players_not_ready', `Waiting for ${waiting.map((p) => p.name).join(', ')}`);
    }
    data.game = createGame({
      playerIds: data.players.map((p) => p.id),
      rules: { ...data.settings, players: data.players.length },
      rng: this.deps.newRng(),
    });
    data.status = 'playing';
    for (const p of data.players) p.ready = false;
    this.broadcastRoom();
    this.sendViews();
    return true;
  }

  private leave(socket: RoomSocket, seat: Seat): boolean {
    const { data } = this;
    // The engine has no forfeit; leaving mid-game ends it with the leaver as the durak.
    const forfeit: GameResult | null =
      data.status === 'playing' && data.game ? { durak: seat.id, finishOrder: data.game.out } : null;
    data.players = data.players.filter((p) => p.id !== seat.id);
    if (data.hostId === seat.id) data.hostId = data.players[0]?.id ?? null;
    socket.bind(null);
    socket.close(CLOSE_LEFT, 'Left the room');
    if (forfeit) {
      data.game = null;
      this.finish(forfeit);
    } else {
      this.broadcastRoom();
    }
    return true;
  }

  private finish(result: GameResult): void {
    this.data.status = 'finished';
    this.broadcast({ type: 'game_over', result });
    this.broadcastRoom();
  }

  private attach(socket: RoomSocket, seat: Seat): void {
    socket.bind(seat.id);
    socket.send({ type: 'session', code: this.data.code, playerId: seat.id, token: seat.token });
  }

  private seat(id: PlayerId): Seat | undefined {
    return this.data.players.find((p) => p.id === id);
  }

  /** Open sockets that hold a seat, with that seat's id. */
  private *seated(): Generator<[RoomSocket, PlayerId]> {
    for (const socket of this.deps.sockets()) {
      const id = socket.playerId;
      if (id !== null && this.seat(id)) yield [socket, id];
    }
  }

  private roomStateFor(you: PlayerId): RoomState {
    const connected = new Set(Array.from(this.seated(), ([, id]) => id));
    const { data } = this;
    return {
      code: data.code,
      you,
      hostId: data.hostId ?? you,
      settings: data.settings,
      players: data.players.map((p) => ({ id: p.id, name: p.name, ready: p.ready, connected: connected.has(p.id) })),
      status: data.status,
    };
  }

  private broadcastRoom(): void {
    for (const [socket, id] of this.seated()) socket.send({ type: 'room_state', room: this.roomStateFor(id) });
  }

  private broadcast(message: ServerMessage): void {
    for (const [socket] of this.seated()) socket.send(message);
  }

  /** Each player gets only their own view of the game. */
  private sendViews(): void {
    const game = this.data.game;
    if (!game) return;
    for (const [socket, id] of this.seated()) this.sendView(socket, game, id);
  }

  private sendView(socket: RoomSocket, game: GameState, id: PlayerId): void {
    socket.send({ type: 'game_view', view: viewFor(game, id), legalActions: legalActions(game, id) });
  }

  private fail(socket: RoomSocket, code: ErrorCode, message: string): false {
    socket.send({ type: 'error', code, message });
    return false;
  }

  private takeToken(socket: RoomSocket): boolean {
    const now = this.deps.now();
    const bucket = this.buckets.get(socket) ?? { tokens: RATE_LIMIT_BURST, at: now };
    bucket.tokens = Math.min(RATE_LIMIT_BURST, bucket.tokens + ((now - bucket.at) / 1000) * RATE_LIMIT_PER_SECOND);
    bucket.at = now;
    this.buckets.set(socket, bucket);
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }
}
