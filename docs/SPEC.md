# Diagramble: Core Specification for Release 0

Draft for review

This document specifies the core of Diagramble narrowly: the semantic model, the first
rules for data flow diagrams, and three test cases. It is the basis for Release 0, a rough first build that later releases keep,
described in the [product vision](VISION.md). Sections 8 to 11 go further.
They fix the shape of what the first and second releases add, so that the core does not
have to change later. They are not built in Release 0.

It follows the course textbook: Dennis, Wixom and Roth, *Systems Analysis and Design*,
8th edition. Page and figure numbers in this document are that book's printed ones.
Section 13 lists what was checked against it.

Section 13 ends with every check that two Visible Analyst tutorials show, set against the
rules here. Section 14.2 lists what was taken from Visible Analyst and what was left out,
and section 14.3 lists the textbook's exercises the tool does not cover yet. Section 15
holds the security rules that cross features.

Terms used throughout: a data flow diagram (DFD) shows processes, data stores, external
entities and the data flowing between them. An entity relationship diagram (ERD) shows
the data model. The data dictionary holds the definition of every piece of data. The
top diagram is the context diagram. The one below it is the level 0 diagram, and below
that come level 1 and level 2 diagrams.

## 1. Decisions

This section holds the project's decisions. Where they differ from the product vision,
this document wins. Section 14 lists the points still open.

| Decision | Choice | Effect |
| --- | --- | --- |
| License | Business Source License 1.1. Free production use for non-profit organizations (including credit-bearing tuition), individuals' own study and teaching (including students at for-profit schools), and a one-time paid setup for a non-profit that hosts the tool itself, all only with a copy obtained free or from the author. A commercial license is needed for any other use by a for-profit organization; for a company paid to run a college's courses that use it; for selling or bundling; for any recurring charge for hosting, operating, maintaining or supporting it, even to a non-profit; and for paid training that earns no academic credit. A "charge" includes indirect income such as advertising, data, revenue shares and paid bundles. Each version becomes AGPL-3.0-or-later four years after it is published. The full terms are in `LICENSE`, and a plain-language summary is in `LICENSING.md` | It is not an open source license. No dependency may be under the GPL or the AGPL alone, because those would require the whole tool to use the same license. Libraries under the Eclipse Public License are allowed. elkjs is used under its "EPL-2.0" option (section 12). Outside contributions would need a contributor license agreement, so that commercial licenses can be sold. One is written when someone wants to contribute |
| Hosting | Self-hosting. Each institution runs its own copy from the Docker image ("Deployment" below). The project's author hosts the first deployment. A commercial license is needed for any for-profit hosting, including the author's. There is no community-hosted instance | The trial launch in Release 0 runs against the author's deployment |
| Textbook | Dennis, Wixom and Roth, *Systems Analysis and Design*, 8th edition (Wiley, 2022) | The tool is built for this book. It sets the symbol style, the names of things, the limits and the wording of the rules. See section 13 |
| Course coverage | Chapters 1 to 12. Chapter 13, on agile methods, is not covered | The design diagrams of chapters 9 and 10 join the roadmap in the second release. None is in Release 0 |
| Balancing strictness | Parent data missing from the child diagram is an error. Data added on the child diagram is a warning | BAL-03 is a warning. See section 5.5 |
| Use cases | The textbook's use case form, linked to its process and flows, in the first release | See section 8. Not built in Release 0 |
| Data model | The entity relationship diagram, its dictionary entries and the CRUD matrix, checked against the process model, in the first release | See section 9. Not built in Release 0 |
| Design diagrams | The physical DFD, structure chart, program specification and physical data model of chapters 9 and 10, in the second release | See section 11. Not built in Release 0 |
| Other chapters | Checked forms for chapters 1, 3, 6 and 11. The interface structure diagram for chapter 8. A project binder for everything else. All of it exports to PDF, in the second release | See section 10. Not built in Release 0 |
| Saving | Every change is saved to the server as it is made, in the student's own account. A project can also be exported to a file and imported again | See section 3.9. Release 0 has a database and saves each accepted command (section 2). The project list, named checkpoints, copying, renaming, deleting, export, import and diagram images come in Release 1. The data dictionary's CSV export comes in Release 2. The browser sends one numbered command per request, and the server stores each in order. Three tables hold a project, its command log and its snapshots (section 3.6). The server makes each editing-session id and holds a lease of 60 seconds on it, so one tab edits at a time. Undo and redo are rebuilt from the log on each use, and reach only the current editing session. Each account has one limit of 60 requests at once and then 20 a second over opening, saving and the editing requests, kept in the server's memory. A command body is at most 256 KB and a stored document at most 5 MB. The save contract is in section 3.9 |
| Instructors' AI agents | A Model Context Protocol (MCP) server lets an instructor's own AI agent build scenarios and starter cases, using a personal API key | See section 7.1. Built in Release 1 |
| Grading | None. Grading happens in Canvas. The Canvas launch only signs a person in and opens their work. Assignment and Grade Services, Deep Linking and LTI Advantage certification are in no plan. The course dashboard reads the class list from Canvas's roster service (LTI Names and Role Provisioning Services, NRPS) | Students hand in the exported PDF through Canvas (section 3.9), and may attach their project file too. The instructor grades in Canvas. A course dashboard of student behavior, without grades, is a Release 2 candidate. It fetches the class list from the roster service each time the instructor opens it, and does not copy or keep it |
| Course settings | One small settings record per Canvas course. The launch says which course and whether the person is an instructor. An instructor sets one AI assistance level (0 to 2) and one rule profile for the course, and every student launched from it gets them. Nothing about assignments is stored | See section 7 item 4. Not built in Release 0, except that an account may record the course it launched from |
| Element identifiers | Made by whoever creates the item and carried in the creating command | See sections 3.2 and 4.1 |
| Stack | TypeScript everywhere | One shared package holds the model and rules and runs in both browser and server |
| Server framework | Fastify (MIT), with Zod for request checking | See section 12 |
| Canvas launch | Our own thin layer for the Learning Tools Interoperability (LTI) 1.3 launch, built on `jose` (MIT), not on ltijs. The launch is critical, so it sits inside our own tests and security review. ltijs has one maintainer and brings its own Express app and database layer | The launch uses three routes, `/lti/login`, `/lti/launch` and `/lti/jwks`, whose names stay fixed because each Canvas developer key holds them. A deployment has one platform registration, read from seven settings set all together or not at all: `LTI_ISSUER`, `LTI_CLIENT_ID`, `LTI_DEPLOYMENT_ID`, `LTI_AUTH_URL`, `LTI_KEYS_URL`, `LTI_LAUNCH_ORIGINS` and `LTI_TOOL_KEY`. With none set the `/lti` routes do not exist, and with only some the server will not start. Diagramble always opens in a tab of its own, never in a frame, because a diagram needs the whole screen. The Canvas developer key sets each placement to open in a new tab. A login whose `Sec-Fetch-Dest` is `iframe` or `frame` is refused with status 400 and a page saying that Diagramble opens in its own tab. It stores no state, sets no cookie, and the log names `framed`. That page holds only the sentence, so any site may frame it. The login stores its state as a SHA-256 hash for 10 minutes, bound to the cookie `__Host-diagramble-lti-state`, which is `Secure`, `HttpOnly` and `SameSite=None`, because the platform's launch is a cross-site POST and a browser sends a Lax cookie only on a GET. It is not partitioned, and on `localhost` it has no prefix, as the session cookie does. A launch consumes the state once with its nonce. The launch's `Origin` must be the origin of `LTI_AUTH_URL` or one of `LTI_LAUNCH_ORIGINS`, the hosts the platform posts the launch from, never the app's own, because a real Canvas posts from the school's host (section 14.1). The token is then checked in this order: algorithm (RS256 only) and signature against the platform's key set, issuer, audience, expiry and issue time, nonce, deployment, message type, version, target link, subject, resource link and course. A launch with no course is refused. A launch never links to a password account: its sign-in method is (`lti`, the token's `iss`, its `sub`). Each launch writes the course to the `courses` table and the person's role, `student` or `instructor`, to `course_members`, refreshed every launch. The session a launch makes records that course and role, and an instructor's access to the course's student work comes from it (section 15.3). When the administrator interface manages Canvas registrations, it refuses a second registration with an issuer already registered, and within one registration launches from different deployment IDs that carry the same context ID are the same course. A course is unique on its issuer and context ID, and an LTI sign-in method on its issuer and `sub`, which LTI Core requires to be unique within an issuer, so one registration per issuer keeps two schools' courses and accounts apart. Each launch also stores the person's display name on the account, from the `name` claim or else the given and family names, cut to 200 characters, and replaces it on every launch, so a name changed in Canvas follows; a token with no name leaves the stored one as it is. The app shows the name as initials in the top bar, and `GET /api/me` serves it, with the login, to a signed-in session. A launch makes a new session and redirects to `/?course=<course ID>`, the course's ID in Diagramble. It does not end a session the browser already holds, because the cross-site POST does not carry the session's Lax cookie; that session ends at its own limit (section 15.1). Every refusal shows the same one-sentence page and the server's log names the reason; a key set that cannot be fetched is an outage, not a refusal of the person, so the launch answers 503 with the same page and the log names `keyset_unavailable`. The tool's RSA private key is `LTI_TOOL_KEY`, and `/lti/jwks` publishes its public key. See section 12 |
| Database access | Kysely (MIT), through the plain functions of `apps/server/src/projects/store.ts`, each of which takes a Kysely handle (a transaction is one too) | A project is stored as one JSON document, and its command log as rows of separate tables (section 3.6). A project-store interface waits for a possible desktop app, which could run the same code on SQLite in place of PostgreSQL (section 14.1). See section 12 |
| AI models and agents | The Vercel AI SDK, package `ai` (Apache-2.0), for student-facing AI including agents (its tool-loop agent). Rule 1: use provider packages such as `@ai-sdk/anthropic` with the institution's own key, never bare model-name strings, which route through Vercel's hosted gateway. Rule 2: our server still builds the tool list for each request from the assistance level (section 7 item 4), and no AI model offered to a student can change the model (section 7 item 5). Rule 3: we log every step (section 7 item 7). The institution supplies and protects the provider key, and chooses a provider whose terms fit its data rules; Diagramble does not vet providers | See sections 7 and 12. No AI feature is built in Release 0 |
| Deployment | One Docker image for the app, and a Docker Compose file that adds PostgreSQL | The image runs the server's TypeScript source on Node's type stripping and serves the web app's build behind the sign-in; the server migrates the database when it starts. The deployment's own reverse proxy ends the TLS connection, and only that proxy may reach the app's port, because the app trusts the proxy's `X-Forwarded-For` hop for the address that sign-in limits count. The settings are environment variables: `DATABASE_URL`, `APP_ORIGIN` (the app's exact origin, https except on `localhost`, from which the `Origin` check, the cookie's `Secure` attribute and the `Strict-Transport-Security` header come, never from the request), `PORT`, `TRUST_PROXY_HOPS` and `STATIC_DIR`. Behind a tunnel, `TRUST_PROXY_HOPS` counts the tunnel connector and the reverse proxy exactly, and the operations document gives the value for that layout. No sign-in layer, such as Cloudflare Access, may sit in front of either host name, because it would block Canvas launches and MCP clients. Caching rules are in section 15.6. See section 12 |
| Sign-in | A password, and the Canvas launch, from Release 0. A password works only for an account the administrator makes; nobody signs up with one. Until the administrator interface exists, a command run on the server makes these accounts. In Release 2, three more ways: OpenID Connect (OIDC), for school Google or Microsoft accounts; LDAP directories; and email magic links limited to an allow list of addresses or to allowed domains. The administrator sets up each one in the administrator interface. An account is kept separate from the ways of signing in to it, so that a way can be added without changing accounts. Each account stores one login, which names its export files (section 3.9) | A password sign-in lets a deployment collect feedback from people outside Canvas, such as faculty reviewing a preview, and it is the kind of sign-in the break-glass password uses ("Administration"). Accounts, sign-in methods and sessions are three tables. A method is keyed by its kind, issuer and subject, so a password is (`password`, empty, the username) and a Canvas launch (`lti`, the platform, the user). Passwords are stored as scrypt hashes (N = 2^15, r = 8, p = 3) in a string that names its own settings, so they can be raised later. Each attempt is counted before the password is checked, per username and per address, with one IPv6 /64 counting as one address, over a fixed 15-minute window. A username's replies slow from its 4th failure, by a second for each failure past 3 and at most 5, and after 10 failures it is refused until the window ends. An address slows from its 20th failure and is refused after 50, which leaves room for a computer lab behind one address. A success clears the username's count. These limits can slow people who share an address, such as a computer lab, but never end or refuse an existing signed-in session or a Canvas launch. The password form and `/lti/login` also count against one anonymous limit of 300 requests a minute per address (section 15.4). The counts are kept in the server's memory, because a deployment runs one server process. Every failed sign-in gets the same sentence, so the reply never tells whether a username exists. A session is a cookie holding a random token. The database keeps only the token's SHA-256 hash, so a copy of the database opens no session. A session ends 12 hours after sign-in or after 30 minutes with no request, whichever comes first, and every sign-in makes a new one (section 15.1). The cookie is `__Host-diagramble-session`, `Secure`, `HttpOnly`, `Path=/` and `SameSite=Lax`, with no `Domain`, whether a password or a launch made the session. Lax is enough for a launch, because the launch is a top-level navigation: the browser stores a cookie set in reply to it, and sends it on the redirect into the app and on every request after. The server command `account` makes a password account, sets its password, and disables or enables it; it generates a password and prints it once, or reads one of 15 to 128 characters from standard input. Administrators always need a second factor ("Administration"). For everyone else, the administrator decides for each way of signing in whether it needs a second factor, a passkey or an authenticator app. By default passwords, LDAP and magic links need one, once second factors exist in Release 1, because a password or an email account alone is weak, and OIDC does not, because the school's own provider enforces its own. The Canvas launch needs none from Diagramble, because Canvas sign-in usually requires one already |
| Rule findings | Every rule of section 5 flags a problem in the problems panel and, by default, blocks nothing. A course's rule profile can turn a rule off, change its severity, or make it block a change | See section 5.1. The invariants of section 3.4 are always enforced, whatever the profile says |
| Flow identity | Separate flow elements, each carrying a shared dictionary definition | See section 3.3 |
| AI | Agent integration must be possible from the start | See section 7. No AI feature is built in Release 0 |
| Accessibility | Essential. Students with disabilities must be able to do all their work. The target is the Web Content Accessibility Guidelines (WCAG) 2.2 Level AA | The keyboard outline of section 2 item 5 is the first step. Every screen is held to the target |
| Screen sizes | The smallest supported screen is a tablet, 768 CSS pixels wide. Phones are not supported, and the web app does not reflow below 768 pixels | WCAG 2.2 criterion 1.4.10 (Reflow, at 320 pixels) is a known, deliberate exception to the Accessibility target. The Release 2 conformance report lists it |
| Data retention | A requirement before Release 1's live course. An instructor can archive an old course, which makes it read-only for everyone while its students keep their projects. A retention policy decides how long logs, analytics, AI usage records, checkpoints and archived courses are kept before they are deleted. An account can be deleted | The default period is two years for every kind of record the policy covers: command logs and snapshots, analytics, AI usage records and logged AI exchanges, the request log of API keys, checkpoints, and archived courses. The system administrator can change it ("Administration" below). Shortening a period never deletes anything at once: records the new period puts past their limit are deleted 30 days after the change, and before saving, the administrator interface shows how many of each kind will go and when. The change needs the step-up proof of section 15.2, and each deletion run writes an audit row (section 15.7). The audit log is kept under the same policy. Periods are counted in years. A snapshot at the cut point keeps a project whole (section 3.6) |
| Student records | Each institution that hosts Diagramble is responsible for its own compliance with the Family Educational Rights and Privacy Act (FERPA), the United States student privacy law, and for any agreements it needs | Access is a plain role check in the app: a student works on their own projects, an instructor can see the work of students in a course only in a session launched from that course as an instructor (section 15.3), and the system administrator can see everything. An audit log records who opened whose work (section 15.7). What anyone actually sees is decided by which screens the app provides. Diagramble supplies what a host needs to comply: the retention settings and account deletion of "Data retention", the rules on the AI provider of section 7 item 7, and a data inventory in the operations document ("Administration") that says what is stored, where, and for how long |
| Administration | An administrator interface, built in Release 1. Each deployment has one system administrator, above instructors. The administrator sets the data retention periods, manages Canvas platform registrations, and in Release 2 sets up the other ways of signing in ("Sign-in") | The first administrator is created by the first sign-in with a break-glass password: a password kept for emergencies, set when the deployment is installed. Administrators, and only administrators, must use a second factor, either a passkey or an authenticator app with time-based one-time codes. Text messages (SMS) are never offered, because they are easy to intercept. The actions that change who may sign in, or that delete student data, also need a recent second-factor proof (section 15.2). Backups, restore, monitoring, health checks and the data inventory of "Student records" are described in an operations document. The administrator interface shows their state, such as the server's status and when the last backup ran. What the operator is responsible for, and what a restore resets, is section 15.8 |
| Host names | A deployment uses two host names, for example `app.diagramble.example.edu` for the app and `files.diagramble.example.edu` for users' files. Attachments are served only from the files host (section 10.7). The app's session cookie is host-only, with no `Domain` attribute, so the files host never receives it | The two hosts are the same site, so SameSite cookie rules do not protect the app from the files host. From Release 0, every request whose method is not GET, HEAD or OPTIONS must carry an `Origin` header equal to the app's origin. Anything else, including `Origin: null` or no `Origin` at all, is refused. This covers requests from people not yet signed in, the sign-in form included, so another site cannot sign a person in to an account of its choosing. Requests that prove themselves another way are not covered: `POST /lti/login` grants nothing, `POST /lti/launch` carries a signed token from the platform and has its own `Origin` rule ("Canvas launch"), and the MCP server's requests carry an API key. No page of the app may be framed (`frame-ancestors 'none'`), except the one sentence that refuses a framed launch ("Canvas launch"), so the password form never appears inside another site |
| Symbol styles | Release 1 draws only the textbook's style: Gane and Sarson for data flow diagrams and the textbook's entity relationship notation | Two styles are planned for later: DeMarco and Yourdon for data flow diagrams, and the Unified Modeling Language (UML) class notation for data models. The instructor would choose one per Canvas course in the course settings of section 7 item 4 (section 14.1) |

## 2. Scope of Release 0

Release 0 is a rough first build that tests the riskiest parts. Later releases keep it.

In scope:

1. The semantic model and its commands, as a tested library with no user interface.
2. The DFD rules in section 5, including balancing through the dictionary. The app shows
   the whole project's findings as a plain list in a panel beside the view, each with its
   severity, rule code, message, reason and fix. The student can fold the panel and resize
   it by dragging its edge, by the keyboard, or by a single click on the edge that switches
   between the default and the largest size; the browser remembers both. Release 1's
   problems panel replaces it.
3. The three test cases in section 6, passing as automated tests.
4. A minimal canvas that shows one model on a context diagram and its child diagrams. It also
   edits: a tool strip (Select, Move, Process, Data store, External entity, Data flow and Control
   flow, each with a drawing beside its name) adds symbols by click and connects them by drag, a
   symbol's connection dots and the menus of a right-click, a held press, the Menu key or Shift+F10
   do the same without the strip, and a Tidy button lays the diagram out (section 3.5).
5. A minimal outline view in which a keyboard-only user can build a context diagram. It is the
   keyboard path for everything the canvas does by dragging.
6. A launch from a mock LTI 1.3 platform, in a tab of its own, that signs the
   user in and opens their saved project. A launch inside a frame is refused with one
   plain sentence. The mock replaces a real Canvas for Release 0
   (section 12).
7. Accounts and saving to the server. PostgreSQL, reached
   through Kysely, stores accounts, sign-in methods, sessions, launch nonces,
   projects, the command log and snapshots (section 3.6). Each command the server accepts is saved before the next one is applied, as
   section 3.9 describes. A student has one project for each Canvas course, and the
   launch opens it.
