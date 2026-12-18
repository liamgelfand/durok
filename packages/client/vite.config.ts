import { defaultClientConditions, defineConfig } from 'vite';
import { serviceWorker } from './pwa.js';

export default defineConfig({
  // Relative asset URLs, so the build works at a domain root (Cloudflare Pages) or under a path (GitHub Pages).
  base: './',
  resolve: {
    // Bundle the workspace packages from their TypeScript sources (see "exports" in each package.json).
    conditions: ['@durok/source', ...defaultClientConditions],
  },
  oxc: {
    jsx: { runtime: 'automatic' },
  },
  plugins: [serviceWorker()],
});
