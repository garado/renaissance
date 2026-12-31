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
| schedule | timeline (views: timeline / front / calendar) |
| work log | "I worked on X on day Y", optional duration, note, and amount toward a counter |
| journal entry | a work log with no campaign: a day and a note (required), no duration |
| habit | something a campaign does N days a week, ticked per day |
| counter | something a campaign counts toward a target: an amount ("books") or time (minutes of its logs) |

Show front names bare ("Intellectual", not "The intellectual front"). Fronts are always active: there is no active/paused distinction in the UI.

### What exists

- **Campaigns:** `kind` is `project` or `ongoing`. Ongoing campaigns are never done. Any campaign that isn't done or dropped is "dormant" (BellSimpleZ icon, `lib/dormant.ts`) when it has no active tasks and no active habits; one "dormant" toggle hides them. A task scheduled far off is deferred, and so not active, until one period before its scheduled date, or a week for days and weeks (`wakeOn` in `server/src/fuzzy.ts`). A campaign whose own `scheduled_on` is deferred the same way is dormant whatever its tasks are. Campaigns carry `active_task_count` and `wakes_on`. With "dormant" off, the campaigns board also hides deferred tasks.
- **Groups:** campaign groups inside a front.
- **Tasks:**
  - `checklist`, shown in the UI as "subtasks"
  - `blocked_by` and `related`: lists of task ids, stored on one side (`related` shows on both). A task waiting on an open blocker is `blocked`: not active, hidden like deferred ones, "after <task>" on the board. The server refuses loops; repeats keep only blockers still open. Campaigns have `blocked_by` (task ids) too: a blocked campaign is dormant.
  - `repeat`: `1d`/`2w`/`1m`/`1y`, with `repeat_from` set to `due` or `done`. Ticking done makes the next copy in the same transaction; un-ticking removes it if it was never edited.
