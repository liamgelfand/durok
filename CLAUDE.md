# durok

Multiplayer Durak. npm workspaces monorepo, TypeScript (strict, ESM, NodeNext), Vitest.

## Layout

- `packages/engine` (`@durok/engine`): pure, deterministic rules engine. No I/O, no hidden randomness (pass an `Rng` such as `mulberry32(seed)`, or an explicit deck). State is immutable: `createGame`, `applyAction(state, playerId, action) -> { ok, state } | { ok: false, error }`, `legalActions`, `viewFor` (hides other hands and the deck order). Rules toggles live in `RulesConfig` (`rules.ts`).
- `packages/protocol` (`@durok/protocol`): client/server message types plus zod schemas; reuses the engine's types and `validateRules`.
- `server`, `client`: not yet created.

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
