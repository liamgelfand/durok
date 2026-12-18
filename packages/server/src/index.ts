import type { RulesConfig } from '@durok/engine';
import type { Env } from './env.js';
import { handleRequest, parseOrigins, type RoomDirectory } from './http.js';
import { generateRoomCode } from './random.js';

export { GameRoom } from './game-room.js';

function roomDirectory(env: Env): RoomDirectory {
  const stub = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));
  return {
    create: (code: string, settings: RulesConfig) => stub(code).init(code, settings),
    connect: (code: string, request: Request) => stub(code).fetch(request),
  };
}

export default {
  fetch(request, env) {
    return handleRequest(request, {
      rooms: roomDirectory(env),
      allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS),
      generateCode: generateRoomCode,
    });
  },
} satisfies ExportedHandler<Env>;