- **Dates:** `due_on` and `scheduled_on` are fuzzy, with any precision: `2027`, `2027-Q2`, `2027-04`, `2027-W04` or `2027-04-15` (`server/src/fuzzy.ts`, `web/src/lib/fuzzy.ts`). Due means by the end of the period; scheduled means sometime in it.
- **Task schedules:** a task's `schedule` is a list of fuzzy dates or day ranges (`2027-03-03..2027-03-07`, only valid here), sorted by start. `scheduled_on` is derived: the next entry not yet over (today while a range runs), so deferral, review and sorting work unchanged. Writing `scheduled_on` sets the schedule to that one date. A task shows on each scheduled day (a week on its first day, a range on every day): `entryDays` in `web/src/lib/fuzzy.ts`. Repeats move every entry by the same number of days. Campaigns keep a single `scheduled_on`.
- **Priority inheritance:** a task with `priority_inherit` follows its campaign's priority; a campaign with `tasks_inherit_priority` hands its priority to tasks that have none of their own (a task's own priority wins). Read `effective_priority` wherever a task's priority matters. A campaign with `tasks_inherit_dates` lets its tasks go without dates: review doesn't ask for them, and they sort by `effective_due` (their own due, else the campaign's). Inherited dates are never shown as separate calendar/Home/schedule entries.
- **Sensitive:** tasks, subtasks (`sensitive` on the checklist item) and work logs can be marked sensitive. Lists blur them with the global `.sensitive` class (`app.css`) until hovered; edit windows show them plainly.
- **Habits:** belong to a campaign, `per_week` 1–7, with a day-by-day `habit_checks` table.
- **Counters:** belong to a campaign.
  - `measure` is `count`, where logs add an `amount` by naming `counter_id`, or `time`, which adds up the minutes of all the campaign's logs.
  - `period` is `total`, `week`, `month`, `year`, or `rolling` with `window_days`.
- **Calendar events:** not stored here. The server proxies a CalDAV calendar, set on the settings page (stored in `settings`; the password is never sent back; `CALDAV_URL`/`CALDAV_USER`/`CALDAV_PASSWORD` in `server/.env` are the fallback), through `/calendar-events` (`src/caldav.ts`, `src/ical.ts`). Edits send the `etag`, and they rewrite only the fields Renaissance owns, keeping alarms, locations and the rest. Repeating events are expanded here and are read-only. Tests use a fake CalDAV server (`test/caldav.test.ts`).
- **Work log tasks:** `task_ids` lists the campaign's tasks worked on in a session (added in the log window, also after a campaign timer). `task_id` is the first (the one a timer ran on), kept for the LP3 client. A day's log ticks the "scheduled" of every task in it. Deleting a task deletes only logs naming just that task.
- **Timer:** starts a work log. `/timer/resume` restarts the last stopped log.
- **Review** (`#/review`, key 5): view "needs action" lists open tasks and live campaigns with no priority, or with neither a scheduled nor a due date (ongoing campaigns only need a priority; their tasks still need both), with inline priority and date controls; a row leaves once it has both.
- **Settings page** (`#/settings`):
  - token and sign out
  - clients: create, rotate, revoke, scope (full / data)
  - backups
  - calendar (CalDAV url, user, password, status)
  - theme and timezone
- **Backups:** `VACUUM INTO` a local temp file, then an async copy to `backup_dir` (often a network share), so requests don't stall. A nightly check runs only when `buildApp({ backups: true })` (`main.ts`). Each copy passes `PRAGMA integrity_check` and a hash compare. With `backup_recipient` (an age public key; "make a key" on settings returns the secret once) copies are `.db.age`; open one with `npm run backup:open -- <file> <key file> <out.db>`. The db and backups are mode 600.
- **Home:** the date as title; a row of today + this week (overdue/due/scheduled and calendar events, tickable, grouped by day), habits + recent work logs, and a month heatmap (accent colour from settings, per device); then "Looking ahead" anchored low, with rolling columns (next 30 days … next 5 years) that skip anything already shown above.
- **The `claude` client** exists for bulk data entry through the API. It has `data` scope: clients are `full` (everything) or `data` (no settings, backups or clients; 403). `npm run client:add -- <name> [full|data]` defaults to full; clients made from settings default to data. Get a token with `npm run client:token -- claude` (this replaces its old token), use it, then delete it.

## Layout

```
flake.nix          nix develop → Node 24 (NixOS; there is no system Node)
api/openapi.yaml   THE source of truth for the API
server/            TypeScript, Fastify, node:sqlite
web/               Svelte 5 + Vite
lp3/               Light Phone III client (Kotlin, Light SDK; from garado/light-sdk-template)
nix/               package.nix (server + built web), module.nix (services.renaissance)
docs/              data-model.md, events.md
```

`lp3/light-sdk` is a git submodule. Edits to the SDK go in `lp3/light-sdk-patch/*.patch` (applied at build time), never in the submodule.

**LP3 UI is not the web UI.** Follow LightOS, not the web conventions below:
- Sentence case labels ("Scan pairing code"), not lowercase.
- Sizes in grid units (`1f.gridUnitsAsDp()`), not hardcoded dp. Side margins are 1 grid unit.
- Row chevrons use `ui/Chevron.kt` (the SDK `ARROW_RIGHT` at one shared size). Label-over-value info uses `Detail` over `Copy`, like `LightTextField`.
- One file per tab/screen (`tabs/`), no god files.
- Icons the SDK lacks are phosphor paths (MIT, from `web/node_modules/phosphor-svelte`) as `res/drawable/ic_*.xml`, drawn with `ui/InlineIcon`.
- `dates/Fuzzy.kt` ports `web/src/lib/fuzzy.ts` + `dates.ts` (due text, short dates). Change both together.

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

```sh
# lp3/ (android shells live in the root flake)
nix develop ..#lp3 -c ./gradlew :tool:assembleDebug :tool:test
nix develop ..#lp3 -c ./gradlew :tool:installDebug   # to a connected LP3
nix develop ..#lp3-emulator                          # emulator + light-avd-* helpers
```

After a spec change, run both `typecheck` and `check`: each package generates its own `api-types.ts`.

## Server

- **Production:** runs on the home server (gethsemane, NixOS) from the flake's `nixosModules.default`, behind tsdproxy. With `RENAISSANCE_WEB` set, the server serves `web/dist` at `/` (`src/web.ts`), and `/api/...` is stripped to the root as Vite does in dev. After changing server or web npm deps, update `npmDepsHash` in `nix/package.nix` (`prefetch-npm-deps <package-lock.json>`).
- **The spec comes first.** fastify-openapi-glue builds the routes and Ajv validation from `api/openapi.yaml`. Handlers in `src/app.ts` are keyed by `operationId`. To add an endpoint: spec → handler → service → tests.
- Nullable fields use `type: [string, 'null']` (with a `format`), not `oneOf` with null, which breaks Ajv coercion.
- **Derived rules live only on the server** (`src/rules.ts`, unit-tested in `test/rules.test.ts`). Tasks carry `effective_priority`, `effective_due`, `deferred_until` and `needs_action`; campaigns carry `dormant`, `needs_action`, `active_task_count` and `wakes_on`. Clients read these fields and never recompute them, so the Light Phone client gets the same answers.
- **Business logic is in `src/service/`**, one file per area, chained by inheritance so `this.` reaches everything before it: `core → fronts → groups → habits → counters → campaigns → tasks → logs → views → settings` (the last is `Service`, re-exported from `src/service.ts`). Put a method in the earliest area that has everything it calls; shared helpers go in `core.ts`, module-level types/constants/functions in `shared.ts`.
  - Follow the pattern for any write: `transaction()` → `assertVersion` → `diff` → `writeChanges` → `appendEvent` → `touchFront`.
  - SQLite gives booleans as 0/1. Convert rows once with the mappers in `shared.ts` (`toTask`, `toWorkLog`, `campaignRow`, `flag`), both before returning and before diffing. `toColumn` turns booleans back into 0/1 on write.
- **Events table:** append-only (triggers block UPDATE and DELETE). Each event has `seq`, `batch_id` and `source`, the client named by its bearer token. Clients poll `/events?after=seq` for live updates.
- **IDs are ULIDs made by the client.** Repeating a create with the same id returns 200, not 201, so a retried create is harmless.
- **Optimistic concurrency:** every entity has a `version`. A stale version gets 409 with `details.current`.
- **Soft delete:** `deleted_at`, set with `PATCH {deleted: true}` and undone with `{deleted: false}`. Deleting cascades in the same batch: a campaign takes its tasks and work logs; a task takes its work logs. Restore brings back only what was deleted in that batch. Every read must filter `deleted_at IS NULL`.
- **"dropped" is not "deleted":** dropped means "decided not to do it" and stays in history.
- A front's `last_touched_at` changes only on real progress, not on every edit.
- **Migrations:** `server/migrations/NNN_name.sql`, applied in order at startup. Never edit an applied migration; add a new one.
  - The user's dev server watches `migrations/` and `../api`. Saving a migration file there restarts it, which applies the migration to the user's real database at once.
  - So write a new migration in the scratchpad first and test it on a copy of `server/data/renaissance.db`. Move it into `migrations/` only after that.
  - Write the server code first, then copy the migration in, then copy the spec in. A spec operation with no handler crashes the dev server, and code that uses a missing column fails until its migration runs.
  - **CHECK constraints can't be altered.** A new entity type means rebuilding `events` (copy `014_habits.sql`). A table that other tables reference (e.g. `counters`) is rebuilt with `PRAGMA defer_foreign_keys = ON` and a temp copy (see `016_counter_time.sql`). Test this with rows that point at it.
- TypeScript is pinned to 5, because openapi-typescript needs the TS 5 JS API.
- `server/seed/fronts.local.json` holds the user's real fronts and is gitignored.

## Web

- **Svelte 5 runes only.** Stores are `.svelte.ts` classes in `src/lib/`.
  - Use attachments (`{@attach}`), not `use:` actions.
  - Use `class={[...]}` arrays/objects, not `class:` directives.
  - No `{@const}`: use `$derived` instead.
- **Data:** fronts, campaigns and tasks live in one store, `lib/store.svelte.ts`. It loads once at sign-in, then polls `/events` and refetches just the changed entities (a full reload past 40 changes). Views derive from it; `boardState` and `frontsState` are thin views over it. After a write, `store.putTask`/`putCampaign`/`putFront` the response and call `store.sync()`. Don't fetch `/tasks`, `/campaigns` or `/fronts` in a page.
- **API calls:** `call(api.GET(...))` from `lib/api.ts` (openapi-fetch). It throws `ApiFailure`. Show errors with `errorMessage()` and check for 409 with `isConflict()` (`lib/session.svelte.ts`).
- **Every edit window autosaves** (`lib/autosave.svelte.ts`: `Autosave` + `watchChanges`). There is no save button. Esc or closing flushes the save. Never add a window that can lose typed text.
- Deletes offer undo through `undoState.offer(message, undo)`, then `refreshAll()`.
- **Generic controls:**
  - `Choice` / `Sort` (`lib/choice.svelte.ts`, `lib/sort.svelte.ts`) with `ChoiceControl`.
  - `Toggle` with `ToggleControl`.
  - Every page gets sorting, on the left side of its bar.
- **Dropdowns:** use `Select.svelte` (themed, keyboard-driven, popup fixed to the window so scrolling sheets don't clip it; `compact` for table cells), never a native `<select>`.
- **Tooltips:** use the `tip(text)` attachment (`lib/tooltip.svelte.ts`), never the native `title` tooltip.
- **Icons:** phosphor-svelte, imported one at a time: `import X from 'phosphor-svelte/lib/XIcon'`.
- **CSS:** class names show up readable in the browser as `svelte-<Component>-<hash>` (set in `svelte.config.js`).
- **Edit windows:** go through the `modals` host (`lib/modals.svelte.ts`, rendered by `App.svelte`). Only one is open at a time, and Esc goes back through history. Use `modals.show({ kind, … }, from)`.
- **`Modal.svelte` styles `form :global(.row)`.** Never call your own element `.row` inside a window (this broke the logs list).
- **Global sheet styles** live in `Sheet.svelte`, including the tree guide lines. `CampaignSheet.svelte` has a style block of its own.

### UI style

- Minimalist black and white, like awesome-light.garado.dev and Light Phone 3 apps.
- Tokens live in `web/src/app.css`. The base font size is 18px, and text selection is `#ebe2c5`.
- Colour comes only from the front palette (`lib/palette.ts`).
- Keep spacing tight: the user often asks to remove empty space. No dead gaps between headers and content.
- Lowercase UI labels ("view board / sheets", "sort a-z").
- **Conventions the user asked for:**
  - Placeholders are a plain `-`, never an em dash.
  - Sort direction is shown as `(asc)`/`(desc)` text.
  - Counts are written `name (n)`.
  - The `/` separator is used between choices.
- **Section headers** (fronts lanes, board columns) are a `label (n)` row with a `+` on the right. No "+ add …" rows at the bottom.
- **Expand/collapse chevrons go to the right of their label.** Children get only a vertical guide line, inset at the ends. In sheets a parent's line runs past all its rows, nested ones included.
- **Header:** `fronts campaigns schedule logs review / log work` on the left; search and settings icons, then the timer, on the right. Off Home, only the title and timer show until the header is hovered.
- **Edit windows have two columns.** The right one is `view a (n) / b (n) / …` with a `+`. It scrolls on its own, sized by the left column.

## Checking UI changes

- Type check and build first.
- **For visual checks:** headless Firefox screenshots, against a demo server on another port with a throwaway database, and a second Vite.
  - Run Vite with a separate config/cacheDir, `--bypass-lock`, and the token passed as the `VITE_DEV_TOKEN` environment variable. Never write `web/.env.local`.
  - Kill demo processes by port (`ss -ltnp`). Don't use `pkill -f`, which can kill your own shell.
- **Headless screenshots can't test clicks, drags or hovers.** Always tell the user which interactions went untested.

## Editing pitfalls

- Edit Svelte files with the Edit tool. Shell one-liners break: zsh mangles backticks, and `#` clashes with `{#if}`.
- The system has no Python and no jq. Use node or perl, written as script files in the scratchpad.
- **Perl substitutions break on Svelte code:**
  - Unbalanced braces in a `s{}{}` replacement break it, and so does a `~` delimiter when the text has non-ASCII characters.
  - Perl silently interpolates `${x}` (it ate `${c.name}` twice).
  - Prefer the Edit tool. When a script is unavoidable, check the result with `grep -F`.
- **Node scripts:** never `str.replace(a, b)` with a string `b`. `$'`, `$&` and `` $` `` in `b` are special, so a regex pattern ending in `$'` pasted the rest of `openapi.yaml` into itself, twice. Use `str.split(a).join(b)` or `str.replace(a, () => b)`.

## Replies to the user

- Keep them short: what changed, how it works, what was not tested, and the changed files.
- When the user asks for an opinion, give one recommendation, not a survey.
- Terse and plain, no pitch tone. Code comments only where needed: short and lowercase.
- Untried ideas the user may want next: quick capture (`n` → inbox), undated active work on Home, ticking from Home, a weekly review page, and the Light Phone client.
