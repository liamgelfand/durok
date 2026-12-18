/** What a player needs to reclaim their seat after a refresh: the room and the token from the server's `session`. */
export interface StoredSession {
  readonly code: string;
  readonly playerId: string;
  readonly token: string;
  readonly name: string;
}

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const SESSION_KEY = 'durok.session';
const NAME_KEY = 'durok.name';

/** localStorage when the browser allows it (it can throw in private modes), otherwise null. */
export function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadSession(storage: KeyValueStorage | null): StoredSession | null {
  const raw = storage?.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { code, playerId, token, name } = value as Record<string, unknown>;
    if (typeof code !== 'string' || typeof playerId !== 'string' || typeof token !== 'string') return null;
    return { code, playerId, token, name: typeof name === 'string' ? name : '' };
  } catch {
    return null;
  }
}

export function saveSession(storage: KeyValueStorage | null, session: StoredSession | null): void {
  try {
    if (session) storage?.setItem(SESSION_KEY, JSON.stringify(session));
    else storage?.removeItem(SESSION_KEY);
  } catch {
    // Storage full or blocked: the session just will not survive a refresh.
  }
}

export function loadName(storage: KeyValueStorage | null): string {
  return storage?.getItem(NAME_KEY) ?? '';
}

export function saveName(storage: KeyValueStorage | null, name: string): void {
  try {
    storage?.setItem(NAME_KEY, name);
  } catch {
    // Ignore, as above.
  }
}
