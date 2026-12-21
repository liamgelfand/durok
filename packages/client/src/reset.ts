/** Wipes everything this app keeps on the device (session, name, prefs, service workers, caches) and reloads. */
export async function resetAppData(): Promise<void> {
  try {
    localStorage.clear();
  } catch {
    // Storage blocked: nothing to clear.
  }
  try {
    const registrations = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(registrations.map((registration) => registration.unregister()));
    if (typeof caches !== 'undefined') await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
  } catch {
    // Best effort: the reload below still picks up a clean start.
  }
  window.location.replace('/');
}
