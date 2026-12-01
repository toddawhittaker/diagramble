// The fake of the save routes (SPEC.md sections 3.6 and 3.9) must answer as the real
// server does, so a trial or a Playwright spec that runs against it sees the same
// statuses, codes and bodies.
//
// EXAMPLE_SAVES is copied, literal for literal, from apps/server/src/projects/exit.test.ts
// (the same text apps/web/src/saving/exit.test.ts sends through the save queue), and the
// request and reply shapes checked below are the ones that file checks against the real
// server. If that file changes, change this one with it.
import type { Connect } from "vite";
import { describe, expect, test } from "vitest";
import {
  createFakeApi,
  FAKE_PERSON,
  type FakeHandler,
  type FakeReply,
  fakeApi,
  fakeApiMiddleware,
  LEASE_SECONDS,
  MAX_COMMAND_BODY_BYTES,
} from "./fake-api.ts";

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

type Example = keyof typeof EXAMPLE_SAVES;

function makeApi() {
  const clock = { now: Date.UTC(2026, 10, 30, 12, 0, 0) };
  const handler = createFakeApi({ now: () => clock.now });
  return { handler, clock };
}

function post(handler: FakeHandler, path: string, body: string): FakeReply {
  const answer = handler({ method: "POST", path, body });
  if (answer === undefined) throw new Error(`The fake did not answer ${path}.`);
  return answer;
}

type OpenBody = {
  projectId: string;
  editSessionId: string;
  editing: boolean;
  version: number;
  savedAt: string;
  document: { name?: string; settings: { topDiagramId: string } };
};

type Tab = { handler: FakeHandler; projectId: string; editSessionId: string; diagramId: string };

const COURSE_A = "6f1c2a40-0b7e-4c52-9a77-3d1f0c5e8a11";
const COURSE_B = "b3d90e7a-5c12-4f08-8e21-7a4c6d2f9b30";

function openTab(handler: FakeHandler, courseId: string | null = null): { tab: Tab; reply: FakeReply; body: OpenBody } {
  const reply = post(handler, "/api/projects/open", JSON.stringify({ courseId }));
  const body = reply.body as OpenBody;
  const tab = { handler, projectId: body.projectId, editSessionId: body.editSessionId, diagramId: body.document.settings.topDiagramId };
  return { tab, reply, body };
}

function bodyOf(tab: Tab, example: Example, seq = 0): string {
  return EXAMPLE_SAVES[example]
    .replace("$SESSION", tab.editSessionId)
    .replace("$DIAGRAM", tab.diagramId)
    .replace("$SEQ", String(seq));
}

function save(tab: Tab, example: Example, seq?: number): FakeReply {
  return post(tab.handler, `/api/projects/${tab.projectId}/commands`, bodyOf(tab, example, seq));
}

function editing(tab: Tab, action: "heartbeat" | "takeOver" | "release"): FakeReply {
  return post(tab.handler, `/api/projects/${tab.projectId}/editing`, JSON.stringify({ editSessionId: tab.editSessionId, action }));
}

