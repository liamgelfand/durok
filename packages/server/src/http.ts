import type { RulesConfig } from '@durok/engine';
import { CreateRoomRequestSchema, ROOM_CODE_PATTERN, type CreateRoomResponse } from '@durok/protocol';
import { DEFAULT_ROOM_SETTINGS, mergeRules } from './room.js';

/** How the router reaches rooms; backed by the Durable Object namespace in production. */
export interface RoomDirectory {
  /** Creates a room under `code`. Resolves false if that code is already taken. */
  create(code: string, settings: RulesConfig): Promise<boolean>;
  /** Hands a WebSocket upgrade request to the room's Durable Object. */
  connect(code: string, request: Request): Promise<Response>;
}

export interface RouterOptions {
  rooms: RoomDirectory;
  /** Allowed browser origins; `*` allows any. */
  allowedOrigins: readonly string[];
  generateCode(): string;
}

const MAX_BODY_LENGTH = 4096;
const CODE_ATTEMPTS = 8;

export function parseOrigins(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

function originAllowed(origin: string, allowed: readonly string[]): boolean {
  return allowed.includes('*') || allowed.includes(origin);
}

function corsHeaders(request: Request, allowed: readonly string[]): Record<string, string> {
  const origin = request.headers.get('Origin');
  if (origin === null || !originAllowed(origin, allowed)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

const errorBody = (code: string, message: string) => ({ error: { code, message } });

export async function handleRequest(request: Request, options: RouterOptions): Promise<Response> {
  const url = new URL(request.url);
  const cors = corsHeaders(request, options.allowedOrigins);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  if (path === '/health' && request.method === 'GET') return json({ ok: true }, 200, cors);

  if (path === '/rooms') {
    if (request.method !== 'POST') return json(errorBody('method_not_allowed', 'Use POST'), 405, { ...cors, Allow: 'POST' });
    return createRoom(request, options, cors);
  }

  const ws = /^\/rooms\/([^/]+)\/ws$/.exec(path);
  if (ws) {
    if (request.method !== 'GET') return json(errorBody('method_not_allowed', 'Use GET'), 405, { ...cors, Allow: 'GET' });
    const code = (ws[1] as string).toUpperCase();
    if (!ROOM_CODE_PATTERN.test(code)) return json(errorBody('room_not_found', 'Invalid room code'), 404, cors);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return json(errorBody('upgrade_required', 'Expected a WebSocket upgrade'), 426, cors);
    }
    // Browsers always send Origin on WebSocket handshakes and CORS does not cover them, so check it here.
    const origin = request.headers.get('Origin');
    if (origin !== null && !originAllowed(origin, options.allowedOrigins)) {
      return json(errorBody('forbidden_origin', 'Origin not allowed'), 403, {});
    }
    return options.rooms.connect(code, request);
  }

  return json(errorBody('not_found', 'Not found'), 404, cors);
}

async function createRoom(request: Request, options: RouterOptions, cors: Record<string, string>): Promise<Response> {
  const text = await request.text();
  if (text.length > MAX_BODY_LENGTH) return json(errorBody('invalid_request', 'Body too large'), 413, cors);
  let body: unknown = {};
  if (text.trim().length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      return json(errorBody('invalid_request', 'Body is not valid JSON'), 400, cors);
    }
  }
  const parsed = CreateRoomRequestSchema.safeParse(body);
  if (!parsed.success) return json(errorBody('invalid_request', parsed.error.message), 400, cors);
  const settings = mergeRules(DEFAULT_ROOM_SETTINGS, parsed.data.settings ?? {});
  if (!settings.ok) return json(errorBody('invalid_settings', settings.error), 400, cors);

  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    const code = options.generateCode();
    if (await options.rooms.create(code, settings.rules)) {
      const response: CreateRoomResponse = { code };
      return json(response, 201, cors);
    }
  }
  return json(errorBody('unavailable', 'Could not allocate a room code; try again'), 503, cors);
}
