import type { GameRoom } from './game-room.js';

export interface Env {
  ROOMS: DurableObjectNamespace<GameRoom>;
  /** Comma-separated browser origins allowed to use the API (`*` for any). */
  ALLOWED_ORIGINS?: string;
}
