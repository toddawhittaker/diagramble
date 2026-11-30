// The save routes of SPEC.md sections 3.6 and 3.9 through the server: the bodies and
// status codes of the epic's save contract, and the refusals for what is not the
// caller's.

import Fastify, { type FastifyInstance } from "fastify";
import type { Kysely } from "kysely";
import type { Database } from "../db/schema.ts";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createTestDb, type TestDb } from "../db/testing.ts";
import { HTTP_COOKIE, HTTP_ORIGIN, makeAccounts, makeSettings, makeStaticDir, sessionToken } from "../security/harness.ts";
import { buildServer } from "../server.ts";
import { MAX_COMMAND_BODY_BYTES, projectRoutes } from "./routes.ts";
import { SAVE_BURST, SAVE_PER_SECOND } from "./save-limit.ts";
import { MAX_DOCUMENT_BYTES } from "./store.ts";

let testDb: TestDb;
let app: FastifyInstance;
let clock = Date.now();
const tokens: Record<string, string> = {};
const accounts: Record<string, { accountId: string; methodId: string }> = {};

beforeAll(async () => {
  testDb = await createTestDb();
  app = await buildServer({
    db: testDb.db,
    settings: makeSettings(HTTP_ORIGIN, makeStaticDir()),
    now: () => clock,
  });
  Object.assign(accounts, await makeAccounts(testDb.db, ["ada", "bob", "cy", "dee"]));
  for (const [name, account] of Object.entries(accounts)) {
    tokens[name] = await sessionToken(testDb.db, account, clock);
  }
});

// Every test starts after the leases of the earlier ones have lapsed.
beforeEach(() => {
  clock += 120_000;
});

afterAll(async () => {
  await app.close();
  await testDb.drop();
});

/** A request as a signed-in person, with the app's own Origin unless `headers` say otherwise. */
function send(who: string | null, url: string, body: unknown, headers: Record<string, string> = {}) {
  return app.inject({
    method: "POST",
    url,
    headers: {
      origin: HTTP_ORIGIN,
      "content-type": "application/json",
      ...(who === null ? {} : { cookie: `${HTTP_COOKIE}=${tokens[who]}` }),
      ...headers,
    },
    payload: typeof body === "string" ? body : JSON.stringify(body),
  });
}

interface Opened {
  projectId: string;
  editSessionId: string;
  editing: boolean;
  version: number;
  savedAt: string;
  document: { settings: { topDiagramId: string } };
}

async function open(who: string, courseId: string | null = null) {
  const response = await send(who, "/api/projects/open", { courseId });
  return { response, body: response.json<Opened>() };
}

let made = 0;
/** An addExternalEntity command on the project's context diagram, with fresh ids. */
function addEntity(document: Opened["document"], over: Record<string, unknown> = {}) {
  made += 1;
  return {
    type: "addExternalEntity",
    args: {
      id: `ent-${made}`,
      occurrenceId: `occ-${made}`,
      diagramId: document.settings.topDiagramId,
      name: "Customer",
      x: 10,
      y: 10,
      width: 100,
      height: 60,
      ...over,
    },
  };
}

function save(who: string, project: Pick<Opened, "projectId" | "editSessionId">, seq: number, command: unknown) {
  return send(who, `/api/projects/${project.projectId}/commands`, {
    editSessionId: project.editSessionId,
    seq,
    command,
  });
}

function editing(who: string, projectId: string, editSessionId: string, action: string) {
  return send(who, `/api/projects/${projectId}/editing`, { editSessionId, action });
}

/** Take over an opened project: the opened project with what the takeover reply changes. */
async function takeOver(who: string, project: Opened): Promise<Opened> {
  const response = await editing(who, project.projectId, project.editSessionId, "takeOver");
  return { ...project, ...response.json<Partial<Opened>>() };
}

const missing = "00000000-0000-4000-8000-000000000000";

async function courseWith(...members: string[]): Promise<string> {
  const course = await testDb.db
    .insertInto("courses")
    .values({ issuer: "https://canvas.example", context_id: `ctx-${Math.random()}`, title: "Systems analysis" })
    .returning("id")
    .executeTakeFirstOrThrow();
  for (const member of members) {
    await testDb.db
      .insertInto("course_members")
      .values({ course_id: course.id, account_id: accounts[member]!.accountId, role: "student" })
      .execute();
  }
  return course.id;
}

