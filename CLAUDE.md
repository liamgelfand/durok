# durok

Multiplayer Durak. npm workspaces monorepo, TypeScript (strict, ESM, NodeNext), Vitest.

## Layout

- `packages/engine` (`@durok/engine`): pure, deterministic rules engine. No I/O, no hidden randomness (pass an `Rng` such as `mulberry32(seed)`, or an explicit deck). State is immutable: `createGame`, `applyAction(state, playerId, action) -> { ok, state } | { ok: false, error }`, `legalActions`, `viewFor` (hides other hands and the deck order). Rules toggles live in `RulesConfig` (`rules.ts`).
- `packages/protocol` (`@durok/protocol`): client/server message types plus zod schemas; reuses the engine's types and `validateRules`.
- `packages/server` (`@durok/server`): Cloudflare Worker plus a SQLite-backed Durable Object per room (`wrangler.toml`). Room logic is the runtime-free `Room` class (`src/room.ts`), which tests drive through fake sockets (`test/harness.ts`). `src/game-room.ts` is the thin Durable Object adapter (hibernatable WebSockets, storage, idle alarm). Not a library: there is no `exports` field and no `build` script, because wrangler bundles the workspace sources through `[alias]`. `npm run dev` / `npm run deploy` in that package.
- `packages/client` (`@durok/client`): Vite + React PWA. `src/state.ts` is the pure connection/session reducer, `src/client.ts` the `RoomClient` store with the socket, reconnect and `localStorage` effects, `src/play.ts` the playability and lobby helpers. Not a library (no `exports`); Vite bundles the workspace sources via the `@durok/source` condition. `VITE_SERVER_URL` picks the server; see its README for dev and deploy. Component tests use `// @vitest-environment jsdom` per file.

Tests live in `packages/*/test`. `test/helpers.ts` (engine) builds mid-game states with `scenario(...)` and card codes like `"10H"`; `test/simulate.ts` plays seeded random games.

## Commands (from the repo root)

- `npm install`
- `npm run typecheck`: `tsc` in every workspace (sources and tests)
- `npm test`: Vitest over all packages (`vitest.config.ts`); `npx vitest run packages/engine/test/bout.test.ts` for one file
- `npm run build`: emits `dist/` per package (`tsconfig.build.json`)

## Conventions

- Workspace packages export `"@durok/source": "./src/index.ts"` so typecheck and Vitest use sources without building. Built consumers get `dist/`.
- Root `workspaces` is listed in dependency order because `npm run build --workspaces` runs in that order. When adding a package: add it there, give it `build`/`typecheck` scripts, extend `tsconfig.base.json`, and add the same `exports` conditions.
- Relative imports use `.js` extensions (NodeNext).
