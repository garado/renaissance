# Renaissance

A personal project-management system. One user, several clients (web now, Light Phone later).
Use FOSS dependencies only. Keep personal data and secrets out of Git.

## Ground rules

- **Never run `git add`, `commit`, `mv`, `rm` or `restore`.** The user stages and commits. At the end of a task, list the changed files.
- **Never touch `/mnt/vault`.** It freezes the session. If you need something from it, ask the user to paste it.
- **Don't touch the user's running dev servers** (server :4000, Vite :5173) or `web/.env.local`. For demos, use other ports and a throwaway database (see "Checking UI changes").
- Build order: server and API, then web, then the Light Phone client.

## Terminology

Use these words in code, the UI and replies:

| Here | Usually called |
|---|---|
| front | area of life (Social, Physical, Work…) |
| campaign | project |
| task | task (a campaign's subtask) |
| inbox | tasks with no campaign |
| Slipstream | timeline |
| work log | "I worked on X on day Y", optional duration and note |

Show front names bare ("Intellectual", not "The intellectual front"). Fronts are always active: there is no active/paused distinction in the UI.

## Layout

```
flake.nix          nix develop → Node 24 (NixOS; there is no system Node)
api/openapi.yaml   THE source of truth for the API
server/            TypeScript, Fastify, node:sqlite
web/               Svelte 5 + Vite
docs/              data-model.md, events.md
```

Node runs `.ts` files directly (type stripping), so there is no build step for the server. Run every command inside `nix develop`, e.g. `nix develop -c npm test`.

## Commands

```sh
# server/
npm run dev         # watches src/, migrations/ and ../api, so spec and migration changes reload on their own
npm test            # node:test, test/**/*.test.ts
npm run typecheck   # regenerates src/api-types.ts from the spec, then runs tsc
npm run client:token -- web   # prints a new bearer token for a client

# web/
npm run dev         # /api is proxied to the server
npm run check       # regenerates src/lib/api-types.ts, then runs svelte-check
npx vite build
```

After a spec change, run both `typecheck` and `check`: each package generates its own `api-types.ts`.

## Server

- **The spec comes first.** fastify-openapi-glue builds the routes and Ajv validation from `api/openapi.yaml`. Handlers in `src/app.ts` are keyed by `operationId`. To add an endpoint: spec → handler → service → tests.
- Nullable fields use `type: [string, 'null']` (with a `format`), not `oneOf` with null, which breaks Ajv coercion.
- **All business logic is in `src/service.ts`.** Follow its pattern for any write: `transaction()` → `assertVersion` → `diff` → `writeChanges` → `appendEvent` → `touchFront`.
- **Events table:** append-only (triggers block UPDATE and DELETE). Each event has `seq`, `batch_id` and `source`, the client named by its bearer token. Clients poll `/events?after=seq` for live updates.
- **IDs are ULIDs made by the client.** Repeating a create with the same id returns 200, not 201, so a retried create is harmless.
- **Optimistic concurrency:** every entity has a `version`. A stale version gets 409 with `details.current`.
- **Soft delete:** `deleted_at`, set with `PATCH {deleted: true}` and undone with `{deleted: false}`. Deleting cascades in the same batch: a campaign takes its tasks and work logs; a task takes its work logs. Restore brings back only what was deleted in that batch. Every read must filter `deleted_at IS NULL`.
- **"dropped" is not "deleted":** dropped means "decided not to do it" and stays in history.
- A front's `last_touched_at` changes only on real progress, not on every edit.
- **Migrations:** `server/migrations/NNN_name.sql`, applied in order at startup. Never edit an applied migration; add a new one.
  - The user's dev server watches `migrations/` and `../api`. Saving a migration file there restarts it, which applies the migration to the user's real database at once.
  - So write a new migration in the scratchpad first and test it on a copy of `server/data/renaissance.db`. Move it into `migrations/` only after that.
- TypeScript is pinned to 5, because openapi-typescript needs the TS 5 JS API.
- `server/seed/fronts.local.json` holds the user's real fronts and is gitignored.

## Web

- **Svelte 5 runes only.** Stores are `.svelte.ts` classes in `src/lib/`.
  - Use attachments (`{@attach}`), not `use:` actions.
  - Use `class={[...]}` arrays/objects, not `class:` directives.
  - No `{@const}`: use `$derived` instead.
- **API calls:** `call(api.GET(...))` from `lib/api.ts` (openapi-fetch). It throws `ApiFailure`. Show errors with `errorMessage()` and check for 409 with `isConflict()` (`lib/session.svelte.ts`).
- **Every edit window autosaves** (`lib/autosave.svelte.ts`: `Autosave` + `watchChanges`). There is no save button. Esc or closing flushes the save. Never add a window that can lose typed text.
- Deletes offer undo through `undoState.offer(message, undo)`, then `refreshAll()`.
- **Generic controls:**
  - `Choice` / `Sort` (`lib/choice.svelte.ts`, `lib/sort.svelte.ts`) with `ChoiceControl`.
  - `Toggle` with `ToggleControl`.
  - Every page gets sorting, on the left side of its bar.
- **Tooltips:** use the `tip(text)` attachment (`lib/tooltip.svelte.ts`), never the native `title` tooltip.
- **Icons:** phosphor-svelte, imported one at a time: `import X from 'phosphor-svelte/lib/XIcon'`.
- **CSS:** class names show up readable in the browser as `svelte-<Component>-<hash>` (set in `svelte.config.js`).

### UI style

- Minimalist black and white, like awesome-light.garado.dev and Light Phone 3 apps.
- Tokens live in `web/src/app.css`. The base font size is 18px, and text selection is `#ebe2c5`.
- Colour comes only from the front palette (`lib/palette.ts`).
- Keep spacing tight: the user often asks to remove empty space. No dead gaps between headers and content.
- Lowercase UI labels ("+ add task", "view board / list", "sort a-z").

## Checking UI changes

- Type check and build first.
- **For visual checks:** headless Firefox screenshots, against a demo server on another port with a throwaway database, and a second Vite.
  - Run Vite with a separate config/cacheDir, `--bypass-lock`, and the token passed as the `VITE_DEV_TOKEN` environment variable. Never write `web/.env.local`.
  - Kill demo processes by port (`ss -ltnp`). Don't use `pkill -f`, which can kill your own shell.
- **Headless screenshots can't test clicks, drags or hovers.** Always tell the user which interactions went untested.

## Editing pitfalls

- Edit Svelte files with the Edit tool. Shell one-liners break: zsh mangles backticks, and `#` clashes with `{#if}`.
- The system has no Python and no jq. Use node or perl, written as script files in the scratchpad.

## Replies to the user

- Keep them short: what changed, how it works, what was not tested, and the changed files.
- When the user asks for an opinion, give one recommendation, not a survey.
