import { describe, expect, test } from "vitest";
import { createSaveApi } from "./api.ts";

type Call = { url: string; init: RequestInit };

function fakeFetch(answer: () => Promise<Response>): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchFn = ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return answer();
  }) as typeof fetch;
  return { fetch: fetchFn, calls };
}

function replying(status: number, body?: unknown) {
  return fakeFetch(async () =>
    body === undefined ? new Response(null, { status }) : Response.json(body, { status }),
  );
}

const command = { type: "rename", args: { id: "p1", name: "Lend a book" } };
const body = { editSessionId: "s1", seq: 42, command };

describe("open", () => {
  test("posts the course id and returns the reply", async () => {
    const reply = {
      projectId: "proj",
      editSessionId: "s1",
      editing: true,
      version: 41,
      savedAt: "2026-11-30T17:02:11.000Z",
      document: { schemaVersion: 1 },
    };
    const { fetch, calls } = replying(200, reply);
    expect(await createSaveApi(fetch).open("course-1")).toEqual({ kind: "opened", reply });
    expect(calls[0]?.url).toBe("/api/projects/open");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ courseId: "course-1" });
  });

  test("sends null for a password account's own project", async () => {
    const { fetch, calls } = replying(404, { code: "notFound", message: "x" });
    expect(await createSaveApi(fetch).open(null)).toEqual({ kind: "notFound" });
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ courseId: null });
  });
});

describe("save", () => {
  test("posts the body to the project's command route", async () => {
    const { fetch, calls } = replying(200, { seq: 42, savedAt: "t" });
    expect(await createSaveApi(fetch).save("a/b", body)).toEqual({ kind: "saved", seq: 42, savedAt: "t" });
    expect(calls[0]?.url).toBe("/api/projects/a%2Fb/commands");
    expect(new Headers(calls[0]?.init.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual(body);
  });

  test.each([
    [409, { code: "notEditing", message: "Another tab took over editing this project." }, { kind: "notEditing" }],
    [409, { code: "outOfOrder", expected: 40, message: "m" }, { kind: "outOfOrder", expected: 40 }],
    [422, { code: "idInUse", ids: ["a1", "b2"], message: "m" }, { kind: "idInUse", ids: ["a1", "b2"] }],
    [422, { code: "invalid", message: "m" }, { kind: "mismatch" }],
    [422, { code: "refused", message: "m" }, { kind: "mismatch" }],
    [404, { code: "notFound", message: "m" }, { kind: "notFound" }],
    [413, undefined, { kind: "tooLarge" }],
    [401, { message: "m" }, { kind: "signedOut" }],
    [500, undefined, { kind: "retry" }],
    [503, { message: "m" }, { kind: "retry" }],
    [429, { code: "tooMany", message: "m" }, { kind: "retry" }],
    [403, { message: "m" }, { kind: "unexpected", status: 403 }],
    [409, { code: "somethingNew" }, { kind: "unexpected", status: 409 }],
  ])("a %i reply with %j is %j", async (status, answer, expected) => {
    const { fetch } = replying(status, answer);
    expect(await createSaveApi(fetch).save("p", body)).toEqual(expected);
  });

  test("a network error is a retry", async () => {
    const { fetch } = fakeFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    expect(await createSaveApi(fetch).save("p", body)).toEqual({ kind: "retry" });
  });

  test("a body that is not JSON is read as empty", async () => {
    const { fetch } = fakeFetch(async () => new Response("<html>", { status: 422 }));
    expect(await createSaveApi(fetch).save("p", body)).toEqual({ kind: "unexpected", status: 422 });
  });
});

describe("editing", () => {
  test("heartbeat posts the action and reads the editing flag", async () => {
    const { fetch, calls } = replying(200, { editing: false, version: 57 });
    expect(await createSaveApi(fetch).heartbeat("p", "s1")).toEqual({ kind: "ok", editing: false, version: 57 });
    expect(calls[0]?.url).toBe("/api/projects/p/editing");
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ editSessionId: "s1", action: "heartbeat" });
  });

  test("a failed heartbeat says why", async () => {
    const { fetch } = replying(401);
    expect(await createSaveApi(fetch).heartbeat("p", "s1")).toEqual({ kind: "signedOut" });
  });

  test("takeOver returns the new session and the saved document", async () => {
    const reply = { editing: true, editSessionId: "s2", version: 57, savedAt: "t", document: {} };
    const { fetch, calls } = replying(200, reply);
    expect(await createSaveApi(fetch).takeOver("p", "s1")).toEqual({ kind: "ok", reply });
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ editSessionId: "s1", action: "takeOver" });
  });

  test("a failed takeover says why", async () => {
    const { fetch } = replying(404, { code: "notFound" });
    expect(await createSaveApi(fetch).takeOver("p", "s1")).toEqual({ kind: "notFound" });
  });

  test("release is sent with keepalive and swallows a network error", async () => {
    const { fetch, calls } = fakeFetch(() => Promise.reject(new TypeError("gone")));
    await expect(createSaveApi(fetch).release("p", "s1")).resolves.toBeUndefined();
    expect(calls[0]?.init.keepalive).toBe(true);
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ editSessionId: "s1", action: "release" });
  });

  test("release resolves once the server has answered", async () => {
    const { fetch } = replying(204, {});
    await expect(createSaveApi(fetch).release("p", "s1")).resolves.toBeUndefined();
  });
});
