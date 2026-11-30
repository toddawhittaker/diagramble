# Epic 6 plan: Canvas and outline view

This is the detailed plan for Epic 6 of `docs/EPICS.md`. It lives only on the epic
branch `epic/6-canvas-and-outline` and is deleted by the fold task. Epic 6 serves
SPEC.md section 2 items 4 and 5, section 3.5, section 4.1 (the commands the screens
send) and section 12, VISION.md section 5, "Accessibility and keyboard modeling", and
`docs/mockups/STYLES.md`. It builds the web app in `apps/web`: a store over the model's
session, a frame (top bar, navigator, page header), a React Flow canvas and a keyboard
outline view. It makes no change to `packages/model`.

Base commit: `5c3aa8a` (`main`). Milestone: "Epic 6: Canvas and outline view". It closes
no issues; none is open for `apps/web`. The architect designed it first (the `epic-run`
skill, step 2); the rulings below are its recommendations as the user decided them, and
where the user decided otherwise the user's decision stands.

## Rulings

Decided by the user:

1. **Where a new symbol goes from the outline** (SPEC.md 3.5, 4.1). A column rule, plus a
   "Tidy this diagram" button on the canvas. The rule is one pure function in
   `apps/web/src/outline/place.ts`: external entities go in a left column, processes in
   the middle, data stores on the right, each at a fixed x for its kind, at a fixed size
   for its kind, and at the first y below the lowest symbol whose horizontal span
   overlaps the column. It never moves a symbol a student placed. One add is one command
   and one undo step. The column x values and the gap are T5's to set and report. The
   Tidy button runs elkjs once, on request, and sends one `moveOccurrence` per symbol it
   moves (several undo steps, several saved log rows); symbols keep their width and
   height, and nothing in the model changes. Whether elkjs runs in a web worker or is
   loaded lazily with a dynamic `import()` is T4b's owner's choice; it reports which and
   why. Loading it lazily is the least that must hold, so the 1.5 MB library is not in the
   first page load.
2. **Component tests reach CI** (SPEC.md 12). Component tests run in Vitest's browser mode
   in Chromium, as SPEC.md 12 says. T1 may move the "Install the browser" step in
   `.github/workflows/ci.yml` above `npm test`. That is the one exception to EPICS.md
   section 1 for this epic; T1 edits no other line of that file.
3. **The canvas also edits** (SPEC.md 2 item 4, 4.1; BRIEFS section 3). Beyond showing the
   model, the canvas has the tool strip: add each kind of symbol by click, and connect two
   symbols by drag. The outline is the keyboard alternative to dragging (WCAG 2.5.7). The
   canvas work is split in two tasks: T4a shows and moves; T4b adds the tool strip,
   connect by drag and the Tidy button, and starts after T4a.
4. **Typefaces** (STYLES.md "Chosen"). T1 adds the three `@fontsource` packages the
   prototype uses (Source Serif 4, Source Sans 3, IBM Plex Mono), at exact versions.
5. **The save queue's folder.** `apps/web/src/saving/` belongs to Epic 7. No Epic 6 task
   creates, reads or edits a file there. `apps/web/src/store/ids.ts` exports `newId`, which
   Epic 7's queue takes as a parameter.

Ruled by the architect (the specification or the briefs settle these):

6. **The store** (SPEC.md 3.6, 4.1). A plain module over `useSyncExternalStore`; no state
   library. State is `{ session: Session }` from `startSession`; nothing else lives in
   it. `dispatch(command)` calls `applyInSession(session, command, "student")`, replaces
   the session when `ok`, notifies subscribers and returns the result, so a caller can
   show the refusal sentence. Undo and redo are commands, `{ type: "undo" }` and
   `{ type: "redo" }`, sent through `dispatch`, never separate store functions. Hooks:
   `useDocument()`, `useCanUndo()`, `useCanRedo()`, `dispatch`. The start runs
   `createProject` on `emptyDocument` with three `newId()` values and the name
   "Untitled project". Epic 8 replaces that start with a loaded document and adds a
   listener for accepted entries; neither is built now.
7. **Identifiers** (SPEC.md 3.2). `newId()` makes 10 characters of `a-z0-9` from
   `crypto.getRandomValues`.
