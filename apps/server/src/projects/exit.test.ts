// Saving as the student goes, end to end through the server (SPEC.md sections 3.2, 3.6
// and 3.9): commands are stored in the order they were made, a resend never stores a
// command twice, a clashing id is refused and its resend with new ids saved, and only
// one tab edits a project at a time.
//
// The request bodies are literal JSON text. apps/web/src/saving/exit.test.ts sends the
// same text through the browser's save queue, so the web app's hand-written types and
// the server's schemas are checked against one example.

import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createTestDb, type TestDb } from "../db/testing.ts";
import { HTTP_COOKIE, HTTP_ORIGIN, makeAccounts, makeSettings, makeStaticDir, sessionToken } from "../security/harness.ts";
import { buildServer } from "../server.ts";

// A new project is version 1 (its createProject), so its first saved command is seq 2.
const EXAMPLE_SAVES = {
  customer:
    '{"editSessionId":"$SESSION","seq":2,"command":{"type":"addExternalEntity","args":{"id":"ext-customer","occurrenceId":"occ-customer","diagramId":"$DIAGRAM","name":"Customer","x":40,"y":40,"width":120,"height":60}}}',
  orders:
    '{"editSessionId":"$SESSION","seq":3,"command":{"type":"addDataStore","args":{"id":"store-orders","occurrenceId":"occ-orders","diagramId":"$DIAGRAM","name":"Orders","x":240,"y":40,"width":140,"height":50}}}',
  supplier:
    '{"editSessionId":"$SESSION","seq":4,"command":{"type":"addExternalEntity","args":{"id":"ext-supplier","occurrenceId":"occ-supplier","diagramId":"$DIAGRAM","name":"Supplier","x":40,"y":200,"width":120,"height":60}}}',
  clash:
    '{"editSessionId":"$SESSION","seq":3,"command":{"type":"addExternalEntity","args":{"id":"ext-customer","occurrenceId":"occ-courier","diagramId":"$DIAGRAM","name":"Courier","x":40,"y":320,"width":120,"height":60}}}',
  clashRenewed:
    '{"editSessionId":"$SESSION","seq":3,"command":{"type":"addExternalEntity","args":{"id":"new-1","occurrenceId":"occ-courier","diagramId":"$DIAGRAM","name":"Courier","x":40,"y":320,"width":120,"height":60}}}',
  undo: '{"editSessionId":"$SESSION","seq":$SEQ,"command":{"type":"undo"}}',
} as const;

let testDb: TestDb;
let app: FastifyInstance;
let clock = Date.now();
const tokens: Record<string, string> = {};
const NAMES = ["ann", "ben", "cat", "dan", "eve", "fay", "gus", "hal", "ivy", "jo", "kim", "lee"];
let nextName = 0;

beforeAll(async () => {
  testDb = await createTestDb();
  app = await buildServer({ db: testDb.db, settings: makeSettings(HTTP_ORIGIN, makeStaticDir()), now: () => clock });
  const accounts = await makeAccounts(testDb.db, NAMES);
  for (const [name, account] of Object.entries(accounts)) tokens[name] = await sessionToken(testDb.db, account, clock);
});

beforeEach(() => {
  clock += 1_000;
});

afterAll(async () => {
  await app.close();
  await testDb.drop();
});

/** An account no earlier test has touched, so its project starts at version 1. */
function freshStudent(): string {
  const name = NAMES[nextName++];
  if (name === undefined) throw new Error("Add another name to NAMES.");
  return name;
}

function post(who: string, url: string, payload: string) {
  return app.inject({
    method: "POST",
    url,
    headers: { origin: HTTP_ORIGIN, "content-type": "application/json", cookie: `${HTTP_COOKIE}=${tokens[who]}` },
    payload,
  });
}

interface Tab {
  who: string;
  projectId: string;
  editSessionId: string;
  editing: boolean;
  version: number;
  diagramId: string;
}

async function openTab(who: string): Promise<Tab> {
  const response = await post(who, "/api/projects/open", '{"courseId":null}');
  expect(response.statusCode).toBe(200);
  const body = response.json<{
    projectId: string;
    editSessionId: string;
    editing: boolean;
    version: number;
    document: { settings: { topDiagramId: string } };
  }>();
  return { who, ...body, diagramId: body.document.settings.topDiagramId };
}

/** One of the example bodies, filled in for a tab. */
function bodyOf(tab: Tab, example: keyof typeof EXAMPLE_SAVES, seq = 0): string {
  return EXAMPLE_SAVES[example]
    .replace("$SESSION", tab.editSessionId)
    .replace("$DIAGRAM", tab.diagramId)
    .replace("$SEQ", String(seq));
}

function save(tab: Tab, example: keyof typeof EXAMPLE_SAVES, seq?: number) {
  return post(tab.who, `/api/projects/${tab.projectId}/commands`, bodyOf(tab, example, seq));
}