describe("opening a project (SPEC.md sections 2 and 3.9)", () => {
  test("the first open makes the project with server-made ids, an empty name and version 1", () => {
    const { handler } = makeApi();
    const { reply, body } = openTab(handler);
    expect(reply.status).toBe(200);
    expect(body).toEqual({
      projectId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      editSessionId: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
      editing: true,
      version: 1,
      savedAt: expect.any(String),
      document: expect.objectContaining({ settings: expect.objectContaining({ topDiagramId: expect.any(String) }) }),
    });
    expect(new Date(body.savedAt).toISOString()).toBe(body.savedAt);
    const text = JSON.stringify(body.document);
    // createProject made one context diagram, one process and one occurrence, each with its own server-made id.
    expect(text).toContain(body.document.settings.topDiagramId);
    expect(text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g)?.length).toBeGreaterThanOrEqual(3);
  });

  test("two fakes make different ids, and a reopen returns the same project", () => {
    const first = openTab(makeApi().handler).body;
    const second = openTab(makeApi().handler).body;
    expect(first.document.settings.topDiagramId).not.toBe(second.document.settings.topDiagramId);

    const { handler } = makeApi();
    const one = openTab(handler);
    const again = openTab(handler);
    expect(again.body.projectId).toBe(one.body.projectId);
    expect(again.body.document).toEqual(one.body.document);
  });

  test("each course, and the account's own project, has its own project", () => {
    const { handler } = makeApi();
    const own = openTab(handler, null).body;
    const a = openTab(handler, COURSE_A).body;
    const b = openTab(handler, COURSE_B).body;
    expect(new Set([own.projectId, a.projectId, b.projectId]).size).toBe(3);
    expect(openTab(handler, COURSE_A).body.projectId).toBe(a.projectId);
    expect(openTab(handler, null).body.projectId).toBe(own.projectId);
  });

  test("a course id that is not a UUID is a 404 notFound, as on the server", () => {
    const { handler } = makeApi();
    for (const courseId of ["course-a", "", "00000000-0000-4000-8000-00000000000g"]) {
      const answer = post(handler, "/api/projects/open", JSON.stringify({ courseId }));
      expect(answer.status, courseId).toBe(404);
      expect(answer.body).toEqual({ code: "notFound", message: expect.any(String) });
    }
  });

  test("a body that is not { courseId: string | null } is a 400 invalid", () => {
    const { handler } = makeApi();
    for (const body of ["{}", '{"courseId":3}', '{"courseId":"' + "x".repeat(65) + '"}', "not json", ""]) {
      const answer = post(handler, "/api/projects/open", body);
      expect(answer.status).toBe(400);
      expect(answer.body).toEqual({ code: "invalid", message: expect.any(String) });
    }
  });

  test("a body past 4 KB is a 413 tooLarge", () => {
    const { handler } = makeApi();
    const answer = post(handler, "/api/projects/open", JSON.stringify({ courseId: null, padding: "x".repeat(5000) }));
    expect(answer.status).toBe(413);
    expect(answer.body).toEqual({ code: "tooLarge", message: expect.any(String) });
  });
});

describe("commands are stored in the order they were made (SPEC.md section 3.9)", () => {
  test("a saved command is answered with its seq and time, and the next open holds it", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    const saved = save(tab, "customer");
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ seq: 2, savedAt: expect.any(String) });
    expect((save(tab, "orders").body as { seq: number }).seq).toBe(3);

    const reopened = openTab(handler).body;
    expect(reopened.version).toBe(3);
    expect(reopened.savedAt).toBe((saved.body as { savedAt: string }).savedAt);
    const text = JSON.stringify(reopened.document);
    expect(text).toContain('"Customer"');
    expect(text).toContain('"Orders"');
  });

  test("n+2 before n+1 is refused with the number expected, and stores nothing", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    expect(save(tab, "customer").status).toBe(200);
    const early = save(tab, "supplier");
    expect(early.status).toBe(409);
    expect(early.body).toEqual({ code: "outOfOrder", expected: 3, message: expect.any(String) });
    expect(openTab(handler).body.version).toBe(2);
    expect(save(tab, "orders").status).toBe(200);
    expect(save(tab, "supplier").status).toBe(200);
  });

  test("two different commands for the same seq: one is stored, the other refused", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    expect(save(tab, "customer").status).toBe(200);
    const other = post(tab.handler, `/api/projects/${tab.projectId}/commands`, bodyOf(tab, "orders").replace('"seq":3', '"seq":2'));
    expect(other.status).toBe(409);
    expect(other.body).toMatchObject({ code: "outOfOrder", expected: 3 });
  });
});

