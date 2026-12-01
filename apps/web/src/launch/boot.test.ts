// Designed from docs/SPEC.md section 3.9 and section 1, "Canvas launch": the course
// lives in the path; the app opens the student's project and shows the saved document;
// every accepted command reaches the server in order; a second tab is read-only, refuses
// changes in a sentence and can take over; a clashing id is followed by the browser's
// copy; an out-of-sync tab reloads after giving up its lease. The server is the in-memory
// fake of the save routes, which keeps the same contract.
import type { Command, ProjectDocument } from "@diagramble/model";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createFakeApi, type FakeHandler } from "../../dev/fake-api.ts";
import type { Clock, SaveState } from "../saving/queue.ts";
import { HEARTBEAT_MS } from "../saving/editing.ts";
import { createStore, newProjectSession, type Store } from "../store/store.ts";
import { type Launch, type LaunchEnv, activeLaunch, readCourse, refusalFor, startLaunch } from "./boot.ts";

const COURSE = "6f1c2a40-0b7e-4c52-9a77-3d1f0c5e8a11";

type Hook = (path: string, body: string) => Response | undefined;

function fetchOver(handler: FakeHandler, hook: Hook = () => undefined): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    const body = String(init?.body);
    const hooked = hook(path, body);
    if (hooked !== undefined) return hooked;
    const reply = handler({ method: init?.method ?? "GET", path, body });
    if (reply === undefined) return new Response(null, { status: 404 });
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status });
  }) as typeof fetch;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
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
  function advance(ms: number): void {
    const end = now + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (due === undefined) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].callback();
    }
    now = end;
  }
  return { clock, advance };
}

class FakeDocument extends EventTarget {
  visibilityState = "visible";
}

type Tab = { launch: Launch; store: Store; env: LaunchEnv; page: EventTarget; replaced: string[]; clock: ReturnType<typeof fakeClock> };

const tabs: Tab[] = [];
afterEach(() => {
  // Each tab goes away as a page does, so no heartbeat outlives its test.
  for (const tab of tabs.splice(0)) tab.page.dispatchEvent(new Event("pagehide"));
});

async function openTab(fetchFn: typeof fetch, url = "/"): Promise<Tab> {
  const address = new URL(url, "https://diagramble.test");
  const replaced: string[] = [];
  const page = new EventTarget();
  const clock = fakeClock();
  const store = createStore(newProjectSession());
  const env: LaunchEnv = {
    fetch: fetchFn,
    location: { pathname: address.pathname, search: address.search, hash: address.hash, reload: vi.fn() },
    history: { replaceState: (_data, _unused, next) => replaced.push(next) },
    page,
    visibility: new FakeDocument(),
    clock: clock.clock,
    store,
  };
  const launch = await startLaunch(env);
  const tab = { launch, store, env, page, replaced, clock };
  tabs.push(tab);
  return tab;
}

function topDiagram(store: Store): string {
  const id = store.getSession().doc.settings.topDiagramId;
  if (id === null) throw new Error("no top diagram");
  return id;
}

function addCustomer(store: Store, id = "ext-customer"): Command {
  return {
    type: "addExternalEntity",
    args: { id, occurrenceId: `${id}-o`, diagramId: topDiagram(store), name: "Customer", x: 40, y: 40, width: 120, height: 60 },
  };
}

async function savedDocument(handler: FakeHandler, courseId: string | null = null): Promise<ProjectDocument> {
  // A takeover reads the saved project exactly; the tab that asked for it is thrown away.
  const opened = handler({ method: "POST", path: "/api/projects/open", body: JSON.stringify({ courseId }) });
  const { projectId, editSessionId } = opened?.body as { projectId: string; editSessionId: string };
  const taken = handler({
    method: "POST",
    path: `/api/projects/${projectId}/editing`,
    body: JSON.stringify({ editSessionId, action: "takeOver" }),
  });
  return (taken?.body as { document: ProjectDocument }).document;
}

