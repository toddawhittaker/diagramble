# Status

This file says, in a sentence or two per epic, what each epic delivered,
and then lists the open items: gaps that are still true today. The release
roadmap and its exit criteria are in `docs/VISION.md` section 11, Release 0's
scope is in `docs/SPEC.md` section 2, and the reasons for decisions are in
`docs/SPEC.md` sections 1 and 14.

An epic's fold task adds one entry of one or two sentences below, adds any
new open items, and removes the open items the epic fixed. Wanted work
that is not a gap in something built goes in a GitHub issue instead.

## Epics

- **Before the epic workflow, the specification and the prototype.** The
  research and product vision, the core specification, notes from the
  textbook, the Drafting Paper style with its chips, marks and logo, and a
  clickable prototype of the first-release and second-release screens with
  sample data and the rules running in the browser. The prototype is frozen as
  a reference for screen layout and is deleted once `apps/web` has the Release 2
  screens.
- **Epic 1: Foundation.** An npm workspaces root over the five parts of SPEC.md
  section 12, each with a placeholder and one test; the Release 0 libraries, pinned
  exactly; a boundary check that keeps the model, rules and cases free of React, the
  browser and the server; and two required CI checks over all of them, App checks
  and App tests, the second failing below 75% test coverage.
- **Epic 2: Model.** `packages/model` holds the element kinds, views and saved document
  of SPEC.md section 3 with a published JSON Schema, the pure `apply` that enforces every
  invariant and returns a change and its inverse as JSON Patch, undo, redo and replay, and
  the Release 0 commands and queries of section 4 in one registry that doubles as AI tool
  definitions.
- **Epic 3: Server and sign-in.** `apps/server` is a Fastify server on PostgreSQL through
  Kysely that serves the web app's build behind a password sign-in, with accounts kept
  apart from their sign-in methods, hashed 24-hour sessions, an exact `Origin` check on
  every request that can change anything, limits on failed sign-ins, and a server command
  for accounts; the Docker image and Compose file run it behind the deployment's own
  reverse proxy (SPEC.md section 1, "Sign-in", "Host names" and "Deployment").
- **Epic 4: Canvas launch.** `apps/server` signs a person in from one LTI 1.3 platform set
  by seven `LTI_*` settings, with a checked, single-use login state, the same session
  cookie as a password sign-in, and the course and the person's role recorded
  each launch; `packages/mock-lti` is a mock platform with deliberate defects and a roster
  service for tests, development and the trial (SPEC.md section 1, "Canvas launch").
- **Epic 5: Rules and test cases.** `packages/rules` runs the rules of SPEC.md section 5
  over the model and returns findings, each with its message, reason and fix, in a fixed
  order, behind the `getFindings` and `preview` queries of section 4.2; `packages/cases`
  holds cases A, B and C of section 6 with their variants, and every one gives exactly its
  expected findings, whatever order the stored maps list their keys in.
- **Epic 6: Canvas and outline.** `apps/web` is a Vite, React and React Router app over a
  store on the model's session, with a frame, light and dark themes in the Drafting Paper
  style, a React Flow canvas with a tool strip and a Tidy button, and a keyboard outline
  that builds a diagram without a pointer; two Playwright tests prove it, and every test in
  `apps/web` runs in Chromium (SPEC.md sections 3.5 and 12).
- **Epic 7: Saving.** `apps/server` stores each student's project in PostgreSQL with its command
  log and snapshots, saves one numbered command per request in order, and keeps one editing tab
  per project with a 60-second lease; `apps/web/src/saving/` is the browser's save queue, which
  holds commands offline, rewrites refused ids and drops its queue when another tab takes over
  (SPEC.md sections 1, "Saving", 3.6 and 3.9).
- **Canvas shortcuts.** The canvas tool strip shows a drawing beside each tool, a symbol shows
  connection dots to start a data flow by drag or by two clicks, and a right-click, a held press,
  the Menu key or Shift+F10 opens a canvas menu or a symbol menu, with refused items kept and
  explained; the top bar shows the project's name with a pencil, backed by the `renameProject`
  command, and the window title carries it (SPEC.md sections 3.5, 3.7 and 4.1).
- **Epic 8: Trial launch.** A launch from the mock platform opens Diagramble in a tab of its
  own on the student's saved project at `/courses/<id>/`, saves each command through the
  queue, shows the save status, a read-only notice with takeover and the whole project's
  findings list, and refuses a launch inside a frame; the image serves the web build, and
  Playwright specs run real launches against the built server (SPEC.md sections 1, 2, 3.9
  and 12).

## Open items

- `apply` assumes its input document passes the invariant check; a command given a broken
  document can throw instead of refusing. Import must check a file with `findViolations`
  before it reaches `apply` (SPEC.md section 3.9).
- A sign-in that checks the old password just as `account set-password` commits can keep
  a session made with the old password, because the session is written after the
  command ends the account's sessions. `disable` then `enable` ends it.
- `/lti/login` has no per-address limit; an index keeps its table cheap to clean, but a
  flood can still grow it.
- The launch is proved in Chromium only.
- The launch Origin rule is proved only against the mock; the first real Canvas
  registration confirms which hosts post the launch, and so `LTI_LAUNCH_ORIGINS`.
- The cross-site launch is proved only on localhost; the first deployment on its own domain
  confirms it.
- A Canvas launch cannot end the session it replaces; that session lasts until its 24-hour
  end.
- An opened project that is offline has no manual retry; it sends again on a timer and when
  the connection returns.
- Signing out does not release the editing lease; it lapses after 60 seconds.
- Deleting an item shown twice on one diagram takes several undo steps; it needs a compound
  command in the model.
- A flow edit is several commands and can stop halfway on a refusal; it needs the same
  compound command.
- The colour mode a student chose can flash for one frame on load when it differs from the
  system's.
- The app does not reflow below 768 pixels, by decision (SPEC.md section 1, "Screen sizes").
- The model sets no length limit on text, so a command's strings are bounded only by the 256 KB
  body and the 5 MB document (issue #88).
- Every save rewrites the whole document, so a large project costs a full rewrite for each
  command.
- The save limit is kept in each server process's memory, so a deployment of more than one
  process would need a shared store.
- A session ends 24 hours after sign-in, so it can end mid-work; the waiting changes are held
  until the student signs in again, and a student from Canvas needs a fresh launch.
