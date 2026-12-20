# @durok/client

Mobile-friendly web client for durok: Vite + React, installable as a PWA. It talks to `@durok/server` over
WebSockets and uses the engine's and protocol's types and schemas directly (bundled from their sources, so no
package build is needed first).

## Configure

| Variable | Default | |
| --- | --- | --- |
| `VITE_SERVER_URL` | `http://localhost:8787` | HTTP base URL of the server (the `wrangler dev` URL by default). Sockets use the same host with `ws:`/`wss:`. |

Set it in the environment or in `packages/client/.env.local` (git-ignored), e.g.
`VITE_SERVER_URL=https://durok-server.<subdomain>.workers.dev`. It is baked in at build time.

The server only accepts browser origins listed in its `ALLOWED_ORIGINS` (`wrangler.toml`). The default,
`http://localhost:5173`, matches `npm run dev` here. Add your deployed client's origin before deploying the server.

## Develop

```sh
npm install                          # from the repo root
npm run dev -w @durok/server         # terminal 1: wrangler dev on http://localhost:8787
npm run dev -w @durok/client         # terminal 2: vite on http://localhost:5173
```

Open the client, create a room, then open the invite link (`/?room=CODE`) in a second tab or on another device.

- The session (room code and rejoin token) is kept in `localStorage`. A refresh or dropped connection rejoins
  automatically, with backoff, and the bar at the top shows the connection state. If the same seat is opened in
  another tab, the older tab stops and offers "Use this tab".
- Tests: `npx vitest run packages/client` from the repo root. Types: `npm run typecheck -w @durok/client`.
- `npm run icons -w @durok/client` regenerates the PNG icons in `public/` (they are committed).

## Layout

- `src/state.ts`: the connection/session reducer (pure). `src/client.ts`: `RoomClient`, the store plus the socket,
  handshake, reconnect and `localStorage` side effects.
- `src/play.ts`: card playability from the server's legal actions, turn summary, lobby start gating, card labels.
- `src/components/`: `Home`, `Lobby` and `SettingsPanel`, `Table`, `GameOver`, `ConnectionBar`, CSS-drawn
  `PlayingCard`.
- `pwa.ts`: a small Vite plugin that writes `sw.js` at build time. It precaches the built app shell so it loads
  offline; gameplay itself needs the network. The worker only registers in production builds.

## Deploy

### Cloudflare Pages (free)

Connect the repository in the Cloudflare dashboard (Workers & Pages, Create, Pages, Connect to Git) with:

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | `npm run build -w @durok/client` |
| Build output directory | `packages/client/dist` |
| Root directory | `/` (the repo root, so the workspace packages resolve) |
| Environment variable | `VITE_SERVER_URL` = your Worker URL, e.g. `https://durok-server.<subdomain>.workers.dev` |
| Environment variable | `NODE_VERSION` = `22` |

Or upload a local build with no Git integration:
`VITE_SERVER_URL=https://... npm run build -w @durok/client && npx wrangler pages deploy packages/client/dist --project-name durok`.

Then add the Pages origin (e.g. `https://durok.pages.dev`) to `ALLOWED_ORIGINS` in `packages/server/wrangler.toml`
and redeploy the server.

The build uses relative asset URLs (`base: './'`), so it also works from a sub-path such as GitHub Pages
(`https://<user>.github.io/durok/`): publish `packages/client/dist` with the same build command and variable.

No GitHub Actions workflow is included: Cloudflare's Git integration builds on push without one, and deploying from
Actions would need an API token secret.

### Deployed (Cloudflare Workers static assets)

The live client is deployed with `packages/client/wrangler.jsonc` (static assets from `dist`, SPA fallback), not
Git-connected Pages. To redeploy:

```sh
VITE_SERVER_URL=https://durok-server.durok-server.workers.dev npm run build -w @durok/client
cd packages/client && npx wrangler deploy
```

Live: client https://durok.durok-server.workers.dev, server https://durok-server.durok-server.workers.dev.
The server's `ALLOWED_ORIGINS` must list the client origin.
