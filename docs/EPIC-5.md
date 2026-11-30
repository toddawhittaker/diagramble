# Epic 5 plan: Rules and test cases

This is the detailed plan for Epic 5 of `docs/EPICS.md`. It lives only on the epic
branch `epic/5-rules-and-cases` and is deleted by the fold task. Epic 5 serves SPEC.md
section 4.2 (`getFindings` and `preview`), section 5 (the rules) and section 6 (the
test cases), and the first Release 0 exit criterion of EPICS.md section 2, "Balancing
through the dictionary is right on three cases, one with a flow split into parts". It
builds the rules in `packages/rules` and the three cases in `packages/cases`. It edits
nothing in `packages/model`, `apps/web` or `apps/server`.

Base commit: `5c3aa8a` (`main`). Milestone: "Epic 5: Rules and test cases". It closes
no issues. The architect designed it first (the `epic-run` skill, step 2); the rulings
below are its recommendations, with the two decisions the user made (rulings 1 and 2).

## Rulings

The user's decisions come first. The architect's rulings follow, one line each, with
the SPEC.md section each touches. The fold records each lasting one in SPEC.md.

1. **Quote marks (user decision).** Every problem message puts a name in double quotes,
   as the model's refusals already do (`packages/model/src/names.ts`). The fold
   rewrites the message column of the tables in SPEC.md sections 5.2 to 5.5 and any case
   text in section 6 that quotes a message. No code in `packages/model` changes.
2. **Counts of one (user decision).** `describeFinding` writes "1 process" when a count
   is one and "{count} processes" otherwise, so DFD-11 on case C10 reads "This diagram
   has 1 process. It should have at least three." The fold adds one sentence to
   SPEC.md section 5.3.
3. **Where the two queries live.** The model's registry cannot import the rules.
   `packages/rules` exports `findingQueries`, typed with the model's `QueryDefinition`.
   The model's `toolDefinitions()` stays model-only; the Release 1 AI epic joins the
   two lists (SPEC.md 4.2, 7). An issue records this (see "Issues to file").
4. **`getFindings` takes no arguments** in Release 0 and uses the built-in profile. The
   plain function takes an optional profile, for tests (SPEC.md 4.2, 5.1).
5. **`preview`** applies the commands in order to a copy with origin `student`, stops at
   the first refusal, and returns that command's index with `apply`'s code and message
   and no document. `undo` and `redo` are session commands, so `apply` refuses them as
   unknown here (SPEC.md 4.2).
6. **Block enforcement is not built.** The profile type carries `block`, because
   SPEC.md 5.1 defines the shape, but no Release 0 profile blocks anything. An issue
   records the shared wrapper for course settings (see "Issues to file").
7. **Order.** Findings are sorted by the rule's place in the catalogue (DFD-01 to
   DFD-15, DD-01 to DD-03, BAL-01 to BAL-04), then `diagramId` (null first), then
   `elementIds`, compared by code unit. The screen may re-sort. The same project loaded
   from the server must give the same findings in the same order as in the browser,
   because `jsonb` reorders keys (SPEC.md 3.3, 3.6, 5.1).
8. **Above the top diagram** (SPEC.md 3.7, 5.1). "Above" means the diagrams on the
   path from the context diagram down to, but not including, the top diagram.
   `getFindings` drops a finding whose `diagramId` is above it, and a finding with no
   diagram whose placed elements are all shown only above it. The rules themselves do
   not filter. `showFindings` is a screen setting and does not touch the rules.
9. **Names** (SPEC.md 5.2). Names are trimmed before any check, so a name of only spaces
   is empty. DFD-02 compares trimmed names ignoring case, skips empty names (DFD-01
   reports those), groups structures and data elements together as "data definition",
   and gives one finding per pair of same-named items. DFD-14 matches "and" as a whole
   word in any case, so "Handle Order" does not match.
10. **An unnamed item in a message** is written "the unnamed process" (capitalised at
    the start of a sentence), as the model's refusals do (SPEC.md 5.2).