describe("readCourse", () => {
  function read(url: string) {
    const address = new URL(url, "https://diagramble.test");
    const replaced: string[] = [];
    const course = readCourse(
      { pathname: address.pathname, search: address.search, hash: address.hash, reload: () => undefined },
      { replaceState: (_data, _unused, next) => replaced.push(next) },
    );
    return { ...course, replaced };
  }

  test("a launch's /?course=<id> moves into the path, and the router takes it as basename", () => {
    expect(read("/?course=c-101")).toEqual({ courseId: "c-101", basename: "/courses/c-101", replaced: ["/courses/c-101/"] });
  });

  test("the rewrite keeps the rest of the query and the hash", () => {
    expect(read("/?course=c-101&x=1#top").replaced).toEqual(["/courses/c-101/?x=1#top"]);
  });

  test("a course id is escaped in the path and read back unescaped", () => {
    const launched = read("/?course=a%20b%2Fc");
    expect(launched.replaced).toEqual(["/courses/a%20b%2Fc/"]);
    expect(read(launched.replaced[0] ?? "")).toEqual({ courseId: "a b/c", basename: "/courses/a%20b%2Fc", replaced: [] });
  });

  test("a deep link under /courses/<id>/ keeps its course, with nothing rewritten", () => {
    expect(read("/courses/c-101/diagrams/d1/outline")).toEqual({ courseId: "c-101", basename: "/courses/c-101", replaced: [] });
    expect(read("/courses/c-101")).toEqual({ courseId: "c-101", basename: "/courses/c-101", replaced: [] });
  });

  test("a malformed escape is passed on as written", () => {
    expect(read("/courses/%E0/").courseId).toBe("%E0");
  });

  test.each(["/", "/diagrams/d1", "/?course=", "/diagrams/d1?course=c-101", "/coursesX/c-101/"])(
    "%s is a password account's own project at /",
    (url) => {
      expect(read(url)).toEqual({ courseId: null, basename: "", replaced: [] });
    },
  );
});

describe("refusalFor (SPEC.md 3.9)", () => {
  test.each<SaveState>(["saved", "saving", "offline", "signedOut"])("an open project takes changes while %s", (state) => {
    expect(refusalFor(state, true)).toBeNull();
  });

  test.each<SaveState>(["readOnly", "outOfSync", "notFound", "tooLarge"])("refuses changes in a sentence while %s", (state) => {
    expect(refusalFor(state, true)).toMatch(/^[A-Z].+\.$/);
  });

  test.each<SaveState>(["saved", "offline", "signedOut"])("a project that never opened takes no changes while %s", (state) => {
    expect(refusalFor(state, false)).toMatch(/not opened/);
  });
});

