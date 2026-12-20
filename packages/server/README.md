# @durok/server

Cloudflare Worker plus one Durable Object (`GameRoom`) per game room. Rooms run `@durok/engine` and speak
`@durok/protocol` over WebSockets. Runs on the Workers free plan.

## Layout

- `src/room.ts`: the room itself (lobby, host rules, game, views, rate limits) as a plain class with no Cloudflare
  dependencies. All tests target this.
- `src/game-room.ts`: the Durable Object adapter. It uses the WebSocket Hibernation API, stores `RoomData` in
  Durable Object storage and deletes idle rooms with an alarm.
- `src/http.ts`: the Worker's routes and CORS. `src/index.ts` wires them to the `ROOMS` namespace.
- `src/random.ts`: room codes, player ids, reconnect tokens and the shuffle RNG, all from `crypto.getRandomValues`.

## HTTP API

| Route | |
| --- | --- |
| `GET /health` | `{ "ok": true }` |
| `POST /rooms` | Body (optional): `{ "settings": { ...partial RulesConfig } }`. Returns `201 { "code": "KXMPT" }`. |
| `GET /rooms/:code/ws` | WebSocket upgrade into that room. `404` if the room does not exist. |

Room codes are 5 upper-case letters without `I` and `O`. In room settings, `players` is the **seat limit**
(default 6). A game deals to however many players are seated, as long as there are at least 2.

CORS and the WebSocket `Origin` check allow the origins listed in `ALLOWED_ORIGINS` (comma-separated, `*` for any).
Requests without an `Origin` header (non-browser clients) are allowed.

## WebSocket flow

1. Send `join_room { code, name }`. The server replies `session { playerId, token }`. Keep the token
   (e.g. in `localStorage`); it is never shown to anyone else.
2. After a refresh or a dropped connection, send `rejoin_room { code, token }` to get the same seat back.
   If a seat is reclaimed from a second tab, the older connection is closed with code `4002`.
3. `set_ready`, then the host sends `start_game`. Every seated player must be ready. The host can send
   `update_settings` (a partial rules patch, validated by the protocol schema and the engine) any time no game is
   running, and everyone receives the new `room_state`.
4. During a game each player receives only `game_view` (their `viewFor` plus their legal actions). Illegal actions
   get an `error` with the engine's error code. When the game ends everyone receives `game_over`, and a rematch
   needs everyone to ready up again.
5. `leave_room` frees the seat and closes the socket. Leaving mid-game ends the game with the leaver as the durak.

Limits: messages up to 2048 characters, 20 message burst then 5 per second per socket, 16 sockets per room, names
up to 24 characters. A room with no activity for 2 hours is deleted and its sockets are closed (code `4001`).

## Develop

```sh
npm install              # from the repo root
npm run dev -w @durok/server   # wrangler dev on http://localhost:8787
```

`wrangler.toml` aliases `@durok/engine` and `@durok/protocol` to their TypeScript sources, so no build step is
needed. Tests run from the repo root with `npm test` (or `npx vitest run packages/server`).

## Deploy (free plan)

1. Create a free Cloudflare account. No paid plan, secret or API token is needed.
2. Log in once: `npx wrangler login` (run it inside `packages/server`, or add `-w @durok/server` when using npm scripts).
3. Set `ALLOWED_ORIGINS` in `wrangler.toml` to your client's origin, e.g. `https://durok.<subdomain>.workers.dev`.
4. `npm run deploy -w @durok/server`. Wrangler prints the `https://durok-server.<subdomain>.workers.dev` URL.

Free tier notes:

- The free plan only supports **SQLite-backed** Durable Objects, so the migration uses `new_sqlite_classes`.
  Do not change it to `new_classes`. A class's storage backend cannot be changed after it is deployed.
- Free plan quotas (requests, Durable Object duration and storage) apply per day. With hibernation, an idle socket
  costs no duration, and the 2-hour idle alarm keeps storage small.
- Adding or renaming Durable Object classes later needs a new `[[migrations]]` entry with a new tag.
