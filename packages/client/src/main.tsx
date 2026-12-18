import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { browserClient } from './client.js';
import { serverUrl } from './config.js';
import { browserStorage } from './session.js';
import './styles.css';

const client = browserClient(serverUrl(), browserStorage());
const inviteCode = new URLSearchParams(window.location.search).get('room')?.toUpperCase() ?? '';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App client={client} inviteCode={inviteCode} />
  </StrictMode>,
);

// The service worker only exists in production builds (see pwa.ts).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Not fatal: the app still works online.
    });
  });
}