8. **Routes.** `/` redirects to the top diagram's canvas (`settings.topDiagramId`) and
   keeps the query string, because Epic 8's launch arrives at `/?course=<id>` (SPEC.md 1,
   "Canvas launch"). `/diagrams/:diagramId` is the canvas and
   `/diagrams/:diagramId/outline` the outline. The Canvas/Outline switch is two links to
   these paths, so back and reload keep the view. `createBrowserRouter`. The server must
   answer unknown paths with `index.html` for reloads; that is Epic 8's concern.
9. **Widgets** are React Aria Components, unstyled (SPEC.md 12).
10. **The top bar** has the product name, the project name and the light/dark switch
    (system setting first). "Saved…" is Epic 8's. The problems list and marks on the
    canvas are Epic 8's (EPICS.md, "What Release 0 leaves thin"). Export is Release 1.
    The sign-out button is Epic 8's, because the server serves the web app only from Epic 8.
11. **The navigator** is 240 wide (STYLES.md "Chosen", chips), not BRIEFS' 216.
12. **Delete in the outline** (SPEC.md 3.5, 4.1). On an entity or store row it sends
    `removeOccurrence`: the element stays in the model, unplaced. On a process or flow row
    it sends `deleteElement`, after a confirm dialog for a process, because the whole
    branch goes. A one-line message in the polite live region says what happened ("Removed
    Client from this diagram; it is still in the project"). Deleting an unplaced element
    everywhere waits for R1-c.
13. **Expand** (`expandProcess`, SPEC.md 4.1) is an ordinary button in both views, so a
    keyboard user can move between levels without the canvas. It sends fresh ids, then
    navigates to the child diagram.
14. **Single-key shortcuts** in the outline (WCAG 2.1.4) work only while an outline list
    has focus, and never while a text field has it.
15. **Keyboard moves on the canvas** commit once. Arrow presses move the symbol on screen;
    one `moveOccurrence` goes out when the keys have been quiet for about 500 ms or on
    blur. A drag commits once, on drag end.
16. **Off-diagram and unattached ends** (SPEC.md 3.3, 3.5). `expandProcess` makes routes
    with no points, so the canvas computes the spot and writes nothing: an off-diagram
    end is a note "To/From Process n" outside the symbols' bounding box, on the side
    facing the attached end; an unattached end is drawn at the diagram's edge. `setRoute`
    stores a point only when a student moves one, and no Release 0 screen does. The fold
    adds one sentence to SPEC.md 3.5. A control flow has no source symbol, so its line
    starts a short fixed offset above its target; the fold adds a sentence for that too.
17. **How the tool strip behaves** (T4b; BRIEFS section 3). Six tools, as BRIEFS lists:
    Select, Process, Data store, External entity, Data flow, Control flow. Choosing a
    symbol tool and clicking the canvas opens a small name dialog; confirming it sends
    one create command at the clicked point (fixed size per kind), and Escape sends
    nothing. Data flow: drag from one symbol to another, then a dialog with "Carries" as a
    React Aria `ComboBox` (an existing definition or a new name, as in the outline) sends
    `addFlow`. Control flow: click a process, name the event, `addControlFlow`. Every
    refusal sentence is shown and announced in a polite live region, so the Process tool
    on the context diagram explains itself. A keyboard user adds and connects through the
    outline, which stays the complete keyboard path. Dragging an off-diagram note or an
    unattached end onto a symbol is left out; the outline's `reconnectFlow` does it. The
    canvas flow dialog and the outline's flow form are written separately; if the code
    review finds real duplication, one follow-up task shares it after both have merged.
18. **The outline's flow form** (BRIEFS section 4). "Carries" is a React Aria `ComboBox`;
    From and To are selects that include off-diagram processes on a child diagram.
19. **Release 1 commands** (`carryDown`, the settings commands) are not offered.
20. **Dark first.** Screenshots in task PRs and the epic PR are dark mode first, as
    before-and-after pairs.

## Machines and memory

Machines: local is this machine, the orchestrator's, for light work only; pve1-dev has 48
GB and 24 cores; Desktop-2 has 23 GB and 8 cores. Browser tests are the memory risk
(earlier out-of-memory kills), so every agent follows these rules:

- A heavy test command runs under `sh -c 'echo 1000 > /proc/self/oom_score_adj; exec
  <cmd>'`, so it dies before the orchestrator does.
- Any command that starts Chromium (Vitest browser mode, Playwright) runs under
  `flock /tmp/diagramble-browser.lock`, so one runs per machine at a time. A MEM task is
  a task that starts Chromium.
- Each machine runs one shared PostgreSQL container for the whole-suite run, started once
  if not running: `docker run -d --name diagramble-test-pg --memory=1g -p 5432:5432 -e
  POSTGRES_PASSWORD=postgres -e POSTGRES_DB=diagramble_test postgres:18 -c
  max_connections=60 -c shared_buffers=64MB`, with `DATABASE_URL` as WORKFLOW.md, "Local
  development", gives it. The web tests need no database, but `npm test` also runs the
  server's.
- An agent iterates on its own files (`npx vitest run <path> --maxWorkers=2`) and runs
  the full suite once, before the PR.
- Never run `npm test` and `npm run test:browser` in two worktrees on one machine at once.

The browser setup T1 builds is deliberately light:

- **Playwright** (`apps/web/playwright.config.ts`): one project, `chromium`, with the
  headless shell (`npx playwright install --only-shell chromium`, as CI already does);
  no other engine (SPEC.md 12). `workers: 1` locally and `2` in CI; `fullyParallel:
  false`; `retries` 1 in CI, 0 locally; a 30 s test timeout; `trace:
  "retain-on-failure"`, `video: "off"`, `screenshot: "only-on-failure"`. The web server is
  `vite preview --port 4173 --strictPort` over a build, not the dev server, which holds
  the module graph and a file watcher in memory; `"test:browser": "vite build &&
  playwright test"`; `reuseExistingServer: !process.env.CI`.
- **Vitest browser mode** (`apps/web/vite.config.ts`, `test` block): `browser` enabled,
  headless, Playwright's provider, one `chromium` instance, `fileParallelism: false`.
  The provider package is the one that matches Vitest 5.1.1, at an exact version. Pure
  logic (`store/`, `outline/place.ts`, the canvas geometry) runs there too, so there is
  one configuration. Components render with `react-dom/client` and Vitest's locators; no
  testing library is added unless the provider requires its companion. The root
  `vitest.config.ts` stays as it is; if it needs an edit, T1 stops and reports.
- **Playwright output** is kept out of Git: T1 adds its report and result folders to
  `.gitignore`.
- Few Playwright tests: the smoke test, then the two student paths of T8. Everything else
  is a component or unit test (SPEC.md 12).

After Epic 6 merges, every test in `apps/web` runs in Chromium. Epic 7's queue tests must
not import Node modules (`node:*`, `fs`), and should take `fetch`, the online signal and
`makeId: () => string` as parameters, so they pass in Node now and in Chromium later.
If Epic 7 needs a library in `apps/web`, it adds it in its own dependency task under
EPICS.md section 1 rule 3.

## Tasks

All paths are under `apps/web/` unless they start with another folder. Each task is a
pull request into `epic/6-canvas-and-outline`, cut from the epic head when the tasks in
its "Starts after" column have merged. Machines cannot share a working copy, so a task
on another machine starts from the pushed epic branch.

| Task | Owner agent | Model and effort | Machine | Files it may touch (only these) | Starts after | Done when | MEM |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 Test harness and dependencies | builder | Sonnet, high | Desktop-2 | `package.json`, `vite.config.ts`, `playwright.config.ts` (new), `e2e/smoke.spec.ts` (new), `src/App.test.ts` renamed to `src/App.test.tsx`; the root `package-lock.json`; the root `.gitignore` (Playwright's report and result folders only); `.github/workflows/ci.yml` (only the move of the browser-install step above `npm test`) | This plan on the epic branch | `npm test` at the root runs `apps/web`'s tests in Vitest browser mode with coverage counted; `npm run test:browser` builds the app and runs one Playwright smoke test against `vite preview`; the settings under "Machines and memory" are in place; the three `@fontsource` packages and the browser provider are installed at exact versions; CI's "App tests" job is green with the step moved | yes |
| T2 Store, identifiers, routes | builder | Sonnet, high | Desktop-2 | `src/main.tsx`, `src/App.tsx`, `src/App.test.tsx`, `src/routes.tsx` (new), `src/store/**` (new: `store.ts`, `ids.ts`, `hooks.ts`, `sizes.ts` with the fixed symbol size per kind, process 160 by 120 as `createProject` sets it and the others from the prototype's `screens/workspace/nodes.tsx`), placeholders `src/canvas/index.tsx`, `src/outline/index.tsx`, `src/frame/index.tsx` (export `CanvasScreen`, `OutlineScreen`, `Frame`) and `src/theme/index.ts` (an empty module, imported by `main.tsx`) | T1 | Rulings 6 to 8. Unit tests: `newId` matches `^[a-z0-9]{10}$` and calls `crypto.getRandomValues` (spy); the start document passes `findViolations`; a refused command leaves the session unchanged and returns the refusal; undo then redo returns the same document; `/` and `/?course=x` redirect to the top diagram with the query kept; coverage at least 75% for `src/store` | yes (component test) |
| T3 Frame and theme | ui-designer | Opus, medium | Desktop-2 | `src/frame/**` (takes over T2's placeholder), `src/theme/**` (takes over T2's placeholder; holds the font imports and the tokens), `index.html` | T2 | Rulings 10 and 11: top bar; navigator as a nested list of links over the diagram tree with the current row selected; page header with breadcrumb, title, Canvas/Outline switch and Undo and Redo (disabled when there is nothing to do); tokens for light and dark from STYLES.md "Chosen", system setting first; fonts imported; landmarks (`header`, `nav`, `main`); dark-first before-and-after screenshots; component tests for the navigator tree and the disabled Undo | yes |
| T4a Canvas display | builder | Opus, medium | pve1-dev | `src/canvas/**` (takes over T2's placeholder) | T2 (runs beside T3 and T5) | Gane and Sarson process, data store and external entity symbols (SPEC.md 3.5, BRIEFS 1.3); data flows with an arrowhead, labelled with the carried data's name; dotted control flows (ruling 16); off-diagram and unattached ends (ruling 16); move by drag and by keyboard, one `moveOccurrence` per settled move (ruling 15); a focusable "Open diagram" action on a process that has a child and "Expand" on one that does not (ruling 13); a zoom control; every symbol and flow has an accessible name; geometry in plain `.ts` files with unit tests, components with browser-mode tests. Checks the installed React Flow 13.0.2 types before coding; the prototype is a layout reference only (EPICS.md section 2, "What may be taken from the prototype") | yes |
| T4b Tool strip, connect by drag, Tidy | builder | Opus, medium | pve1-dev | `src/canvas/**` (adds its own new files; edits T4a's only to mount them) | T4a | Ruling 17: the six tools; add each kind by click with the name dialog; connect by drag with the "Carries" dialog; control flow; refusals shown and announced. Ruling 1: the "Tidy this diagram" button runs elkjs once and sends one `moveOccurrence` per moved symbol, keeps sizes, and the PR says whether elkjs is in a worker or loaded lazily and why. Layout logic that turns elk's result into moves is a plain `.ts` function with unit tests; elk itself is not run in the unit tests. Browser-mode tests for each tool and for Tidy as several undo steps | yes |
| T5 Outline | builder | Opus, medium | Desktop-2 | `src/outline/**` (takes over T2's placeholder; includes `place.ts`) | T2 (runs beside T3 and T4a) | BRIEFS section 4: "Items" and "Flows" as React Aria `GridList`s; add item (kind, name) through `addExternalEntity`, `addDataStore` or `addProcess` with ruling 1's placement; add flow (ruling 18); add control flow; rename; attach an unattached end with `reconnectFlow`; remove (ruling 12); expand (ruling 13); every refusal sentence shown and announced in a polite live region; single-key shortcuts (ruling 14); key bar. Unit tests for `place.ts` (fixed columns, below the lowest overlapping symbol, never moves a symbol) and for row building; a browser-mode test for each keyboard path | yes |
| T6 Visual polish of canvas and outline | ui-designer | Opus, medium | Desktop-2 | `src/canvas/*.css`, `src/outline/*.css` only (no `.tsx`; markup changes go back to T4a, T4b or T5's owner as a note) | T4b, T5 | Both screens, the tool strip and the Tidy button match STYLES.md "Chosen" in both modes; dark-first before-and-after screenshots in the PR | yes |
| T7 Accessibility review | a11y-reviewer | agent default | local | none (read-only) | T3, T4b, T5 | A report against WCAG 2.2 AA over the outline, the frame, and the canvas's keyboard paths (move, open, expand, the tool strip and the outline as the alternative to dragging). Fixes land as small follow-ups by the owner of the file. If the reviewer must start Chromium, it uses the `flock` rule | yes, if it runs the app |
| T8 Exit tests | tester | Sonnet, high | Desktop-2 | `e2e/context-diagram.spec.ts` (new), `e2e/rename-two-diagrams.spec.ts` (new); may delete `e2e/smoke.spec.ts` | T3, T4a, T5 | (a) Keyboard only (no `page.mouse`, no `click()`; `keyboard.press` and `fill` after Tab): build a context diagram: name process 0, add two external entities, add three flows with new data names, then assert through the outline rows and the canvas's accessible names. (b) Add an external entity on the context diagram with a flow to process 0, expand process 0, rename the entity once in the context outline, then open level 0 and see the new name on the canvas and the outline. Both pass three runs in a row with `workers: 1` | yes |
| T9 Fold | main session | (orchestrator) | local | `docs/SPEC.md`, `docs/STATUS.md`, `docs/WORKFLOW.md`, `docs/EPICS.md`, `CLAUDE.md`, `docs/EPIC-6.md` (deleted) | T6, T7 and T8, and the review fixes | See "Fold" below; `check-docs-links` and `check-comment-history` green | no |

No two tasks edit the same file at the same time. T2 to T3, T4a and T5 hand over the
placeholder files; T4a to T4b and T4b and T5 to T6 hand over the canvas and outline
folders. Each is sequential, never parallel.

Reading order, for orientation only: T1; T2; then T3, T4a and T5 together; T4b after T4a;
then T6, T7 and T8; then the fold. T5 is the long pole. Rough size: T1 S, T2 S, T3 M,
T4a M, T4b M, T5 L, T6 S, T7 S, T8 S.

On Desktop-2, T3 and T5 may overlap in time; the `flock` rule makes their browser
commands take turns. T4a and T4b run on pve1-dev, which has the room for the Tidy tests.

## Reviews

Per the `epic-run` skill, step 9:

- code-reviewer runs over the epic head once T2, T3, T4a and T5 have landed, with a short
  pass at the end, and reads T4b's flow dialog against T5's flow form (ruling 17).
- ui-designer in review-only mode runs over T4a, T4b and T5 before T6 starts.
- a11y-reviewer is T7.
- security-reviewer is not needed: Epic 6 adds no server code, no import and no stored
  data.

## Fold

T9 folds the lasting rules into the documents, in a sentence or two each, and deletes this
plan:

- `docs/SPEC.md` 3.5: the outline's column rule (ruling 1), where an off-diagram or
  unattached end is drawn and where a control flow starts (ruling 16), and the Tidy
  button; section 12: the test setup (Vitest browser mode in Chromium, `npm test` needs
  Chromium installed first), taken off section 14's open points where one is listed.
- `docs/STATUS.md`: the Epic 6 entry of one or two sentences, and the open items from the
  task PR bodies.
- `docs/WORKFLOW.md`, "Local development" and "CI", and the `CLAUDE.md` commands table:
  install Chromium (`npx playwright install --only-shell chromium`) before `npm test`.
- `docs/EPICS.md`: the R1-c entry no longer lists the tool strip and connect by drag as
  future work.

## Left out on purpose

- Findings, marks on the canvas and the problems panel: Epic 8 and R1-c.
- Renaming a symbol on the canvas, dragging a flow's end to another symbol, and editing a
  flow's bend points: the outline renames and reattaches; the rest is R1-c's full editor.
- A compound command in the model, and any change to `packages/model`.
- elkjs run automatically after each outline add (ruling 1 keeps it on request).
- Saving, the save queue, read-only tabs and takeover: Epics 7 and 8.
- The sign-out button: Epic 8.
- The data dictionary screen, where-used, search and case text: R1-b and R1-c.
- `carryDown` and the settings commands: Release 1.
- Export: Release 1.