function editing(tab: Tab, action: "heartbeat" | "takeOver" | "release") {
  return post(tab.who, `/api/projects/${tab.projectId}/editing`, JSON.stringify({ editSessionId: tab.editSessionId, action }));
}

/** The project's log as stored: each row's seq and the id its command made, if any. */
async function log(projectId: string): Promise<{ seq: number; type: string; id: unknown }[]> {
  const rows = await testDb.db
    .selectFrom("project_commands")
    .select(["seq", "command"])
    .where("project_id", "=", projectId)
    .orderBy("seq")
    .execute();
  return rows.map((row) => {
    const command = row.command as { type: string; args?: { id?: unknown } };
    return { seq: Number(row.seq), type: command.type, id: command.args?.id };
  });
}

async function stored(projectId: string): Promise<{ version: number; document: unknown }> {
  const row = await testDb.db
    .selectFrom("projects")
    .select(["version", "document"])
    .where("id", "=", projectId)
    .executeTakeFirstOrThrow();
  return { version: Number(row.version), document: row.document };
}

/** How many elements in the stored document are named `name`. */
async function namedInDocument(projectId: string, name: string): Promise<number> {
  const { document } = await stored(projectId);
  return JSON.stringify(document).split(`"name":"${name}"`).length - 1;
}

describe("commands are stored in the order they were made (SPEC.md section 3.9)", () => {
  test("saves of n and n+1 sent together are stored as n then n+1, never n+1 alone", async () => {
    const tab = await openTab(freshStudent());
    const [first, second] = await Promise.all([save(tab, "customer"), save(tab, "orders")]);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ seq: 2, savedAt: expect.any(String) });
    // n+1 may reach the lock before n; then it is refused, and the queue sends it again.
    if (second.statusCode !== 200) {
      expect(second.statusCode).toBe(409);
      expect(second.json()).toMatchObject({ code: "outOfOrder", expected: 3 });
      expect((await save(tab, "orders")).statusCode).toBe(200);
    }
    expect(await log(tab.projectId)).toEqual([
      { seq: 1, type: "createProject", id: undefined },
      { seq: 2, type: "addExternalEntity", id: "ext-customer" },
      { seq: 3, type: "addDataStore", id: "store-orders" },
    ]);
    expect((await stored(tab.projectId)).version).toBe(3);
  });

  test("n+2 before n+1 is refused with the number expected, and stores nothing", async () => {
    const tab = await openTab(freshStudent());
    expect((await save(tab, "customer")).statusCode).toBe(200);
    const before = await stored(tab.projectId);
    const early = await save(tab, "supplier");
    expect(early.statusCode).toBe(409);
    expect(early.json()).toEqual({ code: "outOfOrder", expected: 3, message: expect.any(String) });
    expect(await stored(tab.projectId)).toEqual(before);
    expect((await log(tab.projectId)).map((row) => row.seq)).toEqual([1, 2]);
    // Sent in order afterwards, both are stored.
    expect((await save(tab, "orders")).statusCode).toBe(200);
    expect((await save(tab, "supplier")).statusCode).toBe(200);
    expect((await log(tab.projectId)).map((row) => row.id)).toEqual([undefined, "ext-customer", "store-orders", "ext-supplier"]);
  });

  test("two different commands sent together with the same seq: one is stored, the other refused", async () => {
    const tab = await openTab(freshStudent());
    const replies = await Promise.all([
      save(tab, "customer"),
      post(tab.who, `/api/projects/${tab.projectId}/commands`, bodyOf(tab, "orders").replace('"seq":3', '"seq":2')),
    ]);
    expect(replies.map((reply) => reply.statusCode).sort()).toEqual([200, 409]);
    expect((await log(tab.projectId)).map((row) => row.seq)).toEqual([1, 2]);
  });
});

describe("a resend never saves a command twice (SPEC.md sections 3.2 and 3.9)", () => {
  test("a resend after a lost reply is answered as saved and stored once", async () => {
    const tab = await openTab(freshStudent());
    const first = await save(tab, "customer");
    expect(first.statusCode).toBe(200);
    // The reply never reached the browser, so it sends the same body again.
    const again = await save(tab, "customer");
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(first.json());
    expect(await log(tab.projectId)).toHaveLength(2);
    expect(await namedInDocument(tab.projectId, "Customer")).toBe(1);
    // The queue goes on from there with no gap.
    expect((await save(tab, "orders")).statusCode).toBe(200);
  });

  test("the same body sent twice at once is stored once, and both are answered as saved", async () => {
    const tab = await openTab(freshStudent());
    const replies = await Promise.all([save(tab, "customer"), save(tab, "customer")]);
    expect(replies.map((reply) => reply.statusCode)).toEqual([200, 200]);
    expect(await log(tab.projectId)).toHaveLength(2);
    expect(await namedInDocument(tab.projectId, "Customer")).toBe(1);
  });

  test("a resend of a stored seq with a different command is refused, not taken as the stored one", async () => {
    const tab = await openTab(freshStudent());
    expect((await save(tab, "customer")).statusCode).toBe(200);
    const changed = bodyOf(tab, "customer").replace('"name":"Customer"', '"name":"Client"');
    const reply = await post(tab.who, `/api/projects/${tab.projectId}/commands`, changed);
    expect(reply.statusCode).toBe(409);
    expect(reply.json()).toMatchObject({ code: "outOfOrder", expected: 3 });
    expect(JSON.stringify((await stored(tab.projectId)).document)).not.toContain("Client");
  });
});