describe("the guard", () => {
  test.each([
    ["open", "/api/projects/open", { courseId: null }],
    ["a save", `/api/projects/${missing}/commands`, { editSessionId: "x", seq: 1, command: { type: "undo" } }],
    ["editing", `/api/projects/${missing}/editing`, { editSessionId: "x", action: "heartbeat" }],
  ])("%s: a signed-out request gets 401", async (_name, url, body) => {
    expect((await send(null, url, body)).statusCode).toBe(401);
  });

  test.each([
    ["a foreign Origin", { origin: "https://evil.example" }],
    ["no Origin", { origin: "" }],
  ])("a cross-origin request with %s gets 403 and changes nothing", async (_name, headers) => {
    const { body } = await open("ada");
    const response = await send("ada", `/api/projects/${body.projectId}/commands`, {
      editSessionId: body.editSessionId,
      seq: body.version + 1,
      command: addEntity(body.document),
    }, headers);
    expect(response.statusCode).toBe(403);
    const after = await open("ada");
    expect(after.body.version).toBe(body.version);
  });
});

describe("POST /api/projects/open", () => {
  test("makes a password account's own project on first open, and claims editing", async () => {
    const { response, body } = await open("dee");
    expect(response.statusCode).toBe(200);
    expect(body.projectId).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.editSessionId.length).toBeGreaterThan(10);
    expect(body.editing).toBe(true);
    expect(body.version).toBe(1);
    expect(new Date(body.savedAt).toISOString()).toBe(body.savedAt);
    expect(body.document.settings.topDiagramId).toEqual(expect.any(String));
  });

  test("a second tab gets the same project, read-only, with an editing session of its own", async () => {
    const first = await open("bob");
    const second = await open("bob");
    expect(second.body.projectId).toBe(first.body.projectId);
    expect(second.body.editing).toBe(false);
    expect(second.body.editSessionId).not.toBe(first.body.editSessionId);
  });

  test("a course member gets the course's project, apart from their own", async () => {
    const courseId = await courseWith("cy");
    const own = await open("cy");
    const inCourse = await open("cy", courseId);
    expect(inCourse.response.statusCode).toBe(200);
    expect(inCourse.body.projectId).not.toBe(own.body.projectId);
  });

  test("an unknown course, a course without membership and a malformed id answer the same 404", async () => {
    const others = await courseWith("bob");
    const bodies: unknown[] = [];
    for (const courseId of [missing, others, "not-a-uuid"]) {
      const { response } = await open("ada", courseId);
      expect(response.statusCode).toBe(404);
      bodies.push(response.json());
    }
    expect(bodies[0]).toEqual({ code: "notFound", message: "This course has no project for you." });
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
  });

  test.each([
    ["no courseId", {}],
    ["a number", { courseId: 4 }],
    ["not an object", "[]"],
    ["not JSON", "{courseId"],
  ])("a body with %s is 400", async (_name, body) => {
    const response = await send("ada", "/api/projects/open", body);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "invalid" });
  });
});

