# Events

Every write goes through `server/src/service.ts`. In **one transaction**, it changes the row and appends **exactly one** event; if the change is progress, it also updates the front's `last_touched_at`. If any step fails, nothing is saved. The database rejects UPDATE and DELETE on `events`.

| Column | Meaning |
|---|---|
| `seq` | Auto-increment. Strict order. Poll `GET /events?after=<seq>` to follow changes. |
| `id` | ULID. |
| `at` | UTC time of the change. |
| `source` | Name of the client whose token made the change (`web`, `phone`, `seed`, ...). Set by the server, never by the request. |
| `batch_id` | Optional. Send the same ULID in an `X-Batch-Id` header on several requests to group them as one user action (for display or a later undo). |
| `entity_type`, `entity_id` | `front`, `campaign` or `task`, and its id. |
| `action` | See below. |
| `front_id`, `campaign_id` | Where the entity was after the change. Copied here so timeline and stats queries stay correct after things move. |
| `data` | JSON. For `created`: the full entity. Otherwise `{ "field": [old, new] }` for each changed field, including the timestamps the server derived. |

## Actions

Each event gets one action, checked in this order:

1. `created`
2. `status_changed`: `status` was among the changes
3. `moved`: a task changed campaign, or a campaign changed primary front
4. `reordered`: only `position` changed
5. `updated`: anything else

A PATCH that changes nothing writes no event and doesn't change the version.

## Not in this table

Activity from outside this system (for example from the data aggregator) will get its own table. `events` stays an exact record of changes made here. The schedule reads from both.
