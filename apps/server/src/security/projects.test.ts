// Students' saved work is theirs alone (SPEC.md sections 3.6 and 3.9, and section 1,
// "Sign-in"): the save routes refuse another account, a course the account is not in,
// a cross-origin request, a signed-out request and an oversized body, and each refusal
// leaves the project as it was and shows nothing of it.

import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createTestDb, type TestDb } from "../db/testing.ts";
import { MAX_COMMAND_BODY_BYTES } from "../projects/routes.ts";
import { buildServer } from "../server.ts";
import { HTTP_COOKIE, HTTP_ORIGIN, makeAccounts, makeSettings, makeStaticDir, sessionToken } from "./harness.ts";

let testDb: TestDb;
let app: FastifyInstance;
let clock = Date.now();
const tokens: Record<string, string> = {};
const accountIds: Record<string, string> = {};

interface Opened {
  projectId: string;
  editSessionId: string;
  editing: boolean;
  version: number;
  document: { settings: { topDiagramId: string } };
}

// The owner's project, opened once; every test checks it is unchanged afterwards.
let owned: Opened;
let ownedCourse: string;
let ownedInCourse: Opened;

beforeAll(async () => {
  testDb = await createTestDb();
  app = await buildServer({ db: testDb.db, settings: makeSettings(HTTP_ORIGIN, makeStaticDir()), now: () => clock });
  const accounts = await makeAccounts(testDb.db, ["owner", "other"]);
  for (const [name, account] of Object.entries(accounts)) {
    tokens[name] = await sessionToken(testDb.db, account, clock);
    accountIds[name] = account.accountId;
  }
  owned = (await send("owner", "/api/projects/open", { courseId: null })).json<Opened>();
  ownedCourse = await courseWith("owner");
  ownedInCourse = (await send("owner", "/api/projects/open", { courseId: ownedCourse })).json<Opened>();
});

// The owner's leases stay live through every test: the clock moves a little only.
beforeEach(() => {
  clock += 1_000;
});

afterAll(async () => {
  await app.close();
  await testDb.drop();
});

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

async function courseWith(...members: string[]): Promise<string> {
  const course = await testDb.db
    .insertInto("courses")
    .values({ issuer: "https://canvas.example", context_id: `ctx-${Math.random()}`, title: "Systems analysis" })
    .returning("id")
    .executeTakeFirstOrThrow();
  for (const member of members) {
    await testDb.db
      .insertInto("course_members")
      .values({ course_id: course.id, account_id: accountIds[member]!, role: "student" })
      .execute();
  }
  return course.id;
}

/** Everything a refusal must leave alone: every project row and every log row. */
async function everything() {
  const projects = await testDb.db.selectFrom("projects").selectAll().orderBy("id").execute();
  const commands = await testDb.db.selectFrom("project_commands").selectAll().orderBy("project_id").orderBy("seq").execute();
  return { projects, commands };
}

function addCustomer(project: Opened) {
  return {
    editSessionId: project.editSessionId,
    seq: project.version + 1,
    command: {
      type: "addExternalEntity",
      args: {
        id: "ext-customer",
        occurrenceId: "occ-customer",
        diagramId: project.document.settings.topDiagramId,
        name: "Customer",
        x: 40,
        y: 40,
        width: 120,
        height: 60,
      },
    },
  };
}

/** The three save routes, each with a body that would succeed for the owner's own tab. */
function requests(project: Opened, courseId: string | null) {
  return [
    ["open", "/api/projects/open", { courseId }],
    ["a save", `/api/projects/${project.projectId}/commands`, addCustomer(project)],
    ["a heartbeat", `/api/projects/${project.projectId}/editing`, { editSessionId: project.editSessionId, action: "heartbeat" }],
    ["a takeover", `/api/projects/${project.projectId}/editing`, { editSessionId: project.editSessionId, action: "takeOver" }],
    ["a release", `/api/projects/${project.projectId}/editing`, { editSessionId: project.editSessionId, action: "release" }],
  ] as const;
}

/** A refusal shows none of the project: no document, no session id, no name in it. */
function showsNothing(body: string, project: Opened): void {
  expect(body).not.toContain(project.editSessionId);
  expect(body).not.toContain(project.document.settings.topDiagramId);
  expect(body).not.toContain("document");
}