describe("POST /api/projects/:projectId/commands", () => {
  test("stores a command as the next seq and answers 200 with seq and savedAt", async () => {
    clock += 1000;
    const { body } = await open("ada");
    // Ada's own tab from the first test holds the lease; take over to edit here.
    const taken = await takeOver("ada", body);
    const response = await save("ada", taken, taken.version + 1, addEntity(taken.document));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ seq: taken.version + 1, savedAt: new Date(clock).toISOString() });
    const reopened = (await editing("ada", taken.projectId, taken.editSessionId, "heartbeat")).json();
    expect(reopened).toEqual({ editing: true, version: taken.version + 1 });
  });

  test("a resend of a stored seq with an equal command is answered as saved, and stored once", async () => {
    const { body } = await open("bob");
    const taken = await takeOver("bob", body);
    const command = addEntity(taken.document);
    const first = await save("bob", taken, taken.version + 1, command);
    const again = await save("bob", taken, taken.version + 1, command);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(first.json());
    const log = await testDb.db
      .selectFrom("project_commands")
      .select("seq")
      .where("project_id", "=", taken.projectId)
      .execute();
    expect(log.map((r) => Number(r.seq))).toEqual([1, taken.version + 1]);
  });

  test("a seq that skips ahead is 409 outOfOrder with the number expected, in a plain sentence", async () => {
    const { body } = await open("cy");
    const taken = await takeOver("cy", body);
    const response = await save("cy", taken, taken.version + 2, addEntity(taken.document));
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      code: "outOfOrder",
      expected: taken.version + 1,
      message: `That change is numbered ${taken.version + 2}, but the project is waiting for number ${taken.version + 1}.`,
    });
  });

  test("a session that does not hold the lease is 409 notEditing, and nothing is stored", async () => {
    const first = await open("ada");
    const taken = await takeOver("ada", first.body);
    const response = await save("ada", first.body, taken.version + 1, addEntity(taken.document));
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      code: "notEditing",
      message: "Another tab took over editing this project.",
    });
    expect((await editing("ada", taken.projectId, taken.editSessionId, "heartbeat")).json()).toEqual({
      editing: true,
      version: taken.version,
    });
  });

  test("an id already in the document is 422 idInUse with the ids; the same seq with new ids is saved", async () => {
    const { body } = await open("bob");
    const taken = await takeOver("bob", body);
    const entity = addEntity(taken.document);
    expect((await save("bob", taken, taken.version + 1, entity)).statusCode).toBe(200);
    const clash = addEntity(taken.document, { id: (entity.args as { id: string }).id });
    const refused = await save("bob", taken, taken.version + 2, clash);
    expect(refused.statusCode).toBe(422);
    expect(refused.json()).toMatchObject({ code: "idInUse", ids: [(entity.args as { id: string }).id] });
    expect(typeof refused.json().message).toBe("string");
    const fresh = await save("bob", taken, taken.version + 2, addEntity(taken.document));
    expect(fresh.statusCode).toBe(200);
  });

  test("arguments the model rejects are 422 invalid", async () => {
    const { body } = await open("cy");
    const taken = await takeOver("cy", body);
    const response = await save("cy", taken, taken.version + 1, addEntity(taken.document, { width: "wide" }));
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "invalid" });
    expect(response.json().message).toEqual(expect.any(String));
  });

  test("a command the document refuses is 422 refused", async () => {
    const { body } = await open("ada");
    const taken = await takeOver("ada", body);
    const response = await save("ada", taken, taken.version + 1, { type: "undo" });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "refused" });
  });

  test("an unknown command type is refused by the model, not stored", async () => {
    const { body } = await open("bob");
    const taken = await takeOver("bob", body);
    const response = await save("bob", taken, taken.version + 1, { type: "dropEverything", args: {} });
    expect(response.statusCode).toBe(422);
    expect(response.json().code).toMatch(/^(invalid|refused)$/);
  });

  test("an unknown project, another account's project and a malformed id answer the same 404", async () => {
    const mine = await open("ada");
    const command = addEntity(mine.body.document);
    const bodies: unknown[] = [];
    for (const [who, projectId] of [
      ["ada", missing],
      ["bob", mine.body.projectId],
      ["ada", "not-a-uuid"],
    ] as const) {
      const response = await save(who, { projectId, editSessionId: mine.body.editSessionId }, 2, command);
      expect(response.statusCode).toBe(404);
      bodies.push(response.json());
    }
    expect(bodies[0]).toEqual({ code: "notFound", message: "That project was not found." });
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
  });

  test("a body over 256 KB is 413 before it is read, and nothing is stored", async () => {
    const { body } = await open("cy");
    const taken = await takeOver("cy", body);
    const huge = addEntity(taken.document, { name: "x".repeat(MAX_COMMAND_BODY_BYTES) });
    const response = await save("cy", taken, taken.version + 1, huge);
    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({
      code: "tooLarge",
      message: "That change is larger than 256 KB, so it was not saved.",
    });
    expect((await editing("cy", taken.projectId, taken.editSessionId, "heartbeat")).json()).toMatchObject({
      version: taken.version,
    });
  });

  test("a command just under the limit is not refused for its size", async () => {
    const { body } = await open("cy");
    const taken = await takeOver("cy", body);
    const filler = "x".repeat(MAX_COMMAND_BODY_BYTES - 1024);
    const response = await save("cy", taken, taken.version + 1, addEntity(taken.document, { name: filler }));
    expect(response.statusCode).not.toBe(413);
  });

  test("a save that would make the document over 5 MB is 413 tooLarge", async () => {
    const { body } = await open("bob");
    const taken = await takeOver("bob", body);
    const bloated = { ...taken.document, padding: "x".repeat(MAX_DOCUMENT_BYTES) };
    await testDb.db
      .updateTable("projects")
      .set({ document: JSON.stringify(bloated) })
      .where("id", "=", taken.projectId)
      .execute();
    const response = await save("bob", taken, taken.version + 1, addEntity(taken.document));
    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({
      code: "tooLarge",
      message: "That change would make the project larger than 5 MB, so it was not saved.",
    });
  });

  test.each([
    ["no editSessionId", { seq: 2, command: { type: "undo" } }],
    ["seq 0", { editSessionId: "s", seq: 0, command: { type: "undo" } }],
    ["a fractional seq", { editSessionId: "s", seq: 1.5, command: { type: "undo" } }],
    ["a string seq", { editSessionId: "s", seq: "2", command: { type: "undo" } }],
    ["no command", { editSessionId: "s", seq: 2 }],
    ["a command without a type", { editSessionId: "s", seq: 2, command: { args: {} } }],
    ["not JSON", "{"],
  ])("a body with %s is 400", async (_name, payload) => {
    const response = await send("ada", `/api/projects/${missing}/commands`, payload);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "invalid" });
  });

  test("a body that is not JSON by its content type is 400, not a server error", async () => {
    const response = await send("ada", `/api/projects/${missing}/commands`, "seq=1", {
      "content-type": "text/plain",
    });
    expect(response.statusCode).toBe(400);
  });

  test("the origin of a stored command is the student's, whatever the body says", async () => {
    const { body } = await open("ada");
    const taken = await takeOver("ada", body);
    const response = await send("ada", `/api/projects/${taken.projectId}/commands`, {
      editSessionId: taken.editSessionId,
      seq: taken.version + 1,
      origin: "ai",
      command: { ...addEntity(taken.document), origin: "ai" },
    });
    expect(response.statusCode).toBe(200);
    const row = await testDb.db
      .selectFrom("project_commands")
      .select(["origin", "command"])
      .where("project_id", "=", taken.projectId)
      .where("seq", "=", String(taken.version + 1))
      .executeTakeFirstOrThrow();
    expect(row.origin).toBe("student");
    expect(row.command).not.toHaveProperty("origin");
  });
});

