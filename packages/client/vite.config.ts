import { defaultClientConditions, defineConfig, type Plugin } from 'vite';
import { serviceWorker } from './pwa.js';

/** Preloads the two font files every screen needs at once (body text and card ranks). Build only. */
function preloadFonts(): Plugin {
  return {
    name: 'durok:preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        return Object.keys(ctx.bundle ?? {})
          .filter((file) => /(inter-latin-400|barlow-condensed-latin-700)-normal-[\w-]+\.woff2$/.test(file))
          .map((file) => ({
            tag: 'link',
            attrs: { rel: 'preload', href: `./${file}`, as: 'font', type: 'font/woff2', crossorigin: '' },
            injectTo: 'head' as const,
          }));
      },
    },
  };
}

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
  plugins: [preloadFonts(), serviceWorker()],
});
