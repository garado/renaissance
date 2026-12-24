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
npm run client:add -- web        # prints a bearer token once
npm run seed                     # loads seed/fronts.local.json (gitignored)
npm run dev                      # http://127.0.0.1:4000
npm test
npm run typecheck                # regenerates src/api-types.ts from the spec, then runs tsc
```

Settings go in `server/.env` (see `.env.example`). The database is `server/data/renaissance.db` by default. The database, `.env` and `*.local.json` files are gitignored.

Call the API with `Authorization: Bearer <token>`. Only `GET /health` works without a token.

## Changing the API

1. Edit `api/openapi.yaml`. Fastify builds the routes from it and validates every request against it.
2. Run `npm run typecheck` to regenerate the types.
3. Add the handler in `server/src/app.ts` and the logic in `server/src/service.ts`.