describe("a resend never saves a command twice (SPEC.md sections 3.2 and 3.9)", () => {
  test("a resend after a lost reply is answered as saved and stored once", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    const first = save(tab, "customer");
    const again = save(tab, "customer");
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(JSON.stringify(openTab(handler).body.document).split('"name":"Customer"')).toHaveLength(2);
    expect(save(tab, "orders").status).toBe(200);
  });

  test("a resend of a stored seq with a different command is refused, not taken as the stored one", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    expect(save(tab, "customer").status).toBe(200);
    const changed = post(
      tab.handler,
      `/api/projects/${tab.projectId}/commands`,
      bodyOf(tab, "customer").replace('"name":"Customer"', '"name":"Client"'),
    );
    expect(changed.status).toBe(409);
    expect(changed.body).toMatchObject({ code: "outOfOrder", expected: 3 });
    expect(JSON.stringify(openTab(handler).body.document)).not.toContain("Client");
  });

  test("a resend whose keys are in another order is still the stored command", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    const first = save(tab, "customer");
    const reordered = JSON.stringify({
      command: (JSON.parse(bodyOf(tab, "customer")) as { command: unknown }).command,
      seq: 2,
      editSessionId: tab.editSessionId,
    });
    expect(post(tab.handler, `/api/projects/${tab.projectId}/commands`, reordered)).toEqual({ status: 200, body: first.body });
  });
});

describe("a reused id is refused and the resend with a new id saved (SPEC.md sections 3.2 and 4.1)", () => {
  test("idInUse names the clashing id; the same seq with a new id is stored, and the old element is untouched", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    expect(save(tab, "customer").status).toBe(200);
    const refused = save(tab, "clash");
    expect(refused.status).toBe(422);
    expect(refused.body).toEqual({ code: "idInUse", ids: ["ext-customer"], message: expect.any(String) });
    expect(openTab(handler).body.version).toBe(2);

    const renewed = save(tab, "clashRenewed");
    expect(renewed.status).toBe(200);
    expect(renewed.body).toEqual({ seq: 3, savedAt: expect.any(String) });
    const text = JSON.stringify(openTab(handler).body.document);
    expect(text).toContain('"Customer"');
    expect(text).toContain('"Courier"');
  });

  test("a command the model refuses is a 422 with its code and message, and stores nothing", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    const unknown = post(
      tab.handler,
      `/api/projects/${tab.projectId}/commands`,
      JSON.stringify({ editSessionId: tab.editSessionId, seq: 2, command: { type: "noSuchCommand", args: {} } }),
    );
    expect(unknown.status).toBe(422);
    expect(unknown.body).toEqual({ code: expect.stringMatching(/^(invalid|refused)$/), message: expect.any(String) });
    expect(openTab(handler).body.version).toBe(1);
  });
});

describe("the body of a save is checked as the server checks it", () => {
  test("a malformed envelope is a 400 invalid", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    const path = `/api/projects/${tab.projectId}/commands`;
    for (const body of ["", "{", "{}", '{"editSessionId":"bad id!","seq":2,"command":{"type":"x"}}', `{"editSessionId":"${tab.editSessionId}","seq":0,"command":{"type":"x"}}`]) {
      const answer = post(handler, path, body);
      expect(answer.status).toBe(400);
      expect(answer.body).toEqual({ code: "invalid", message: expect.any(String) });
    }
  });

  test("a body past 256 KB is a 413 tooLarge", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    const big = JSON.stringify({ editSessionId: tab.editSessionId, seq: 2, command: { type: "x", args: "y".repeat(MAX_COMMAND_BODY_BYTES) } });
    const answer = post(handler, `/api/projects/${tab.projectId}/commands`, big);
    expect(answer.status).toBe(413);
    expect(answer.body).toEqual({ code: "tooLarge", message: expect.any(String) });
  });

  test("text a database could not store is a 422 invalid", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    const path = `/api/projects/${tab.projectId}/commands`;
    for (const name of ["a\u0000b", "half\ud800"]) {
      const body = JSON.stringify({
        editSessionId: tab.editSessionId,
        seq: 2,
        command: { type: "addExternalEntity", args: { id: "e", occurrenceId: "o", diagramId: tab.diagramId, name, x: 0, y: 0, width: 1, height: 1 } },
      });
      const answer = post(handler, path, body);
      expect(answer.status).toBe(422);
      expect(answer.body).toEqual({ code: "invalid", message: expect.any(String) });
    }
  });

  test("an unknown or malformed project id is a 404 notFound, for a save and for the lease alike", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    for (const id of ["not-a-uuid", "00000000-0000-4000-8000-000000000000"]) {
      const saved = post(handler, `/api/projects/${id}/commands`, bodyOf(tab, "customer"));
      expect(saved.status).toBe(404);
      expect(saved.body).toEqual({ code: "notFound", message: expect.any(String) });
      for (const action of ["heartbeat", "takeOver", "release"]) {
        const answer = post(handler, `/api/projects/${id}/editing`, JSON.stringify({ editSessionId: tab.editSessionId, action }));
        expect(answer.status).toBe(404);
        expect(answer.body).toEqual({ code: "notFound", message: expect.any(String) });
      }
    }
  });

  test("an editing body with an unknown action is a 400 invalid", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    const answer = post(handler, `/api/projects/${tab.projectId}/editing`, JSON.stringify({ editSessionId: tab.editSessionId, action: "steal" }));
    expect(answer.status).toBe(400);
  });
});