describe("another account", () => {
  test.each(["a save", "a heartbeat", "a takeover", "a release"])(
    "%s on the owner's project, with the owner's session id, is 404 and changes nothing",
    async (name) => {
      const [, url, body] = requests(owned, null).find(([label]) => label === name)!;
      const before = await everything();
      const response = await send("other", url, body);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toMatchObject({ code: "notFound" });
      showsNothing(response.body, owned);
      expect(await everything()).toEqual(before);
    },
  );

  test("cannot take the owner's lease: the owner still saves after the attempt", async () => {
    await send("other", `/api/projects/${owned.projectId}/editing`, { editSessionId: "mine", action: "takeOver" });
    const heartbeat = await send("owner", `/api/projects/${owned.projectId}/editing`, {
      editSessionId: owned.editSessionId,
      action: "heartbeat",
    });
    expect(heartbeat.json()).toMatchObject({ editing: true });
  });

  test("opening its own project never gives it the owner's", async () => {
    const response = await send("other", "/api/projects/open", { courseId: null });
    expect(response.statusCode).toBe(200);
    expect(response.json<Opened>().projectId).not.toBe(owned.projectId);
  });
});

describe("a course without membership", () => {
  test("opening another course's project is 404, the same as an unknown course, and makes nothing", async () => {
    const before = await everything();
    const notMine = await send("other", "/api/projects/open", { courseId: ownedCourse });
    const unknown = await send("other", "/api/projects/open", { courseId: "00000000-0000-4000-8000-000000000000" });
    expect(notMine.statusCode).toBe(404);
    expect(notMine.json()).toEqual(unknown.json());
    showsNothing(notMine.body, ownedInCourse);
    expect(await everything()).toEqual(before);
  });

  test("an empty course, which the account is also not in, makes no project", async () => {
    const empty = await courseWith();
    const before = await everything();
    expect((await send("other", "/api/projects/open", { courseId: empty })).statusCode).toBe(404);
    expect(await everything()).toEqual(before);
  });
});

describe("a cross-origin POST", () => {
  const ORIGINS = [
    ["a foreign Origin", { origin: "https://evil.example" }],
    ["the app's host on another scheme", { origin: "https://localhost:3000" }],
    ["no Origin", { origin: "" }],
  ] as const;
  for (const [originName, headers] of ORIGINS) {
    test.each(["open", "a save", "a heartbeat", "a takeover", "a release"])(
      `%s with ${originName} is 403 and changes nothing`,
      async (name) => {
        const [, url, body] = requests(owned, null).find(([label]) => label === name)!;
        const before = await everything();
        const response = await send("owner", url, body, headers);
        expect(response.statusCode).toBe(403);
        showsNothing(response.body, owned);
        expect(await everything()).toEqual(before);
      },
    );
  }
});

describe("a signed-out request", () => {
  test.each(["open", "a save", "a heartbeat", "a takeover", "a release"])(
    "%s is 401 and changes nothing",
    async (name) => {
      const [, url, body] = requests(owned, null).find(([label]) => label === name)!;
      const before = await everything();
      const response = await send(null, url, body);
      expect(response.statusCode).toBe(401);
      showsNothing(response.body, owned);
      expect(await everything()).toEqual(before);
    },
  );

  test("a forged session cookie is 401 on a save", async () => {
    const response = await send(null, `/api/projects/${owned.projectId}/commands`, addCustomer(owned), {
      cookie: `${HTTP_COOKIE}=${"a".repeat(43)}`,
    });
    expect(response.statusCode).toBe(401);
  });
});

describe("an oversized body", () => {
  test("a save over the command limit is 413 and stores nothing", async () => {
    const body = addCustomer(owned);
    const padded = JSON.stringify({ ...body, command: { ...body.command, args: { ...body.command.args, name: "x".repeat(MAX_COMMAND_BODY_BYTES) } } });
    const before = await everything();
    const response = await send("owner", `/api/projects/${owned.projectId}/commands`, padded);
    expect(response.statusCode).toBe(413);
    expect(await everything()).toEqual(before);
  });

  test("a save just over the limit by its byte length, in characters of several bytes, is 413", async () => {
    const body = addCustomer(owned);
    // Under the limit in characters, over it in UTF-8 bytes.
    const name = "é".repeat(MAX_COMMAND_BODY_BYTES / 2);
    const response = await send("owner", `/api/projects/${owned.projectId}/commands`, {
      ...body,
      command: { ...body.command, args: { ...body.command.args, name } },
    });
    expect(response.statusCode).toBe(413);
  });

  test.each([
    ["open", "/api/projects/open"],
    ["editing", "/api/projects/$id/editing"],
  ])("%s with a body of a command's size is refused, not read", async (_name, path) => {
    const url = path.replace("$id", owned.projectId);
    const before = await everything();
    const response = await send("owner", url, { courseId: null, editSessionId: owned.editSessionId, action: "heartbeat", pad: "x".repeat(64 * 1024) });
    expect(response.statusCode).toBe(413);
    expect(await everything()).toEqual(before);
  });
});
