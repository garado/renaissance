# Renaissance

A personal campaign manager. **Fronts** (life areas) contain **campaigns** (projects), which contain **tasks**. Every change is written to an event log.

```
api/openapi.yaml   API contract (the source of truth)
server/            Fastify + SQLite (node:sqlite), TypeScript run directly by Node 24
web/               (next) web UI
lightphone/        (later) Light Phone 3 client
docs/              data model and event rules
```

## Server

```sh
nix develop                      # Node 24 from nixos-26.11
cd server
npm install
npm run client:add -- web        # prints a bearer token once (lost it? npm run client:token -- web)
npm run seed                     # loads seed/fronts.local.json (gitignored)
npm run dev                      # http://127.0.0.1:4000
npm test
npm run typecheck                # regenerates src/api-types.ts from the spec, then runs tsc
```

Settings go in `server/.env` (see `.env.example`). The database is `server/data/renaissance.db` by default. The database, `.env` and `*.local.json` files are gitignored.

Call the API with `Authorization: Bearer <token>`. Only `GET /health` works without a token.

## Web

```sh
cd web
npm install
npm run dev                      # http://localhost:5173, /api is forwarded to the server on :4000
npm run check                    # regenerates src/lib/api-types.ts, then type-checks
```

The first visit asks for a token (make one with `npm run client:add -- web` in `server/`). It's kept in the browser's localStorage. In development you can skip that screen by putting `VITE_DEV_TOKEN=<token>` in `web/.env.local` (gitignored).

The look follows awesome-light.garado.dev: black and white, 1px borders, lowercase. Akkurat is used if it's installed on your system; it isn't bundled because it isn't free software.

## Changing the API

1. Edit `api/openapi.yaml`. Fastify builds the routes from it and validates every request against it.
2. Run `npm run typecheck` in `server/` and `npm run check` in `web/` to regenerate the types.
3. Add the handler in `server/src/app.ts` and the logic in `server/src/service.ts`.
