# Epic 7 plan: Saving

This is the detailed plan for Epic 7 of `docs/EPICS.md`. It lives only on the epic
branch `epic/7-saving` and is deleted by the fold task. Epic 7 serves SPEC.md section 2
item 7, section 3.9 ("Work is saved as the student goes" and "Only one tab edits a
project at a time"), sections 3.2 and 3.6, section 4.1 and section 12, and the
"Saving" and "Database access" rows of section 1. It builds the project store, the save
routes and the editing lease in `apps/server/src/projects/`, and the browser's save
queue in `apps/web/src/saving/`.

Base commit: `5c3aa8a` (`main`). Milestone: "Epic 7: Saving". It closes no issues. The
architect designed it first (the `epic-run` skill, step 2); the rulings below are its
recommendations as the user decided them. The gaps and contradictions it found in the
specification appear below as architect rulings, each with the gap it settles.

## Rulings

User decisions. Each is the architect's recommended option.

| # | Decision | SPEC.md |
| --- | --- | --- |
| D1 | **One command per request, numbered.** The full contract is in "The save contract" below, and T4 and T5 both build to it | 3.9, 4.1, 12 |
| D2 | **Three tables**, `projects`, `project_commands` and `project_snapshots`, exactly as in "The schema" below, with these sub-choices: the editing lease lives on the `projects` row; documents are `jsonb`; the order key is a per-project `seq`; deleting an account or a course cascades | 3.6, section 1 "Database access" |
| D3 | **A lease with a heartbeat.** The lease lasts 60 seconds. The editing tab sends a heartbeat every 20 seconds while visible and at once when it becomes visible again. A tab sends a release on `pagehide` with `fetch` `keepalive`. A takeover makes a new editing-session id | 3.9 |
| D4 | **Drop unsent commands when editing is lost**, and say so in both tabs. The old tab says how many changes were not saved; the takeover button's confirmation says the other tab's unsaved changes will be lost | 3.9 |
| D5 | **The undo stack is rebuilt from the log** on each undo or redo: the server reads the editing session's rows in `seq` order and walks them | 3.6, 3.9 |
| D6 | **After `idInUse`, the queue rewrites exact id strings.** It replaces every string value equal to a clashing id, in that command's `args` and in every later queued command, and reports the map `{ old: new }` to its owner. The queue takes `makeId` as a parameter. Epic 6's `apps/web/src/store/ids.ts` `newId` is the maker, and Epic 8 wires it in | 3.2, 4.1 |
| D7 | **The server makes the project on first open and runs `createProject`** itself as `seq` 1, with server-made ids, name `""` and origin `student`. A password account gets one project of its own with no course (`courseId: null`) | 2 item 7, 2 item 8, 3.8 |
| D8 | **The queue lives in memory only.** Closing the page with commands waiting asks first (`beforeunload`); nothing is written to browser storage | 3.9 |

Orchestrator ruling:

| # | Decision | SPEC.md |
| --- | --- | --- |
| O1 | **`apps/web/src/saving/` uses no Node-only API and no React.** Its tests pass under plain Node today and under Vitest browser mode (Chromium) once Epic 6 makes `apps/web`'s tests run there. No file in the folder imports `node:*`, uses `process` or `Buffer`, or imports the web store | 12 |

Architect rulings, which the plan keeps:

| # | Ruling | SPEC.md |
| --- | --- | --- |
| A1 | The server checks a command only through `applyInSession`, which runs the command's Zod schema and every invariant. It never hand-checks arguments. Refusal codes are the model's: `invalid`, `idInUse` with `ids`, `refused` | 3.1, 4.1 |
| A2 | The server sets `origin` from who sent the command, never from the body. Every command from the browser in Release 0 is `student`, an instructor's own edits included | 4.1 |
| A3 | A log row holds the command, its origin, its patch and its inverse. Undo and redo are rows of their own, carrying the patch they applied | 3.6 |
| A4 | A snapshot is stored at `seq` 0 when the project is made and after every 200th command. The two numbers are constants | 3.6 |
| A5 | An instructor gets one project per course, as a student does. Seeing a student's work has no Release 0 screen and no route | section 1 "Student records" |
| A6 | The routes are JSON under `/api/`, so they never meet the static files at `/` or the fixed `/lti/*` routes. The guard already gives 401 to a signed-out request and 403 to a cross-origin POST; the new routes add nothing to `OPEN_ROUTES` or `ORIGIN_EXEMPT_ROUTES` | 12 |
| A7 | The order holds on the server: the browser applies a command at once and queues it, and the server stores it before it applies the next. SPEC.md 3.9's "saved before the next one is applied" is read this way, and the fold says so (gap 1) | 3.9 |
| A8 | `seq` makes a resend safe. A resent request whose reply was lost is answered as saved, so the browser never makes new ids and saves a duplicate element (gap 2) | 3.2, 3.9 |
| A9 | A read-only tab shows the project as it was opened and does not follow the editor's changes. A takeover loads the saved project. Epic 8's read-only notice says the view may be out of date (gap 6) | 3.9, 2 |
| A10 | A command body is at most 256 KB (a route limit), and the stored document at most 5 MB serialized. Over either, the save is refused with 413 and a plain sentence. Both are constants (gap 9) | 3.6 |
| A11 | The project store is a module of plain functions that take a `Kysely<Database>` (a transaction is one too), as `accounts/store.ts` and `lti/store.ts` are. A TypeScript interface waits for the desktop app of SPEC.md section 14.1 item 2 (gap 10) | 12, 14.1 |
| A12 | A password account's own project and every course project share the unique key of D2. Nothing else limits how many projects exist | 2 item 7 |
| A13 | No new dependency, and no edit to the lockfile, CI, the Docker files, `packages/model` or `apps/web/package.json` | EPICS.md section 1 |

## The save contract (D1, D3, D4, D6)

T4 builds the server side and T5 the browser side to this section alone. The server's
Zod schemas are the truth; `apps/web/src/saving/api.ts` repeats the types by hand,
because neither app imports the other. T6's tests use the literal bodies below on both
sides. All bodies are JSON.

Open: makes the project when none exists and claims editing when nobody holds it.

```
POST /api/projects/open
{ "courseId": "<courses.id>" }            // null for a password account's own project

200 { "projectId": "<uuid>", "editSessionId": "<random, server-made>", "editing": true,
      "version": 41, "savedAt": "2026-11-30T17:02:11.000Z", "document": { ... } }
404 { "code": "notFound", "message": "This course has no project for you." }
```

`document` is the storage form of SPEC.md section 3.6. `editing: false` means another
live tab holds the project, and this tab is read-only; its `editSessionId` is still
returned, and it becomes the editing session only through a takeover. `version` is the
`seq` of the last stored command, 0 for a project that has none. A course the account
does not belong to and a course that does not exist answer the same 404.

Save one command:

```
POST /api/projects/:projectId/commands
{ "editSessionId": "...", "seq": 42, "command": { "type": "addProcess", "args": { ... } } }
```

`seq` is the number this command will have: `version + 1` for the first queued
command, counting up with no gap.

| Reply | When | The browser |
| --- | --- | --- |
| `200 { "seq": 42, "savedAt": "..." }` | Stored. It is also the reply to a resend of an already-stored `seq` from the same editing session with an equal command | Drops it from the queue and sends the next |
| `409 { "code": "notEditing", "message": "Another tab took over editing this project." }` | This editing session does not hold the lease and another holds it | Turns read-only and drops the queue (D4) |
| `409 { "code": "outOfOrder", "expected": 40, "message": "..." }` | `seq` is neither `version + 1` nor a duplicate as above | Stops; the app reloads the saved project |
| `422 { "code": "idInUse", "ids": ["..."], "message": "..." }` | A new item's id is already in the saved document | Rewrites those ids (D6) and sends the same `seq` again |
| `422 { "code": "invalid" or "refused", "message": "..." }` | The browser and the server disagree about the document | Stops; the app reloads the saved project |
| `404 { "code": "notFound", "message": "..." }` | Not this account's project, and an unknown project | Stops |
| `413` | The body is over 256 KB, or the document would pass 5 MB | Stops and says so |
| `401` | The session ended (24 hours) | Holds the queue and says to sign in again |
| Network error or `5xx` | | Holds, and sends the same body again with a delay of 1 second doubling to 30 seconds, and at once when the browser reports it is online |

Offline replay is the same request sent again in order. The queue never sends a later
command before an earlier one is answered, so `seq` stays dense. A command a lease lapse
refuses with `notEditing` is not retried. The server renews the lease on each stored
command.

Editing:

```
POST /api/projects/:projectId/editing
{ "editSessionId": "...", "action": "heartbeat" | "takeOver" | "release" }

heartbeat -> 200 { "editing": true or false, "version": 57 }     // renews the lease when this session holds it or nobody does
takeOver  -> 200 { "editing": true, "editSessionId": "<new>", "version": 57,
                   "savedAt": "...", "document": { ... } }
release   -> 204                                                 // sent with fetch keepalive on pagehide
```

A takeover makes a new editing-session id, so undo and redo can never reach an edit made
before the takeover, even in a tab that takes back a project it gave up (SPEC.md
section 3.9). The tab that lost editing learns it from a heartbeat reply with
`editing: false` or from a save refused `notEditing`, and says "N changes made in this
tab were not saved because another tab took over" (D4).

## The schema (D2)

Migration `0003_projects`, in `apps/server/src/migrations/`. Migrations are added, never
edited (EPICS.md section 1, rule 5).

```
projects
  id                 uuid pk default gen_random_uuid()
  owner_account_id   uuid not null references accounts(id) on delete cascade
  course_id          uuid null references courses(id) on delete cascade
  document           jsonb not null
  version            bigint not null default 0
  editor_session_id  text null
  editor_expires_at  timestamptz null
  created_at         timestamptz not null default now()
  saved_at           timestamptz not null default now()
  unique nulls not distinct (owner_account_id, course_id)

project_commands
  project_id         uuid not null references projects(id) on delete cascade
  seq                bigint not null check (seq >= 1)
  edit_session_id    text not null
  command            jsonb not null
  origin             text not null check (origin in ('student','starter','ai'))
  patch              jsonb not null
  inverse            jsonb not null
  created_at         timestamptz not null default now()
  primary key (project_id, seq)

project_snapshots
  project_id         uuid not null references projects(id) on delete cascade
  seq                bigint not null check (seq >= 0)
  document           jsonb not null
  created_at         timestamptz not null default now()
  primary key (project_id, seq)
```

`version` is the `seq` of the last log row. `saved_at` is the top bar's "last saved".
A save does one `select … for update` on the `projects` row, which covers the lease
check and the `seq` check, so a takeover and a save never interleave. The save's steps,
in one transaction: lock the row; refuse `notEditing` when the session does not hold the
lease; answer a duplicate `seq` as saved or refuse an out-of-order one; for an undo or
redo, rebuild the session's stack from its log rows (D5); run `applyInSession`; refuse a
document over 5 MB; insert the log row; insert a snapshot when `seq` is a multiple of
200; write the document, `version`, `saved_at` and the renewed lease.

## Tasks

Paths below are under the repository root. Every task's base is the head of
`epic/7-saving` that the orchestrator names in its prompt.

| Task | Owner agent | Model and effort | Machine | Files it may touch (only these) | Starts after | Done when | MEM |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 Schema | builder | Sonnet, high | pve1-dev | `apps/server/src/migrations/0003_projects.ts`, `apps/server/src/db/schema.ts` (three interfaces and three lines in `Database`), `apps/server/src/db/projects-migration.test.ts` | None (D2 and D7 are decided) | The three tables of "The schema" exist with their keys, checks, cascades and the unique key; the test proves each constraint refuses what it should, as `db/lti-migration.test.ts` does for Epic 4 | yes |
| T2 Store and save | builder | Opus, medium | pve1-dev | `apps/server/src/projects/store.ts`, `apps/server/src/projects/store.test.ts` | T3 | `openProject` finds or makes the project and runs `createProject` on first open (D7); `loadProject`; `saveCommand` does the transaction of "The schema" (D1, D5). Tests: a refused command writes nothing; an out-of-order `seq` is refused; a duplicate is answered and not applied twice; a snapshot appears at `seq` 0 and every 200; a snapshot plus `replay` of the later patches equals the stored document | yes |
| T3 Editing lease | builder | Opus, medium | pve1-dev | `apps/server/src/projects/editing.ts`, `apps/server/src/projects/editing.test.ts` | T1 | `holdsLease` (T2's save uses it), `claimIfFree`, `heartbeat`, `takeOver` and `release` on the lease columns, with the timings of D3; a takeover makes a new editing-session id. Tests with a moved clock: a second session is read-only while the lease is live; a takeover moves it; an expired lease is claimed on open; a release frees it | yes |
| T4 Routes | builder | Sonnet, high | pve1-dev | `apps/server/src/projects/routes.ts`, `apps/server/src/projects/routes.test.ts`, `apps/server/src/server.ts` (one registration line) | T2, T3 | The three routes of "The save contract" with its exact status codes and bodies; a 256 KB body limit on the command route; an unknown project, another account's project and a course without membership answer the same 404; route tests through `app.inject` against PostgreSQL | yes |
| T5 Save queue | builder | Opus, medium | pve1-dev | `apps/web/src/saving/api.ts`, `queue.ts`, `editing.ts`, `rewrite-ids.ts`, and a `*.test.ts` beside each | None (the contract is in this plan) | Ruling O1's framework-free module, tested with an injected `fetch`, clock, `makeId`, online and offline signal and page-close hooks: one request at a time in order; held while offline and sent again with backoff; on `idInUse` it rewrites ids (D6) in that command and the later queued ones and reports the map; on `notEditing` it turns read-only and reports how many commands it dropped (D4); heartbeat, `visibilitychange` check, takeover and release (D3); a `beforeunload` warning while anything waits (D8); a status `{ state, pending, savedAt }` with `subscribe`. No React, no web-store import | no |
| T6 Exit tests | tester | Opus, medium | pve1-dev | `apps/server/src/projects/exit.test.ts`, `apps/server/src/security/projects.test.ts`, `apps/web/src/saving/exit.test.ts` | T4, T5 | Designed from SPEC.md 3.2, 3.6, 3.9 and the epic's exit: two saves of `n` and `n+1` sent together are stored in order, and `n+2` before `n+1` is refused; a queue held offline arrives in order; a reused id is refused and the resend with new ids is saved; a resent request after a lost reply is saved once; a second tab is read-only until it takes over, after which the first is refused and read-only; undo after a takeover finds nothing; another account, a course without membership and a cross-origin POST are refused; an oversized body is refused | yes for the two server files; no for the web file |
| T7 Security review | security-reviewer (read-only) | Opus, medium | local | None | T6 | Findings on ownership, membership, lease theft, body and document size, and the contents of the log. Fixes go to the task that owns the file | no |
| T8 Fold | builder | Sonnet, high | local | `docs/SPEC.md` (sections 3.6 and 3.9, and the "Saving" row of section 1), `docs/STATUS.md`, `docs/EPIC-7.md` (deleted) | T7 and its fixes | The save contract, the schema, the lease and the snapshot cadence are in SPEC.md in present tense, with A7, A8 and A9 settled in section 3.9; the Epic 7 entry and its open items are in STATUS.md from the task pull requests' bodies; this plan is deleted | no |

No two tasks share a file. Order: T1, T3, T2 and T4 on the server, with T5 beside all of
them; then T6, T7 and T8.

## Machines and memory

The machine column above is where each task's heavy commands run. Local is the
orchestrator's machine and takes light work only; T7 and T8 read and write documents.
pve1-dev (48 GB, 24 cores) runs T1 to T6, with its PostgreSQL container. Desktop-2
(23 GB, 8 cores) is a spare.

- Heavy test commands run under
  `sh -c 'echo 1000 > /proc/self/oom_score_adj; exec <cmd>'`, so the kernel stops them
  before the orchestrator.
- Any command that starts Chromium (Vitest browser mode, Playwright) runs under
  `flock /tmp/diagramble-browser.lock`, so one runs per machine at a time. Epic 7's
  tests start no browser today; the rule holds once Epic 6 runs `apps/web`'s tests in
  Chromium.
- Each machine has one shared `postgres:18` container, never one per agent or worktree.
  Start it once if it is not running:
  `docker run -d --name diagramble-test-pg --memory=1g -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=diagramble_test postgres:18 -c max_connections=60 -c shared_buffers=64MB`.
  `DATABASE_URL` is as WORKFLOW.md "Local development" gives it. Every server test file
  makes its own database and a pool of 4, so the epic adds at most five server test
  files (T1 to T4 one each, T6 two).
- An agent iterates on its own files with `npx vitest run <path> --maxWorkers=2` and
  runs the whole `npm test` once, alone, before its pull request.
- T5's tests run in plain Node, with no database and no browser.

## Reviews

- The security reviewer (T7) runs over the epic head once T6 has landed. It checks
  ownership and membership on every route, whether one account can take another's lease
  or read its document, the body and document size limits, whether the log keeps only
  what SPEC.md section 3.6 names, and the cross-origin check on the new routes.
- The code reviewer runs over the epic head once T6 has landed, for correctness and then
  for simplicity, with a look at how the browser's hand-written types and the server's
  schemas agree.
- The accessibility reviewer does not run: Epic 7 adds no screen. The read-only notice,
  the takeover button and the "not saved yet" text are Epic 8's, and it reviews them.

## Fold

T8 folds the lasting rulings into `docs/SPEC.md` in a sentence or two each: the save
contract and the lease in section 3.9; the three tables, the snapshot cadence and the
size limits in section 3.6; the "Saving" row of section 1; and A7, A8 and A9 as settled
questions. It adds the Epic 7 entry and its open items to `docs/STATUS.md` from the
task pull requests' bodies, and deletes this plan. The open items it records include
that a session that ends after 24 hours drops the waiting commands of a tab inside
Canvas (the student relaunches, and the old tab is refused `notEditing`).

## Left out on purpose

- Checkpoints, history, the project list, copy, rename and delete: Release 1.
- A "state at time" route: Release 1. T2's test that a snapshot plus `replay` reaches
  the stored document is all it needs.
- Retention cuts of old snapshots: Release 1's data retention.
- An instructor's access to a student's project: no screen in Release 0 (A5).
- A batch save route, server push (server-sent events or WebSocket) and
  `BroadcastChannel` notices between tabs: each can be added beside this contract
  without changing it.
- Persisting the queue across a reload (D8).
- Following the editor's changes in a read-only tab (A9).
- The top bar's "last saved", the read-only notice, the takeover button and the "not
  saved yet" text: Epic 8, which also connects the queue to the web store and passes
  Epic 6's `newId` as `makeId`.
- A TypeScript project-store interface (A11).