describe("POST /api/projects/:projectId/editing", () => {
  test("a heartbeat from the holder renews the lease and reports editing and the version", async () => {
    const { body } = await open("cy", await courseWith("cy"));
    clock += 30_000;
    const response = await editing("cy", body.projectId, body.editSessionId, "heartbeat");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ editing: true, version: body.version });
    const row = await testDb.db
      .selectFrom("projects")
      .select("editor_expires_at")
      .where("id", "=", body.projectId)
      .executeTakeFirstOrThrow();
    expect(row.editor_expires_at?.getTime()).toBe(clock + 60_000);
  });

  test("a heartbeat from a second tab says it is not editing while the first holds a live lease", async () => {
    const courseId = await courseWith("ada");
    const first = await open("ada", courseId);
    const second = await open("ada", courseId);
    const response = await editing("ada", second.body.projectId, second.body.editSessionId, "heartbeat");
    expect(response.json()).toEqual({ editing: false, version: first.body.version });
  });

  test("a heartbeat from a second tab never takes a lease that has lapsed; the first tab keeps it", async () => {
    const courseId = await courseWith("bob");
    const first = await open("bob", courseId);
    const second = await open("bob", courseId);
    clock += 61_000;
    const response = await editing("bob", second.body.projectId, second.body.editSessionId, "heartbeat");
    expect(response.json()).toEqual({ editing: false, version: first.body.version });
    const refused = await save("bob", second.body, first.body.version + 1, addEntity(second.body.document));
    expect(refused.json()).toMatchObject({ code: "notEditing" });
    expect((await editing("bob", first.body.projectId, first.body.editSessionId, "heartbeat")).json()).toEqual({
      editing: true,
      version: first.body.version,
    });
  });

  test("a takeover hands over a new session id and the saved project; the old tab is then refused", async () => {
    const courseId = await courseWith("cy");
    const first = await open("cy", courseId);
    expect(first.body.editing).toBe(true);
    const saved = await save("cy", first.body, first.body.version + 1, addEntity(first.body.document));
    expect(saved.statusCode).toBe(200);

    const response = await editing("cy", first.body.projectId, first.body.editSessionId, "takeOver");
    expect(response.statusCode).toBe(200);
    const taken = response.json<Opened>();
    expect(taken.editing).toBe(true);
    expect(taken.editSessionId).not.toBe(first.body.editSessionId);
    expect(taken.version).toBe(first.body.version + 1);
    expect(taken.savedAt).toBe(new Date(clock).toISOString());
    expect(taken.document).toEqual(
      expect.objectContaining({ settings: first.body.document.settings }),
    );
    expect(JSON.stringify(taken.document)).toContain("ent-");

    expect((await editing("cy", first.body.projectId, first.body.editSessionId, "heartbeat")).json()).toMatchObject({
      editing: false,
    });
    const refused = await save("cy", first.body, taken.version + 1, addEntity(taken.document));
    expect(refused.statusCode).toBe(409);
    expect(refused.json().code).toBe("notEditing");
  });

  test("a takeover leaves undo with nothing to reach from before it", async () => {
    const courseId = await courseWith("ada");
    const first = await open("ada", courseId);
    await save("ada", first.body, first.body.version + 1, addEntity(first.body.document));
    const taken = await takeOver("ada", first.body);
    const undo = await save("ada", taken, taken.version + 1, { type: "undo" });
    expect(undo.statusCode).toBe(422);
    expect(undo.json().code).toBe("refused");
  });

  test("a release frees the lease so another tab can take it; a release by a stranger session changes nothing", async () => {
    const courseId = await courseWith("bob");
    const first = await open("bob", courseId);
    const second = await open("bob", courseId);

    const stranger = await editing("bob", second.body.projectId, second.body.editSessionId, "release");
    expect(stranger.statusCode).toBe(204);
    expect(stranger.body).toBe("");
    expect((await editing("bob", second.body.projectId, second.body.editSessionId, "heartbeat")).json())
      .toMatchObject({ editing: false });

    const released = await editing("bob", first.body.projectId, first.body.editSessionId, "release");
    expect(released.statusCode).toBe(204);
    // A free lease is claimed only by an open or a takeover, never by a heartbeat.
    expect((await editing("bob", second.body.projectId, second.body.editSessionId, "heartbeat")).json())
      .toMatchObject({ editing: false });
    expect((await open("bob", courseId)).body.editing).toBe(true);
  });

  test("a body over 4 KB is 413 with a sentence that says 4 KB", async () => {
    const { body } = await open("dee", await courseWith("dee"));
    const response = await send("dee", `/api/projects/${body.projectId}/editing`, {
      editSessionId: body.editSessionId,
      action: "heartbeat",
      pad: "x".repeat(8 * 1024),
    });
    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({ code: "tooLarge", message: "That request is larger than 4 KB, so the server did not read it." });
  });

  test("another account's project and an unknown project answer 404 for every action, and change nothing", async () => {
    const courseId = await courseWith("ada");
    const mine = await open("ada", courseId);
    for (const action of ["heartbeat", "takeOver", "release"]) {
      for (const [who, projectId] of [
        ["bob", mine.body.projectId],
        ["ada", missing],
        ["ada", "not-a-uuid"],
      ] as const) {
        const response = await editing(who, projectId, mine.body.editSessionId, action);
        expect(response.statusCode).toBe(404);
        expect(response.json()).toEqual({ code: "notFound", message: "That project was not found." });
      }
    }
    expect((await editing("ada", mine.body.projectId, mine.body.editSessionId, "heartbeat")).json()).toEqual({
      editing: true,
      version: mine.body.version,
    });
  });

  test.each([
    ["an unknown action", { editSessionId: "s", action: "steal" }],
    ["no action", { editSessionId: "s" }],
    ["no editSessionId", { action: "heartbeat" }],
    ["an editSessionId with a NUL", { editSessionId: "a\u0000b", action: "heartbeat" }],
  ])("a body with %s is 400", async (_name, payload) => {
    const response = await send("ada", `/api/projects/${missing}/editing`, payload);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "invalid" });
  });
});

