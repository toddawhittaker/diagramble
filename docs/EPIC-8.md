# Epic 8 plan: Trial launch

This is the detailed plan for Epic 8 of `docs/EPICS.md`. It lives only on the epic
branch `epic/8-trial-launch` and is deleted by the fold task. Epic 8 serves SPEC.md
section 2 item 6 and the Release 0 exit criteria (EPICS.md section 2). It joins the
pieces already built: the Canvas launch opens the web app on the student's saved
project for that course, every accepted command goes through Epic 7's save queue, the
app lists its findings, and a second tab is read-only with a takeover. The trial then
runs on the deployed server from the mock platform, and the architect reviews the whole
system at the release gate.

Base commit: `5700cbd` (`main`). Milestone: "Epic 8: Trial launch". It closes no issues.
The architect designed it first (the `epic-run` skill, step 2). It found that every link
inside the app drops `?course=`, so a reload opens a new, empty project with no course;
that the five Playwright specs run against `vite preview`, which has no API; and that the
web app has no screen for splitting a flow into parts, so exit criterion 1 cannot be
built by hand on the server.

## Rulings

User decisions:

| # | Decision | SPEC.md |
| --- | --- | --- |
| D1 | **The course lives in the path.** At start-up the app rewrites `/?course=<id>` to `/courses/<id>/` and gives the router that basename, so every link keeps it. A password account stays at `/`. The server answers a deep link (a GET or HEAD that accepts HTML, outside `/api/` and `/lti/`) with `index.html`; a missing asset still answers 404 | 3.9 |
| D2 | **The trial deployment is split between the repository and this machine.** The repository gets what any deployment needs: `compose.yaml` passes the seven `LTI_*` settings through as `${LTI_X:-}`, the `Dockerfile` gains a `mock-lti` target kept out of the app image (the app service names `target: app`), and a `trial` Compose profile runs the mock. Host names, the Caddy block, basic auth and `.env` stay on the machine. EPICS.md section 1 is widened for this in this plan's pull request | 1 "Deployment", 12 |
| D3 | **Exit criterion 1 is shown by the case tests in CI.** On the deployed server the trial builds a balancing finding (BAL-01) by hand and shows criteria 2 to 4. The fold rewords the EPICS.md exit line to match | 2 |
| D4 | **Both a fake API and real-server tests.** An in-memory fake of the save routes, plugged into Vite for `dev` and `preview` only, keeps `npm run dev` and the five existing specs working with no database. The new exit-criteria specs run against the built server and PostgreSQL; CI's "App tests" job already has PostgreSQL and `DATABASE_URL`, so `ci.yml` does not change | 12 |
| D5 | **The mock runs on a different registrable domain from the app**, so the trial proves the cross-site partitioned cookie a real Canvas needs. The host name is chosen at T7 and stays on the machine | 3.9 |

Architect rulings, which the plan keeps:

| # | Ruling | SPEC.md |
| --- | --- | --- |
| A1 | One store for the app, as today. `store.ts` gains `load(doc)`, `followIds(map)` and `connect(saver)`. Without `connect` it behaves as now, so existing component tests need no change | 3.9 |
| A2 | While the save state is `readOnly`, `outOfSync`, `notFound` or `tooLarge`, `dispatch` refuses with a plain message through the existing message paths; while `saved`, `saving`, `offline` or `signedOut` it accepts. Editing controls are not disabled | 3.9 |
| A3 | After `idInUse`, `followIds` rewrites the store's document keys, string values and undo patch paths at once, so later edits carry the new ids. `packages/model` does not change | 3.2, 4.1 |
| A4 | A tab restored from the back-forward cache (`pageshow` with `persisted`) loses editing at once, as SPEC.md 3.9 says. It is not reopened automatically | 3.9 |
| A5 | `outOfSync` shows a notice with a Reload button, which releases the lease and reloads the page | 3.9 |
| A6 | The findings list is the whole project as a plain list (message, reason, fix), worked out from the document with `getFindings` and `describeFinding`, beside the view. The Problems panel of the screen briefs waits for Release 1 | 2 |
| A7 | The sign-out button is a form that posts to `/sign-out`, shown only to a password account. Inside a Canvas frame it would land on the sign-in page, which may never be framed | 1 "Sign-in" |
| A8 | No new dependency, and no edit to the lockfile, `ci.yml`, `packages/model` or `packages/mock-lti` | EPICS.md section 1 |

