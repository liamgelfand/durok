import type { Action, GameResult, PlayerView } from '@durok/engine';
import type { ErrorCode, RoomState, ServerMessage } from '@durok/protocol';
import type { StoredSession } from './session.js';

/** WebSocket close codes the server uses (see `packages/server/src/room.ts`). */
export const CLOSE_LEFT = 1000;
export const CLOSE_EXPIRED = 4001;
export const CLOSE_REPLACED = 4002;

export type ConnectionStatus =
  /** Not in a room. */
  | 'idle'
  | 'connecting'
  | 'connected'
  /** The connection dropped; a retry is scheduled. */
  | 'reconnecting'
  /** Reconnecting kept failing; automatic retries stopped until the player taps Retry. */
  | 'unreachable'
  /** Another tab or device took over this seat; we do not retry on our own. */
  | 'replaced';

export interface GameSnapshot {
  readonly view: PlayerView;
  readonly legalActions: readonly Action[];
}

export interface Notice {
  readonly code: ErrorCode | 'connection';
  readonly message: string;
}

export interface ClientState {
  readonly status: ConnectionStatus;
  /** Failed reconnect attempts since the socket was last open. */
  readonly attempt: number;
  /** Our seat, once the server has given us one. Mirrored to localStorage. */
  readonly session: StoredSession | null;
  /** A join that has not been answered with a `session` yet. */
  readonly pending: { readonly code: string; readonly name: string } | null;
  readonly room: RoomState | null;
  readonly game: GameSnapshot | null;
  /** The finished game's result, until dismissed or a new game starts. */
  readonly result: GameResult | null;
  readonly error: Notice | null;
}

export type ClientEvent =
  | { readonly type: 'join'; readonly code: string; readonly name: string }
  | { readonly type: 'resume'; readonly session: StoredSession }
  | { readonly type: 'socket_open' }
  /** `opened` says whether this socket ever connected. */
  | { readonly type: 'socket_closed'; readonly code: number; readonly opened: boolean }
  | { readonly type: 'server'; readonly message: ServerMessage }
  /** The player asked to try again after giving up. */
  | { readonly type: 'retry' }
  | { readonly type: 'leave' }
  | { readonly type: 'fail'; readonly message: string }
  | { readonly type: 'dismiss_error' }
  | { readonly type: 'dismiss_result' };

/** Failed reconnect attempts before giving up (with the client's backoff and growing connect timeout, about a minute when the server is silent). */
export const MAX_RECONNECT_ATTEMPTS = 6;

export const initialState: ClientState = {
  status: 'idle',
  attempt: 0,
  session: null,
  pending: null,
  room: null,
  game: null,
  result: null,
  error: null,
};

export type CloseOutcome = 'left' | 'expired' | 'replaced' | 'retry';

export function closeOutcome(code: number): CloseOutcome {
  if (code === CLOSE_LEFT) return 'left';
  if (code === CLOSE_EXPIRED) return 'expired';
  if (code === CLOSE_REPLACED) return 'replaced';
  return 'retry';
}

/** Errors that mean the join or rejoin itself failed, so there is no seat to wait for. */
const JOIN_ERRORS: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'room_not_found',
  'room_full',
  'game_in_progress',
  'name_taken',
  'invalid_token',
  'invalid_message',
  'already_in_room',
]);

/** Back to the home screen, optionally explaining why. */
const reset = (error: Notice | null): ClientState => ({ ...initialState, error });

export function reduce(state: ClientState, event: ClientEvent): ClientState {
  switch (event.type) {
    case 'join':
      return { ...initialState, status: 'connecting', pending: { code: event.code, name: event.name } };

    case 'resume':
      return { ...initialState, status: 'connecting', session: event.session };

    case 'socket_open':
      return { ...state, status: 'connected', attempt: 0 };

    case 'socket_closed': {
      if (state.status === 'idle') return state;
      const outcome = closeOutcome(event.code);
      if (outcome === 'left') return reset(state.error);
      if (outcome === 'expired') return reset({ code: 'connection', message: 'The room was closed after being idle.' });
      if (outcome === 'replaced') return { ...state, status: 'replaced' };
      if (!event.opened && state.session === null) {
        const code = state.pending?.code ?? '';
        return reset({
          code: 'connection',
          message: `Could not join room ${code}. Check the code, or the server may be unreachable.`,
        });
      }
      const attempt = state.attempt + 1;
      return { ...state, status: attempt >= MAX_RECONNECT_ATTEMPTS ? 'unreachable' : 'reconnecting', attempt };
    }

    case 'retry':
      return state.status === 'unreachable' ? { ...state, status: 'connecting', attempt: 0 } : state;

    case 'server':
      return receive(state, event.message);

    case 'leave':
      return reset(null);

    case 'fail':
      return { ...state, error: { code: 'connection', message: event.message } };

    case 'dismiss_error':
      return { ...state, error: null };

    case 'dismiss_result':
      return { ...state, result: null };
  }
}

function receive(state: ClientState, message: ServerMessage): ClientState {
  switch (message.type) {
    case 'session':
      return {
        ...state,
        pending: null,
        session: {
          code: message.code,
          playerId: message.playerId,
          token: message.token,
          name: state.pending?.name ?? state.session?.name ?? '',
        },
      };

    case 'room_state': {
      const started = message.room.status === 'playing' && state.room?.status !== 'playing';
      return { ...state, room: message.room, ...(started ? { game: null, result: null } : {}) };
    }

    case 'game_view':
      return { ...state, game: { view: message.view, legalActions: message.legalActions }, result: message.view.result };

    case 'game_over':
      return { ...state, result: message.result };

    case 'error': {
      const error: Notice = { code: message.code, message: message.message };
      // The room or our seat is gone: forget the stored session instead of trapping the player in it.
      if (state.session && (message.code === 'invalid_token' || message.code === 'room_not_found')) {
        return reset({ code: message.code, message: 'That game is no longer available.' });
      }
      if (message.code === 'invalid_token' || (state.room === null && JOIN_ERRORS.has(message.code))) return reset(error);
      return { ...state, error };
    }
  }
}

/** Which screen to show. */
export type Screen = 'home' | 'joining' | 'lobby' | 'table';

export function screenFor(state: ClientState): Screen {
  if (state.status === 'idle') return 'home';
  if (!state.room) return 'joining';
  if (state.room.status === 'playing' && state.game) return 'table';
  if (state.room.status === 'finished' && state.result) return 'table';
  return 'lobby';
}