describe("startLaunch", () => {
  test("opens the course's project and shows the saved document with nothing to undo", async () => {
    const handler = createFakeApi();
    const asked: string[] = [];
    const tab = await openTab(fetchOver(handler, (path, body) => (asked.push(`${path} ${body}`), undefined)), `/?course=${COURSE}`);
    expect(asked).toEqual([`/api/projects/open {"courseId":"${COURSE}"}`]);
    expect(tab.replaced).toEqual([`/courses/${COURSE}/`]);
    expect(tab.launch).toMatchObject({ courseId: COURSE, basename: `/courses/${COURSE}` });
    expect(tab.store.getSession()).toEqual({ doc: await savedDocument(handler, COURSE), undo: [], redo: [] });
    expect(tab.launch.status()).toMatchObject({ state: "saved", pending: 0, dropped: 0 });
    expect(activeLaunch()).toBe(tab.launch);
  });

  test("a password account opens its own project with a null course", async () => {
    const asked: string[] = [];
    const tab = await openTab(fetchOver(createFakeApi(), (_path, body) => (asked.push(body), undefined)));
    expect(asked).toEqual(['{"courseId":null}']);
    expect(tab.launch).toMatchObject({ courseId: null, basename: "" });
  });

  test("every accepted command is saved in order, undo and redo among them", async () => {
    const handler = createFakeApi();
    const { store, launch } = await openTab(fetchOver(handler));
    const statuses: string[] = [];
    launch.subscribe(() => statuses.push(launch.status().state));
    expect(store.dispatch(addCustomer(store)).ok).toBe(true);
    expect(store.dispatch({ type: "rename", args: { elementId: "ext-customer", name: "Client" } }).ok).toBe(true);
    expect(store.dispatch({ type: "undo" }).ok).toBe(true);
    await vi.waitFor(() => expect(launch.status()).toMatchObject({ state: "saved", pending: 0 }));
    expect(statuses[0]).toBe("saving");
    expect(launch.status().savedAt).not.toBe("");
    const saved = await savedDocument(handler);
    expect(saved).toEqual(store.getSession().doc);
    expect(saved.elements["ext-customer"]?.name).toBe("Customer");
  });

  test("the status is the same object until it changes", async () => {
    const { launch } = await openTab(fetchOver(createFakeApi()));
    expect(launch.status()).toBe(launch.status());
  });

  test("a second tab opens read-only, shows the saved project and refuses changes in a sentence", async () => {
    const handler = createFakeApi();
    const first = await openTab(fetchOver(handler));
    first.store.dispatch(addCustomer(first.store));
    await vi.waitFor(() => expect(first.launch.status().state).toBe("saved"));

    const second = await openTab(fetchOver(handler));
    expect(second.launch.status().state).toBe("readOnly");
    expect(second.store.getSession().doc).toEqual(first.store.getSession().doc);
    const before = second.store.getSession();
    const result = second.store.dispatch({ type: "rename", args: { elementId: "ext-customer", name: "Client" } });
    expect(result).toEqual({ ok: false, code: "refused", message: refusalFor("readOnly", true) });
    expect(second.store.getSession()).toBe(before);
  });

  test("a takeover loads the saved project and edits; the other tab turns read-only at its next heartbeat", async () => {
    const handler = createFakeApi();
    const first = await openTab(fetchOver(handler));
    const second = await openTab(fetchOver(handler));
    first.store.dispatch(addCustomer(first.store));
    await vi.waitFor(() => expect(first.launch.status().state).toBe("saved"));
    expect(second.store.getSession().doc.elements["ext-customer"]).toBeUndefined();

    expect(await second.launch.takeOver()).toBe("ok");
    expect(second.launch.status().state).toBe("saved");
    expect(second.store.getSession()).toEqual({ doc: first.store.getSession().doc, undo: [], redo: [] });
    expect(second.store.dispatch({ type: "rename", args: { elementId: "ext-customer", name: "Client" } }).ok).toBe(true);
    await vi.waitFor(() => expect(second.launch.status()).toMatchObject({ state: "saved", pending: 0 }));

    first.clock.advance(HEARTBEAT_MS);
    await vi.waitFor(() => expect(first.launch.status().state).toBe("readOnly"));
    expect((await savedDocument(handler)).elements["ext-customer"]?.name).toBe("Client");
  });

  test("a failed takeover says how it went and leaves the tab read-only", async () => {
    const handler = createFakeApi();
    await openTab(fetchOver(handler));
    const second = await openTab(
      fetchOver(handler, (_path, body) => (body.includes("takeOver") ? json(401, { code: "signedOut" }) : undefined)),
    );
    const before = second.store.getSession();
    expect(await second.launch.takeOver()).toBe("signedOut");
    expect(second.launch.status().state).toBe("readOnly");
    expect(second.store.getSession()).toBe(before);
  });

  test("after idInUse the browser's copy follows the new id, so later edits carry it", async () => {
    const handler = createFakeApi();
    let clashes = 1;
    const fetchFn = fetchOver(handler, (path) => {
      if (!path.endsWith("/commands") || clashes === 0) return undefined;
      clashes -= 1;
      return json(422, { code: "idInUse", ids: ["ext-customer"], message: "In use." });
    });
    const { store, launch } = await openTab(fetchFn);
    store.dispatch(addCustomer(store));
    await vi.waitFor(() => expect(launch.status()).toMatchObject({ state: "saved", pending: 0 }));
    const ids = Object.keys(store.getSession().doc.elements);
    expect(ids).not.toContain("ext-customer");
    const renamed = ids.find((id) => store.getSession().doc.elements[id]?.name === "Customer") ?? "";
    expect(renamed).toMatch(/^[a-z0-9]{10}$/);

    expect(store.dispatch({ type: "rename", args: { elementId: renamed, name: "Client" } }).ok).toBe(true);
    expect(store.dispatch({ type: "undo" }).ok).toBe(true);
    expect(store.dispatch({ type: "undo" }).ok).toBe(true);
    await vi.waitFor(() => expect(launch.status()).toMatchObject({ state: "saved", pending: 0 }));
    expect(await savedDocument(handler)).toEqual(store.getSession().doc);
  });

  test.each([
    [404, "notFound"],
    [401, "signedOut"],
    [503, "offline"],
    [400, "outOfSync"],
  ] as const)("an open answered %i shows %s and takes no changes", async (status, state) => {
    const tab = await openTab(fetchOver(createFakeApi(), () => json(status, { code: "x" })));
    expect(tab.launch.status()).toEqual({ state, pending: 0, savedAt: "", dropped: 0 });
    const result = tab.store.dispatch({ type: "renameProject", args: { name: "Mine" } });
    expect(result.ok).toBe(false);
    expect(await tab.launch.takeOver()).toBe("unexpected");
  });

  test("an open lost to the network shows offline, and retry opens the project again", async () => {
    const handler = createFakeApi();
    let online = false;
    const tab = await openTab(
      fetchOver(handler, () => {
        if (!online) throw new TypeError("Failed to fetch");
        return undefined;
      }),
    );
    expect(tab.launch.status().state).toBe("offline");
    online = true;
    await tab.launch.retry();
    expect(tab.launch.status().state).toBe("saved");
    expect(tab.store.getSession().doc.settings.name).toBe("");
    expect(tab.store.dispatch({ type: "renameProject", args: { name: "Mine" } }).ok).toBe(true);
  });

  // An app that is offline at start, then back, with every open request counted and held
  // until released, so a second caller can arrive while one is in flight.
  async function offlineStart() {
    const handler = createFakeApi();
    const inner = fetchOver(handler);
    let down = true;
    let opens = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/open")) {
        if (down) throw new TypeError("Failed to fetch");
        opens += 1;
        await gate;
      }
      return inner(input, init);
    }) as typeof fetch;
    const tab = await openTab(fetchFn);
    expect(tab.launch.status().state).toBe("offline");
    return {
      tab,
      opens: () => opens,
      back() {
        down = false;
      },
      release,
    };
  }

  test("a second retry while an open is in flight shares it instead of opening again", async () => {
    const app = await offlineStart();
    app.back();
    const first = app.tab.launch.retry();
    const second = app.tab.launch.retry();
    app.release();
    await Promise.all([first, second]);
    expect(app.opens()).toBe(1);
    expect(app.tab.launch.status().state).toBe("saved");
    expect(app.tab.store.dispatch({ type: "renameProject", args: { name: "Mine" } }).ok).toBe(true);
  });

  test("an open that failed for the network tries again when the browser fires online, once per event", async () => {
    const app = await offlineStart();
    app.back();
    app.release();
    app.tab.page.dispatchEvent(new Event("online"));
    app.tab.page.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(app.tab.launch.status().state).toBe("saved"));
    expect(app.opens()).toBe(1);
    app.tab.page.dispatchEvent(new Event("online"));
    expect(app.opens()).toBe(1);
  });

  test("online does not open again after a failure that is not the network", async () => {
    let opens = 0;
    const tab = await openTab(
      fetchOver(createFakeApi(), () => {
        opens += 1;
        return json(404, { code: "notFound" });
      }),
    );
    tab.page.dispatchEvent(new Event("online"));
    expect(opens).toBe(1);
    expect(tab.launch.status().state).toBe("notFound");
  });

  test("a signed-out queue keeps changes, and retry sends them once signed in again", async () => {
    const handler = createFakeApi();
    let signedIn = false;
    const { store, launch } = await openTab(
      fetchOver(handler, (path) => (path.endsWith("/commands") && !signedIn ? json(401, { code: "signedOut" }) : undefined)),
    );
    store.dispatch({ type: "renameProject", args: { name: "Mine" } });
    await vi.waitFor(() => expect(launch.status().state).toBe("signedOut"));
    expect(store.dispatch({ type: "renameProject", args: { name: "Ours" } }).ok).toBe(true);
    signedIn = true;
    await launch.retry();
    await vi.waitFor(() => expect(launch.status()).toMatchObject({ state: "saved", pending: 0 }));
    expect((await savedDocument(handler)).settings.name).toBe("Ours");
  });

  test.each([
    ["outOfSync", json(409, { code: "outOfOrder", expected: 9 })],
    ["tooLarge", new Response(null, { status: 413 })],
  ] as const)("a queue that turns %s refuses later changes in a sentence", async (state, answer) => {
    const { store, launch } = await openTab(fetchOver(createFakeApi(), (path) => (path.endsWith("/commands") ? answer.clone() : undefined)));
    store.dispatch({ type: "renameProject", args: { name: "Mine" } });
    await vi.waitFor(() => expect(launch.status().state).toBe(state));
    expect(store.dispatch({ type: "renameProject", args: { name: "Ours" } })).toEqual({
      ok: false,
      code: "refused",
      message: refusalFor(state, true),
    });
  });

  test("reloadProject gives up the lease, stops asking before leaving, and reloads", async () => {
    const handler = createFakeApi();
    const first = await openTab(
      fetchOver(handler, (path) => (path.endsWith("/commands") ? json(409, { code: "outOfOrder", expected: 9 }) : undefined)),
    );
    first.store.dispatch({ type: "renameProject", args: { name: "Mine" } });
    await vi.waitFor(() => expect(first.launch.status().state).toBe("outOfSync"));
    first.launch.reloadProject();
    expect(first.env.location.reload).toHaveBeenCalledOnce();
    const leaving = new Event("beforeunload", { cancelable: true });
    first.page.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(false);
    expect((await openTab(fetchOver(handler))).launch.status().state).toBe("saved");
  });

  test("a read-only tab reloads without releasing the editor's lease", async () => {
    const handler = createFakeApi();
    const editor = await openTab(fetchOver(handler));
    const released: string[] = [];
    const reader = await openTab(fetchOver(handler, (_path, body) => (body.includes("release") ? (released.push(body), undefined) : undefined)));
    reader.launch.reloadProject();
    expect(reader.env.location.reload).toHaveBeenCalledOnce();
    expect(released).toEqual([]);
    expect(editor.launch.status().state).toBe("saved");
  });
});