11. **Which flows count** (SPEC.md 5.2). DFD-05 and DFD-06 apply to data flows only; a
    control flow always targets a process by invariant 3. DFD-03, 04, 07 and 15 count
    every data flow with the process at an end, on any diagram, including an off-diagram
    end; DFD-03 and DFD-07 also count control flows in. A process whose only flow is a
    control flow in gets no finding, as the table is written. DFD-15 compares data
    definition ids, not contents. DFD-09 counts every data flow touching the store, on
    every diagram.
12. **Balancing's parent flows** (SPEC.md 5.5) are the flows touching P on the diagram
    that shows P, and only those. A parent flow whose other end is unattached is skipped
    for BAL-04. If the whole of a parent definition is missing, `{missing}` names the
    definition itself. Missing parts are listed in composition order, joined by ", ".
13. **Finding shape per rule** (SPEC.md 5.1). The fold adds a sentence pointing at the
    tables that give each rule's `elementIds`, `diagramId` and `values`. Task T6 writes
    its expectations against them.

    | Rule | `elementIds` | `diagramId` | `values` (besides `kind`) |
    | --- | --- | --- | --- |
    | DFD-01 | [item] | process: the diagram showing it; control flow: its diagram; otherwise null | none |
    | DFD-02 | [first, second], by id | null | `name` (the first's) |
    | DFD-03, 04, 07, 14 | [process] | diagram showing it | `name` |
    | DFD-05 | [flow] | flow's diagram | `data` |
    | DFD-06 | [flow, element] | flow's diagram | `data`, `name` |
    | DFD-08 | [external entity] | null | `name` |
    | DFD-09 | [store] | null | `name`, `how` (`written to` or `read from`) |
    | DFD-10 | [store], one per store, not per occurrence | context diagram | `name` |
    | DFD-11, 12 | [diagram] | that diagram | `count` |
    | DFD-13 | [item] | as DFD-01 | `name` |
    | DFD-15 | [process, data definition], one per definition | diagram showing the process | `name`, `data` |
    | DD-01, 02, 03 | [definition]; DD-02: one per structure on a cycle | null | `name` |
    | BAL-01, 02 | [P, parent definition, ...missing parts] | child diagram | `data`, `process`, `missing` |
    | BAL-03 | [P, child definition] | child diagram | `data`, `process` |
    | BAL-04 | [P, boundary flow, child's outside end, parent's outside end] | child diagram | `data`, `childEnd`, `parentEnd` |

    `parentEnd` is taken from the overlapping parent flow with the smallest id. DFD-11
    applies to `dfd` diagrams only; DFD-12 to every diagram.
14. **Case data** (SPEC.md 6). Each "structure with one data element of its own" gives
    the element a name that differs from the structure's (for example "Loan Request"
    holds "Loan Request Number"), or DFD-02 fires. Every element, including data
    elements, has a description. Level 0 and lower diagrams are built with
    `expandProcess` and then `reconnectFlow` to attach each inherited flow, as a student
    would. Ids are readable (`p1`, `st-d1`, `ds-visit-details`).
15. **C11** (SPEC.md 6.3) keeps "Course Record"'s own element and adds "Course Section"
    to its parts. `setComposition` replaces the whole list, so replacing it would also
    leave that element unused and add a DD-03 the case does not expect. The fold rewords
    C11 to "add "Course Section" to the parts of "Course Record"".
16. **Shared dependency** (EPICS.md section 1). `packages/rules` needs `zod`, for the
    query argument schemas of SPEC.md section 4. T1 adds `"zod": "4.6.7"`, the version
    the model pins, to `packages/rules/package.json` and regenerates the lockfile; it is
    already installed at the root, so the lockfile change is one workspace entry. T1
    lands first. If Epic 6 or 7 also touched the lockfile, the later merge takes
    `main`'s lockfile and runs `npm install` again.
