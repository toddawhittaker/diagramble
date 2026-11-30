// Saving as the student goes, through the browser's save queue (SPEC.md sections 3.2
// and 3.9): a queue held offline arrives in order, a lost reply is not saved twice, a
// clashing id is replaced and sent again, and a tab that loses editing turns read-only.
//
// The injected fetch compares each request body, as text, with the literal bodies that
// apps/server/src/projects/exit.test.ts sends to the real server, and answers in the
// replies' form that test checks. So the hand-written types of api.ts and the server's
// schemas are checked against one example.
import type { Command } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { createSaveApi } from "./api.ts";
import { createEditing } from "./editing.ts";
import { type Clock, createSaveQueue, FIRST_RETRY_MS } from "./queue.ts";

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
} as const;

type Example = keyof typeof EXAMPLE_SAVES;

const DIAGRAM = "dfd-context";
const SAVED_AT = "2026-11-30T17:02:11.000Z";

function bodyOf(example: Example, session: string): string {
  return EXAMPLE_SAVES[example].replace("$SESSION", session).replace("$DIAGRAM", DIAGRAM);
}

/** The command of an example, as the web store would hand it to the queue. */
function commandOf(example: Example): Command {
  return (JSON.parse(bodyOf(example, "unused")) as { command: Command }).command;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/**
 * A server that keeps the contract's rules over one project: the lease, dense `seq`,
 * a resend answered as saved, and ids already in use. It holds what it stored as text.
 */
function fakeServer(start: { version: number; editor: string; ids?: string[] }) {
  let version = start.version;
  let editor = start.editor;
  let takeovers = 0;
  const stored = new Map<number, string>();
  const ids = new Set(start.ids ?? []);
  const received: string[] = [];
  const net = { online: true, dropNextReply: false };

  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const text = String(init?.body);
    expect(init?.method).toBe("POST");
    if (!net.online) throw new TypeError("Failed to fetch");
    const body = JSON.parse(text) as { editSessionId: string; seq: number; command: Command; action: string };

    if (url.endsWith("/commands")) {
      received.push(text);
      if (body.editSessionId !== editor) return json(409, { code: "notEditing", message: "Another tab took over editing this project." });
      const command = JSON.stringify(body.command);
      if (body.seq !== version + 1) {
        if (stored.get(body.seq) === command) return json(200, { seq: body.seq, savedAt: SAVED_AT });
        return json(409, { code: "outOfOrder", expected: version + 1, message: "Out of order." });
      }
      const id = (body.command as { args?: { id?: string } }).args?.id;
      if (id !== undefined && ids.has(id)) return json(422, { code: "idInUse", ids: [id], message: "In use." });
      if (id !== undefined) ids.add(id);
      stored.set(body.seq, command);
      version = body.seq;
      if (net.dropNextReply) {
        net.dropNextReply = false;
        throw new TypeError("The connection closed before the reply.");
      }
      return json(200, { seq: body.seq, savedAt: SAVED_AT });
    }

    if (url.endsWith("/editing")) {
      if (body.action === "heartbeat") return json(200, { editing: body.editSessionId === editor, version });
      if (body.action === "takeOver") {
        takeovers += 1;
        editor = `taken-${takeovers}`;
        return json(200, { editing: true, editSessionId: editor, version, savedAt: SAVED_AT, document: {} });
      }
      return new Response(null, { status: 204 });
    }
    throw new Error(`No route for ${url}`);
  }) as typeof fetch;

  return { fetchFn, received, stored, net, editor: () => editor };
}

function fakeClock() {
  let now = 0;
  let next = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const clock: Clock = {
    setTimeout(callback, ms) {
      next += 1;
      timers.set(next, { at: now + ms, callback });
      return next;
    },
    clearTimeout(handle) {
      timers.delete(handle as number);
    },
  };
  async function advance(ms: number): Promise<void> {
    now += ms;
    for (const [handle, timer] of [...timers]) {
      if (timer.at <= now) {
        timers.delete(handle);
        timer.callback();
      }
    }
    await settle();
  }
  return { clock, advance };
}

