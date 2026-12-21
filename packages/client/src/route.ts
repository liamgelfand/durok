/** Path of a room's page: `/room/CODE`. */
export function roomPath(code: string): string {
  return `/room/${encodeURIComponent(code)}`;
}

/** The room code a URL points at: `/room/CODE`, or the older `/?room=CODE`. Upper-cased; `''` when there is none. */
export function roomCodeFromLocation(location: Pick<Location, 'pathname' | 'search'>): string {
  const match = /^\/room\/([^/]+)\/?$/.exec(location.pathname);
  let code = '';
  if (match?.[1]) {
    try {
      code = decodeURIComponent(match[1]);
    } catch {
      code = match[1];
    }
  } else {
    code = new URLSearchParams(location.search).get('room') ?? '';
  }
  return code.trim().toUpperCase();
}

/** The URL to show while in room `code` (`null`: not in a room), or `null` when the current one is already right. */
export function urlFor(code: string | null, location: Pick<Location, 'pathname' | 'search'>): string | null {
  if (code) return location.pathname === roomPath(code) && !location.search ? null : roomPath(code);
  return location.pathname === '/' && !location.search ? null : '/';
}