17. **No reuse of three model helpers.** `compareText`, `KIND_WORDS` and `dataElementsOf`
    are not exported by `@diagramble/model`, and the rules do not need them: they write
    their own one-line `compareText`, their kind words differ (DFD-02 groups structures
    and elements as "data definition"), and balancing's contents differ from
    `dataElementsOf` (a structure with no components counts as one item, SPEC.md 5.5).
    So Epic 5 never edits `packages/model` and cannot collide with Epics 6 and 7 there.

## Placement and contracts

| Part | File in `packages/rules/src/` |
| --- | --- |
| Finding, rule and severity types; `describeFinding` | `finding.ts` |
| Profile type and the one built-in profile, from each rule's default | `profile.ts` |
| The rule list, one import line per family | `registry.ts` |
| Run every rule, apply the profile, drop findings above the top diagram, sort | `engine.ts` |
| `getFindings` and `preview` as `QueryDefinition`s, plus plain functions of the same names | `queries.ts` |
| Element and connection rules (DFD-01 to 09, 13 to 15) | `families/element.ts` |
| Structure rules (DFD-10 to 12) | `families/structure.ts` |
| Dictionary rules (DD-01 to 03) | `families/dictionary.ts` |
| Balancing rules (BAL-01 to 04) | `families/balancing.ts` |
| Test helper: build a document from commands (throws on a refusal), and reverse its map key order | `testing.ts` |

The cases live in `packages/cases/src/`: `caseA.ts`, `caseB.ts`, `caseC.ts` and
`index.ts`, each case a command list, its variants, and the exact expected findings.

T1 fixes these contracts exactly as written, so T2 to T6 can work in parallel and the
case expectations can be written before the rules exist.

```ts
export type Severity = "error" | "warning";
export type Finding = {
  ruleId: string;                          // "DFD-03"
  severity: Severity;                      // after the profile
  elementIds: Id[];                        // most relevant first
  diagramId: Id | null;
  values: Record<string, string | number>; // fill the message; includes `kind` when the message names an item
};
export type RuleDefinition = {
  id: string;
  defaultSeverity: Severity;
  message: string; reason: string; fix: string;   // templates with {placeholders}
  check(doc: ProjectDocument): Omit<Finding, "ruleId" | "severity">[];
};
export type ProfileEntry = { level: "off" | "warning" | "error"; block: boolean };
export type Profile = Record<string, ProfileEntry>;   // a rule missing from it runs at its default
export const builtInProfile: Profile;                 // every rule at its default, block false

export function getFindings(doc: ProjectDocument, profile?: Profile): Finding[];
export function describeFinding(finding: Finding): { message: string; reason: string; fix: string };
export function preview(doc: ProjectDocument, commands: Command[]):
  | { ok: true; doc: ProjectDocument; findings: Finding[] }
  | { ok: false; index: number; code: "invalid" | "idInUse" | "refused"; message: string; ids?: Id[] };
export const findingQueries: AnyQueryDefinition[];  // getFindings (args {}), preview (args { commands })
```

What the other epics need from this:

- **Epic 6** needs nothing from Epic 5, and cannot import it while both run. Showing
  findings is Epic 8's job. Epic 6's store keeps the current `ProjectDocument` as a
  plain value after each `apply`, so Epic 8 can call `getFindings(doc)` on it.
- **Epic 7** needs nothing. Release 0's profile blocks nothing (SPEC.md 5.1), so the
  server's save request calls only the model's `apply`. Epic 7 keeps its "apply one
  command" step in one function, so a later wrapper that enforces `block` is a
  one-line change.
- **Epic 8** calls `getFindings(doc)` after each accepted command and `describeFinding`
  for each line of the list, and adds `@diagramble/rules` to `apps/web`'s
  `package.json` then.

## Tasks

All paths are under `packages/rules/src/` or `packages/cases/src/` as written. Every
task starts from the epic branch at the commit the orchestrator names.