/** Lets every pending fetch and its reply's parsing finish. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

function makeTab(server: ReturnType<typeof fakeServer>, session: { editSessionId: string; editing: boolean; version: number }) {
  const { clock, advance } = fakeClock();
  const page = new EventTarget();
  const visibility = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const rewritten: Record<string, string>[] = [];
  let made = 0;
  const api = createSaveApi(server.fetchFn);
  const queue = createSaveQueue({
    api,
    projectId: "project-1",
    session: { ...session, savedAt: SAVED_AT },
    clock,
    makeId: () => `new-${(made += 1)}`,
    page,
    onIdsRewritten: (map) => rewritten.push(map),
  });
  const editing = createEditing({ api, projectId: "project-1", queue, clock, page, visibility });
  return { queue, editing, page, visibility, advance, rewritten };
}

describe("a queue held offline arrives in order (SPEC.md section 3.9)", () => {
  test("commands made offline are sent one at a time, in order, once the connection is back", async () => {
    const server = fakeServer({ version: 1, editor: "first" });
    const tab = makeTab(server, { editSessionId: "first", editing: true, version: 1 });
    server.net.online = false;
    tab.page.dispatchEvent(new Event("offline"));
    for (const example of ["customer", "orders", "supplier"] as const) tab.queue.enqueue(commandOf(example));
    await settle();
    expect(tab.queue.status()).toMatchObject({ state: "offline", pending: 3 });

    // Retries while offline go on asking for the first command only.
    await tab.advance(FIRST_RETRY_MS);
    await tab.advance(FIRST_RETRY_MS * 2);
    expect(server.stored.size).toBe(0);

    server.net.online = true;
    tab.page.dispatchEvent(new Event("online"));
    await settle();
    expect(server.received).toEqual([
      bodyOf("customer", "first"),
      bodyOf("orders", "first"),
      bodyOf("supplier", "first"),
    ]);
    expect([...server.stored.keys()]).toEqual([2, 3, 4]);
    expect(tab.queue.status()).toEqual({ state: "saved", pending: 0, savedAt: SAVED_AT, dropped: 0 });
  });
});

describe("a resend never saves twice (SPEC.md sections 3.2 and 3.9)", () => {
  test("after a lost reply the same body is sent again, answered as saved, and stored once", async () => {
    const server = fakeServer({ version: 1, editor: "first" });
    const tab = makeTab(server, { editSessionId: "first", editing: true, version: 1 });
    server.net.dropNextReply = true;
    tab.queue.enqueue(commandOf("customer"));
    tab.queue.enqueue(commandOf("orders"));
    await settle();
    expect(tab.queue.status()).toMatchObject({ state: "offline", pending: 2 });
    await tab.advance(FIRST_RETRY_MS);
    expect(server.received).toEqual([bodyOf("customer", "first"), bodyOf("customer", "first"), bodyOf("orders", "first")]);
    expect(server.stored.size).toBe(2);
    expect(tab.rewritten).toEqual([]);
    expect(tab.queue.status()).toMatchObject({ state: "saved", pending: 0 });
  });

  test("a reused id is refused, and the same seq is sent again with a new id", async () => {
    // The saved project already has ext-customer, as after the customer example.
    const server = fakeServer({ version: 2, editor: "first", ids: ["ext-customer"] });
    const tab = makeTab(server, { editSessionId: "first", editing: true, version: 2 });
    tab.queue.enqueue(commandOf("clash"));
    await settle();
    expect(server.received).toEqual([bodyOf("clash", "first"), bodyOf("clashRenewed", "first")]);
    expect(tab.rewritten).toEqual([{ "ext-customer": "new-1" }]);
    expect(server.stored.get(3)).toBe(JSON.stringify(commandOf("clashRenewed")));
    expect(tab.queue.status()).toMatchObject({ state: "saved", pending: 0 });
  });
});

describe("only one tab edits a project at a time (SPEC.md section 3.9)", () => {
  test("a second tab is read-only until it takes over; then the first is refused, read-only, and says what it lost", async () => {
    const server = fakeServer({ version: 1, editor: "first" });
    const first = makeTab(server, { editSessionId: "first", editing: true, version: 1 });
    const second = makeTab(server, { editSessionId: "second", editing: false, version: 1 });
    expect(second.queue.status().state).toBe("readOnly");
    expect(() => second.queue.enqueue(commandOf("customer"))).toThrow();

    first.queue.enqueue(commandOf("customer"));
    await settle();
    expect(server.stored.size).toBe(1);

    const taken = await second.editing.takeOver();
    expect(taken).toMatchObject({ kind: "ok", reply: { editSessionId: "taken-1", version: 2 } });
    expect(second.queue.status()).toMatchObject({ state: "saved", pending: 0 });
    second.queue.enqueue(commandOf("orders"));
    await settle();
    expect(server.received.at(-1)).toBe(bodyOf("orders", "taken-1"));

    // The first tab's next command was made before it heard, numbered from what it last
    // saved; it is refused, not stored.
    first.queue.enqueue(commandOf("supplier"));
    await settle();
    expect(server.received.at(-1)).toBe(bodyOf("supplier", "first").replace('"seq":4', '"seq":3'));
    expect([...server.stored.keys()]).toEqual([2, 3]);
    expect(first.queue.status()).toMatchObject({ state: "readOnly", pending: 0, dropped: 1 });
    expect(() => first.queue.enqueue(commandOf("supplier"))).toThrow();
  });

  test("the editing tab learns from its heartbeat that another tab took over, and drops what waits", async () => {
    const server = fakeServer({ version: 1, editor: "first" });
    const first = makeTab(server, { editSessionId: "first", editing: true, version: 1 });
    const second = makeTab(server, { editSessionId: "second", editing: false, version: 1 });
    server.net.online = false;
    first.queue.enqueue(commandOf("customer"));
    first.queue.enqueue(commandOf("orders"));
    await settle();
    server.net.online = true;
    await second.editing.takeOver();
    // Its held save waits on a backoff timer that never fires here, so only the
    // heartbeat it sends on becoming visible again can tell it.
    first.visibility.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(first.queue.status()).toMatchObject({ state: "readOnly", pending: 0, dropped: 2 });
    expect(server.stored.size).toBe(0);
  });
});
