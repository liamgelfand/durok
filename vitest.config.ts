import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Resolve workspace packages to their TypeScript sources (see "exports" in each package.json).
    conditions: ['@durok/source'],
  },
  ssr: {
    resolve: {
      conditions: ['@durok/source'],
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.{ts,tsx}'],
  },
});