| Task | Owner agent | Model and effort | Machine | Files it may touch (only these) | Starts after | Done when | MEM |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 Core | builder | Sonnet, high | local | `packages/rules/package.json`, `package-lock.json`, `packages/rules/src/{index,finding,profile,registry,engine,queries,testing}.ts` and their tests, `packages/rules/src/families/{element,structure,dictionary,balancing}.ts` as empty lists (`export const elementRules: RuleDefinition[] = []`), and the placeholder `packages/rules/src/index.test.ts` (deleted) | none | The types above exactly; the engine tested with stand-in rules for profile levels, `off`, top-diagram dropping, order and key-order independence; `describeFinding` tested for placeholders, an unnamed item and a count of one (ruling 2); `preview` tested for success and for refusal at an index; rules coverage at least 75%; typecheck and lint green | no |
| T2 Element and connection rules | builder | Sonnet, high | local | `packages/rules/src/families/element.ts`, `packages/rules/src/families/element.test.ts` | T1 | DFD-01 to 09 and 13 to 15 with SPEC.md 5.2's text (double quotes, ruling 1) and rulings 9 to 11 and 13; for each rule a test that fires and a test that stays quiet, built through commands | no |
| T3 Structure rules | builder | Sonnet, high | local | `packages/rules/src/families/structure.ts`, `packages/rules/src/families/structure.test.ts` | T1 | DFD-10 to 12 with SPEC.md 5.3, ruling 13, and rulings 1 and 2 for the wording | no |
| T4 Dictionary rules | builder | Sonnet, high | local | `packages/rules/src/families/dictionary.ts`, `packages/rules/src/families/dictionary.test.ts` | T1 | DD-01 to 03 with SPEC.md 5.4; DD-02 stops on cycles of any length and reports only structures on a cycle | no |
| T5 Balancing rules | builder | Opus, medium | local | `packages/rules/src/families/balancing.ts`, `packages/rules/src/families/balancing.test.ts` | T1 | BAL-01 to 04 with SPEC.md 5.5 and 3.7's top-diagram exception, rulings 12 and 13; tests for a split flow, a wholly missing flow, an added child flow, a wrong source, an inherited unattached end, an off-diagram end, a self-containing structure, an empty structure, and a top diagram whose parent has no flows | no |
| T6 Cases | tester | Sonnet, high | local | `packages/cases/src/{index,caseA,caseB,caseC}.ts`, `packages/cases/src/build.test.ts`, the placeholder test in `packages/cases/src` (deleted) | T1 | Every case and variant of SPEC.md section 6 as a command list with its exact expected `Finding[]` (rulings 1, 2, 13, 14, 15); a test that each builds with no refusal and passes the model's `findViolations`; cases coverage at least 75% | no |
| T7 Exit test | tester | Sonnet, high | local | `packages/cases/src/findings.test.ts` (new file only) | T2, T3, T4, T5, T6 | For every case and variant, `getFindings` equals the expected list exactly, and the same on the key-reversed document. A mismatch is reported, not patched: the orchestrator rules whether the spec, the rule or the expectation is wrong, and sends the fix to a builder on the owning file | no |
| T8 Fold | builder | Sonnet, high | local | `docs/STATUS.md`, `docs/SPEC.md` (sections 4.2, 5.1, 5.2 to 5.5, 6.1 to 6.3, as the fold lists), `docs/EPIC-5.md` (deleted) | T7 and the review fixes | The lasting rulings in SPEC.md, and the Epic 5 entry in STATUS.md, per WORKFLOW.md "Epic plans" and the `epic-run` skill; this plan deleted | no |

No two tasks edit the same file. T2 to T6 run in parallel once T1 has landed; T7 follows
them all, and the fold comes last. T5 is the only Opus task, because the boundary
definitions, contents with cycles, and "largest wholly missing component" need
sustained reasoning. The rules tests build small documents in memory, so no task is
memory-heavy.

Task agents run only their own package's tests (`npx vitest run packages/rules`, or
`packages/cases`), and for coverage `npx vitest run packages/rules --coverage
--coverage.include='packages/rules/src/**'`. The root `npm test` also runs the server's
tests, which need PostgreSQL, so each task agent runs it once, against the shared PostgreSQL
container, just before opening its pull request (see below).