describe("only one tab edits a project at a time (SPEC.md section 3.9)", () => {
  test("a second tab is read-only until it takes over; then the first is refused and read-only", () => {
    const { handler } = makeApi();
    const { tab: first, body: firstOpen } = openTab(handler);
    expect(firstOpen.editing).toBe(true);
    const { tab: second, body: secondOpen } = openTab(handler);
    expect(secondOpen.editing).toBe(false);

    // Read-only: its save is refused and its heartbeat does not claim the live lease.
    const refused = save(second, "customer");
    expect(refused.status).toBe(409);
    expect(refused.body).toEqual({ code: "notEditing", message: expect.any(String) });
    expect(editing(second, "heartbeat").body).toEqual({ editing: false, version: 1 });
    expect(save(first, "customer").status).toBe(200);

    const taken = editing(second, "takeOver");
    expect(taken.status).toBe(200);
    const handed = taken.body as { editing: boolean; editSessionId: string; version: number; savedAt: string; document: unknown };
    expect(handed).toMatchObject({ editing: true, version: 2 });
    expect(handed.editSessionId).not.toBe(second.editSessionId);
    expect(handed.editSessionId).not.toBe(first.editSessionId);
    expect(handed.savedAt).toEqual(expect.any(String));
    expect(JSON.stringify(handed.document)).toContain('"Customer"');
    const editor: Tab = { ...second, editSessionId: handed.editSessionId };

    // The first tab is now refused, learns it from its heartbeat, and cannot claim it back.
    const late = save(first, "orders");
    expect(late.status).toBe(409);
    expect(late.body).toMatchObject({ code: "notEditing" });
    expect(editing(first, "heartbeat").body).toEqual({ editing: false, version: 2 });
    expect(save(first, "orders").status).toBe(409);
    // The old session id the second tab opened with is no editor either.
    expect(save(second, "orders").status).toBe(409);

    expect(save(editor, "orders").status).toBe(200);
    expect(openTab(handler).body.version).toBe(3);
  });

  test("a heartbeat from the editor renews the lease and reports the version", () => {
    const { handler, clock } = makeApi();
    const { tab } = openTab(handler);
    expect(editing(tab, "heartbeat")).toEqual({ status: 200, body: { editing: true, version: 1 } });
    clock.now += (LEASE_SECONDS - 1) * 1000;
    expect(editing(tab, "heartbeat").body).toEqual({ editing: true, version: 1 });
    clock.now += (LEASE_SECONDS - 1) * 1000;
    // Renewed 59 seconds ago, so the lease still holds: a new tab is read-only.
    expect(openTab(handler).body.editing).toBe(false);
  });

  test("a lease nobody renewed lapses, and the next open claims it; the lapsed session can still renew", () => {
    const { handler, clock } = makeApi();
    const { tab: first } = openTab(handler);
    clock.now += LEASE_SECONDS * 1000;
    const second = openTab(handler);
    expect(second.body.editing).toBe(true);
    // The first session no longer holds the lease, so its save is refused.
    expect(save(first, "customer").status).toBe(409);

    // A lapsed lease that nobody took is renewed by its own session's heartbeat.
    const lone = makeApi();
    const { tab } = openTab(lone.handler);
    lone.clock.now += LEASE_SECONDS * 5000;
    expect(editing(tab, "heartbeat").body).toEqual({ editing: true, version: 1 });
    expect(openTab(lone.handler).body.editing).toBe(false);
  });

  test("a save renews the lease", () => {
    const { handler, clock } = makeApi();
    const { tab } = openTab(handler);
    clock.now += (LEASE_SECONDS - 1) * 1000;
    expect(save(tab, "customer").status).toBe(200);
    clock.now += (LEASE_SECONDS - 1) * 1000;
    expect(openTab(handler).body.editing).toBe(false);
  });

  test("a release frees the lease only for the session that holds it", () => {
    const { handler } = makeApi();
    const { tab: first } = openTab(handler);
    const { tab: second } = openTab(handler);
    const stranger = editing(second, "release");
    expect(stranger.status).toBe(204);
    expect(stranger.body).toBeUndefined();
    expect(openTab(handler).body.editing).toBe(false);

    expect(editing(first, "release").status).toBe(204);
    const next = openTab(handler);
    expect(next.body.editing).toBe(true);
    expect(save(next.tab, "customer").status).toBe(200);
    // A released session is no editor, and a save never claims a free lease.
    const lone = makeApi();
    const { tab } = openTab(lone.handler);
    editing(tab, "release");
    expect(save(tab, "customer").status).toBe(409);
  });

  test("undo after a takeover finds nothing from before it, even in the tab that made those edits", () => {
    const { handler } = makeApi();
    const { tab: first } = openTab(handler);
    expect(save(first, "customer").status).toBe(200);
    const { tab: second } = openTab(handler);
    const handed = editing(second, "takeOver").body as { editSessionId: string };
    // The first tab takes the project back: a new session again, with an empty undo stack.
    const back = editing(first, "takeOver").body as { editSessionId: string; version: number };
    const retaken: Tab = { ...first, editSessionId: back.editSessionId };
    expect(back.editSessionId).not.toBe(handed.editSessionId);

    const before = openTab(handler).body.document;
    const undo = save(retaken, "undo", 3);
    expect(undo.status).toBe(422);
    expect(undo.body).toMatchObject({ code: "refused" });
    expect(openTab(handler).body.document).toEqual(before);
    expect(JSON.stringify(before).split('"name":"Customer"')).toHaveLength(2);

    // Its own edit after the takeover is undoable, so the refusal above is the takeover's.
    expect(save(retaken, "orders").status).toBe(200);
    expect(save(retaken, "undo", 4).status).toBe(200);
    const after = JSON.stringify(openTab(handler).body.document);
    expect(after).not.toContain('"Orders"');
    expect(after).toContain('"Customer"');
  });

  test("undo and redo walk the session's own edits, and redo is refused when there is nothing to redo", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    expect(save(tab, "customer").status).toBe(200);
    expect(save(tab, "orders").status).toBe(200);
    expect(save(tab, "undo", 4).body).toEqual({ seq: 4, savedAt: expect.any(String) });
    expect(JSON.stringify(openTab(handler).body.document)).not.toContain('"Orders"');
    const redo = post(
      tab.handler,
      `/api/projects/${tab.projectId}/commands`,
      JSON.stringify({ editSessionId: tab.editSessionId, seq: 5, command: { type: "redo" } }),
    );
    expect(redo.status).toBe(200);
    expect(JSON.stringify(openTab(handler).body.document)).toContain('"Orders"');
    const again = post(
      tab.handler,
      `/api/projects/${tab.projectId}/commands`,
      JSON.stringify({ editSessionId: tab.editSessionId, seq: 6, command: { type: "redo" } }),
    );
    expect(again.status).toBe(422);
    expect(again.body).toMatchObject({ code: "refused" });
  });
});