describe("refusals that must never reach the database as a 500", () => {
  test("a command holding a NUL character is 422 invalid, and nothing is stored", async () => {
    const { body } = await open("dee", await courseWith("dee"));
    const response = await save("dee", body, body.version + 1, {
      type: "describe",
      args: { elementId: body.document.settings.topDiagramId, description: "a\u0000b" },
    });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual({
      code: "invalid",
      message: "That change holds a character that cannot be saved, so it was not saved.",
    });
    expect((await editing("dee", body.projectId, body.editSessionId, "heartbeat")).json()).toEqual({
      editing: true,
      version: body.version,
    });
  });

  test("an unexpected failure answers 500 with a fixed sentence, never the internal error", async () => {
    const secret = "relation project_secret_table does not exist";
    const broken = new Proxy({}, {
      get() {
        throw new Error(secret);
      },
    }) as Kysely<Database>;
    const bare = Fastify();
    bare.decorateRequest("signedIn", null);
    bare.addHook("onRequest", async (request) => {
      request.signedIn = { accountId: missing } as NonNullable<typeof request.signedIn>;
    });
    projectRoutes(bare, { db: broken, now: () => clock });
    try {
      for (const [url, payload] of [
        ["/api/projects/open", { courseId: null }],
        [`/api/projects/${missing}/commands`, { editSessionId: "s", seq: 2, command: { type: "undo" } }],
        [`/api/projects/${missing}/editing`, { editSessionId: "s", action: "heartbeat" }],
      ] as const) {
        const response = await bare.inject({ method: "POST", url, payload });
        expect(response.statusCode).toBe(500);
        expect(response.json()).toEqual({
          code: "serverError",
          message: "Something went wrong on the server. Your work is held in this tab and will be sent again.",
        });
        expect(response.body).not.toContain("project_secret_table");
      }
    } finally {
      await bare.close();
    }
  });
});

