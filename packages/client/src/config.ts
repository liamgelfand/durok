/** Where `npm run dev -w @durok/server` (wrangler dev) listens. */
export const DEFAULT_SERVER_URL = 'http://localhost:8787';

/** The game server's HTTP base URL, from `VITE_SERVER_URL`, without a trailing slash. */
export function serverUrl(env: string | undefined = import.meta.env.VITE_SERVER_URL): string {
  const value = env?.trim() || DEFAULT_SERVER_URL;
  return value.replace(/\/+$/, '');
}

/** WebSocket URL of a room: `http(s)://host/base` becomes `ws(s)://host/base/rooms/CODE/ws`. */
export function roomSocketUrl(base: string, code: string): string {
  return `${base.replace(/^http/, 'ws')}/rooms/${encodeURIComponent(code)}/ws`;
}

/** Link that opens the client with the join form filled in for `code`. */
export function shareLink(code: string, location: Pick<Location, 'origin' | 'pathname'> = window.location): string {
  return `${location.origin}${location.pathname}?room=${encodeURIComponent(code)}`;
}