describe("a reused id is refused and the resend with new ids saved (SPEC.md sections 3.2 and 4.1)", () => {
  test("idInUse names the clashing id; the same seq with a new id is stored, and the old element is untouched", async () => {
    const tab = await openTab(freshStudent());
    expect((await save(tab, "customer")).statusCode).toBe(200);
    const before = await stored(tab.projectId);
    const refused = await save(tab, "clash");
    expect(refused.statusCode).toBe(422);
    expect(refused.json()).toEqual({ code: "idInUse", ids: ["ext-customer"], message: expect.any(String) });
    expect(await stored(tab.projectId)).toEqual(before);
    const renewed = await save(tab, "clashRenewed");
    expect(renewed.statusCode).toBe(200);
    expect(renewed.json()).toEqual({ seq: 3, savedAt: expect.any(String) });
    expect((await log(tab.projectId)).map((row) => row.id)).toEqual([undefined, "ext-customer", "new-1"]);
    const document = JSON.stringify((await stored(tab.projectId)).document);
    expect(document).toContain('"Customer"');
    expect(document).toContain('"Courier"');
  });
});

describe("only one tab edits a project at a time (SPEC.md section 3.9)", () => {
  test("a second tab is read-only until it takes over; then the first is refused and read-only", async () => {
    const who = freshStudent();
    const first = await openTab(who);
    expect(first.editing).toBe(true);
    const second = await openTab(who);
    expect(second.editing).toBe(false);

    // Read-only: its save is refused and its heartbeat does not claim the live lease.
    const refused = await save(second, "customer");
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toEqual({ code: "notEditing", message: expect.any(String) });
    expect((await editing(second, "heartbeat")).json()).toEqual({ editing: false, version: 1 });
    expect((await save(first, "customer")).statusCode).toBe(200);

    const taken = await editing(second, "takeOver");
    expect(taken.statusCode).toBe(200);
    const handed = taken.json<{ editing: boolean; editSessionId: string; version: number; document: unknown }>();
    expect(handed).toMatchObject({ editing: true, version: 2 });
    expect(handed.editSessionId).not.toBe(second.editSessionId);
    expect(handed.editSessionId).not.toBe(first.editSessionId);
    expect(handed.document).toEqual((await stored(first.projectId)).document);
    const editor: Tab = { ...second, editSessionId: handed.editSessionId, version: handed.version };

    // The first tab is now refused, learns it from its heartbeat, and cannot claim it back.
    const late = await save(first, "orders");
    expect(late.statusCode).toBe(409);
    expect(late.json()).toMatchObject({ code: "notEditing" });
    expect((await editing(first, "heartbeat")).json()).toEqual({ editing: false, version: 2 });
    expect((await save(first, "orders")).statusCode).toBe(409);
    // The old session id the second tab opened with is no editor either.
    expect((await save(second, "orders")).statusCode).toBe(409);

    expect((await save(editor, "orders")).statusCode).toBe(200);
    expect((await log(first.projectId)).map((row) => row.seq)).toEqual([1, 2, 3]);
  });

  test("undo after a takeover finds nothing from before it, even in the tab that made those edits", async () => {
    const who = freshStudent();
    const first = await openTab(who);
    expect((await save(first, "customer")).statusCode).toBe(200);
    const second = await openTab(who);
    const handed = (await editing(second, "takeOver")).json<{ editSessionId: string }>();
    // The first tab takes the project back: a new session again, with an empty undo stack.
    const back = (await editing(first, "takeOver")).json<{ editSessionId: string; version: number }>();
    const retaken: Tab = { ...first, editSessionId: back.editSessionId, version: back.version };
    expect(back.editSessionId).not.toBe(handed.editSessionId);

    const before = await stored(first.projectId);
    const undo = await save(retaken, "undo", 3);
    expect(undo.statusCode).toBe(422);
    expect(undo.json()).toMatchObject({ code: "refused" });
    expect(await stored(first.projectId)).toEqual(before);
    expect(await namedInDocument(first.projectId, "Customer")).toBe(1);

    // Its own edit after the takeover is undoable, so the refusal above is the takeover's.
    expect((await save(retaken, "orders")).statusCode).toBe(200);
    expect((await save(retaken, "undo", 4)).statusCode).toBe(200);
    expect(await namedInDocument(first.projectId, "Orders")).toBe(0);
    expect(await namedInDocument(first.projectId, "Customer")).toBe(1);
  });
});