describe("the per-account limit on saves and the lease", () => {
  test(`allows a burst of ${SAVE_BURST}, then answers 429 tooMany, and refills at ${SAVE_PER_SECOND} a second`, async () => {
    expect([SAVE_BURST, SAVE_PER_SECOND]).toEqual([60, 20]);
    const time = { now: clock };
    const limited = await buildServer({
      db: testDb.db,
      settings: makeSettings(HTTP_ORIGIN, makeStaticDir()),
      now: () => time.now,
    });
    const token = await sessionToken(testDb.db, accounts.ada!, time.now);
    const other = await sessionToken(testDb.db, accounts.bob!, time.now);
    const post = (cookie: string, url: string, payload: unknown) =>
      limited.inject({
        method: "POST",
        url,
        headers: { origin: HTTP_ORIGIN, "content-type": "application/json", cookie: `${HTTP_COOKIE}=${cookie}` },
        payload: JSON.stringify(payload),
      });
    try {
      const opened = (await post(token, "/api/projects/open", { courseId: null })).json<Opened>();
      const beat = () => post(token, `/api/projects/${opened.projectId}/editing`, {
        editSessionId: opened.editSessionId,
        action: "heartbeat",
      });
      // The open above took one place in the burst.
      for (let i = 0; i < SAVE_BURST - 1; i += 1) expect((await beat()).statusCode).toBe(200);

      const refused = await beat();
      expect(refused.statusCode).toBe(429);
      expect(refused.headers["retry-after"]).toBe("1");
      expect(refused.json()).toEqual({
        code: "tooMany",
        message: "Changes are arriving faster than the server takes them, so this one will be sent again in a moment.",
      });
      const command = await post(token, `/api/projects/${opened.projectId}/commands`, {
        editSessionId: opened.editSessionId,
        seq: opened.version + 1,
        command: addEntity(opened.document),
      });
      expect(command.statusCode).toBe(429);

      // Another account has its own allowance.
      const others = (await post(other, "/api/projects/open", { courseId: null })).json<Opened>();
      expect((await post(other, `/api/projects/${others.projectId}/editing`, {
        editSessionId: others.editSessionId,
        action: "heartbeat",
      })).statusCode).toBe(200);

      time.now += 1000;
      for (let i = 0; i < SAVE_PER_SECOND; i += 1) expect((await beat()).statusCode).toBe(200);
      expect((await beat()).statusCode).toBe(429);
    } finally {
      await limited.close();
    }
  });

  test("opening a project spends the same allowance, so an account that has used its burst gets 429 on open", async () => {
    const limited = await buildServer({
      db: testDb.db,
      settings: makeSettings(HTTP_ORIGIN, makeStaticDir()),
      now: () => clock,
    });
    const token = await sessionToken(testDb.db, accounts.ada!, clock);
    const post = (url: string, payload: unknown) =>
      limited.inject({
        method: "POST",
        url,
        headers: { origin: HTTP_ORIGIN, "content-type": "application/json", cookie: `${HTTP_COOKIE}=${token}` },
        payload: JSON.stringify(payload),
      });
    try {
      const opened = (await post("/api/projects/open", { courseId: null })).json<Opened>();
      // The open above took one place in the burst.
      for (let i = 0; i < SAVE_BURST - 1; i += 1) {
        const beat = await post(`/api/projects/${opened.projectId}/editing`, {
          editSessionId: opened.editSessionId,
          action: "heartbeat",
        });
        expect(beat.statusCode).toBe(200);
      }

      const refused = await post("/api/projects/open", { courseId: null });
      expect(refused.statusCode).toBe(429);
      expect(refused.headers["retry-after"]).toBe("1");
      expect(refused.json()).toMatchObject({ code: "tooMany" });
    } finally {
      await limited.close();
    }
  });
});