Left out, filed as issues: unused workspace dependencies (#118), undo past 1000 steps
(#119), and the server refusing a course-less open from a Canvas account (#120).

## Tasks

A task starts as soon as every pull request in its "starts after" column has merged,
cut from the epic head at that moment. No two tasks share a file.

| Task | What it builds | Files | Agent, model | Starts after |
| --- | --- | --- | --- | --- |
| T1 Serving and image | The `index.html` fallback for deep links (D1). The `Dockerfile` builds `@diagramble/web` in place of the prototype, adds the `mock-lti` target, and the app service names `target: app`. `compose.yaml` passes the `LTI_*` settings through and gains the `trial` profile (D2). WORKFLOW text goes in the PR body for the fold | `apps/server/src/static.ts`, new `apps/server/src/static.test.ts`, `Dockerfile`, `compose.yaml`, `.dockerignore` if needed | builder, Sonnet high | none |
| T2 Fake API | An in-memory fake of `/api/projects/*` (open, save, heartbeat, release, takeover) as a Vite plugin for `dev` and `preview`. Its request bodies are checked against the literals in the server's `projects/exit.test.ts` | `apps/web/vite.config.ts`, new `apps/web/dev/fake-api.ts` and its test | builder, Sonnet high | none |
| T3 Store and launch | The launch entry (D1): read the course, rewrite the path, open the project, build the queue and lease, connect them to the store, takeover and reload (A1 to A5). Publishes the hooks T5 uses: `useSaveStatus()`, `takeOver()`, `retry()`, `reloadProject()`, `courseId` | `apps/web/src/store/store.ts` and its test, new `store/follow-ids.ts` and its test, new `apps/web/src/launch/*`, `main.tsx`, `routes.tsx`, `saving/editing.ts` and its test | builder, Opus medium | T2 |
| T4 Findings list | The plain whole-project list (A6), with a browser-mode test | new `apps/web/src/findings/` | ui-designer, Opus medium | none |
| T5 Frame | The top bar's "Saved 9:32 pm" status and its offline, retry and dropped-change states; the read-only notice with the takeover button and its confirmation; the out-of-sync notice (A5); the sign-out button (A7); mounting the findings list | `apps/web/src/frame/index.tsx`, `frame/frame.css`, new `frame/SaveStatus.tsx`, `frame/EditingNotice.tsx`, `frame/SignOut.tsx` and their tests | ui-designer, Opus medium | T3, T4 |
| T6 Exit tests | A second Playwright config that builds the server and web app, migrates the test database, makes an account, and starts the server and the mock. New specs: a second launch opens the first launch's saved work; a second tab is read-only and can take over; the findings list shows a balancing finding. `test:browser` runs both configs | new `apps/web/playwright.server.config.ts`, new `apps/web/e2e-server/*`, `apps/web/package.json` (scripts only) | tester, Sonnet high | T1, T5 |
| T7 Trial | Deploy on this machine behind Caddy with the `trial` profile, the mock on its own domain behind basic auth (D5). Walk the exit criteria (D3) in Chromium: launch in a frame, save, reopen, a second tab, takeover, findings, Tidy (the lazily loaded chunk under the content security policy), fonts. Stop the mock and clear the `LTI_*` settings afterwards | machine-local `.env`, Caddyfile, foreman-trial compose file | orchestrator with the user | T1, T6 |
| T8 Reviews and fixes | code-reviewer, security-reviewer (serving, launch, saving), a11y-reviewer (frame, findings), once T3 to T5 have landed; fixes through task PRs; each reviewer confirms | as each fix needs | reviewers on Opus; fixes by builder or ui-designer | T5 |
| T9 Fold | SPEC.md section 2 item 8 (the image serves the web build), 3.9 (the `/courses/<id>/` path, the deep-link fallback, the back-forward cache), 12 (the `mock-lti` target and `trial` profile); EPICS.md exit line (D3); WORKFLOW.md "Local development" (the fake API, the server-backed tests, the trial profile); STATUS.md entry, removing the sign-out open item; delete this plan | the docs above, `CLAUDE.md` commands table if a script is added | builder, Sonnet high | T7, T8 |
| T10 Release-gate review | The whole-system architecture review (WORKFLOW.md, "Epic plans"), findings filed as issues | read-only | architect, Opus medium | T9 |

Waves, only as a way to read the table: T1, T2 and T4 first; then T3; then T5; then T6
and the reviews; then the trial, the fold and the release-gate review.
