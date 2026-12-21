import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { browserClient } from './client.js';
import { serverUrl } from './config.js';
import { roomCodeFromLocation } from './route.js';
import { PrefsStore } from './prefs.js';
import { browserStorage } from './session.js';
import './fonts.css';
import './styles.css';

const storage = browserStorage();
const client = browserClient(serverUrl(), storage);
const prefs = new PrefsStore(storage);
const inviteCode = roomCodeFromLocation(window.location);

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App client={client} prefs={prefs} inviteCode={inviteCode} />
  </StrictMode>,
);

// The service worker only exists in production builds (see pwa.ts).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // A new worker takes over straight away (skipWaiting + clients.claim); reload once so the page matches it.
    const hadController = navigator.serviceWorker.controller !== null;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') void registration.update().catch(() => {});
        });
      })
      .catch(() => {
        // Not fatal: the app still works online.
      });
  });
}