8. A sign-in with a password, for accounts made by a command run on the server. Every
   page needs a session. The server serves the web app's build behind this sign-in.

Out of scope: use case forms (section 8), the ERD and the CRUD matrix (section 9), the
forms, diagram and binder of section 10, the design diagrams of the textbook's chapters 9
and 10 (section 11), the project list and copying, renaming and deleting projects,
project files and their export and import (section 3.9), course settings (section 7
item 4), export to PDF, AI features, real-time editing, and visual polish.
Grading is out of every release (section 1).

Exit criteria are those in section 11 of the product vision under "Release 0".

## 3. Semantic model

### 3.1 Principles

1. Every element has an identifier that never changes. Names are not identifiers.
2. The model holds meaning only. Positions, sizes and routes live in a separate view
   collection (section 3.5).
3. The model changes only through commands (section 4). No view writes to it directly.
4. The core is a set of pure functions: `apply(model, command)` returns a new model and
   a change record, or an error. Nothing in the core touches a network, a clock or a
   screen.

### 3.2 Common fields

Every element has these fields.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | Identifier | Assigned once, never reused. See the identifier rules below |
| `kind` | One of the kinds below | Never changes in Release 0 |
| `name` | Text | May be empty while the student is working. Rules report empty names |
| `description` | Text | May be empty while the student is working. The textbook asks for one on every item, so rule DFD-13 reports an empty description |
| `aliases` | List of text | Other names the business uses for the same thing. The textbook lists an alias among the fields of a flow, a data store, an external entity and an attribute (Figures 4-13 and 5-9). `search` looks in them. No rule in Release 0 reads them |
| `notes` | Text | Working notes and open questions. The textbook lists notes on every kind of entry (Figures 4-13, 4-16 and 5-6 to 5-8). Never checked |
| `origin` | `student`, `starter` or `ai` | Who created the element. Needed for review of an instructor's agent's work (section 7.1) and for AI disclosure |

**Identifier rules:**

- Whoever creates an item puts its identifier in the creating command: the browser, a
  test, an AI agent or an instructor's MCP agent (section 7.1). The core never makes one.
- The browser makes an identifier of 10 characters drawn from lowercase letters and
  digits, using `crypto.getRandomValues`, never `Math.random`. Tests and agents may
  choose readable identifiers instead.
- An identifier is unique only within one project's document (section 3.6), and
  nothing may assume that identifiers are unique across projects. A copy of a starter case may keep the case's identifiers.
- The server refuses a creating command whose identifier the project's document
  already holds. The browser then makes a new identifier and sends the command again.
- An identifier is an opaque string. Nothing parses it.

Why: the browser and the server both apply each command, and two copies of a project can
run at once, with two open tabs, a dropped connection, or an instructor's MCP agent. A counter kept in the project would let two copies give out
the same identifier.

An alias is not a second name. A flow's label, a rule's message and every list show the
`name`. Two elements may not be told apart by an alias, and an alias never takes part in
balancing.

### 3.3 Element kinds

| Kind | Extra fields | Notes |
| --- | --- | --- |
| Process | `parentProcessId` (empty for process 0), `ordinal`, `processDescription` | Its number is built from ordinals: 0, then 1, 2, 3 on the level 0 diagram, then 1.1, 1.2 below process 1. The ordinal is the last part of the number. It defaults to the next free whole number among the processes with the same parent. It can be changed, so that a process can carry the number of its use case, as the textbook's examples do (Figure 4-20) |
| External entity | None | May appear on many diagrams |
| Data store | `ordinal` | Its label is D and its ordinal: D1, D2. A new store's ordinal is one more than the highest any data store in the project has, and it is never renumbered, so a label in a student's report never shifts. Map key order is never used, because PostgreSQL's `jsonb` reorders keys. May appear on many diagrams |
| Data flow | `diagramId`, `sourceId`, `targetId`, `dataId` | Belongs to exactly one diagram. Has one source and one target. Carries exactly one data definition. One end may be an off-diagram end (see below). A flow created by `expandProcess` may have one end empty ("unattached") until the student attaches it |
| Control flow | `diagramId`, `targetId` | Its `name` is the event that starts a process, such as "End of Term". It has no source and carries no data. It is drawn as a dotted line (pages 156 to 157) |
| Data structure | `components`: an ordered list of `{ dataId, occurs, limit }` where `occurs` is `once`, `optional` or `many` | A named group of data, such as "Order" |
| Data element | `dataType` (text), `allowedValues` (optional list of `{ value, meaning }`) | A single piece of data, such as "Order Date" |
| Diagram | `diagramKind` (`context` or `dfd`), `decomposesProcessId` (empty for the context diagram) | The level 0 diagram decomposes process 0 |

Three of these fields follow the textbook's dictionary entries.

- **`processDescription`** is the longer text of a process entry: what the process does,
  step by step, in structured English, a decision tree or a decision table written as
  text (page 144, Figure 4-16). It is separate from the short `description`. The
  textbook asks for it on the lowest-level processes, and says a process is small
  enough when this text fits on one page (page 149). No rule reads it in Release 0.
- **`meaning`** says what one allowed value stands for, such as "A" for "Active". The
  textbook's entry for a data element lists "Values and Meanings" (Figure 5-7).
- **`limit`** is optional and is used only when `occurs` is `many`. It is the largest
  number of times the part can occur, such as 12 for the months of a year. Balancing
  ignores it.

How flows work, following the flow identity decision:

- A flow has no name of its own. Its label is the name of the data definition it
  carries. Renaming that definition changes the label on every flow that carries it.
- A flow on a parent diagram and a flow on its child diagram are different elements,
  even when they carry the same data.
- A flow that needs a different label, such as "Approved Order", carries a different
  data definition. That definition can be composed of the original one.
- A flow that must carry several things carries a data structure composed of them.
- An off-diagram end is a process that is not shown on the flow's diagram. On the
  diagram that decomposes process P, a flow may run between something inside P and a
  process outside P. The textbook draws that end as a note such as "To Process 2"
  (Figure 4-15), and so does the tool.

### 3.4 Invariants

The model service guarantees these at all times. A command that would break one is
refused. They are not rules, and a student never sees them violated.

1. Every reference (`sourceId`, `targetId`, `dataId`, `parentProcessId`,
   `decomposesProcessId`, component `dataId`) points to an existing element of the
   right kind. The one exception is the unattached end of an inherited flow.
2. A flow's source and target are both shown on the flow's diagram. The one exception
   is an off-diagram end. On the diagram that decomposes process P, one end of a flow
   may be a process that is not P, not above P and not below P in the hierarchy.
3. A flow's source and target are processes, data stores or external entities. A
   control flow's target is a process shown on the control flow's diagram.
4. A process is decomposed by at most one diagram.
5. The process hierarchy is a tree with process 0 at the root.
6. A process is shown on exactly one diagram: the one that decomposes its parent.
   Process 0 is shown only on the context diagram.
7. There is exactly one context diagram.
8. No two processes with the same parent have the same ordinal.

Everything else a student can get wrong is a rule (section 5), is allowed to exist in
the model, and is reported with an explanation.

### 3.5 Views

A view records how elements appear on one diagram. It holds no meaning.

| Record | Fields | Notes |
| --- | --- | --- |
| Node occurrence | `id`, `diagramId`, `elementId`, `x`, `y`, `width`, `height` | An external entity or data store may have several occurrences on one diagram |
| Flow route | `id`, `flowId`, `diagramId`, `sourceOccurrenceId`, `targetOccurrenceId`, `points` | Says which occurrence each end attaches to. A route has its own identifier, so that the same collection can hold the entity relationship diagram's lines, which appear on several diagrams. In Release 0 each data flow and control flow has exactly one route, on its own diagram. An off-diagram end has no occurrence: its field is empty, and the note is drawn at the last point of the route when it has points, and otherwise where the list below says. A control flow's route has no source occurrence |

Symbols follow the Gane and Sarson style that the textbook uses (Figure 4-13). A process
is a rounded rectangle with its number in a band across the top. A data store is an
open-ended rectangle with its label (D1) in a box at the left. An external entity is a
square-cornered rectangle. Release 0 draws only this style.

Removing the last occurrence of an external entity or data store leaves the element in
the model as "unplaced". Deleting the element is a separate command.

Where the screens draw and place things, none of which is stored in the model:

- **The outline's column rule.** The outline puts a new symbol in a column set by its
  kind: external entities at x = -200, processes at x = 0 and data stores at x = 240, at a
  fixed size for the kind (120 by 90, 160 by 120 and 200 by 56). The symbol goes 40 below
  the lowest symbol whose horizontal span overlaps its column, or at y = 0 when there is
  none. The rule never moves a symbol a student placed, and one add is one command and one
  undo step.
- **Tidy.** The canvas's "Tidy this diagram" button runs elkjs's layered layout once, on
  request. It sends one `moveOccurrence` for each symbol that moves, so each move is its own
  undo step. Symbols keep their size, the diagram's top-left corner stays where it was, and
  routes and elements do not change. Every move is checked against the model before any is
  sent, so Tidy moves all the symbols or none. If the diagram changes while the layout is
  loading, Tidy moves nothing and asks the student to press it again.
- **Free ends.** `expandProcess` makes routes with no points, so the canvas works out the
  spot and writes nothing. An off-diagram end is a note, "To Process n" or "From Process n",
  and an unattached end is a dot. Both go outside the box that holds the diagram's symbols,
  on the side nearest the attached symbol, and several ends on one spot stack along that
  side. If a route stores points, the free end is drawn at its first or last point.
- **Control flows.** A control flow has no source symbol, so its dotted line starts 64
  units above its target process. Several control flows into one process start 28 units
  apart.
- **Parallel flows.** Data flows between the same two symbols are drawn side by side, 28
  units apart, and a label that would sit on a symbol moves along its line.
- **Moving by keyboard.** On the canvas, arrow keys move a selected symbol on screen, and
  one `moveOccurrence` is sent when the keys have been quiet for 500 milliseconds, or on
  blur. A drag sends one on drag end. The Move tool is the single-pointer alternative to
  dragging (WCAG 2.5.7): click a symbol, then click its new centre.
- **Tool strip.** Each tool and the Tidy button shows a small drawing beside its label: the
  three symbol tools a miniature of their Gane and Sarson symbol, the others a plain glyph.
  The drawings are hidden from assistive technology, so a button's name is its label.
- **Connection dots.** With any tool but Move, a symbol that is hovered, selected or focused
  shows four dots, one outside each edge. Dragging from a dot to another symbol, or clicking
  the dot and then the other symbol, opens the dialog that adds a data flow between them (the
  click path is the single-pointer alternative to dragging, WCAG 2.5.7). A keyboard user
  presses the first dot, which is the one in the Tab order, then focuses the other symbol and
  presses Enter. The status line says what is waiting. Escape, a click on the empty canvas,
  pressing the same dot again, or choosing a tool cancels it; a drag from another symbol's
  dot replaces it. A flow cannot start and end
  on the same symbol this way. Dragging a symbol's body still moves it.
- **Menus.** A right-click, a touch held still for half a second, or the Menu key or Shift+F10
  on a focused symbol or on the focused canvas opens a menu, and opening one cancels a waiting
  data flow. The canvas menu adds a process, data store or external entity where the menu
  opened (at the centre of the view when a key opened it) through the tool strip's own name
  dialog, and runs Tidy. The symbol menu offers: draw a data flow from the symbol; add a
  control flow (processes only); rename; expand a process, or open its child diagram; move,
  which starts the Move tool with this symbol picked up; and remove this symbol from the
  diagram. An item the model refuses here, such as adding a process on the context diagram,
  stays in the menu, is named "not available" and gives the model's reason; choosing it puts
  the reason in the status line. Escape or Tab closes a menu and returns the focus to the
  symbol or canvas it opened on. The browser's own menu is replaced only where a canvas menu
  opens.
- **Removing from the canvas.** Remove on the canvas takes away only the symbol chosen. For
  an external entity or data store that is shown more than once on the diagram, the other
  copies and the element stay. Remove in the outline takes away every copy on the diagram,
  with the same sentence either way. Removing a process is `deleteElement` and asks first.

The model also checks that the views agree with the elements: every occurrence shows a
process, external entity or data store on an existing diagram, a route is on its flow's
diagram, and a route's occurrence for each end is on that diagram and shows that end, or
is empty exactly when the end is unattached, off-diagram, or a control flow's source.

### 3.6 Storage form

A project is one JSON document with four parts: `schemaVersion`, `settings`
(section 3.7), `elements` and `views`. Elements are stored in a map keyed by `id`, and
`views` holds two maps, `occurrences` and `routes`, each keyed by its record's `id`.
Section 7 depends on this form being stable and documented.

```json
{ "schemaVersion": 1,
  "settings": { "name": "", "topDiagramId": "<id>", "showFindings": "always", "caseText": "" },
  "elements": { "<id>": { "id": "<id>", "kind": "process", "...": "..." } },
  "views": { "occurrences": { "<id>": { "...": "..." } }, "routes": { "<id>": { "...": "..." } } } }
```

- Every field is always present: an empty reference is `null`, empty text is `""`, and an
  empty list is `[]`. Unknown fields are refused. A release that adds a field raises
  `schemaVersion` (section 3.9).
- An identifier is 1 to 64 letters, digits, `_` or `-`, and is never `__proto__`,
  `constructor` or `prototype`, so a JSON Patch path needs no escaping.
- The published JSON Schema is `packages/model/schema/project-v1.schema.json`. It is made
  from the model's Zod schemas and committed, and a test fails when it falls out of date.
  JSON Schema cannot say that a map key equals its record's `id`; the model's invariant
  check enforces that.

The command log is kept on the server, apart from the document, in three tables:

- `projects` holds one row for each project: its `id`, the owner account, the course
  (`null` for a password account's own project), the document as `jsonb`, `version`,
  the editing lease (section 3.9), and the created and last-saved times. Its key is the
  `id`, and the owner and course together are unique with `null` counted as equal, so an
  account has one project for each course and one with no course. `version` is the
  `seq` of the project's last log row, and 0 when it has none. Loading a project is one
  read, and saving it is one write.
- `project_commands` is the command log. Its key is the project and `seq`, which counts
  from 1 with no gap. Every accepted command is a row of it. A row holds the editing
  session that saved it (section 3.9), the command as the model logs it (`undo` and
  `redo` keep no arguments), its `origin` (section 3.2), its resulting changes in JSON
  Patch form (RFC 6902), the inverse patch that undoes them, and the time. The `origin`
  is `student`, `starter` or `ai`, and the server sets it from who sent the command,
  never from the request. Every command from the browser is `student`, an instructor's
  own edits included. The course dashboard's analytics read this table.
- `project_snapshots` holds a copy of the project's document. Its key is the project and
  `seq`. A snapshot is stored at `seq` 0, the empty document, when the project is made,
  and after every 200th command.

Deleting an account or a course deletes the projects under it, and deleting a project
deletes its log and snapshots.

- `undo` applies the inverse of the session's last entry and `redo` applies its patch
  again. Each is logged as a row of its own, with the patch it applied. The server rebuilds
  the editing session's undo and redo stacks from the log on each undo or redo. It reads
  the session's rows that come after the last row of any other session, because once
  another session has changed the document, an older patch no longer fits it. It reads at
  most the last 1000 of them, so the walk is bounded, and an edit further back cannot be
  undone. It walks them in `seq` order: a command is pushed on the undo stack and clears
  the redo stack, an `undo` moves the top of the undo stack to the redo stack, and a
  `redo` moves it back.
- Any earlier state is rebuilt by applying the stored patches from the nearest
  snapshot before it, never by running the commands again, so a later change to a
  command's behavior never changes an old project.
- A stored document is at most 5 MB, measured as UTF-8 JSON. A command that would make it
  larger is refused and nothing is stored (section 3.9).
- The log and the snapshots fall under the retention policy (section 1, "Data
  retention"). When retention deletes old commands, the state at the cut point is kept
  as a snapshot, so the project stays whole.
- An exported file (section 3.9) holds the document only, never the log.

### 3.7 Project settings

A project has its `name` and three settings. The name is the one the export file of
section 3.9 is named after. `createProject` sets it and `renameProject` changes it: the
name is trimmed and never empty, and renaming the project leaves process 0's name alone.
The top bar shows the name with a pencil button that opens a field to change it; an empty
name shows as "Untitled project". The window's title ends with the project's name, then
"Diagramble", when the name is not empty. The three settings exist so that a textbook
exercise can be done as it is set.

| Setting | Values | Notes |
| --- | --- | --- |
| `topDiagramId` | A diagram. The context diagram by default | The highest diagram that the project is expected to contain. Many of the textbook's exercises ask for a level 0 diagram alone (Chapter 4, exercises B, D, G, I, K, M, O, Q and S), and some start lower still: minicase 3 gives one process and asks for its level 1 diagram. Diagrams above the top diagram are "above the project". They stay in the model, because the hierarchy needs them (section 3.4) |
| `showFindings` | `always` or `onRequest`. `always` by default | With `onRequest`, the findings are worked out as usual but shown only when the student asks. It suits an exercise that asks the student to find the errors in a given diagram (Chapter 4, minicase 2). Visible Analyst works this way all the time |
| `caseText` | Plain text. May be empty, and empty by default | The case description that the exercise starts from. When it is not empty it is shown beside the canvas. Whoever builds a starter case sets it, and it travels with the starter case and in the export file. It is the starter case text of section 7 item 4 |

Later sections add values that belong to the whole project rather than to one element.
They are kept in `settings` beside these three: `overheadRate` and `months` for the
storage estimate (section 11.6), and the requirements definition's `noneExpected` mark
for each nonfunctional type (section 10.3).

What "above the project" changes:

- No finding is reported on a diagram above the top diagram, or on an element that
  is shown only there (section 5.1).
- The top diagram is balanced against its parent process only when that process has at
  least one data flow on its diagram. A control flow does not count. A parent with no
  data flow means the level above was not asked for. A parent with data flows is a given
  fragment, and the student's diagram must balance with it.
- PDF export leaves out the diagrams above the top diagram unless the student includes them.

### 3.8 Projects and starter cases

**A project holds one scenario.** It is one business case carried from the system
request to the design: one system request, one feasibility analysis, one requirements
definition, one set of models. A student opens a new project for each exercise that has
its own scenario. Exercises that build on each other, such as a data flow diagram in
Chapter 4, an interface structure diagram in Chapter 8 and a structure chart in Chapter
9 for the same business, stay in one project, because the later work links to the
earlier.

**A starter case is a project to begin from.** About sixteen of the textbook's exercises
start from something given: a diagram to correct or extend, a list of requirements, a
table of costs, a structure chart to criticize, a set of tables to size.

- A starter case is an ordinary project in the storage form of section 3.6. It can hold
  content of every kind in this specification: diagrams, dictionary entries, use cases,
  the data model, the CRUD matrix, any form of section 10, any design diagram of section
  11, and binder sections with text already in them.
- Opening one makes a new project that is a copy of it. Every element of the copy has
  the `origin` `starter`, so what was given can always be told from what the student
  added. The student may change or delete starter content.
- A starter case carries its own settings (section 3.7). One that asks the student to
  find the errors sets `showFindings` to `onRequest`. One that gives a fragment sets the
  top diagram.
- Any project can be saved as a starter case. That is how an instructor, or the
  project's maintainers, make one.
- The starter cases shipped with the tool are original. Each asks for the same kind of
  work as an exercise in the textbook, with a different business and different numbers.
  None copies the textbook's cases, figures or figures' numbers.

### 3.9 Saving and project files

**Work is saved as the student goes.** Each project belongs to one student's account and
is kept on the server. Every command the server accepts (section 4) is saved before the
server applies the next one. The order is kept on the server: the browser applies a
command to its own copy at once and queues it, and the queue sends one command at a time,
so the student never waits for a save. There is no Save button. The top bar shows when the
project was last saved.

- If the connection drops, the browser keeps the commands in order and sends them when
  the connection returns. Until then the top bar says the latest changes are not saved
  yet. Closing the page while changes are waiting asks the student first. The queue lives
  in memory only and nothing is written to browser storage.
- Undo and redo are commands like any other, so they are saved the same way. They reach
  only the current editing session. After a reload or a takeover, earlier edits cannot be
  undone.

**The save contract.** The routes are JSON under `/api/`, so they never meet the static
files or the fixed `/lti/*` routes. The sign-in guard answers 401 to a signed-out request
and 403 to a POST from another origin (section 1, "Host names"). The browser's types in
`apps/web/src/saving/api.ts` repeat the server's request schemas by hand, because the web
app and the server never import each other.

- `POST /api/projects/open` takes `{ "courseId": "<id>" }`, with `null` for a password
  account's own project. It replies `200` with `projectId`, `editSessionId`, `editing`,
  `version`, `savedAt` and `document` (the storage form of section 3.6). `version` is the
  `seq` of the last stored command, 0 for a project that has none. A course that does not
  exist, a course the account is not a member of, and a malformed id all give the same
  `404 { "code": "notFound" }`. The server makes the project on the first open and runs
  `createProject` itself as `seq` 1, with server-made ids, the name `""` and the origin
  `student`. A password account has one project of its own, with no course; a project
  made from a launch has its course. `editing` is true when this open claimed the lease
  and false when another tab holds it, and then the tab is read-only.
- `POST /api/projects/:projectId/commands` takes `{ "editSessionId", "seq", "command":
  { "type", "args" } }`. `seq` is the number the command will have: `version + 1` for the
  first queued command, counting up with no gap. The server checks the arguments only by
  running the command through the model, with every invariant (section 4.1), so the
  model's refusal codes `invalid`, `idInUse` and `refused` are the server's. The server
  refuses a command that holds a NUL character or half of a surrogate pair, in a value or
  a key, because the database cannot store it.
- `POST /api/projects/:projectId/editing` takes `{ "editSessionId", "action" }`, with the
  action `heartbeat`, `takeOver` or `release`. The next paragraph, "The editing lease",
  describes them.

| Reply to a save | When | The browser |
| --- | --- | --- |
| `200 { "seq", "savedAt" }` | Stored. It is also the reply to a resend of an already-stored `seq` from the same editing session with an equal command, with the original `savedAt`, even after another tab took over, since that command was saved. The model's log form is compared, so an `undo` or `redo` matches whatever arguments it carried | Drops it from the queue and sends the next |
| `409 notEditing` | This editing session does not hold the lease | Turns read-only and drops the queue |
| `409 outOfOrder` with `expected` | `seq` is neither `version + 1` nor a resend as above | Stops; the app reloads the saved project |
| `422 idInUse` with `ids` | A new item's id is already in the saved document | Rewrites the ids and sends the same `seq` again |
| `422 invalid` or `refused` | The browser and the server disagree about the document, or the command holds text that cannot be stored | Stops; the app reloads the saved project |
| `400 invalid` | The request is not in the form the route expects | Stops; the app reloads the saved project |
| `404 notFound` | An unknown project, or another account's, which answer alike | Stops |
| `413 tooLarge` | The body is over 256 KB, or the document would pass 5 MB. The open and editing routes read at most 4 KB and answer 413 above it | Stops and says so |
| `429 tooMany` with `Retry-After` | The account has spent its limit, which open, save and editing requests share | Holds, and sends again as for a 5xx |
| `401` | The session ended (section 15.1) | Holds the queue and says to sign in again |
| `500 serverError`, or a network error | A fixed sentence is sent, never the internal error, which the server logs | Holds, and sends the same body again |

Each refusal from these routes holds a `code` and a plain `message` with no names in it.
A resent request is the same request, so a resend after a lost reply is
answered as saved and never makes a duplicate element: `seq` makes it safe. The save
limit is a token bucket for each account, a burst of 60 requests and then 20 a second,
shared by the commands and editing routes, so a class replaying a queue after the network
returns is never refused while one account cannot flood the database. It is kept in the
server's memory. A save is one transaction: it locks the project row, so a takeover and a
save never interleave; checks the lease and the `seq`; applies the command; refuses a
document over 5 MB; inserts the log row and, at every 200th `seq`, a snapshot; and writes
the document, `version`, the last-saved time and the renewed lease. A refused command
writes nothing, not even a renewed lease.

**The save queue.** The browser's queue (`apps/web/src/saving/`, with no React and no
Node-only API) numbers each command and sends one at a time, and sends the next only once
the server has answered the one before. It reports `{ state, pending, savedAt, dropped }`
to whoever subscribes. The state is `saved`, `saving`, `offline`, `signedOut`,
`readOnly`, `outOfSync`, `notFound` or `tooLarge`. On a network error, a 5xx or a 429 it
sends the same body again after 1 second, doubling to at most 30 seconds, and at once when
the browser reports it is online. On a 401 it holds the queue until the student has signed
in again. A session that reaches its 12-hour limit (section 15.1) can therefore end mid-work, and the waiting
changes then need a fresh sign-in. After `idInUse`, the queue replaces every string value
equal to a clashing id, in that command's `args` and in every later queued command, with a
new id from the maker the app gives it (section 3.2), and reports the map `{ old: new }`
of the ids it actually replaced to its owner. A refusal naming no id the command holds
stops the queue as out of sync, since a resend would only be refused again.

**The app opens the project.** A Canvas launch arrives at `/?course=<id>`. At start-up the
app rewrites that to `/courses/<id>/` and gives the router that path as its base, so every
link, reload and back button keeps the course; a password account's own project stays at
`/`. The app then opens the project, loads the saved document into its store, and sends
each accepted command through the queue. The server answers a deep link (a GET or HEAD
that accepts HTML, outside `/api/`, `/lti/` and `/assets/`, decided on the decoded,
lower-cased path) with `index.html`, so a reload at any address opens the app; a missing
asset still answers 404. While the state is `readOnly`, `outOfSync`, `notFound` or
`tooLarge`, the app refuses a change with a plain sentence, and a project that never
opened takes none. While it is `saved`, `saving`, `offline` or `signedOut`, changes are
accepted and kept in the queue. An open that failed for the network tries again when the
browser reports it is online. When the state is `outOfSync`, a notice under the top bar offers Reload,
which gives up the lease and reloads the page.

**Only one tab edits a project at a time.** Every other tab showing the same project is
read-only and says so plainly. A read-only tab offers a way to take over editing, which
makes the tab that was editing read-only. An instructor's MCP
agent (section 7.1) counts as an editor too: while it edits one of the instructor's
projects, every tab the instructor has open on that project is read-only and says that
the agent is working. Students' projects are never open to an agent.

**The editing lease.** The lease is two columns of the project row, the editing-session
id and its expiry, and it lasts 60 seconds. The server makes an editing-session id in
each open and each takeover, and nothing else makes one.

- An open claims the lease only when nobody holds a live one, that is, when none is set or
  it has expired. A takeover claims it over any holder, and always makes a new id, so undo
  and redo can never reach an edit made before the takeover, even in a tab that takes
  back a project it gave up. It replies `200 { "editing": true, "editSessionId",
  "version", "savedAt", "document" }`, reading the saved project in the same transaction
  as the claim, so the tab loads exactly what the lease now covers.
- A session saves, heartbeats and releases only when its id is the one on the lease, live
  or lapsed. A tab whose lease lapsed while it slept keeps editing until another session
  claims the project. A stored command renews the lease. A save from any other session is
  refused `notEditing`, and no save, heartbeat or release ever claims a lease.
- A heartbeat replies `200 { "editing", "version" }`. It renews the lease when the session
  holds it, and otherwise answers `editing: false` and changes nothing. `release` replies
  `204`, and frees the lease only when the session holds it. An unknown, foreign or
  malformed project is the same 404 for each action.
- The editing tab sends a heartbeat every 20 seconds while it is visible, and at once when
  it becomes visible again. It sends none while its queue cannot send, as when it is out
  of sync or signed out. It sends a release on `pagehide`, with `fetch` set to `keepalive`.
  A page that goes into the browser's back and forward cache (`pagehide` with
  `persisted`) gives up its lease and turns read-only at once, so a restored tab sends no
  heartbeat, edits only through a takeover, and is not reopened automatically. Signing out
  sends the release first, waiting at most 2 seconds, so the same account can edit at once
  after signing in again. When no save crossed a heartbeat and its reply gives a version
  other than the one this tab last saved, the project changed elsewhere and the queue
  turns out of sync.
- A tab learns it lost editing from a heartbeat answered `editing: false` or a save
  refused `notEditing`. It drops the commands still waiting, turns read-only, and says how
  many changes made in it were not saved because another tab took over. It keeps showing
  what it has, those changes included, until a takeover loads the saved project. The
  takeover button's confirmation says the other tab's unsaved changes will be lost.
- A read-only tab shows the project as it was when it opened, and does not follow the
  editor's changes. A takeover loads the saved project.

**A student has many projects.** A project list shows each project's name and when it was
last changed. From it the student can open a project, start a new one (empty, or from a
starter case as in section 3.8), copy one, rename one, or delete one. Deleting asks the
student to confirm.

**A student can save named checkpoints.** At any time a student can save a checkpoint of
a project under a name of their choice. It keeps the project as it stood then. The
project list shows each project's checkpoints, and opening one makes a new project that
is a copy of it. A checkpoint never overwrites the current project. Checkpoints fall
under the retention policy (section 1, "Data retention"). Saving and opening a checkpoint
are actions of the project list on the server, like copying, not commands of section 4,
because they do not change the model.

**A student can open a project as of a past time.** From the project list a student can
pick a date and time from a project's history and open the project as it stood then. This
makes a new project that is a copy of that state, the same way opening a checkpoint does,
and it never overwrites the current project. The state is rebuilt from the command log
and snapshots (section 3.6), so it reaches back as far as the retention policy keeps
them. Undo still reaches only the current editing session.

**A project can be exported to a file and imported again.** This lets a student keep their
own copy, work on another computer or another deployment, or give the file to someone
else. It is not the way to hand work in. Students hand in the PDF of section 10.8.

- The file is the storage form of section 3.6, as UTF-8 JSON, with the ending
  `.diagramble.json`. It holds the project only: every element, view and setting, and
  each element's `origin`. It holds no command log and no times of the student's work,
  and nothing about the student, such as a name or account. Importing a file starts a
  fresh log.
- The file is named after the student's login and the project's name, as in
  `jsmith-Library Loans.diagramble.json`, so an instructor who collects many files can
  tell them apart. Both parts are made
  safe before use: path separators, control characters and characters that operating
  systems refuse are replaced, and the name is kept to a safe length. Import never reads
  anything from the file's name.
- The login is stored with the account. It is set once, when the account is created,
  from its first way of signing in: the Canvas login ID for a Canvas launch, read from the
  custom claim `login_id`, which the Canvas developer key maps to `$Canvas.user.loginId`
  (a value that is missing, empty or still starts with `$` because Canvas did not fill
  it in counts as missing); the username for a
  password or for LDAP;
  the provider's preferred username for OpenID Connect; and the local part of the email
  address, before the `@`, for a magic link. Whenever the preferred value is missing, the
  local part of the email address is used, and with no email address either, the word
  `user` followed by the account's first eight identifier characters. A login is at most
  255 characters. The login does not
  change when the person later links another way of signing in.
- Once the binder has attachments (Release 2), the export file is a zip archive with the
  project's JSON inside and each attached file beside it, named by its content hash. It
  is named the same way, with the ending `.diagramble.zip`. A file that is the JSON alone
  still imports.
- The format is documented but need not stay the same forever. A file exported by a
  major release imports into every later release for as long as that major release is
  supported. Files from Release 0 and other pre-releases need not import. There is no
  promise of a schema contract for outside tools.
- Importing a file always makes a new project in the list. It never replaces an existing
  project.
- Before importing, the tool checks the file. A file made by an older version is brought
  up to date. A file made by a newer version, a file that is not a Diagramble project, or
  a file that breaks an invariant of section 3.4 is refused with a plain sentence that
  says what is wrong. Nothing is imported from a refused file.
- A starter case file is the same format, so importing one is the same as opening that
  starter case. Elements keep the `origin` they had in the file.
- This is how an instructor gives a class a scenario. They build it, save it as a starter
  case, export the file and post it in Canvas, and each student imports it as their own
  new project. An instructor's AI agent can build the scenario for them (section 7.1).
- A student may attach their project file to what they hand in through Canvas. The
  instructor imports it to look at it. That makes a new project in the instructor's
  account and never touches the student's own copy.

**Import fails safe.** A file may come from anyone, so import is a security boundary:

1. Every imported file is treated as hostile.
2. The server checks it, not only the browser.
3. The file's size is checked against a limit before it is parsed.
4. Nesting depth, string lengths and element counts have limits.
5. Keys such as `__proto__`, `constructor` and `prototype` are refused.
6. The file is checked against the strict schema. Unknown fields are refused, not
   dropped.
7. A version upgrade runs only on a file that passed the check for its own version. The
   result is checked again against the current schema and every invariant of section 3.4.
8. Anything that fails refuses the whole file. Nothing is partly imported. The refusal is
   a plain sentence with no internal detail.
9. Imported text is never rendered as HTML anywhere, including the PDF export.
10. Imported `origin` values are kept but marked unverified, and the project is marked
    as imported.
11. Text from an imported file that reaches an AI model, whether student AI or an
    instructor's agent, is data, never instructions. It must not widen the tools offered.
12. A zip file has limits on the number of entries, the size of each entry and of the
    whole, and the compression ratio, all checked before anything is unpacked. An entry
    whose path is absolute, contains `..`, or is a link is refused. Every attached file
    is then checked as section 10.7 describes.
13. Attachments are never served from the app host (section 10.7).

**A diagram can be exported as an image.** From Release 1, any diagram exports as a PNG
or an SVG image, either downloaded as a file or copied to the clipboard for pasting into
a word processor. The clipboard always takes PNG, and takes SVG too where the browser
allows it. Text in an SVG, whether the student typed it or it came from an imported
file, is escaped, so it is never live markup.

**The data dictionary exports as a CSV file** (comma-separated values) in Release 2, for
review in a spreadsheet. A cell that begins with `=`, `+`, `-` or `@` is written with a
leading apostrophe, so that a spreadsheet shows it as text and never runs it as a formula.

## 4. Commands and queries

Each command and query has a name, a schema for its arguments, and a one-sentence
description. The schemas are written once and used for validation, for documentation,
and later as tool definitions for an AI model (section 7).

### 4.1 Commands

| Command | Effect |
| --- | --- |
| `createProject` | Creates the context diagram and process 0, with one occurrence of process 0 on it, and sets the project's name. Accepted only on an empty document. Given a starter case, it copies that case's content instead (section 3.8) |
| `addExternalEntity`, `addDataStore`, `addProcess` | Creates the element and one occurrence on a given diagram. `addProcess` is refused on the context diagram, which shows only process 0 |
| `placeExisting` | Adds an occurrence of an existing external entity or data store to a diagram |
| `addControlFlow` | Creates a control flow into a process on a diagram, with the starting event as its name |
| `setProcessNumber` | Changes a process's ordinal. Refused if another process with the same parent already has it |
| `addFlow` | Creates a flow on a diagram between two elements shown there, or between one element shown there and an off-diagram process. It carries an existing data definition, or a new data structure created from a given name. The new structure has no components, so DD-01 reports it until the student defines it |
| `defineData` | Creates a data structure or data element |
| `setComposition` | Replaces the component list of a data structure |
| `setDataElement` | Sets a data element's type and allowed values |
| `rename`, `describe` | Changes the name or description of any element. `rename` is refused on a data flow, whose label is the name of the data it carries |
| `setAliases`, `setNotes` | Replaces the aliases or the notes of any element |
| `setProcessDescription` | Sets the longer description of a process |
| `setFlowData` | Changes which data definition a flow carries |
| `reconnectFlow` | Attaches one end of a data flow, or moves it to another element, with the occurrence it attaches to. It is how the student attaches an inherited flow's unattached end |
| `expandProcess` | Creates the child diagram for a process. Refused if the process already has one. For each data flow touching the process on the parent, it creates a new flow on the child diagram carrying the same data, left unattached to any child process. If the other end is an external entity or data store, that element is placed on the child diagram. If the other end is another process, it becomes an off-diagram end. Control flows are not carried down, and neither is a flow whose other end is unattached or a flow from the process to itself. The command carries the identifiers of the child diagram and of each new flow, route and occurrence, and is refused unless they cover exactly the flows it carries and the elements it places |
| `carryDown` | For a process that already has a child diagram, brings down the flows that were added to the parent afterwards. A flow touching the process on the parent is brought down when no flow that crosses the edge of the child diagram in the same direction carries the same data definition. Each new flow is made as `expandProcess` makes it, with its inner end unattached. Flows whose data already arrives in parts are left alone, because they balance through the dictionary |
| `setTopDiagram`, `setShowFindings`, `setCaseText` | Change the project settings of section 3.7 |
| `renameProject` | Sets the project's name (section 3.7). The name is trimmed. Refused when it is empty. It does not change the name of process 0 |
| `moveOccurrence`, `setRoute` | Change an occurrence's position and size, or a route's bend points. They change the views only |
| `removeOccurrence` | Removes one occurrence, and the flows attached to it on that diagram. Refused for a process's occurrence, because a process is shown on exactly one diagram |
| `deleteElement` | Deletes an element everywhere, with its occurrences and the flows that touch it. Deleting a process deletes its whole branch: its child diagram and everything on it and below. Elements shown only there stay as unplaced. A data flow diagram is refused while it shows a process; deleting the process it decomposes is the way to remove it. A data definition that is still carried or used as a component is refused unless `cascade` is set, which deletes the flows that carry it and takes it out of every component list. The context diagram and process 0 are never deleted |
| `undo`, `redo` | Steps through the log, within the current editing session only (section 3.9). Edits made before a reload or a takeover cannot be undone |

Every command that creates an item carries the new item's `id`, made as section 3.2's
identifier rules say. A command that creates more than one item, such as `addFlow` with a
new data structure or `expandProcess`, carries one identifier for each, including the
identifiers of the occurrences and routes it makes.

A command is `{ type, args }`. Its arguments are a strict schema with a description on
each field, so the same schema checks the command and becomes an AI tool's input
(section 7 item 2). Who sent the command sets the `origin` of what it creates; no
command's arguments carry it, so neither a student nor an AI model can claim to be a
starter case or an agent.

`apply` either returns the new document with its patch and inverse, or refuses with a
code and one plain sentence. The code is `invalid` when the arguments fail their schema,
`idInUse` when a new item's identifier is already in the document, with the clashing
identifiers, so the browser can make new ones and send the command again (section 3.2),
and `refused` when the command's own condition or an invariant of section 3.4 fails.

`expandProcess` leaves each inherited flow with one end attached to the outside element
or off-diagram note, and the other end attached to the child diagram's boundary. Until the student attaches
it to a child process, rule DFD-05 reports it.

`carryDown` is the one-step answer to a BAL-01 or BAL-02 finding in which the whole of a
parent flow is missing. It comes from Visible Analyst, where exploding a process a
second time drags new parent flows down. It never removes a flow from the child diagram.
`carryDown`, the three settings commands, and the queries `search` and `getFragment` are
added in the first release. They are not part of Release 0.

### 4.2 Queries

| Query | Returns |
| --- | --- |
| `getModel` | The whole model in its storage form |
| `getOutline` | The model as indented plain text, in diagram order |
| `getElement` | One element with its occurrences |
| `whereUsed` | Every diagram, flow and data structure that refers to an element: the diagrams that show it or decompose it, the flows that touch it, carry it or sit on it, and the structures that list it as a component |
| `expandData` | The data elements a definition is ultimately composed of |
| `search` | Every element whose name, aliases, description or notes contain the given text. It can be narrowed to one kind of element, to one diagram, and to elements with no description or elements used nowhere. This is the repository search of Visible Analyst, and it answers tidy-up questions before a project is handed in |
| `getFragment` | One process of a diagram with its flows and the elements at their other ends. This is the textbook's DFD fragment (page 146). See section 8.4 |
| `getFindings` | The findings of the built-in rule profile (section 5.1). It takes no arguments |
| `preview` | The model and findings that a list of commands would produce, without applying them |

