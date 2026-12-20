// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { Preferences } from '../src/components/Preferences.js';
import { DEFAULT_PREFS, PrefsStore, loadPrefs } from '../src/prefs.js';
import type { KeyValueStorage } from '../src/session.js';

afterEach(cleanup);

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => void (data[key] = value),
    removeItem: (key) => void delete data[key],
  };
}

function Harness({ store }: { store: PrefsStore }) {
  const prefs = useSyncExternalStore(store.subscribe, store.getState);
  return <Preferences prefs={prefs} onChange={(patch) => store.update(patch)} />;
}

describe('display preferences', () => {
  it('defaults to two-colour suits and survives bad storage', () => {
    expect(loadPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(memoryStorage({ 'durok.prefs': 'not json' }))).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS.fourColor).toBe(false);
    expect(DEFAULT_PREFS.muted).toBe(false);
  });

  it('persists the mute toggle and ignores a non-boolean value', () => {
    const storage = memoryStorage();
    render(<Harness store={new PrefsStore(storage)} />);
    fireEvent.click(screen.getByLabelText('Mute sound and vibration'));
    expect(new PrefsStore(storage).getState().muted).toBe(true);
    expect(loadPrefs(memoryStorage({ 'durok.prefs': '{"muted":"yes"}' })).muted).toBe(false);
  });

  it('persists the four-colour toggle across a reload', () => {
    const storage = memoryStorage();
    render(<Harness store={new PrefsStore(storage)} />);
    const toggle = screen.getByLabelText('Four-colour suits') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(true);
    expect(new PrefsStore(storage).getState().fourColor).toBe(true);
  });
});