## Machines and memory

Every Epic 5 task runs on the local machine, which is the orchestrator's; the work is
light. The other machines (pve1-dev, 48 GB and 24 cores; Desktop-2, 23 GB and 8 cores)
are not used.

- Heavy test commands run under `sh -c 'echo 1000 > /proc/self/oom_score_adj; exec
  <cmd>'`, so they die before the orchestrator does.
- Any command that starts Chromium (Vitest browser mode, Playwright) runs under
  `flock /tmp/diagramble-browser.lock`, so one runs per machine at a time. Epic 5 has
  no browser tests, so none is expected.
- One shared PostgreSQL container per machine, started once if it is not running:
  `docker run -d --name diagramble-test-pg --memory=1g -p 5432:5432 -e
  POSTGRES_PASSWORD=postgres -e POSTGRES_DB=diagramble_test postgres:18 -c
  max_connections=60 -c shared_buffers=64MB`. `DATABASE_URL` is
  `postgres://postgres:postgres@localhost:5432/diagramble_test`, per WORKFLOW.md
  "Local development". The full-suite run before each pull request uses this container.
- Agents iterate on their own files (`npx vitest run <path> --maxWorkers=2`) and leave
  the full suite for the one run before the pull request.

## Reviews

The code-reviewer runs on each task pull request, and over the epic head once T7 has
landed. No security-reviewer or a11y-reviewer is needed: nothing here touches a
student's data, an account or a screen.

## Fold

T8 folds the lasting rulings into `docs/SPEC.md` and the Epic 5 entry into
`docs/STATUS.md`, and deletes this file:

- Section 4.2: `getFindings` takes no arguments and `preview` returns the first refusal
  by index (rulings 4 and 5); the two queries live in `packages/rules` (ruling 3).
- Section 5.1: the sort order, the dropping above the top diagram, the name rules that
  apply to every rule, and a sentence pointing at the tables of finding shapes in
  sections 5.2 to 5.5 (rulings 7, 8, 9, 10 and 13). Block enforcement is stated as not
  built in Release 0 (ruling 6).
- Sections 5.2 to 5.5: the message column in double quotes (ruling 1), the flow
  counting of ruling 11, and the balancing parent flows of ruling 12.
- Section 5.3: the sentence on a count of one (ruling 2).
- Sections 6.1 to 6.3: any case text that quotes a message, and C11 reworded (ruling 15).
- `docs/STATUS.md`: the epic's entry of one or two sentences from the task pull request
  bodies, the epic's open items at one line each, and the items it fixed removed.

## Issues to file

The orchestrator files these two, labelled `enhancement`, under no milestone:

1. **`getFindings` and `preview` are missing from the AI tool list until Release 1.**
   The model's `toolDefinitions()` cannot import the rules, so the Model Context
   Protocol (MCP) tool list lacks the two queries that `packages/rules` exports as
   `findingQueries`. The Release 1 AI epic joins the two lists where it builds the tool
   list (SPEC.md 4.2, 7).
2. **Rule blocking is recorded in the profile but not built.** The profile carries
   `block` for each rule (SPEC.md 5.1), but no Release 0 profile blocks anything. When
   course settings can mark a rule as blocking, one shared function in `packages/rules`
   wraps the model's `apply`, and the browser and the server both call it.

## Left out on purpose

- Block enforcement and a wrapper around `apply` (ruling 6).
- A finding key or identity function: nothing compares findings across documents until
  blocking exists.
- Joining `findingQueries` into the model's tool list (ruling 3).
- Incremental rule runs: SPEC.md 5.1 says the whole model is checked after every command.
- A finding for a process whose only flow is a control flow in: ruled as the table is
  written (ruling 11). An `enhancement` issue is filed only if the user wants it.
- Any edit to `packages/model`, `apps/web` or `apps/server`.
