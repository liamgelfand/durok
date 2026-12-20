import type { KeyValueStorage } from './session.js';

/** Display preferences of this device. They never leave the browser. */
export interface Prefs {
  /** Four-colour suits: spades slate, hearts red, diamonds blue, clubs green. */
  readonly fourColor: boolean;
  /** Silences sound effects and vibration. */
  readonly muted: boolean;
}

export const DEFAULT_PREFS: Prefs = { fourColor: false, muted: false };

const PREFS_KEY = 'durok.prefs';

export function loadPrefs(storage: KeyValueStorage | null): Prefs {
  try {
    const raw = storage?.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return DEFAULT_PREFS;
    const { fourColor, muted } = value as Record<string, unknown>;
    return { fourColor: fourColor === true, muted: muted === true };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(storage: KeyValueStorage | null, prefs: Prefs): void {
  try {
    storage?.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage full or blocked: the preference lasts until the page is closed.
  }
}

/** The preferences as a store for `useSyncExternalStore`, saved on every change. */
export class PrefsStore {
  private prefs: Prefs;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly storage: KeyValueStorage | null) {
    this.prefs = loadPrefs(storage);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): Prefs => this.prefs;

  update(patch: Partial<Prefs>): void {
    this.prefs = { ...this.prefs, ...patch };
    savePrefs(this.storage, this.prefs);
    for (const listener of this.listeners) listener();
  }
}
