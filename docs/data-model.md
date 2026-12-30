# Data model

Hierarchy: **Front > Campaign > Task**. The SQL is in `server/migrations/`.

| Table | What it holds |
|---|---|
| `fronts` | Permanent life categories from the Renaissance Plan. Status `active` or `paused`. A `color` (`#rrggbb`) for its labels; new fronts take the next colour from a default palette. |
| `campaigns` | Projects. One primary front (`front_id`). Status `active / next / someday / done / dropped`. Optional `due_on`. |
| `campaign_fronts` | Secondary fronts ("tags") of a campaign. Never includes the primary front. |
| `tasks` | Status `todo / started / done / dropped`. `campaign_id` NULL means the task is in the **inbox**. Optional `scheduled_on` and `due_on`. A `checklist`: a list of `{ text, done }` items, replaced as a whole on PATCH. |
| `events` | Append-only log of every change (see [events.md](events.md)). |
| `clients` | One bearer token per client (web, phone, ...). Only a SHA-256 hash of the token is stored. `scope` is `full` or `data`; a data client gets 403 on settings, backups and clients. |

## Conventions

- **IDs** are ULIDs. A client can create the id itself; sending the same create twice returns the first entity (200) and doesn't make a duplicate. This makes retries from the phone safe.
- **Timestamps** are UTC ISO 8601. **Dates** (`scheduled_on`, `due_on`) are local `YYYY-MM-DD` in the server's timezone (`RENAISSANCE_TZ`). The server decides what "today" is.
- **Nothing is hard-deleted.** To remove something, set its status to `dropped`.
- **`position`** is a number. To put a card between two others, send a value between theirs (for example 1.5). New items, and items moved to another column, go to the end.
- **`version`** goes up by 1 on every change. Every PATCH must send the version it last saw. If the row changed since then, the server answers 409 and puts the current row in `error.details.current`.
- The server sets `started_at` and `completed_at` from status changes. Clients never send them.

## "Last touched" for a front

`fronts.last_touched_at` changes only on **progress** in that front:

- a campaign is created, or its status changes
- a task is created in one of its campaigns
- a task becomes `started` or `done`
- a checklist item is ticked

Renames and other edits don't count. Updating `last_touched_at` is not an edit of the front, so it doesn't change the front's `version`.