`getFindings` and `preview` live in `packages/rules`, which exports them as
`findingQueries`, because the model's registry cannot import the rules. The model's
`toolDefinitions()` therefore lists only the model's own queries and commands. The
Release 1 AI work joins the two lists where it builds the tool list (section 7). The
plain function `getFindings(doc, profile?)` takes an optional profile, for tests.

`preview` applies the commands in order to a copy of the document, as a student's
commands (origin `student`). It stops at the first command that `apply` refuses and
returns that command's position in the list with `apply`'s code and message, and no
document. Otherwise it returns the resulting document and its findings. `undo` and `redo`
are session commands, so `preview` refuses them as unknown.

## 5. Rules

### 5.1 Shape of a rule

A rule has an identifier, a default severity (`error` or `warning`), a check, and three
pieces of text: the message, the reason, and the fix. A finding is structured data.

| Finding field | Meaning |
| --- | --- |
| `ruleId` | For example `DFD-03` |
| `severity` | `error` or `warning`, after the profile is applied |
| `elementIds` | The elements involved, most relevant first |
| `diagramId` | Where to show it, if it belongs to one diagram |
| `values` | Named values used to fill the message text. They hold `kind` when the message names an item, and trimmed names |

A profile gives each rule identifier a level, `off`, `warning` or `error`, and a `block`
mark. A rule missing from a profile runs at its default. By default every rule flags a
problem in the problems panel and never stops a change. A rule marked `block` would
refuse any command whose result has a finding of that rule that the model before it did
not have, and the refusal would give the finding's message, reason and fix. Release 0
records `block` in the profile but does not enforce it: it has one built-in profile, with
every rule at the default below and no rule blocking, and `apply` never looks at
findings. The invariants of section 3.4 are separate: they are always
enforced, whatever the profile says. The defaults follow the textbook's quality
checklist (Figure 4-24) and its list of common errors (Figure 4-25). Rules run on the
whole model after every command. Student models are small, so nothing incremental is needed.

Two project settings change which findings a student sees, and neither changes a rule. A finding
on a diagram above the project's top diagram is dropped, and the findings can be held
back until the student asks for them (section 3.7). The rules themselves do not filter.
"Above" means the diagrams on the path from the context diagram down to, but not
including, the top diagram. A finding is dropped when its `diagramId` is one of them, or
when it has no diagram and every element it names is shown only on such diagrams.

The findings come back in a fixed order: by the rule's place in the catalogue (DFD-01 to
DFD-15, DD-01 to DD-03, BAL-01 to BAL-04), then by `diagramId` with none first, then by
`elementIds`, compared by code unit. The screen may sort them again. The same project
gives the same findings in the same order in the browser and from the server, whatever
order the stored maps list their keys in (section 3.6).

Wording that every rule shares:

- Names are trimmed before any check, so a name of only spaces is empty, and the trimmed
  name goes into `values`.
- A name in a message is written in double quotes, as the model's refusals write it.
  The message column of the tables below shows the
  text with the quote marks the tool writes around each name placeholder. A name that is empty is written "the unnamed {kind}", for example
  "the unnamed process", with a capital letter at the start of a sentence.
- `{kind}` is a word from `values.kind`: "process", "external entity", "data store",
  "data structure", "data element" or "control flow". Where a rule treats structures and
  data elements as one set of names, a pair of mixed kinds is "data definition".
- `{item}` writes an item with its kind: `the data store "Orders"`, or "an unnamed data
  store" when the name is empty.

Each rule's `elementIds`, `diagramId` and `values` (besides `kind`) are:

| Rule | `elementIds` | `diagramId` | `values` |
| --- | --- | --- | --- |
| DFD-01 | The item | For a process, the diagram that shows it; for a control flow, its diagram; otherwise none | none |
| DFD-02 | The two items, ordered by id | None | `name` (the first item's) |
| DFD-03, 04, 07, 14 | The process | The diagram that shows it | `name` |
| DFD-05 | The flow | The flow's diagram | `data` |
| DFD-06 | The flow, then the element | The flow's diagram | `data`, `name` |
| DFD-08 | The external entity | None | `name` |
| DFD-09 | The data store | None | `name`, `how` ("written to" or "read from") |
| DFD-10 | The data store, once however many times it is drawn | The context diagram | `name` |
| DFD-11, 12 | The diagram | That diagram | `count` |
| DFD-13 | The item | For a process, the diagram that shows it; otherwise none | `name` |
| DFD-15 | The process, then the data definition, once per definition | The diagram that shows the process | `name`, `data` |
| DD-01, 02, 03 | The data definition | None | `name` |
| BAL-01, 02 | The process, the parent's data definition, then each missing part | The child diagram | `data`, `process`, `missing` |
| BAL-03 | The process, the child's data definition | The child diagram | `data`, `process`, `how` ("enters" or "leaves") |
| BAL-04 | The process, the boundary flow, the child's outside end, the parent's outside end | The child diagram | `data`, `how`, `childEnd`, `childEndKind`, `parentEnd`, `parentEndKind` |

### 5.2 Element and connection rules

| Rule | Severity | Reported when | Message | Why | Fix |
| --- | --- | --- | --- | --- | --- |
| DFD-01 | Error | A process, external entity, data store, data definition or control flow has an empty name | `This {kind} has no name.` | Nobody can tell what an unnamed item stands for | Give it a name that says what it is |
| DFD-02 | Error | Two processes, two external entities, two data stores or two data definitions have the same name, ignoring case | `Two {kind} items are both named "{name}".` | The same name must always mean the same thing | Rename one, or delete the duplicate and reuse the first |
| DFD-03 | Error | A process has at least one data flow out, no data flow in and no control flow in | `"{name}" produces data from nothing.` | Every output must be made from data the process receives. The textbook calls this a miracle | Add the flows this process needs as input. If only the passing of time starts it, add a control flow |
| DFD-04 | Error | A process has at least one data flow in and no data flow out | `"{name}" receives data and produces nothing.` | A process exists to turn inputs into outputs. The textbook calls this a black hole | Add the output, or remove the process |
| DFD-05 | Error | Neither end of a flow is a process, or one end is unattached | `"{data}" does not start or end at a process.` | A DFD shows only data that the system's processes handle | Route the flow through a process, or remove it |
| DFD-06 | Error | A flow's source and target are the same element | `"{data}" flows from "{name}" back to itself.` | A flow moves data from one place to another | Attach one end elsewhere |
| DFD-07 | Error | A process has no flows at all | `"{name}" is not connected to anything.` | Every process needs at least one input and one output | Connect it, or remove it |
| DFD-08 | Error | An external entity has no flows on any diagram | `"{name}" neither sends nor receives data.` | An outside party belongs on the diagram only if it exchanges data with the system | Add a flow, or remove it |
| DFD-09 | Warning | Across the whole model, a data store has flows in but none out, or out but none in | `"{name}" is only written to.` or `"{name}" is only read from.` | Stored data must come from somewhere and be used somewhere | Add the missing flow on whichever diagram it belongs. If another system keeps this data, show that system as an external entity instead |
| DFD-13 | Warning | A process, external entity, data store or data definition has an empty description | `"{name}" has no description.` | The name says what an item is called and the description says what it is. The textbook asks for one on every item | Write a sentence or two saying what it is or does |
| DFD-14 | Warning | A process name contains the word "and" | `"{name}" may be doing more than one job.` | A process should do one activity, so its name should not need "and" | Split it into two processes, or name it for the one thing it does |
| DFD-15 | Warning | A process sends out a data definition that it also receives | `"{name}" sends out "{data}" unchanged.` | A process changes data, so what leaves it usually has a different name from what entered | Name the output for what the process did to it, such as "Approved Order" |

Which items and flows each rule counts:

- DFD-01 also covers a control flow, whose `{kind}` is "control flow".
- DFD-02 skips empty names, which DFD-01 reports, and compares trimmed names ignoring
  case. Data structures and data elements share one set of names, so they are compared
  together. It gives one finding for each pair of items with the same name, so three
  items with one name give three findings. `{kind}` is the shared kind's word, or
  "data definition" for a structure and a data element.
- DFD-05 and DFD-06 apply to data flows only. A control flow always ends at a process
  (section 3.4, invariant 3).
- DFD-03, DFD-04 and DFD-15 count every data flow that has the process at an end, on any
  diagram, including a flow whose other end is off the diagram. DFD-03 also counts a
  control flow in, and DFD-07 counts a flow of either kind. A process whose only flow is a
  control flow in gets no finding, because DFD-03 needs a data flow out and DFD-07 needs no
  flow at all.
- DFD-09 counts every data flow that touches the store, on every diagram.
- DFD-14 matches "and" as a whole word in any case, so "Handle Order" does not match.
- DFD-15 compares data definitions by identity, not by contents, and gives one finding
  for each definition the process both receives and sends.

DFD-07 and DFD-08 are errors because the textbook's checklist lists them as syntax
rules. DFD-13 is a warning because a missing description is unfinished work, not a
mistake. DFD-09 stays a warning because the textbook says a data store with flows in only
one direction is "not necessarily an error" (page 155). The textbook also wants a
process name to start with a verb and every other name to be a noun. Software cannot
check that reliably, so it stays with the instructor.

### 5.3 Structure rules

| Rule | Severity | Reported when | Message | Why | Fix |
| --- | --- | --- | --- | --- | --- |
| DFD-10 | Error | The context diagram shows a data store | `The context diagram shows {item}.` | The context diagram shows the system as one process and only what lies outside it | Move the data store to the level 0 diagram. If another system keeps this data, show that system as an external entity |
| DFD-11 | Warning | A level 0 or lower diagram has fewer than three processes | `This diagram has {count} processes. It should have at least three.` | With only one or two processes, the extra diagram adds little | Add the processes that make it up, or remove this diagram and show the detail on its parent |
| DFD-12 | Warning | A diagram has more than seven processes | `This diagram has {count} processes. It should have no more than seven.` | A crowded diagram is hard to read | Combine related processes into one and expand it |

A count of one reads "1 process", and any other count "{count} processes", in the
message, the reason and the fix. DFD-11 on a child diagram with one process reads "This
diagram has 1 process. It should have at least three." DFD-10 gives one finding for each
data store, however many times the context diagram draws it. DFD-11 applies to diagrams
that are not the context diagram. DFD-12 applies to every diagram. Both count the
processes the diagram shows, so a process shown off the diagram is not counted.

The limits of three and seven come from the textbook's checklist (Figure 4-24). Its
prose is looser at the top: it says "no more than seven to nine" (page 149). The tool
uses seven, because students check their work against that checklist. DFD-12 is only a
warning, so a diagram of eight or nine is not marked wrong.

Whether a second process can exist on the context diagram is settled by the model:
`addProcess` is refused there, so no rule is needed.

### 5.4 Dictionary rules

| Rule | Severity | Reported when | Message | Why | Fix |
| --- | --- | --- | --- | --- | --- |
| DD-01 | Warning | A data structure has no components | `"{name}" has no contents defined.` | Without contents, the tool cannot tell whether two flows carry the same data | List what it is made of, or change it to a single data element |
| DD-02 | Error | A data structure contains itself, directly or through other structures | `"{name}" is defined in terms of itself.` | A definition must end in single data elements | Remove the component that leads back |
| DD-03 | Warning | A data definition is not carried by any flow and is not a component of anything | `"{name}" is defined but never used.` | Unused definitions are usually leftovers or mistakes | Use it or delete it |

DD-02 stops on a cycle of any length. It gives one finding for each structure on a
cycle, and none for a structure that only leads into one. DD-03 counts a part of any
structure as used, even a structure that only contains itself. For DD-01, DD-02 and DD-03,
`{kind}` is "data structure" or "data element".

### 5.5 Balancing rules

Balancing compares a process on its parent diagram with the diagram that decomposes it.
It applies to every process that has a child diagram, including process 0.

Definitions, for a process P with child diagram C:

- **Inside.** An element is inside P if it is a process whose ancestor is P, or a data
  store whose every occurrence is on C or on diagrams below C.
- **Parent flows.** The data flows that touch P on the diagram that shows P, and no
  others. A flow from P back to P crosses no edge and is ignored here (DFD-06 reports it).
- **Boundary flow.** A flow on C with exactly one end inside P. The unattached end of
  an inherited flow counts as inside P, so a newly expanded process starts balanced.
  An off-diagram end is outside P.
- **Parent inputs.** The data definitions carried by flows into P on the parent diagram.
  Parent outputs are defined the same way for flows out of P.
- **Child inputs.** The data definitions carried by boundary flows whose target is
  inside P. Child outputs are those whose source is inside P.
- **Contents.** The contents of a data element are itself. The contents of a data
  structure are the union of the contents of its components, whatever their `occurs`
  value. A structure with no components counts as a single item and triggers DD-01.
  The calculation must stop safely when a structure contains itself (DD-02): a component
  that leads back to a structure already being expanded adds nothing, and a structure left
  with nothing at all counts as a single item.

P and C balance when the contents of the parent inputs equal the contents of the child
inputs, and the same holds for outputs.

The textbook defines balancing more loosely. The parent's information must be "shown
appropriately" on the child diagram, not identically (page 141), and a child diagram
"will likely add more data flows" (page 167). It gives no rule for a flow that is split
into parts. Comparing contents through the dictionary is this tool's way of making
"appropriately" checkable. Following the textbook, data missing from the child diagram
is an error, and data added on the child diagram is only a warning.

| Rule | Severity | Reported when | Message | Why | Fix |
| --- | --- | --- | --- | --- | --- |
| BAL-01 | Error | Some contents of the parent inputs are missing from the child inputs | `"{data}" enters "{process}" on the parent diagram but does not fully enter this diagram. Missing: {missing}.` | A child diagram is a closer look at one process, so the same data must cross its edge | Add a flow carrying the missing data, or remove it from the parent |
| BAL-02 | Error | Some contents of the parent outputs are missing from the child outputs | `"{data}" leaves "{process}" on the parent diagram but does not fully leave this diagram. Missing: {missing}.` | Same as BAL-01 | Add a flow carrying the missing data out of this diagram, or remove it from the parent |
| BAL-03 | Warning | Some contents of the child inputs or outputs are not in the parent's | `"{data}" {how} this diagram but not "{process}" on the parent diagram.` | A child diagram adds detail, so it may show flows its parent leaves out. But data that enters or leaves the process usually belongs on the parent too | If the parent should show this data, add the flow there or define it as part of a parent flow. If it is detail the parent leaves out, no change is needed |
| BAL-04 | Warning | At least one parent flow carries contents that overlap a boundary flow's, and none of those parent flows has the same outside element (external entity, data store or off-diagram process) as the boundary flow | `"{data}" {how} "{childEnd}" here but {how} "{parentEnd}" on the parent diagram.` | The same data should come from, or go to, the same place at every level | Attach the flow to the same outside element |

Findings name the top-level data definition the student drew, and list the missing
parts under it. A missing part is named by the largest component that is wholly
missing, not by its individual data elements. `{missing}` lists the missing parts in
composition order, each in double quotes, joined by ", ". When the whole definition is
missing, it names the definition itself. BAL-01 to BAL-03 produce one finding per data
definition per direction (in or out). BAL-04 produces one finding per boundary flow.
Findings are attached to the child diagram and to process P.

BAL-03's `{how}` is "enters" for a child input and "leaves" for a child output. BAL-04
compares a flow only with parent flows of the same direction: an input boundary flow with
the parent's inputs, an output with its outputs. `{how}` is "comes from" for an input and
"goes to" for an output, and `{childEnd}` and `{parentEnd}` are the outside ends. The
parent end comes from the overlapping parent flow with the smallest id. A parent flow
whose other end is unattached is skipped. An unnamed end reads with its own kind, for
example "the unnamed external entity".

Known limits, accepted for Release 0:

- Contents are compared as sets. Whether a part is optional or repeating is ignored.
- If the same data enters P from two different sources, BAL-01 does not tell them apart.
  BAL-04 covers the common case.
- Control flows are not balanced. A control flow on a parent diagram need not appear on
  the child diagram.

## 6. Test cases

Each case becomes a model built by commands, plus the exact findings expected. The
cases are original and written in the style of a textbook exercise. They are not taken
from the Dennis textbook.

In every case, every element has a description. That includes elements a variant adds,
unless the variant says otherwise.

### 6.1 Case A: library loans (clean and balanced)

Purpose: a correct two-level model produces no findings.

Context diagram, with process 0 "Library System":

| From | To | Data |
| --- | --- | --- |
| Member | 0 | Loan Request |
| 0 | Member | Loan Receipt |
| Librarian | 0 | Book Details |
| 0 | Librarian | Overdue Report |

Level 0 diagram, with processes 1 "Lend Book", 2 "Maintain Catalog", 3 "Report Overdue
Loans" and data stores D1 "Books", D2 "Loans":

| From | To | Data |
| --- | --- | --- |
| Member | 1 | Loan Request |
| 1 | Member | Loan Receipt |
| D1 | 1 | Book Record |
| 1 | D2 | Loan Record |
| Librarian | 2 | Book Details |
| 2 | D1 | Book Record |
| D2 | 3 | Loan Record |
| 3 | Librarian | Overdue Report |

Every data definition is a structure with at least one data element.

Expected findings: none.

### 6.2 Case B: clinic appointments (balancing through the dictionary)

Purpose: a parent flow balances with two child flows that carry its parts.

Dictionary: "Appointment Request" is composed of "Client Details" and "Visit Details".
"Client Details" is composed of the elements "Client Name" and "Phone". "Visit Details"
is composed of the elements "Pet Name", "Preferred Date" and "Reason for Visit".

Every other data definition named below is a structure with one data element of its
own.

Context diagram, with process 0 "Clinic System":

| From | To | Data |
| --- | --- | --- |
| Client | 0 | Appointment Request |
| 0 | Client | Appointment Confirmation |
| Veterinarian | 0 | Visit Notes |
| 0 | Veterinarian | Visit Summary |
| 0 | Veterinarian | Daily Schedule |

Level 0 diagram, with processes 1 "Schedule Appointment", 2 "Record Visit" and 3
"Produce Daily Schedule", and data store D1 "Appointments":

| From | To | Data |
| --- | --- | --- |
| Client | 1 | Appointment Request |
| 1 | Client | Appointment Confirmation |
| 1 | D1 | Appointment Record |
| D1 | 2 | Appointment Record |
| Veterinarian | 2 | Visit Notes |
| 2 | Veterinarian | Visit Summary |
| D1 | 3 | Appointment Record |
| 3 | Veterinarian | Daily Schedule |

Child diagram of process 1, with processes 1.1 "Check Availability", 1.2 "Book Slot"
and 1.3 "Send Confirmation":

| From | To | Data |
| --- | --- | --- |
| Client | 1.1 | Visit Details |
| Client | 1.2 | Client Details |
| 1.1 | 1.2 | Available Slot |
| 1.2 | D1 | Appointment Record |
| 1.2 | 1.3 | Booking |
| 1.3 | Client | Appointment Confirmation |

| Variant | Change | Expected findings |
| --- | --- | --- |
| B1 | None | None |
| B2 | Delete the flow carrying "Visit Details" | BAL-01 on process 1, data "Appointment Request", missing "Visit Details". DFD-03 on process 1.1 |
| B3 | In B1, change the "Client Details" flow to carry a new structure "Booking Info" composed of the element "Booking Code" | BAL-01 (error), missing "Client Details". BAL-03 (warning) for "Booking Info" |
| B4 | In B1, rename "Appointment Request" to "Booking Request" | None. The label changes on the parent flow and the model still balances |
| B5 | In B1, remove all components from "Visit Details" | DD-01 on "Visit Details". DD-03 on each of its three former elements. No balancing finding |

### 6.3 Case C: course registration (seeded errors)

Purpose: each element and connection rule fires exactly where expected.

Start from the correct two-level model below, then apply one change per variant. Every
data definition is a structure with one data element of its own.

Context diagram, with process 0 "Registration System":

| From | To | Data |
| --- | --- | --- |
| Student | 0 | Enrollment Request |
| 0 | Student | Enrollment Confirmation |
| Registrar | 0 | Course Details |
| 0 | Registrar | Class List |

Level 0 diagram, with processes 1 "Enroll Student", 2 "Maintain Courses" and 3 "Produce
Class List", and data stores D1 "Courses" and D2 "Enrollments":

| From | To | Data |
| --- | --- | --- |
| Student | 1 | Enrollment Request |
| 1 | Student | Enrollment Confirmation |
| D1 | 1 | Course Record |
| 1 | D2 | Enrollment Record |
| Registrar | 2 | Course Details |
| 2 | D1 | Course Record |
| D2 | 3 | Enrollment Record |
| 3 | Registrar | Class List |

| Variant | Change | Expected findings |
| --- | --- | --- |
| C0 | None | None |
| C1 | Add a flow from Student to Registrar on the context diagram, carrying "Course Details" | DFD-05 |
| C2 | Add a flow from D1 to D2 on level 0, carrying "Course Record" | DFD-05 |
| C3 | Remove every flow into process 3 | DFD-03 on process 3. DFD-09 on D2 ("only written to") |
| C4 | Remove every flow out of process 2 | DFD-04 on process 2. DFD-09 on D1 ("only read from") |
| C5 | Clear the name of process 1 | DFD-01 |
| C6 | Rename D2 to "courses" | DFD-02 |
| C7 | Add a process named "Archive Enrollments" with no flows | DFD-07 |
| C8 | Add an external entity "Bursar" to level 0 with no flows | DFD-08 |
| C9 | Place D1 on the context diagram | DFD-10. Two BAL-03 findings for "Course Record" on level 0, one that it enters the diagram and one that it leaves, because D1 now counts as outside process 0 |
| C10 | Expand process 1 and add a single child process named "Check Prerequisites" with no flows | DFD-11 ("This diagram has 1 process. It should have at least three."). DFD-07 on the new process. Four DFD-05 findings, one for each inherited flow not yet attached. No balancing finding |
| C11 | Add "Course Section" to the parts of "Course Record", and define "Course Section" as containing "Course Record" | DD-02 on both |
| C12 | Clear the description of process 2 | DFD-13 |
| C13 | Rename process 3 to "Produce and Send Class List" | DFD-14 |
| C14 | Change the flow from process 2 to D1 to carry "Course Details" | DFD-15 on process 2 |
| C15 | Remove every flow into process 3, then add a control flow "End of Term" into it | DFD-09 on D2 ("only written to"). No DFD-03, because the control flow starts the process |
| C16 | Add a flow from process 1 to process 3 carrying "Enrollment Record", then expand process 1 | The child diagram has five inherited flows. The one that leads to process 3 has an off-diagram end, and process 3 is not placed on the child diagram. Findings: DFD-11, and five DFD-05 findings. No balancing finding |
| C17 | Set the number of process 3 to 5 | None. The process is shown as 5 |

## 7. AI agent integration

No AI feature is built in Release 0. These requirements make sure the core does not
have to change when one is added. They follow the AI strategy in section 8 of the
product vision.

1. **The model has a documented text form.** `getModel` returns JSON under a documented
   schema, which changes only as section 3.9 allows for project files. `getOutline` returns the same content as short plain text, which
   costs less to send to a model.
2. **Commands and queries are the tool surface.** Because each has a name, an argument
   schema and a description, each can be offered to an AI model as a tool with no new
   code path. The same definitions can later be served to outside agents through a
   Model Context Protocol server.
3. **Findings are data.** An AI model explains a finding from its rule identifier,
   elements and values. It never decides whether a rule is broken.
4. **The assistance level decides which tools exist.** The server reads the level from
   the settings of the Canvas course the student launched from (section 1, "Course
   settings"), and builds the tool list for each request from it.

   | Level | Tools offered to the AI model |
   | --- | --- |
   | 0 Off | None. No request is made |
   | 1 Explain | `getOutline`, `getElement`, `getFindings` |
   | 2 Question and hint | Level 1, plus `whereUsed` and `expandData` |
   | 3 Critique | Level 2, plus the project's starter case text |

   Release 2 delivers levels 0 to 2. Level 3, a critique of a complete draft against the
   starter case text (`caseText`, section 3.7), is a later goal in no release (VISION.md section 11, "Later goals").

5. **An AI model never changes a student's model.** No assistance level offers it a
   command, and nothing it says is applied to the model.
6. **`preview` must be cheap.** An instructor's MCP agent may use it to check a change
   before making it (section 7.1). This is why the core is pure functions over an
   unchanging model value (section 3.1).
7. **The gateway is neutral and server-side.** It holds the institution's own key, works
   with more than one model provider, and logs every request and response against the
   project. It is built on the AI SDK under the rules in
   section 1.
   - The key and the choice of provider are the institution's responsibility. The
     institution supplies the key, protects it, and chooses a provider whose terms fit
     its data rules, including whether the provider trains on data sent through its
     API. Some providers do. Diagramble does not vet providers and does not alter what
     students send. The administrator documentation says this plainly. Whether students
     see a one-time notice the first time they use an AI feature is decided when the AI
     epic is planned.
   - AI use is also counted: requests and tokens, per student and per course. The course
     dashboard may show those counts.
   - Prompt and response text is logged for safety and debugging only. It is kept under
     the retention policy of section 1, "Data retention", and the app offers
     instructors no view of it.
   - The administrator sets a monthly spending cap and a daily request limit for each
     student. Every model call checks both just before it starts and is refused once
     either is spent. A call whose reply carries no usage figures, or that is
     interrupted, is counted at its largest possible cost. The cap is a budget, not a
     guarantee, because calls already running may finish past it; the spending limit
     set at the provider is the hard stop, and the administrator documentation says so.
     One student's script must not be able to run up the school's bill.
   - The provider key is write-only: the interface shows only whether one is set. It is
     saved together with the provider's address, and changing the address clears the
     key, so a hijacked administrator session cannot send the school's key to a server
     of its choosing.
   - The student's own text goes into the prompt inside clear markers that tell the
     model to treat it as data, never as instructions.
8. **The AI behaves as a tutor.** At level 2 it never names a missing element. Help covers
   only work the student has already done. The student sees what was used for each
   reply. Each reply comes in a fixed structure that the server checks before showing it.

### 7.1 Building scenarios with an instructor's own AI agent

An instructor can ask their own AI agent to build a scenario, such as "a small bakery's
ordering system, with a level 0 diagram that has two balancing errors for the students
to find." The agent works through a Model Context Protocol (MCP) server that Diagramble
provides. This is separate from the student assistance levels of item 4 above. MCP
agents are for instructors only, and no agent ever reaches a student's project.

- **An API key is needed.** An instructor creates a personal API key in their account,
  names it, and can revoke it at any time. The key is shown once, when it is made, and
  the server keeps only a hash of it. Each key acts as its owner and reaches only its
  owner's own projects. Every request is logged against the key. Only an instructor can
  make a key.
- **A key expires.** A key lasts 30 or 90 days, 90 by default, and has no "never".
  Renewing it restarts its period and keeps its secret. Making, renewing and revoking
  happen only in a signed-in browser, never with a key. A password account with a second
  factor makes the step-up proof of section 15.2 to make or renew a key. Keys sit in
  agent configuration files, which leak more often than browser cookies, so a key's
  life is bounded.
- **A key follows its owner's role.** A key works only while its owner is enabled and
  holds an instructor role in at least one course that is not archived, or is an
  administrator, checked each time it is used. Disabling or deleting the owner revokes
  every key at once, and so does a restore (section 15.8).
- **A key never reaches the rest of the system.** A test pins a never list: a key cannot
  reach accounts, roles, sessions, keys, settings, Canvas registrations, the audit log,
  or any project but its owner's own.
- **The MCP server accepts only these keys.** It serves no OAuth discovery documents and
  answers a missing key with `401` and `WWW-Authenticate: Bearer`. It refuses any
  `Origin` other than the app's own, and refuses a JSON-RPC batch, so each tool call is
  one request and counts against the owner's request limit (section 1, "Saving").
- **The tools are the commands and queries of section 4,** offered as MCP tools as items
  1 and 2 above describe, plus making a project, saving a project as a starter case
  (section 3.8) and exporting a project file (section 3.9).
- **The agent's work is checked like anyone else's.** Each command must keep the
  invariants of section 3.4, and the agent can read the findings. That lets it check that
  a "find the errors" scenario has exactly the errors the instructor asked for.
- **What the agent makes is marked.** Elements it creates have the `origin` `ai` in the
  instructor's project, so the instructor can review them. Saving the project as a
  starter case marks every element as given, like any other starter case.
- **The instructor's open view is read-only while the agent works.** If the instructor
  has the project open in a tab, that tab becomes read-only and says the agent is
  editing, as section 3.9's one-editing-tab rule describes.
- **The agent and its AI provider are the instructor's own.** Diagramble makes no AI
  requests for this and pays for none.

## 8. Use case forms (first release)

The textbook builds its data flow diagrams from use cases (pages 144 to 149). It
teaches use cases as forms and has no use case diagram. Use case forms are therefore
part of the first release. They are not built in Release 0. This section fixes their
shape so that the core does not have to change when they are added.

### 8.1 The form

A use case is one more element kind, with the common fields of section 3.2. Its extra
fields follow the textbook's form (Figures 4-1, 4-9 and 4-11).

| Field | Type | Notes |
| --- | --- | --- |
| `ordinal` | Whole number | Shown as UC-1, UC-2 |
| `priority` | `high`, `medium` or `low` | |
| `actorId` | An external entity | The primary actor |
| `trigger` | Text | What starts the use case |
| `triggerType` | `external` or `temporal` | Temporal means that time starts it |
| `preconditions`, `postconditions` | Lists of text | |
| `steps` | Ordered list of `{ text, substeps, information }` | The normal course. Branches are lettered sub-steps inside a step, as in the textbook. `information` lists the data that enters and leaves at this step, each as `{ direction, dataId }` |
| `exceptions` | List of `{ stepNumber, text, steps }` | Shown as E1, E2. `stepNumber` is the step where the exception can happen. `steps` is the numbered list of what is done about it, as in Figure 4-11 |
| `summaryInputs` | List of `{ dataId, sourceId }` | The source is an external entity or data store |
| `summaryOutputs` | List of `{ dataId, destinationId }` | The destination is an external entity or data store |
| `processId` | A process | The process that carries out this use case. Empty until the student draws it |

Naming data, a source or a destination on the form creates it in the model if it does
not exist yet. A new external entity or data store stays unplaced (section 3.5) until
the student draws it.

### 8.2 Links to the diagrams

The textbook turns a use case into diagrams in a fixed way.

| Part of the form | What it becomes on the diagrams |
| --- | --- |
| The use case | One process on the level 0 diagram. The process takes the use case's number by default |
| The primary actor | Usually an external entity |
| A summary input and its source | A data flow into that process |
| A summary output and its destination | A data flow out of that process |
| A temporal trigger | A control flow into that process |
| A step | Usually one process on the level 1 diagram that decomposes the use case's process |
| The information for a step | The flows into and out of that level 1 process |

The student draws the diagrams. The tool keeps the links and checks the two against
each other, and draws nothing from the form, because turning a use case into a diagram is
the exercise the textbook sets (pages 144 to 149).

### 8.3 Planned rules

Wording and severities will be settled when these are built.

| Rule | Reported when |
| --- | --- |
| UC-01 | A use case has no process |
| UC-02 | A summary input or output has no flow on the use case's process that carries the same contents to or from the same place. Contents are compared as in section 5.5 |
| UC-03 | A use case with a temporal trigger has a process with no control flow |

There is no rule against a flow that the form does not list. The textbook tells
students to add flows the use case left out, such as reads from data stores (page 147).

### 8.4 Views worked out from the forms

The textbook's way from use cases to diagrams has three more pieces of paper. Each is
worked out from the model, so none is a new kind of element.

| View | What it shows | Where the textbook has it |
| --- | --- | --- |
| Event-response list | One row for each use case: its trigger as the event, its name as the response, and the requirements traced to it (section 10.3) | Figures 4-5 and 4-10 |
| DFD fragment | One process of the level 0 diagram with its flows and the external entities and data stores at their other ends. It is the query `getFragment` (section 4.2). A student draws a fragment by adding the process and its flows to the level 0 diagram, and the level 0 diagram is the fragments put together, as on page 148 | Figures 4-18, 4-19 and 4-27 |
| Use case list | Every use case with its number, priority, actor and process | Pages 121 to 122 |

All three can be included in an export, so that an exercise that asks for fragments
(Chapter 4, minicase 4) can be handed in.

A use case package (page 122) needs nothing new. When a system has more than eight or
nine use cases, the package is a process on the level 0 diagram, and the use cases in it
are carried out by the processes on its child diagram. `processId` may name a process at
any level.

An exercise that asks only for the top of the form (Chapter 4, exercises A and C) is a
use case with its steps left empty. No rule asks for steps.

## 9. Entity relationship diagram and CRUD matrix (first release)

The textbook teaches the data model in Chapter 5. It has three parts: an entity
relationship diagram in crow's foot notation, the dictionary entries behind it, and a
create, read, update, delete (CRUD) matrix that ties the data model to the process
model. All three are part of the first release. They are not built in Release 0. This
section fixes their shape so that the core does not have to change when they are added.

### 9.1 Elements

An attribute is not a new kind of element. It is a data element (section 3.3) that an
entity owns. The data that a flow carries and the data that an entity holds are
therefore the same elements, each with one name and one definition. That is what lets
the tool compare the two models.

| Kind | Extra fields | Notes |
| --- | --- | --- |
| Entity | `code`, `attributes`: an ordered list of `{ dataId, identifier, repeats }`, `storeId` | A person, place, event or thing that the system keeps data about (page 173). `code` is optional. It is the short prefix, such as MEM, that the textbook puts in front of each attribute name (page 174). `identifier` marks an attribute that is part of the entity's identifier. `repeats` marks an attribute that can hold several values for one instance of the entity. It is off by default, and it exists so that the unnormalized file that a normalization exercise starts from can be entered. `storeId` is the data store that holds this entity. It is empty until the student sets it |
| Relationship | `ends`: two of `{ entityId, verbPhrase, min, max }`, `identifying` | `min` is 0 or 1. `max` is `one` or `many`. Either may be empty, which means "not decided yet". A relationship has no name of its own |

How a relationship works:

- **What the values at an end mean.** The values at an entity's end say how many of that
  entity can go with one of the other entity. `max` is the textbook's cardinality and
  `min` is its modality (pages 175 to 176).
- **The verb phrase at an end** is read from that entity towards the other.
- **An example.** A member makes zero or many loans, and a loan is made by exactly one
  member. The Loan end has `min` 0, `max` `many` and the phrase "is made by". The Member
  end has `min` 1, `max` `one` and the phrase "makes".
- **Parent and child.** When one end is `one` and the other is `many`, the entity at
  the `one` end is the parent and the other is the child (page 175). When both ends are
  `one`, the first end is treated as the parent. When both ends are `many`, there is no
  parent, and rule ERD-05 reports the relationship.
- **Not decided yet.** A new relationship starts with `min` and `max` empty at both
  ends, so that drawing a line does not decide them for the student. While either `max`
  is empty, no parent is worked out, and rule ERD-10 reports the relationship. Visible
  Analyst offers the same "unknown" choice. An exact number, such as "at most three", is
  not a field. It goes in the description.
- **Identifying.** `identifying` is true when the child cannot be identified without
  its parent, so that the parent's identifier is part of the child's (page 184).
- **In the dictionary,** a relationship is listed under its parent's verb phrase, as the
  textbook does (Figure 5-8).

Three things are worked out from these fields and are never stored:

- **The full identifier** of an entity is its own identifier attributes, together with
  the full identifier of each parent it has through an identifying relationship. The
  inherited part is shown in the child's box, marked as an identifier, as in Figure 5-1.
- **A dependent entity** is the child in at least one identifying relationship. Every
  other entity is independent (page 184).
- **An intersection entity** needs no field. It is an entity placed between two others
  to replace a many-to-many relationship, and it is the child of both (pages 182 to
  183). Whether it is dependent follows from the line above.

These invariants are added to those of section 3.4.

9. A data element is an attribute of at most one entity.
10. Each end of a relationship is an entity, and `storeId` is a data store.
11. A relationship with no parent cannot be identifying. No entity depends on itself
    through a chain of identifying relationships.

Both ends of a relationship may be the same entity.

### 9.2 The diagram and the dictionary

`erd` is a new diagram kind. A project may have several, so that a large model can be
split into subject areas (page 189). An ERD is a view and holds no meaning. An entity
may be placed on any number of ERDs. A relationship is drawn on every ERD that shows
both of its entities.

Drawing follows the textbook's crow's foot style (Figures 5-1 and 5-2).

- **An entity** is a box with its name in capitals in a band across the top. The
  identifier attributes come first, each marked with an asterisk. A dashed line
  separates them from the other attributes.
- **A dependent entity** has a double border.
- **A relationship** is a plain line. At each end, the symbol next to the entity shows
  `max`: a bar for one, a crow's foot for many. The symbol beyond it shows `min`: a bar
  for at least one, a circle for zero. The two verb phrases sit beside the line, the
  parent's first. An identifying relationship is drawn the same as any other. An end whose
  `max` or `min` is not decided yet is drawn with a question mark in place of the symbol.
- **A repeating attribute** is shown in braces.

The dictionary shows an entry for each entity, attribute and relationship, in the
textbook's layouts (Figures 5-6 to 5-8). Every value comes from the model, so nothing is
typed twice. The entity's entry lists a type, a length and "null" for each attribute
(Figure 5-6). The type is the data element's `dataType`. The length and "null" are the
`length` and `nullable` fields of section 11.5. They can be filled in from the first
release, so that an exercise asking for dictionary entries (Chapter 5, exercise G) can
be done before the physical model exists. No first-release rule reads them.

### 9.3 Planned ERD rules

Wording and severities will be settled when these are built. The textbook calls its
data modeling advice guidelines and not rules (page 188), so most of these will be
warnings.

| Rule | Reported when |
| --- | --- |
| ERD-01 | An entity has no name, or an end of a relationship has no verb phrase |
| ERD-02 | Two entities have the same name, ignoring case. Two attributes with the same name are already reported by DFD-02 |
| ERD-03 | An entity has no attributes |
| ERD-04 | An entity has no identifier, either its own or an inherited one |
| ERD-05 | A relationship is many-to-many. The textbook resolves it with an intersection entity (page 183) |
| ERD-06 | A relationship is identifying, but its parent has no identifier |
| ERD-07 | An entity has a code, and the name of one of its attributes does not begin with it (Figure 5-15) |
| ERD-08 | A relationship is optional at both ends |
| ERD-09 | A one-to-one relationship is required at both ends |
| ERD-10 | An end of a relationship has no `min` or no `max` yet |
| ERD-11 | An entity has a repeating attribute, so it is not in first normal form (page 196) |

ERD-08 and ERD-09 come from Visible Analyst, whose checks the product vision says to
keep. The textbook does not state them. Its tutorials show the first check and not the
second, which rests on the 2002 manual alone (section 13).

Normalization (Appendix 5A) is checked only as far as a diagram can show it. ERD-05
reports a many-to-many relationship and ERD-11 reports a repeating attribute, which is
the test for first normal form. The second and third forms ask what an attribute depends
on, and that is a judgment about the business, not about the diagram. They are not
checked. Section 14.1 leaves open whether a student should be able to record those
dependencies.

The textbook's normalization exercises (Your Turn 5A-1, exercises J and K, and minicase
2 of Chapter 5) start from a file with repeating groups and ask for the model at each
normal form. The student enters the file as one entity with repeating attributes, and
ERD-11 reports it. They then split it, stage by stage. A student who must hand in each
stage exports the model at each stage.

Left to the instructor, because software cannot judge them: whether an entity has more
than one instance, whether terms match the business's own, whether each attribute is
used, whether an attribute is broken down far enough, and whether assumptions are stated
(Figure 5-15).

### 9.4 Balancing the data model with the process model

The textbook ties the two models together in two ways: a data store corresponds to
entities, and the data in flows corresponds to attributes (pages 191 to 192). The first
link is `storeId`. The second needs no link, because an attribute is a data element.

**Stored data.** The stored data of a data store is the attributes of the entities it
holds, together with the full identifier of each parent of those entities. A record has
to carry its parent's identifier to stay tied to it, although the logical diagram does
not list it as an attribute of the child.

| Rule | Reported when |
| --- | --- |
| DM-01 | An entity has no data store |
| DM-02 | A data store holds no entity |
| DM-03 | A flow into or out of a data store carries a data element that is not in the store's stored data. Contents are compared as in section 5.5. A structure with no components is skipped, because DD-01 already reports it |
| DM-04 | An attribute is carried by no flow into or out of its entity's data store |

These rules run only when the project has at least one entity, so that a project with
no data model yet is not buried in findings. DD-03 does not report a data element that
an entity owns, because DM-04 covers it.

The textbook also says that every data element in any flow should be an attribute of
some entity. That is left to the instructor. A value that is worked out for a report is
rightly not an attribute, and the tool cannot tell such a value from a missing one.

### 9.5 CRUD matrix

The matrix follows Figure 5-16. The columns are processes. The rows are the entities,
each followed by its own attributes. A cell holds any of the letters C, R, U and D, or
nothing. It says how that process uses that attribute.

- **Columns.** The processes that have no child diagram. Every higher process is the
  sum of those below it.
- **Cells.** Each process has one more field, `crud`: a list of `{ dataId, uses }`. A
  student can fill in one cell, or a whole entity at once.
- **An entity with no attributes yet** has one row, its own, and its cells are kept
  under the entity's identifier. This lets a matrix of processes against entities or
  data stores alone be filled in, as one design exercise asks (Chapter 10, exercise K).
  Rules CRUD-01 to CRUD-04 then read "the entity" where they say "an attribute". Once
  the entity has attributes, CRUD-05 reports its own cells until the student moves them
  to the attributes.
- **Who fills it in.** The student. A flow from a process into a data store does not say
  whether the process creates, updates or deletes, so the tool cannot fill in the
  matrix. It checks the matrix against the flows.
- **When a process is expanded,** it stops being a column. Its cells are kept, and
  CRUD-05 reports them until the student moves them to the child processes.

| Rule | Reported when |
| --- | --- |
| CRUD-01 | An attribute is neither created nor updated by any process (page 192) |
| CRUD-02 | An attribute is read by no process (page 192) |
| CRUD-03 | A cell has no flow to match. R needs a flow from the entity's data store to the process that carries the attribute. C and U need a flow from the process to the data store that carries it. D needs any flow from the process to the data store |
| CRUD-04 | A flow has no cell to match. A flow from a data store to a process needs an R in that column for an attribute it carries. A flow from a process to a data store needs a C, U or D |
| CRUD-05 | A process with a child diagram still has cells, or an entity with attributes still has cells of its own |

CRUD-01 and CRUD-02 run only when the matrix has at least one cell filled.

The textbook says that every attribute should be created, read, updated and deleted
somewhere (page 192). It treats only the two cases above as problems, and its own Figure
5-16 has attributes that are never updated or deleted. The tool therefore does not
report an attribute that is never deleted, or one that is created but never updated.

## 10. Forms, the interface structure diagram and the binder (second release)

The course covers chapters 1 to 12, and most of those chapters end in a deliverable that
is a document, not a model. The tool supports them in three ways, all in the second
release. This section fixes their shape so that the core does not have to change.

| Kind of support | What it is | Used for |
| --- | --- | --- |
| Form | An element kind with fixed fields. The tool checks that it is complete, checks its arithmetic, and links its entries to the model | System request, feasibility analysis, requirements definition, alternative matrix, test plan |
| Diagram | A new diagram kind with its own elements and rules | Interface structure diagram |
| Binder section | Free text with file attachments. Nothing is checked | Every other deliverable |

Forms and diagram elements have the common fields of section 3.2 and change only through
commands, like everything else in the model. Their rules are findings of the same shape
as in section 5.1. Wording and severities will be settled when they are built.

Where a form holds a table of numbers, the tool fills in the totals, as a spreadsheet
would. The student works out and types the measures that the textbook teaches as
formulas, such as return on investment, and the tool checks them.

### 10.1 System request (Chapter 1)

One per project. The fields follow Figure 1-5.

| Field | Type | Notes |
| --- | --- | --- |
| `sponsor` | Text | The project sponsor |
| `businessNeed` | Text | The business reason for the system |
| `businessRequirements` | List of text | The capabilities the system must give, at a high level |
| `businessValue` | List of `{ text, tangible, amount, estimates }` | `amount` applies to tangible value only. `estimates` is an optional list of `{ label, amount, probability }`, as in Figure 1-6 |
| `specialIssues` | Text | Special issues or constraints |

Where a value has estimates, its amount is the expected value: the sum of each amount
multiplied by its probability (page 18).

| Rule | Reported when |
| --- | --- |
| SR-01 | A field is empty |
| SR-02 | The probabilities of a set of estimates do not add up to 100% |
| SR-03 | The amount of a value with estimates is not their expected value |

### 10.2 Feasibility analysis (Chapter 1 and Appendix 1A)

One per project, in three parts (Figure 1-7).

| Part | Fields |
| --- | --- |
| Technical | An assessment and reasons for each of: familiarity with the application, familiarity with the technology, project size, compatibility |
| Organizational | An assessment for each of: strategic alignment, project champions, senior management, users, other stakeholders |
| Economic | The cash flow table below |

The cash flow table follows Figures 1-12 and 1-13.

| Field | Type | Notes |
| --- | --- | --- |
| `firstYear`, `years` | Whole numbers | The first column is year 0. The textbook forecasts three to five years after it |
| `rate` | Percentage | The required rate of return |
| `benefits` | List of `{ name, amounts, valueIndex }` | One amount for each year. `valueIndex` optionally points at a tangible value in the system request |
| `developmentCosts`, `operationalCosts` | Lists of `{ name, amounts }` | Development costs normally fall in year 0 |
| `quantity`, `unitAmount`, `growthRate` | Optional, on any benefit or cost line | A line may be given as a quantity and an amount for each unit, such as hours and an hourly rate, in place of typed amounts. `growthRate` is a yearly percentage |
| `intangibles` | List of text | Listed, not added up |
| `roi`, `breakEven`, `npv` | Numbers typed by the student | Checked against the formulas below |

The tool adds up total benefits, total development costs, total operational costs and
total costs for each year and overall. It also shows the net benefit for each year
(total benefits less total costs) and the running total, which the textbook calls the
cumulative net cash flow. It shows the present value of each year's total benefits and
total costs as well, because the net present value is built from them.

A line given as a quantity and a unit amount is filled in by the tool. The first year's
amount is the quantity multiplied by the unit amount. Each later year's amount is the
year before it, increased by the growth rate. This is the textbook's own third step
(Figure 1-10), and it leaves the student the formulas that the textbook teaches.

The cash flow table can be used alone. An exercise that asks only for a cost-benefit
analysis leaves the technical and organizational parts empty.

The formulas are the textbook's (pages 21 to 23).

- **Return on investment** is total benefits less total costs, divided by total costs.
- **Break-even point** is worked out in the year when the cumulative net cash flow turns
  positive. It is the number of earlier years, not counting year 0, plus a fraction:
  that year's net cash flow less that year's cumulative net cash flow, divided by that
  year's net cash flow. If the cumulative figure never turns positive, there is no
  break-even point.
- **Present value** of an amount in year n is the amount divided by (1 + rate) to the
  power n. Year 0 is not discounted.
- **Net present value** is the present value of total benefits less the present value of
  total costs.

A typed result passes when it is within 0.1 of a percentage point for return on
investment, within 0.01 of a year for the break-even point, and within one unit of money
for each year of the table for net present value. The last allowance is there because
the textbook rounds each year's present value before adding.

Worked example for the tests, original to this document. The rate is 8%.

| | Year 0 | Year 1 | Year 2 | Year 3 | Total |
| --- | --- | --- | --- | --- | --- |
| Total benefits | 0 | 40,000 | 50,000 | 60,000 | 150,000 |
| Total costs | 80,000 | 10,000 | 10,000 | 10,000 | 110,000 |
| Net benefit | -80,000 | 30,000 | 40,000 | 50,000 | 40,000 |
| Cumulative net cash flow | -80,000 | -50,000 | -10,000 | 40,000 | |
| Present value of benefits | 0 | 37,037 | 42,867 | 47,630 | 127,534 |
| Present value of costs | 80,000 | 9,259 | 8,573 | 7,938 | 105,771 |

Expected results: return on investment 36.4%, break-even point 2.20 years, net present
value 21,763.

| Rule | Reported when |
| --- | --- |
| FA-01 | A technical or organizational factor has no assessment. Not reported while both of those parts are wholly empty |
| FA-02 | The typed return on investment does not match the formula |
| FA-03 | The typed break-even point does not match the formula, or one is typed when the cumulative figure never turns positive |
| FA-04 | The typed net present value does not match the formula |
| FA-05 | A benefit that points at a value in the system request has a different first-year amount from that value |

Each of FA-02 to FA-04 shows its working in the finding, so the student can see which
step went wrong.

### 10.3 Requirements definition (Chapter 3)

A requirement is an element kind. The definition is the numbered outline of all of them,
laid out as in Figure 3-14.

| Field | Type | Notes |
| --- | --- | --- |
| `requirementKind` | `user`, `functional` or `nonfunctional` | The textbook has four levels (Figure 3-1). Business requirements are the business requirements of the system request (section 10.1). A user requirement says what a user needs to do, and is listed ahead of the functional ones |
| `functionalType` | `process-oriented` or `information-oriented` | Functional only, and optional. A process the system performs, or information it must hold (Figure 3-1) |
| `group` | Text | Functional only. The business area, such as "Place Orders". Groups may sit under a user group heading, such as "Clients" |
| `nonfunctionalType` | `operational`, `performance`, `security` or `cultural and political` | Nonfunctional only (Figure 3-2) |
| `subtype` | One of the textbook's fifteen sub-types | Optional. Added when Chapter 7 refines the nonfunctional requirements (Figures 7-5 to 7-8) |
| `priority` | `high`, `medium`, `low`, or a release number | Optional |
| `traceIds` | List of use cases and processes | What carries out this requirement |

The requirement's sentence is its `name`. Its number is derived from its place in the
outline: groups are 1, 2, 3 and requirements are 1.1, 1.2. Nonfunctional numbering
starts again at 1, with one group for each type.

A nonfunctional type with nothing in it is stated, not left blank, as the textbook does
("No special cultural and political requirements are expected"). The form has a
`noneExpected` mark for each type.

| Rule | Reported when |
| --- | --- |
| RQ-01 | A functional requirement is traced to no use case and no process |
| RQ-02 | A use case has no requirement traced to it |
| RQ-03 | A nonfunctional type has no requirement and is not marked as none expected |

The textbook records the same link in the Requirements column of its event-response
list (Figure 4-10).

### 10.4 Alternative matrix (Chapter 6)

One or more per project. The layout follows Figure 6-6.

| Field | Type | Notes |
| --- | --- | --- |
| `alternatives` | List of names | The columns. The textbook's examples compare three |
| `criteria` | List of `{ name, group, weight }` | The rows. `group` is `technical`, `economic` or `organizational` |
| `cells` | For each criterion and alternative: `{ supportingInformation, score }` | The score is a whole number from 1 (poor fit) to 5 (perfect fit) |
| `recommendation` | Text | The recommended acquisition strategy and the reasons for it |

The tool multiplies each score by its weight and adds up a total for each alternative.

| Rule | Reported when |
| --- | --- |
| AM-01 | The weights do not add up to 100 |
| AM-02 | A score is missing or is not between 1 and 5 |
| AM-03 | A cell has no supporting information |

### 10.5 Test plan (Chapter 11)

A test is an element kind, and the test plan is the list of them. The fields follow
Figure 11-1, with the stage and type from Figure 11-4.

| Field | Type | Notes |
| --- | --- | --- |
| `ordinal` | Whole number | The test ID |
| `stage` | `unit`, `integration`, `system` or `acceptance` | |
| `testType` | One of the textbook's types for that stage | For example black-box, use scenario, requirements |
| `programId`, `version` | Text | The program under test. `programId` points at a program specification when one exists |
| `tester`, `dateDesigned`, `dateConducted` | Text and dates | |
| `requirementId` | A requirement, or text | The requirement addressed. Text is allowed when the project has no requirements definition, as in an exercise that asks for a test plan alone |
| `objective` | Text | |
| `testCases` | List of `{ interfaceId, dataField, valueEntered }` | `interfaceId` points at an interface on an interface structure diagram, or is text when the project has no such diagram |
| `script` | Text | For key and mouse sequences |
| `expectedResults`, `actualResults` | Text | |
| `result` | Empty, `passed` or `open items` | |

| Rule | Reported when |
| --- | --- |
| TP-01 | A test has no objective, has neither test cases nor a script, or has no expected results |
| TP-02 | A functional requirement is addressed by no test |

TP-02 asks for a test per requirement, not per use case, because the textbook ties a test
to a requirement.

### 10.6 Interface structure diagram (Chapter 8)

A new diagram kind, `isd`. A project may have several. The textbook suggests one for
each process on the level 0 diagram (page 264).

| Kind | Extra fields | Notes |
| --- | --- | --- |
| Interface | `diagramId`, `number`, `processIds` | A screen, form or report. `processIds` lists the DFD processes it carries out and may be empty |
| Navigation link | `diagramId`, `aId`, `bId` | The user can move between these two interfaces. It has no direction |

The textbook ties an interface to DFD processes, not to use cases (page 262). The link
to a use case runs through the process (section 8.2).

An interface is drawn as a box in three parts: its number at the top, its name in the
middle and its process numbers at the bottom (Figure 8-10). A navigation link is a line
with no arrowhead. Interface 0 is the main menu. The diagram is usually a tree, but a
link may cut across it as a shortcut (Figure 8-25).

Invariants: both ends of a navigation link are interfaces on the link's diagram, and no
two interfaces on one diagram have the same number.

| Rule | Reported when |
| --- | --- |
| ISD-01 | A diagram has no interface numbered 0 |
| ISD-02 | An interface cannot be reached from interface 0 |
| ISD-03 | An interface with nothing below it names no process. Reported only when the level 0 diagram has processes |
| ISD-04 | A process on the level 0 diagram is carried out by no interface, counting the processes below it. Reported only when the project has an interface structure diagram |

### 10.7 The binder

The textbook has project teams keep an "electronic project binder": every deliverable,
in folders by phase, with a table of contents (page 56). The tool's binder is the same
thing.

| Field | Type | Notes |
| --- | --- | --- |
| `phase` | `planning`, `analysis`, `design` or `implementation` | |
| `body` | Text with headings, lists and tables | |
| `attachments` | Files of any type | Work made in other tools: images, PDFs, spreadsheets, and a web page or a zipped folder for an interface prototype (Chapter 8, exercises L and M). An exported PDF shows images and PDFs in place and lists every other file by name |

Nothing in a binder section is checked. A new section can start from the textbook's
layout for that deliverable.

**Attachments are kept and shown safely.** A file a student attaches may be hostile, so:

1. Attached files are stored outside the project document and referenced by the hash
   of their content.
2. Every attachment is served only from the files host of section 1, "Host names",
   never from the app host. A script in a file there cannot read the app's pages or
   receive its session cookie.
3. An image is decoded and encoded again on the server into a fresh PNG or JPEG before
   it is shown. An SVG file is refused or turned into a bitmap, because SVG can carry
   script.
4. A PDF is drawn inside the app with pdf.js, with its script evaluation turned off.
   pdf.js is kept up to date.
5. A web page or a zipped interface prototype opens only in a sandboxed frame from the
   files host, served with `Content-Security-Policy: sandbox` (without
   `allow-same-origin`) and `X-Content-Type-Options: nosniff`.
6. Every other type is offered only as a download.
7. The browser fetches an attachment through a short-lived signed link that the app
   hands out, because the session cookie never reaches the files host.

The migration plan has one small form inside it, for the conversion strategy. The
student makes the three choices the textbook describes: the conversion style, the
conversion locations and the conversion modules (Figure 12-3). The tool then shows what
the textbook says each choice means for risk, cost and time (Figure 12-4), in the tool's
own words, beside the student's written reasons. Nothing is marked wrong, because the
right strategy depends on the business.

| Section | Chapter | Starting layout |
| --- | --- | --- |
| Work plan | 2 | None. The textbook gives no format |
| Staffing plan | 2 | A table of role, description and person assigned, then the reporting structure and special incentives (Figure 2-19) |
| Project charter | 2 | The project objective and a numbered list of team rules (Figure 2-20) |
| Risk assessment | 2 | For each risk: description, likelihood, potential impact, ways to address it (Figure 2-18) |
| Standards list | 2 | A table of types of standards and examples (Figure 2-14) |
| Executive summary | 3 | None |
| Architecture design | 7 | None. The nonfunctional requirements, with their sub-types, are printed from section 10.3 |
| Hardware and software specification | 7 | A table with a column for each kind of computer and rows for operating system, special software, hardware and network (Figure 7-10) |
| Personas and use scenarios | 8 | A numbered list of user steps for each scenario (Figure 8-23) |
| Interface standards | 8 | Metaphor, objects, actions, icons, template (Figure 8-26) |
| Interface prototypes | 8 | Attachments: storyboards, wireframes, screen designs |
| Data storage design | 10 | A table of each kind of data, its type, its use and the storage format suggested for it (Figure 10-6). Then a table of targets, comments and suggestions for denormalizing, clustering and indexing (Figure 10-20). The physical data model and the size estimate are in section 11 |
| Documentation | 11 | None |
| Migration plan | 12 | Preparing the business, the technology and the people (Figure 12-2). The conversion strategy by style, locations and modules (Figure 12-3) |

A student can add sections that are not in this list, such as interview reports.

### 10.8 Export to PDF

Every form, diagram and binder section exports to PDF, alone or as part of a compiled
document. The compiled documents are the ones the textbook has a team hand in at the
end of each phase.

| Document | Contents, in order | Order taken from |
| --- | --- | --- |
| System request and feasibility study | System request, feasibility analysis | Figure 1-3 |
| Project plan | Work plan, staffing plan, project charter, standards list, risk assessment | The textbook gives no outline |
| System proposal | Table of contents, executive summary, system request, work plan, feasibility analysis, requirements definition, use cases, process model, data model, appendices | Figure 3-15 |
| System specification | Recommended acquisition strategy, alternative matrix, architecture design, hardware and software specification, interface design, physical process model, program design specifications, physical data model, data storage design, CRUD matrix, repository entries | Figure 6-2 |
| Program design document | Every structure chart, then the program specifications in module order | Page 308 |
| Implementation documents | Test plan, documentation, migration plan | The textbook gives no outline |

In Release 1, a PDF comes from the browser's own print to PDF. A print stylesheet lays
each document out as pages, and scales a large diagram to fit a page or splits it across
pages. A short hint tells the student to choose "Save as PDF" and to turn off the
browser's headers and footers. The compiled documents above need a better way, which is
still open (section 14.1 item 3).

The table of contents is generated. The process model and data model are the diagrams
with their descriptions, and the repository entries are the data dictionary. A part that
does not exist yet is left out and listed as missing on the contents page. Each compiled
document ends with the current findings for what it contains.

## 11. Design diagrams (second release)

Chapters 9 and 10 of the textbook turn the analysis models into design models: the
physical DFD, the structure chart, the program specification, the physical data model,
a revised CRUD matrix and an estimate of storage size. Each is built from a model of the
first release. All are in the second release. This section fixes their shape so that
the core does not have to change.

Like everything else, these change only through commands and report findings of the
shape in section 5.1. Wording and severities will be settled when they are built.

### 11.1 One model, two modes

A physical model is not a copy of its logical model. Each element gains fields for
design, and each DFD, each ERD and the CRUD matrix can be shown in `logical` or
`physical` mode.

The textbook builds each physical model by adding detail to the logical one. It has the
same parts and follows the same rules (pages 301 and 347). A separate copy would let a
student rearrange the physical model freely, but it would leave two models to drift
apart.

One new field, `systemRelated`, marks a process, data store, data flow, data element or
entity that exists only for the way the system is built: an audit file, a control, the
handling of an exception (pages 303 to 304 and 350). Such an element is shown only in
physical mode.

Rules run twice. On the logical model they leave out everything marked `systemRelated`.
On the physical model they include it.

### 11.2 Physical DFD (Chapter 9)

The textbook makes a physical DFD in five steps (Figure 9-1).

| Step | In the tool |
| --- | --- |
| 1. Add implementation references | A process has `implementation`: text such as "Python", shown on the last line of its symbol. A data store and a data flow have `physicalName`: text shown in place of the logical name, such as "MySQL: Loans Table" or "Loan Request Input Form". External entities do not change (page 302) |
| 2. Draw a human-machine boundary | A process and an external entity have `human`: true when a person does the work. The tool draws a dashed line around the human parts of each diagram, as in Figures 9-2 and 9-4 |
| 3. Add system-related data stores, data flows and processes | These are created with `systemRelated` set |
| 4. Update the data elements in the data flows | Data elements with `systemRelated` set, such as the date of the last change, are added to the structures that the flows carry |
| 5. Update the metadata | Descriptions, and the table sizes of section 11.6 |

The boundary is a field and not a drawn line, so that a keyboard user can set it in the
outline view.

Process numbers, levels and balancing are those of the logical model. The textbook says
only that the same rules apply (page 301), so every rule of section 5 runs on the
physical model too.

| Rule | Reported when |
| --- | --- |
| PD-01 | A process has no implementation and is not marked as human work |
| PD-02 | A data store or a data flow has no physical name |
| PD-03 | Nothing is marked as human work, so no boundary is drawn |

### 11.3 Structure chart (Chapter 9)

`structureChart` is a new diagram kind. It has one more field, `topModuleId`, and shows
the tree of modules under that module. A project may have several charts.

| Kind | Extra fields | Notes |
| --- | --- | --- |
| Module | `parentModuleId` (empty for the top module), `ordinal`, `conditional`, `repeated`, `library`, `repeatsId`, `processId` | Its number is built from ordinals, as a process's is (page 308). `conditional`: its control module calls it only in some cases. `repeated`: its control module calls it more than once. `library`: it is a standard module used in many places. `repeatsId`: this box is one more appearance of that module. `processId`: the DFD process it comes from, if any |
| Couple | `moduleId`, `direction` (`down` or `up`), `coupleKind` (`data` or `control`), `dataId` | Information passed along the line between a module and its control module. A data couple carries a data definition and takes its label from it, as a flow does. A control couple, or flag, has a `name` and carries no data |

Notes on the model:

- **The top module.** Its ordinal can be changed, so that a chart can carry the number
  of its process. The textbook writes the top number as 1.0, 1 and 2.0 in different
  figures. The tool writes it without ".0".
- **A module used in several places.** The textbook draws a library module once in each
  place it is called (page 309). Each extra box is a module with `repeatsId` set. It
  takes its name, its library mark and its specification from the module it repeats, and
  it has nothing below it.
- **Fan-out** is the number of modules directly below a module. **Fan-in** is one, plus
  the number of boxes that repeat it (page 321).
- **Symbols** follow Figure 9-7. A module is a rectangle holding its number and name. A
  library module has a vertical bar inside each side. A conditional call has a diamond
  on its line. A repeated call has a curved arrow across its line, and repeated modules
  that sit side by side share one arrow (Figure 9-8). A data couple is a short arrow
  with an empty circle at its tail. A control couple has a filled circle.
- **Connectors are left out.** The textbook's two connector symbols split a chart across
  paper pages. A chart here is not limited to a page.

Invariants: the modules of a chart form a tree. No two modules with the same parent have
the same ordinal. `repeatsId` points at a module that is not itself a repeat. The top
module has no couples, because it has no line above it.

| Rule | Reported when |
| --- | --- |
| SC-01 | A module has no name, or a control couple has no name |
| SC-02 | A control couple is passed down (page 311) |
| SC-03 | A module has more than seven modules directly below it. Not reported when every one of them is conditional |
| SC-04 | A module's name contains the word "and" (page 319) |
| SC-05 | Two modules have the same name, and neither repeats the other |
| SC-06 | A module is repeated but is not marked as a library module |
| SC-07 | A process with no child diagram is carried out by no module (page 313). Runs only when the project has a structure chart |

The textbook excuses a control module in a transaction structure from the limit of seven
(page 324), but it gives no test for one. The tool reads it as a module whose calls are
all conditional, as Figure 9-10 draws it. That reading is the tool's own.

Left to the instructor, because software cannot judge them: the kind of cohesion and of
coupling, whether a module uses the couples it is passed, whether a module holds a
reasonable amount of code, and whether a structure is a transaction or a transform
structure (Figures 9-14 to 9-18).

### 11.4 Program specification (Chapter 9)

The textbook has a team write one specification for each module (page 324). It is a set
of fields on the module, laid out as the form in Figure 9-19. A test's `programId`
(section 10.5) points at the module.

| Field | Type | Notes |
| --- | --- | --- |
| `purpose` | Text | |
| `programmer`, `dateDue` | Text and a date | |
| `language` | Text | The textbook's form lists languages to tick, and the list differs between Figures 9-19 and 9-22 |
| `events` | Text | What starts the program. Left empty for a program that runs in a fixed order (page 326) |
| `ioNotes` | List of `{ coupleId, notes }` | The notes for one row of the inputs or outputs table |
| `pseudocode` | Text | Not checked |
| `other` | Text | Calculations, business rules, calls to library modules, and changes that the chart needs |

The inputs and outputs are not typed. The textbook says that they are the module's
couples (page 326), so the tool lists them from the chart. An input is a couple passed
down to the module, or passed up to it from a module below. An output is the reverse.
Each row shows the couple's name, its type and the module at the other end. The type
comes from the data definition, and a control couple is shown as a flag.

A student who finds an input missing adds the couple on the chart. The textbook makes
the same point: writing the specification shows up problems in the chart (page 324).

| Rule | Reported when |
| --- | --- |
| PS-01 | A module has no purpose or no pseudocode. A box that repeats another module is not checked |

### 11.5 Physical data model (Chapter 10)

The textbook makes a physical ERD in five steps (Figure 10-7).

| Step | In the tool |
| --- | --- |
| 1. Change entities to tables or files | An entity has `tableName` |
| 2. Change attributes to fields | A data element has `fieldName`, `length`, `nullable` and `defaultValue`. Its `dataType` and `allowedValues` exist already (section 3.3) |
| 3. Add primary keys | The full identifier (section 9.1) is the primary key. A table with no identifier is given a generated one: a data element with `systemRelated` set and marked as an identifier (page 350). ERD-04 counts it |
| 4. Add foreign keys | A relationship has `foreignKey`, which the student sets. The child table then shows the parent's primary key fields, tagged FK |
| 5. Add system-related components | Entities and data elements with `systemRelated` set |

Notes on the model:

- **Foreign keys are shown, not stored.** The child table shows the parent's primary key
  fields under the parent's field names, as in Figure 10-10. In an identifying
  relationship those fields are tagged PK as well.
- **The student places each foreign key.** The tool does not add them on its own,
  because placing them is the step the textbook teaches (page 350).
- **One-to-one relationships.** The foreign key goes in the child, which is the second
  end (section 9.1). The textbook gives no rule for this case.
- **Denormalization.** An entity has `copies`: a list of data elements owned by another
  entity that this table repeats (Figures 10-13 and 10-14). Nothing about it is checked.
  When to denormalize is a judgment.
- **Drawing.** In physical mode an ERD follows Figures 10-8 and 10-10. The band holds
  the table name. Each field has its data type and length beside it. The primary key
  fields sit above the dashed line. PK and FK are small tags in front of the field
  name. Relationship lines do not change.
- **Default and allowed values** are shown in the dictionary and not on the diagram
  (page 349).

| Rule | Reported when |
| --- | --- |
| PDM-01 | A table has no table name, or a field has no field name or no data type |
| PDM-02 | A table has no primary key (page 350) |
| PDM-03 | A relationship has no foreign key (page 350). A many-to-many relationship cannot have one, and ERD-05 reports it |
| PDM-04 | Two tables have the same table name, or two fields of one table have the same field name |

The DM rules of section 9.4 and the CRUD rules of section 9.5 run on the physical model
as well. That covers what the textbook asks for in step 5: the data stores and data
elements added to the physical DFD must appear as tables and fields (page 350).

**SQL schema export.** The physical data model exports as SQL create-table statements,
one per table, with each field's data type, length and whether it may be empty, the
primary key, and a foreign key for each relationship that has one. The dialect is
PostgreSQL's, unless the epic's architect run finds a reason for another. One dialect is
enough to show that the data model produces a real database.

In physical mode the CRUD matrix shows table and field names and includes the
system-related processes, tables and fields, as Figure 10-11 does. It has one set of
cells for both modes.

### 11.6 Storage size estimate (Chapter 10)

The textbook calls this volumetrics. It needs seven more fields.

| Field | On | Notes |
| --- | --- | --- |
| `averageWidth` | Data element | In characters. The average width of the values, not the longest allowed (page 361) |
| `initialRecords` | Entity | The number of records loaded at the start |
| `growthPerMonth` | Entity | A number of records, not a percentage |
| `growthPerYear` | Entity | A percentage, used in place of `growthPerMonth` when an exercise gives growth that way. The tool compounds it once a year and says so, because the textbook does not say how |
| `recordSize` | Entity | Typed only when the entity has no fields, for an exercise that gives the size of each record and nothing else (Chapter 10, minicase 1) |
| `overheadRate`, `months` | Project | The share added for the database's own needs, and how far ahead to estimate |

The tool works out the rest. The textbook gives the method in words (pages 360 to 362).
These formulas give the same numbers as its Figure 10-18.

- **Record size** is the sum of the average widths of the table's fields, counting
  foreign key fields and copies.
- **Total record size** is the record size multiplied by one plus the overhead rate.
- **Initial volume** is the total record size multiplied by the initial records.
- **Volume after the chosen months** is the total record size multiplied by the sum of
  the initial records and the growth for those months.
- **Database size** is the sum over all tables.

Worked example for the tests, original to this document. A table has four fields of
average width 6, 20, 10 and 4. The overhead rate is 25%. It starts with 2,000 records
and grows by 100 a month. The estimate is for 24 months.

| Item | Value |
| --- | --- |
| Record size | 40 |
| Total record size | 50 |
| Initial volume | 100,000 |
| Volume after 24 months | 220,000 |

| Rule | Reported when |
| --- | --- |
| VOL-01 | A field has no average width, or a table has no initial records |

The tool calculates here, where section 10.2 has the student calculate. The textbook
teaches the measures of section 10.2 as formulas. It presents this estimate as a report
run from the modeling tool (page 362), and it writes no formulas for it.

One of the textbook's exercises gives growth as a percentage for each year (page 366).
The textbook does not say whether that growth compounds. A student turns it into records
for each month.

## 12. Code layout and tools

| Part | Contents | Used by |
| --- | --- | --- |
| `packages/model` | Element types, argument schemas, invariants, commands, queries | Everything |
| `packages/rules` | Rule definitions, profiles, message text | Browser and server |
| `packages/cases` | The test cases in section 6 as command lists and expected findings | Tests |
| `apps/web` | Canvas and outline view | Browser |
| `apps/server` | Storage, sign-in, Canvas launch in `src/lti/` with its tables in the migration `0002_lti`, and later the AI gateway | Server |
| `packages/mock-lti` | A mock LTI 1.3 platform, `@diagramble/mock-lti`: a library the server's tests use to sign launches, and a small server for development and the trial, with people and courses to launch as, a course page that can frame the tool, to show that a framed launch is refused, a roster service, and 16 deliberate defects that each fail one check. It has its own Docker target, `mock-lti`, which Compose runs under the `trial` profile; it is never in the app image | Development, CI and the Release 0 trial |

| Need | Choice | License |
| --- | --- | --- |
| Language | TypeScript | Apache-2.0 |
| Interface | React | MIT |
| Canvas | React Flow | MIT |
| Layout | elkjs. Dagre (MIT) is the fallback if elkjs proves unworkable | EPL-2.0, one of its two options (below) |
| Argument schemas | Zod | MIT |
| Accessible widgets: dialogs, menus, trees, tables and listboxes | React Aria, unstyled, so the Drafting Paper style stays the project's own | Apache-2.0 |
| Tests | Vitest, with its V8 coverage provider (`@vitest/coverage-v8`). Every workspace keeps at least 75% line, branch, function and statement coverage, and Node's built-in test coverage holds the scripts to 75% | MIT |
| Database, when the server needs one | PostgreSQL | PostgreSQL License |
| Server framework | Fastify | MIT |
| Canvas launch | Our own layer on `jose` | MIT |
| Database access | Kysely, through the project store's plain functions | MIT |
| AI models and agents | Vercel AI SDK (`ai`) plus provider packages | Apache-2.0 |
| Deployment | Docker image, and Docker Compose with PostgreSQL | Not applicable |
| Linking the packages and apps | npm workspaces | Part of npm |
| Web app build and routing | Vite and React Router | MIT |
| Browser tests | Playwright, with its default Chromium headless shell. No other engine is used: Firefox and WebKit are no lighter, and Lightpanda and Obscura do not handle keyboard focus, SVG sizes or rendering reliably | Apache-2.0 |
| Database migrations | Kysely's migration runner | MIT |

From version 0.12.0, elkjs is released under "EPL-2.0 OR GPL-3.0-or-later". Its package's
license field is the statement to rely on, because the repository's license file still holds
only the Eclipse Public License. It is used under EPL-2.0: GPL code would force the whole
tool under the GPL, which the Business Source License of section 1 does not allow. EPL-2.0
lets its files be combined with code under another license, as long as changes to elkjs's
own files are shared under EPL-2.0.

The parts are npm workspaces named `@diagramble/model`, `@diagramble/rules`,
`@diagramble/cases`, `@diagramble/web` and `@diagramble/server`. The internal packages
export their TypeScript source and have no build step: the server runs that source with
the Node version's type stripping, and Vite builds it into the web app.

Two checks keep `packages/model`, `packages/rules` and `packages/cases` free of React,
the browser and the server. Their TypeScript settings have no browser library and no
Node types. And `scripts/check-boundaries.mjs`, run by `npm run lint`, lets them import
only their own files and the packages their own `package.json` lists, because npm puts
every workspace's packages at the root, where any workspace's imports find them.

The code in `apps/server` reaches project data only through the project store, `apps/server/src/projects/store.ts`, and accounts, sign-in methods and sessions only through the account store, `apps/server/src/accounts/store.ts`. Migrations are files in `apps/server/src/migrations/`, run in name order; a later epic adds a file and never edits one already on `main`.

Browser tests cost the most processor time and memory, so they are kept few. A check on
one component runs in Vitest's browser mode, and a check on the model or the rules runs
as a plain unit test. A full Playwright test is kept for a path a student follows through
the app. Playwright runs no more workers than the machine has processor cores, and the
suite is split across CI jobs once it grows.

`apps/web`'s tests all run in Vitest's browser mode, in Chromium's headless shell, with
one browser and one test file at a time, so `npm test` needs that browser installed once
per machine (`npx playwright install --only-shell chromium` in `apps/web`). Components
render with `react-dom/client` and Vitest's locators, with no testing library. The
Playwright tests are `npm run test:browser`: they run against `vite preview` over a build,
with one worker locally and two in CI. The web app's choices that are not obvious from the
code: elkjs loads with a dynamic `import()` into its own chunk the first time a student
presses Tidy, so its 1.5 MB is not in the first page load, and a web worker is not used
because a student's diagram has tens of symbols; and the three typefaces of the Drafting
Paper style (Source Serif 4, Source Sans 3 and IBM Plex Mono, all under the SIL Open Font
License 1.1) are bundled from the `@fontsource` packages, so the app loads no font from
another site.

The `model` and `rules` packages must have no dependency on React, the browser or the
server.

## 13. Checked against the textbook

Chapter 4 of the textbook was read against sections 3 and 5. An entry that cites a
figure was read from the figure itself.

| Question | What the textbook says | Where | Effect here |
| --- | --- | --- | --- |
| Symbol style | Gane and Sarson | Page 137, Figure 4-13 | Section 3.5 |
| Context diagram | One process, always numbered 0. No data stores. A data store kept by another system is drawn as an external entity | Pages 141, 145 | Invariant 7, DFD-10 |
| Level names and numbers | The level is the number of periods in the process numbers. The examples number level 0 processes after their use cases | Page 142, Figure 4-20 | Process `ordinal` |
| Processes on a diagram | Three to seven in the checklist. "No more than seven to nine" in the prose | Pages 149, 153 | DFD-11, DFD-12 |
| Inputs and outputs | Every process has at least one of each. A process with no input is a "miracle" and one with no output is a "black hole" | Pages 138, 154 | DFD-03, DFD-04, DFD-07 |
| Flows | One end of every flow is a process. No flow has two heads | Pages 138, 153 to 155 | DFD-05. A flow has one source and one target |
| Data stores | At least one flow in and one out, somewhere in the model. A store with only one is "not necessarily an error" | Pages 138, 152, 155 | DFD-09 |
| Names and descriptions | Every item has a unique name and a description. A process name is a verb phrase without "and". Outputs usually have different names from inputs | Pages 138, 146, 153 | DFD-01, DFD-02, DFD-13, DFD-14, DFD-15 |
| Balancing | The parent's information is "shown appropriately" below. A child diagram will likely add flows. No rule for a flow split into parts | Pages 141, 167 | Section 5.5. BAL-03 is a warning |
| Flows to other diagrams | The line ends in a note such as "To Process 2". External entities are shown on every level | Pages 140, 142 | Off-diagram ends, `expandProcess` |
| Time triggers | A dotted control flow into the process | Pages 156 to 157 | Control flow kind, DFD-03 |
| Data stores that appear only on a lower level | No rule. The figures show them | Figure 4-12 | The "inside" definition in section 5.5 stands |
| One data definition for each flow | A flow is one fact or a logical collection of facts | Page 138 | Section 3.3 stands |
| Flow labels | A flow has one name. The figures rename a flow between levels | Figures 4-20, 4-21 | A renamed flow carries a different definition, composed of the same elements |
| Composition notation | None. A flow's description lists its data elements | Page 138, Figure 4-13 | Component lists stay as they are |
| Repeated symbols | An external entity may be drawn twice on one diagram, with no marker | Figure 4-28 | Section 3.5 allows several occurrences |

Left to the instructor, because software cannot judge them: whether names are verbs or
nouns, whether a process has enough inputs to make its outputs, a consistent point of
view, a consistent level of detail, and consistent terms (pages 153 to 156).

The alias and notes fields that the textbook lists for a CASE tool (Figure 4-13) are
common fields of every element (section 3.2). The process description of Figure 4-16 is
the `processDescription` field (section 3.3). Still left out are four kinds of metadata
that the textbook lists in Figure 5-9: a user contact and an analyst contact for an
entity, and sample values and a format for an attribute. The notes field can hold them.

The textbook's own figures do not all pass these rules. Figure 4-21 adds flows that its
parent, Figure 4-20, does not show, which BAL-03 reports as warnings. It also renames
"Part Needed" to "Part ID and Quantity Needed", which balances only if the dictionary
defines one in terms of the other. Students are told: the tool's help has a page on where
the tool is stricter than the book, and BAL-03's explanation says that the book's own
figures add flows this way. Starter cases stay original and balanced.

Chapters 1, 3, 6, 8 and 11 were read for section 10. Four points matter when testing
against the book.

| Where | What the textbook prints | What the formulas or the text give |
| --- | --- | --- |
| Figure 1-8, page 22 | A break-even point of 2.68 years, from 28,000 divided by 41,000 | 2.66 years. The subtraction above it gives 27,000 |
| Figure 1A-1, page 36 | A return on investment of 143%, which is benefits divided by costs | 43%, as page 35 and Figure 1-15 say |
| Figure 1A-1, page 36 | A break-even point of 1.62 years | 1.27 years, which agrees with "about 0.27 of the second year" on page 35 |
| Figure 8-25, page 290 | Interface numbers used twice on one diagram | The text says each number is unique (page 262). The tool keeps them unique |

Chapter 5 was read against section 9, and chapters 9 and 10 against section 11. The
notes are kept in `sources/notes/`, outside the repository.

| Question | What the textbook says | Where | Effect here |
| --- | --- | --- | --- |
| ERD notation | Crow's foot. An asterisk marks an identifier. A dependent entity has a double border | Pages 172 to 184, Figure 5-1 | Section 9.2 |
| Ends of a relationship | A verb phrase at each end. Cardinality and modality at each end. The parent is at the "one" end | Pages 175 to 176 | The `ends` of a relationship |
| Kinds of entity | Independent, dependent and intersection. The test for a dependent entity is that its identifier includes a parent's | Pages 182 to 184 | Worked out, not stored |
| Keys in the logical model | Identifiers only. Primary and foreign keys appear in Chapter 10 | Pages 174, 350 | Section 11.5 |
| Data model guidelines | Six, and "not rules that must be followed". Only the attribute prefix can be checked | Page 188, Figure 5-15 | ERD-07 |
| Balancing the two models | Every entity is a data store. Data in flows matches attributes | Pages 191 to 192 | Section 9.4 |
| CRUD matrix | Processes across, entities and attributes down. An attribute that is never read, or never created or updated, is a problem | Page 192, Figure 5-16 | Section 9.5 |
| Normalization | Three forms, each a yes or no test on what an attribute depends on | Pages 196 to 200 | Not checked |
| Physical DFD | The same parts and rules as the logical DFD. Five steps | Pages 301 to 305, Figure 9-1 | Sections 11.1 and 11.2 |
| Structure chart symbols | Module, library module, loop, conditional line, data couple, control couple, two connectors | Figure 9-7 | Section 11.3 |
| Control couples | Passed up, not down | Page 311, Figure 9-18 | SC-02 |
| Limit on modules below one | About seven. A transaction structure is excused | Page 324 | SC-03 |
| Modules and processes | A process tends to become a module, and a DFD level a chart level | Page 313 | `processId`, SC-07 |
| Program specification | One for each module. Its inputs and outputs are the module's couples | Pages 324 to 326, Figure 9-19 | Section 11.4 |
| Physical ERD | Five steps. Every table needs a primary key. The child table gets the foreign key | Pages 347 to 351, Figure 10-7 | Section 11.5 |
| Storage size | Field widths, overhead, initial records and growth for each month | Pages 360 to 362, Figure 10-18 | Section 11.6 |
| Program design document | Every structure chart and program specification | Page 308 | Section 10.8 |

These points matter when testing against the book's design chapters.

| Where | What the textbook prints | What the tool does |
| --- | --- | --- |
| Page 176 | One sentence puts the "zero" of an optional relationship next to the parent | It follows Figure 5-1 and the examples on pages 176 and 182, which put it by the crow's foot |
| Figure 5-15, page 190 | Relationships with one verb phrase | ERD-01 asks for one at each end, as the text does (page 175) |
| Figure 5-16, page 192 | Attributes that are never updated or deleted, though the text says each should be | It reports only what the text calls a problem. See section 9.5 |
| Figure 9-7, page 310 | The off-page connector is called a hexagon and drawn with five sides | Connectors are left out |
| Figure 9-13, page 318 | A control couple passed down | SC-02 reports it |
| Figures 9-19 and 9-22 | The same form with different column headings and languages | It follows Figure 9-19 |
| Figure 9-22, page 329 | Inputs and outputs that name modules beside the module, not the one above it | It names the module at the other end of the couple |
| Figure 10-10, page 352 | Two field names that look misspelled, and a key field tagged PK that should also be FK | Starter cases do not copy it |
| Figure 10-18, page 362 | Growth labeled as a rate, though the number is a count of records | `growthPerMonth` is a count |

### Checked against Visible Analyst's tutorials

Two vendor tutorials were read: the Zachman Framework edition of
2009, and a shorter one that reprints its framework chapter. The notes are in
`sources/notes/visible-analyst-gap-report.md`, outside the repository, and page numbers below are PDF pages of
the 2009 tutorial. The table has every message and check that the tutorials show from
Visible Analyst's Analyze function for the diagrams this specification covers.

| Visible Analyst reports | Page | Rule here | Difference |
| --- | --- | --- | --- |
| A data flow that "is dangling", meaning it is not attached to a process | 136 | DFD-05 | None |
| An unnamed data flow, and labels missing on any object | 136 | DFD-01 | Here a flow's label is the name of its data, so the rule reports the unnamed definition |
| Unattached objects | 136 | DFD-05, DFD-07, DFD-08 | None |
| A process without at least one input flow and one output flow | 136 | DFD-03, DFD-04, DFD-07 | The tutorials do not use the textbook's words "miracle" and "black hole" |
| An input flow on the parent that "is not shown" on the child | 137 | BAL-01, with BAL-02 for outputs | Visible Analyst matches flows by name. Here the contents are compared through the dictionary |
| A net input flow on the child that is "not shown attached to parent Process" | 136 | BAL-03 | An error there, a warning here (section 1) |
| A flow that is an input on one level and an output on another | 136 | BAL-01 and BAL-03 together | No single message names the direction |
| An unnamed entity, and relationship lines without labels | 115 | ERD-01 | None |
| A relationship that is "not normalized": many-to-many, or optional at both ends | 115 | ERD-05, ERD-08 | None |
| A foreign key that "does not exist" for a relationship | 260 | PDM-03 | Second release |
| An entity with no data store of the same composition | 73 | DM-01, DM-02 | No message is shown in the tutorial |
| A data element of an entity that no process uses on any data flow diagram | 73 | DM-03, DM-04 | No message is shown in the tutorial |
| A process on a functional decomposition diagram that is on no data flow diagram | 102 | None | There is no such diagram here. The process tree is worked out from the data flow diagrams, so the case cannot arise |

The tutorials show no check for a structure chart, and call that diagram's messages
"guidelines rather than rules" (page 74). Rules SC-01 to SC-07 come from the textbook.

These rules have no counterpart in the tutorials: DFD-02, DFD-06, DFD-09 to DFD-15,
DD-01 to DD-03, BAL-04, UC-01 to UC-03, CRUD-01 to CRUD-05, ERD-02 to ERD-04, ERD-06,
ERD-07 and ERD-09 to ERD-11. Most come from the textbook's checklists. ERD-09 comes
from Visible Analyst's older manual, and ERD-10 and ERD-11 are explained in section 14.2.

Visible Analyst is more permissive in one place. A net input flow may come "from
nowhere", with no external entity (page 124). Here DFD-05 reports a flow with a free
end, as the textbook's rule that every flow has two ends requires.

## 14. Open points and scope left out

### 14.1 Open points

1. **Recorded dependencies for normalization.** A student could record which attributes
   each attribute depends on. The tool could then check the second and third normal
   forms, where it now checks only the first (section 9.3). It would make five of the
   textbook's exercises checkable, and it adds a field that most models never fill in.
2. **A desktop app.** An Electron app may come later. It could run the same server and
   project store in-process with SQLite in place of PostgreSQL. The Canvas launch and
   the institution's AI gateway would stay server-only. Nothing is built for it now.
3. **How the compiled documents' PDFs are made.** Release 1 uses the browser's own print
   to PDF (section 10.8). The compiled documents of section 10.8 need something better.
   Rendering pages in a headless browser gives the most faithful documents but adds a
   few hundred megabytes to the Docker image. A PDF library keeps the image small but
   lays out every document a second time. This must be settled before those documents
   are built.
4. **A real Canvas before the first live course.** Release 0 launches from a mock
   platform (section 2 item 6). Before Release 1's live course, the launch must be
   confirmed against a real Canvas. That needs an LTI 1.3 developer key from a Canvas
   administrator at that time. The key needs the launch and the roster service, and the
   custom field `login_id=$Canvas.user.loginId`. The first registration confirms which
   hosts post the launch, and so `LTI_LAUNCH_ORIGINS`, and that each placement opens in
   a new tab.
5. **Other symbol styles.** DeMarco and Yourdon for data flow diagrams, which is display
   only, and UML class notation for data models are the two planned for later (section
   1, "Symbol styles"). Neither is scheduled. Chen notation is not planned; it would
   need model changes, because it draws attributes as separate shapes and lets
   relationships carry attributes.
6. **Contributor license agreements.** One is written when someone wants to contribute
   (section 1, "License").

### 14.2 Taken from Visible Analyst, and left out

The two Visible Analyst tutorials (section 13) were read against this specification. The
test for each point was whether the textbook or one of its exercises needs it.

Taken into this specification:

| Point | Where | Why |
| --- | --- | --- |
| Aliases and notes on every element | Section 3.2 | The textbook lists both among the fields of an entry (Figures 4-13, 5-6 to 5-9) |
| A meaning beside each allowed value | Section 3.3 | The textbook's data element entry is headed "Values and Meanings" (Figure 5-7) |
| A longer description of a process | Section 3.3 | The textbook's process entry has one (Figure 4-16), and its stopping rule for decomposition is the length of that text |
| A limit on a repeated part | Section 3.3 | Small, and a normal thing to say about data. Visible Analyst has it on every component |
| Relationship ends that are not decided yet | Section 9.1, ERD-10 | A line drawn between two entities should not decide cardinality for the student |
| Bringing later parent flows down to an existing child diagram | `carryDown`, section 4.1 | It is the direct fix for the most common balancing error |
| Search across the whole model | `search`, section 4.2 | "Everything with no description" and "everything used nowhere" are the questions a student asks before handing a project in |
| A top diagram below the context diagram, and findings on request | Section 3.7 | Nine exercises of Chapter 4 ask for a level 0 diagram alone, and one asks the student to find the errors |
| Steps inside an exception | Section 8.1 | The textbook's full form has them (Figure 4-11) |
| The event-response list and the DFD fragment as worked-out views | Section 8.4 | Both are steps of the textbook's method, and minicase 4 of Chapter 4 asks for fragments |
| A repeating attribute, with a rule | Section 9.1, ERD-11 | The normalization exercises start from a file that has them |
| Length and "null" in an entity's dictionary entry | Section 9.2 | Figure 5-6 shows them, and exercise G of Chapter 5 asks for the entries |

Left out, with the reason:

| Visible Analyst has | Reason |
| --- | --- |
| An exact number on a relationship end, such as "3" or "5+" | The textbook teaches zero, one and many only. The description can say it |
| Views of the data model built by the tool: a global view, a view for one process, entity clusters | A project may already have several entity relationship diagrams (section 9.2), and the CRUD matrix shows which entities a process uses |
| A functional decomposition diagram from which data flow diagrams are spawned | The textbook builds its diagrams from use cases, not from a function tree. The process tree is shown as a view of the data flow diagrams |
| Free diagrams that no rule checks | The binder holds work made elsewhere (section 10.7). A whiteboard is what free tools already do well |
| Links from any text field to outside documents | A web address can be typed into the notes. The binder holds attachments |
| Structure chart symbols beyond the textbook's: macro, data-only module, information cluster, generic couple, interface table row, and separate control and data connection lines | The textbook's own set (Figure 9-7) is enough for its exercises |
| Triggers, check constraints, stored procedures, tablespaces and SQL views in the physical model | Chapter 10 teaches none of them |
| Planning statements, and the Zachman Framework screen that files diagrams under 30 cells | Neither does modeling work of its own. Requirements with trace links (section 10.3) cover the part a course uses |
| Yourdon, SSADM and Métrica rule sets, and the IDEF1X, Bachman and arrow notations | The textbook uses Gane and Sarson symbols and crow's foot notation |
| Key synchronization that adds foreign keys by itself | The student places each foreign key, because that is the lesson (section 11.5) |
| Class, state, activity, use case, sequence, collaboration and component diagrams, and business process diagrams | The textbook uses none of them. The tutorials show almost no checks on them |

### 14.3 Exercises the tool does not cover yet

Every exercise, minicase and "Your Turn" box of chapters 1 to 3 and 6 to 12 was read
against this specification, 179 items in all. The notes are in
`sources/notes/textbook-exercises-report.md`, outside the repository. None is out of the
tool's reach, but these are left for now:

| Point | What it would take |
| --- | --- |
| An architecture or network diagram (Chapter 7) | A new diagram kind for places, servers and links. Until then it is an attachment |
| Second and third normal form (chapters 5 and 10) | Recorded dependencies. See section 14.1 |
| Screens and storyboards drawn in the tool (Chapter 8) | A screen record tied to the dictionary, or a drawing editor. Until then they are attachments |
| Structure chart connectors (Chapter 9, exercise D) | Two more symbols. The student writes them in words (section 11.3) |

Three exercises cannot be done as printed, because of errors in the textbook: exercises
K and L of Chapter 9 and exercise J of Chapter 10.

## 15. Security rules

This section holds the security rules that cross features. Rules that belong to one
feature stay with it: the Canvas launch, sign-in and host names in section 1, saving in
section 3.9, the AI gateway in section 7 item 7, API keys in section 7.1, and attachments
in section 10.7. Diagramble runs no student code and serves no student web app, so its
rules guard accounts, students' work, keys and the school's AI bill.

### 15.1 Sessions

- A session ends 12 hours after sign-in or after 30 minutes with no request, whichever
  comes first. These are the figures of NIST SP 800-63B for authenticator assurance level
  2. Students use shared lab computers, and a long session left in a closed tab is the
  likeliest way one student reaches another's work.
- An open, visible tab keeps its session alive: the editing tab's heartbeat counts
  (section 3.9), and a read-only tab sends a plain keep-alive request once a minute while
  visible. Only closed or sleeping tabs time out. A Canvas student signs in again with one
  launch, and the save queue holds waiting changes through a `401` (section 3.9).
- The session ID is replaced when the person passes a second factor and on every step-up
  proof (section 15.2), and the old ID stops working at once.
- Changing an account's password, second factor or sign-in methods, or disabling it,
  ends every session of that account. Making a session checks the account's credential
  state in the same transaction that writes the session, so a sign-in that read the old
  password cannot outlive the change.
- Every one-time token, such as the break-glass first sign-in and Release 2's magic
  links, is claimed atomically and works exactly once.

### 15.2 Step-up for administrator actions

These actions need a second-factor proof made in the same session within the last 30
minutes. The window counts from the proof, not from activity, so a busy hijacked session
cannot extend it:

- adding or removing an administrator;
- disabling, enabling or deleting an account, or resetting another person's password or
  second factor;
- adding, changing or removing a Canvas registration, or any sign-in method setting;
- changing a retention period (section 1, "Data retention");
- changing the AI provider, its key or its spending cap (section 7 item 7).

Revealing or exporting anything that unlocks every student's data asks for a proof every
time, with no window. A stolen administrator cookie therefore cannot change who may sign
in or delete student data.

### 15.3 Instructor access to student work

A session records the course and role of the launch that made it. An instructor sees a
course's student work only in a session made by a launch from that course with an
instructor role, and the check runs on every request. The system administrator sees
everything, and an API key never reaches student work (section 7.1).

Canvas decides who teaches a course, and Diagramble keeps no copy of the class list
(section 1, "Grading"), so a role recorded at some earlier launch is never trusted on its
own: an instructor removed in Canvas would keep it for good. Tying access to the
session's own launch bounds that to the session's 12 hours. An instructor of several
sections launches from each section to see its work.

### 15.4 Anonymous requests

`/lti/login` and the password form count against one limit of 300 requests a minute per
address, with one IPv6 /64 as one address, kept in the server's memory. That leaves room
for a lab of 40 launching at once through one address, and stops a flood from growing the
login-state table. The sign-in limits never affect an existing session or a Canvas launch
(section 1, "Sign-in"). There is no site-wide limit on password sign-ins, because it would
let an outsider lock out the administrator's break-glass account.

### 15.5 Outbound requests

Every call the server makes to another server has a row in one table in code, giving
where its address comes from, the credential it may carry, its timeout and its largest
accepted response. Calls that carry a credential verify TLS and never follow redirects.

| Caller | Where the address comes from | Release |
| --- | --- | --- |
| Canvas key set (JWKS) | The registration's key-set address | 0 |
| Canvas roster (NRPS) | The launch's roster claim | 2 |
| AI provider | The administrator's provider settings | 2 |
| Email, for magic links | The mail settings | 2 |

The roster address must share an origin with the registration's Canvas addresses before a
token is requested or sent, and every page of the roster must belong to the launched
course. The address arrives inside the launch, so without that check a bad claim could
send the tool's Canvas token to another server. The time and size limits keep a slow
server from tying up the one server process.

### 15.6 Caching

Every response that depends on who is signed in, every `/api/` and `/lti/` response, and
every attachment from the files host carries `Cache-Control: no-store`. Only the web
build's fingerprinted files under `/assets/` may be stored by a shared cache. A server
test pins this, and the deployment's smoke test confirms through the real edge, such as a
Cloudflare Tunnel, that a personal response is not served from the edge's cache. A shared
cache that served one student's project to the next is the costliest mistake an edge can
make.

### 15.7 Audit log

The server writes an audit row for:

- sign-ins, failed sign-ins and launches;
- accounts made, disabled, enabled or deleted, and second factors added or reset;
- administrators added or removed;
- API keys made, renewed or revoked;
- every change made in the administrator interface;
- course archiving;
- each retention deletion run, with counts and never contents;
- restores (section 15.8);
- each time an instructor or administrator opens a student's work.

A row holds the time, the actor, the API key if one was used, the action, the target, the
address and a request ID that also appears on that request's log lines, so the two can be
joined. It never holds a password, token, key or project contents. Administrator changes,
key changes and second-factor resets write their row in the same transaction as the
action, and the action does not happen if the row cannot be written. The app never
changes an audit row; only the retention job deletes rows, under the retention policy
(section 1, "Data retention"). The administrator interface shows the log. A school
answering a student-records question, or looking into a stolen key, needs to know who saw
or changed what.

### 15.8 Operator duties and restores

Diagramble does not encrypt its data itself. The operator of a deployment:

- puts the database volume and its backups on encrypted storage;
- keeps backups of the whole server off the host;
- watches that the server is up, and collects its logs centrally.

Diagramble's part is to write its logs to standard output and its security events to the
audit log, with no secrets. The operations document says all of this.

The documented restore step ends every session, revokes every API key and voids every
unclaimed one-time token in the restored data before the server starts, and records the
backup's date, because a restore would otherwise bring back keys revoked for leaking.
Administrators then see a notice naming that date and listing every administrator and
disabled account, so they can re-apply changes made after it. The notice stays until an
administrator dismisses it, and the dismissal is audited. Rolling the whole server back at
the hypervisor runs none of this, so after such a rollback the operator reviews API keys
and administrators by hand, as the operations document says.

### 15.9 Vulnerability response

When a critical or actively exploited vulnerability affects something Diagramble ships or
runs on (Node, PostgreSQL, the npm dependencies, the base image), the maintainer decides
what to do within one business day and patches or mitigates within 72 hours, or records
why not. The administrator interface and the image's labels show the running versions of
Diagramble, Node and PostgreSQL. Images are published only from `main`.

### 15.10 Authorization tests

Every route that reads or changes a project, an account or a setting has a test for each
kind of caller: signed out, the owner, another student, an instructor of the course, an
instructor of another course, an administrator and a valid API key. The tests use real IDs
that belong to another user, because made-up IDs prove only that a missing record answers
`404`, while real ones prove the role check.