describe("what is not a route of the save API", () => {
  test("a path outside /api/projects/ is not answered", () => {
    const { handler } = makeApi();
    expect(handler({ method: "GET", path: "/", body: "" })).toBeUndefined();
    expect(handler({ method: "POST", path: "/api/other", body: "{}" })).toBeUndefined();
  });

  test("any other path or method under it is a 404 notFound", () => {
    const { handler } = makeApi();
    const { tab } = openTab(handler);
    for (const [method, path] of [
      ["GET", "/api/projects/open"],
      ["POST", "/api/projects/"],
      ["POST", "/api/projects/open/more"],
      ["POST", `/api/projects/${tab.projectId}`],
      ["POST", `/api/projects/${tab.projectId}/other`],
      ["POST", `/api/projects/${tab.projectId}/commands/1`],
    ] as const) {
      const answer = handler({ method, path, body: "{}" });
      expect(answer?.status, `${method} ${path}`).toBe(404);
    }
  });
});

describe("the Vite plugin and its middleware", () => {
  function makeResponse() {
    const sent: { status: number; headers: Record<string, string>; body: string | undefined } = { status: 0, headers: {}, body: undefined };
    const response = {
      statusCode: 0,
      setHeader(name: string, value: string) {
        sent.headers[name.toLowerCase()] = value;
      },
      end(text?: string) {
        sent.status = response.statusCode;
        sent.body = text ?? "";
        done();
      },
    };
    let done: () => void = () => undefined;
    const finished = new Promise<void>((resolve) => {
      done = resolve;
    });
    return { response, sent, finished };
  }

  function makeRequest(method: string, url: string, chunks: (string | Uint8Array)[]) {
    return {
      method,
      url,
      async *[Symbol.asyncIterator]() {
        for (const chunk of chunks) yield chunk;
      },
    };
  }

  async function run(middleware: Connect.NextHandleFunction, method: string, url: string, chunks: (string | Uint8Array)[] = []) {
    const { response, sent, finished } = makeResponse();
    let passedOn = false;
    middleware(makeRequest(method, url, chunks) as never, response as never, () => {
      passedOn = true;
    });
    if (url.startsWith("/api/projects/") || url.startsWith("/api/me")) await finished;
    return { sent, passedOn };
  }

  test("a request outside /api/projects/ goes on to Vite", async () => {
    const result = await run(fakeApiMiddleware(), "GET", "/index.html?x=1");
    expect(result.passedOn).toBe(true);
    expect(result.sent.status).toBe(0);
  });

  test("GET /api/me answers the fake's person as JSON; another method is a 404", async () => {
    const middleware = fakeApiMiddleware();
    const me = await run(middleware, "GET", "/api/me");
    expect(me.passedOn).toBe(false);
    expect(me.sent.status).toBe(200);
    expect(me.sent.headers["content-type"]).toContain("application/json");
    expect(JSON.parse(me.sent.body ?? "")).toEqual({ name: FAKE_PERSON.name, login: FAKE_PERSON.login });
    expect((await run(middleware, "POST", "/api/me", ["{}"])).sent.status).toBe(404);
  });

  test("a request without a URL goes on to Vite", async () => {
    const { response } = makeResponse();
    let passedOn = false;
    fakeApiMiddleware()({ method: "GET" } as never, response as never, () => {
      passedOn = true;
    });
    expect(passedOn).toBe(true);
  });

  test("an open request, sent in text and byte chunks, is answered as JSON", async () => {
    const encoded = new TextEncoder().encode('"courseId":null}');
    const result = await run(fakeApiMiddleware(), "POST", "/api/projects/open?x=1", ['{', encoded]);
    expect(result.passedOn).toBe(false);
    expect(result.sent.status).toBe(200);
    expect(result.sent.headers["content-type"]).toContain("application/json");
    expect(JSON.parse(result.sent.body ?? "")).toMatchObject({ editing: true, version: 1 });
  });

  test("a release is a 204 with no body and no content type", async () => {
    const middleware = fakeApiMiddleware();
    const opened = JSON.parse((await run(middleware, "POST", "/api/projects/open", ['{"courseId":null}'])).sent.body ?? "") as OpenBody;
    const released = await run(middleware, "POST", `/api/projects/${opened.projectId}/editing`, [
      JSON.stringify({ editSessionId: opened.editSessionId, action: "release" }),
    ]);
    expect(released.sent.status).toBe(204);
    expect(released.sent.body).toBe("");
    expect(released.sent.headers["content-type"]).toBeUndefined();
  });

  test("a body past the largest allowed is refused with 413 without being kept", async () => {
    const result = await run(fakeApiMiddleware(), "POST", "/api/projects/open", ["x".repeat(MAX_COMMAND_BODY_BYTES), "y"]);
    expect(result.sent.status).toBe(413);
    expect(JSON.parse(result.sent.body ?? "")).toEqual({ code: "tooLarge", message: expect.stringContaining("4 KB") });
  });

  test("a command body past the largest allowed is a 413 that names the 256 KB limit", async () => {
    const id = "6f1c2a40-0b7e-4c52-9a77-3d1f0c5e8a11";
    const result = await run(fakeApiMiddleware(), "POST", `/api/projects/${id}/commands`, ["x".repeat(MAX_COMMAND_BODY_BYTES), "y"]);
    expect(result.sent.status).toBe(413);
    expect(JSON.parse(result.sent.body ?? "")).toEqual({ code: "tooLarge", message: expect.stringContaining("256 KB") });
  });

  test("a body past the largest allowed on a path with no route is still a 404", async () => {
    const result = await run(fakeApiMiddleware(), "POST", "/api/projects/", ["x".repeat(MAX_COMMAND_BODY_BYTES), "y"]);
    expect(result.sent.status).toBe(404);
  });

  test("a handler that throws is a 400 invalid, not a hung request", async () => {
    const throwing = fakeApiMiddleware(() => {
      throw new URIError("malformed");
    });
    const result = await run(throwing, "POST", "/api/projects/open", ["{}"]);
    expect(result.sent.status).toBe(400);
    expect(JSON.parse(result.sent.body ?? "")).toEqual({ code: "invalid", message: expect.any(String) });
  });

  test("a project id that does not decode, such as %E0, is a 400 invalid", async () => {
    const result = await run(fakeApiMiddleware(), "POST", "/api/projects/%E0/commands", ["{}"]);
    expect(result.sent.status).toBe(400);
    expect(JSON.parse(result.sent.body ?? "")).toEqual({ code: "invalid", message: expect.any(String) });
  });

  test("a method with no route is a 404 and a handler that declines gives a bare 404", async () => {
    expect((await run(fakeApiMiddleware(), "GET", "/api/projects/open")).sent.status).toBe(404);
    const declining = fakeApiMiddleware(() => undefined);
    expect((await run(declining, "POST", "/api/projects/open", ["{}"])).sent.status).toBe(404);
  });

  test("the plugin installs the middleware for dev and for preview, and for nothing else", () => {
    const plugin = fakeApi();
    expect(plugin.name).toBe("diagramble-fake-api");
    const installed: unknown[] = [];
    const server = { middlewares: { use: (middleware: unknown) => installed.push(middleware) } } as never;
    (plugin.configureServer as (server: never) => void)(server);
    (plugin.configurePreviewServer as (server: never) => void)(server);
    expect(installed).toHaveLength(2);
    expect(installed[0]).toBe(installed[1]);
    expect(plugin.apply).toBeUndefined();
    expect(plugin.transform).toBeUndefined();
    expect(plugin.buildStart).toBeUndefined();
  });
});
