import { afterEach, expect, test } from "vitest";
import type { HeartbeatResult, SaveApi, SaveResult, TakeOverResult } from "./api.ts";
import { createEditing, type Editing, HEARTBEAT_MS } from "./editing.ts";
import { type Clock, createSaveQueue, type SaveQueue } from "./queue.ts";

// Designed from SPEC.md 3.9 ("Only one tab edits a project at a time") and the lease:
// a heartbeat every 20 seconds while visible and at once on becoming visible, a
// release on pagehide, and a takeover that makes a new editing session.

type Beat = { editSessionId: string; answer: (result: HeartbeatResult) => Promise<void> };

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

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
    const end = now + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (due === undefined) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].callback();
    }
    now = end;
    await settle();
  }
  return { clock, advance, pending: () => timers.size };
}

function fakeApi(takeOverResult: TakeOverResult) {
  const beats: Beat[] = [];
  const released: string[] = [];
  const saves: { editSessionId: string; seq: number; answer: (r: SaveResult) => void }[] = [];
  const api: SaveApi = {
    open: () => Promise.reject(new Error("not used")),
    save: (_p, body) =>
      new Promise((resolve) => saves.push({ editSessionId: body.editSessionId, seq: body.seq, answer: resolve })),
    heartbeat: (_p, editSessionId) =>
      new Promise((resolve) => beats.push({ editSessionId, answer: (r) => (resolve(r), settle()) })),
    takeOver: async () => takeOverResult,
    release: (_p, editSessionId) => {
      released.push(editSessionId);
      return Promise.resolve();
    },
  };
  return { api, beats, released, saves };
}

class FakeDocument extends EventTarget {
  visibilityState = "visible";
  show(state: "visible" | "hidden") {
    this.visibilityState = state;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

const takenOver: TakeOverResult = {
  kind: "ok",
  reply: { editSessionId: "s2", version: 57, savedAt: "t57", document: {} as never },
};

let queue: SaveQueue | undefined;
let editing: Editing | undefined;
afterEach(() => {
  editing?.dispose();
  queue?.dispose();
});

function setup(opened = true, takeOverResult = takenOver) {
  const { api, beats, released, saves } = fakeApi(takeOverResult);
  const time = fakeClock();
  const page = new EventTarget();
  const visibility = new FakeDocument();
  queue = createSaveQueue({
    api,
    projectId: "p",
    session: { editSessionId: "s1", version: 41, savedAt: "t41", editing: opened },
    clock: time.clock,
    makeId: () => "id",
    page,
    onIdsRewritten: () => undefined,
  });
  editing = createEditing({ api, projectId: "p", queue, clock: time.clock, page, visibility });
  return { queue, editing, beats, released, saves, time, page, visibility };
}

test("the editing tab sends a heartbeat every 20 seconds", async () => {
  const { beats, time } = setup();
  await time.advance(HEARTBEAT_MS - 1);
  expect(beats).toHaveLength(0);
  await time.advance(1);
  expect(beats.map((b) => b.editSessionId)).toEqual(["s1"]);
  await beats[0]?.answer({ kind: "ok", editing: true, version: 41 });
  await time.advance(HEARTBEAT_MS * 2);
  expect(beats).toHaveLength(3);
});

test("a hidden tab sends none, and sends one at once on becoming visible", async () => {
  const { beats, time, visibility } = setup();
  visibility.show("hidden");
  await time.advance(HEARTBEAT_MS * 5);
  expect(beats).toHaveLength(0);
  visibility.show("visible");
  expect(beats).toHaveLength(1);
  await time.advance(HEARTBEAT_MS);
  expect(beats).toHaveLength(2);
});

test("a heartbeat answered editing: false drops the queue and turns read-only", async () => {
  const { queue, beats, time } = setup();
  queue.enqueue({ type: "rename", args: {} });
  queue.enqueue({ type: "rename", args: {} });
  await time.advance(HEARTBEAT_MS);
  await beats[0]?.answer({ kind: "ok", editing: false, version: 60 });
  expect(queue.status()).toMatchObject({ state: "readOnly", pending: 0, dropped: 2 });
  await time.advance(HEARTBEAT_MS * 3);
  expect(beats).toHaveLength(1);
});

test("a failed heartbeat changes nothing", async () => {
  const { queue, beats, time } = setup();
  await time.advance(HEARTBEAT_MS);
  await beats[0]?.answer({ kind: "retry" });
  expect(queue.status().state).toBe("saved");
  await time.advance(HEARTBEAT_MS);
  expect(beats).toHaveLength(2);
});

test("a stale editing: false for a session already replaced is ignored", async () => {
  const { queue, editing, beats, time } = setup();
  await time.advance(HEARTBEAT_MS);
  queue.loseEditing();
  await editing.takeOver();
  await beats[0]?.answer({ kind: "ok", editing: false, version: 41 });
  expect(queue.status().state).toBe("saved");
  expect(queue.editSessionId()).toBe("s2");
});

test("a read-only tab sends no heartbeat, even on becoming visible", async () => {
  const { beats, time, visibility } = setup(false);
  await time.advance(HEARTBEAT_MS * 3);
  visibility.show("visible");
  expect(beats).toHaveLength(0);
});

test("a tab that lost editing through a save stops its heartbeat", async () => {
  const { queue, beats, saves, time } = setup();
  queue.enqueue({ type: "rename", args: {} });
  saves[0]?.answer({ kind: "notEditing" });
  await settle();
  await time.advance(HEARTBEAT_MS * 3);
  expect(beats).toHaveLength(0);
});

test("a takeover starts a new editing session and its heartbeat", async () => {
  const { queue, editing, beats, saves, time } = setup(false);
  expect(await editing.takeOver()).toEqual(takenOver);
  expect(queue.status()).toEqual({ state: "saved", pending: 0, savedAt: "t57", dropped: 0 });
  queue.enqueue({ type: "rename", args: {} });
  expect(saves[0]).toMatchObject({ editSessionId: "s2", seq: 58 });
  await time.advance(HEARTBEAT_MS);
  expect(beats.map((b) => b.editSessionId)).toEqual(["s2"]);
});

test("a failed takeover leaves the tab read-only and says why", async () => {
  const { queue, editing } = setup(false, { kind: "signedOut" });
  expect(await editing.takeOver()).toEqual({ kind: "signedOut" });
  expect(queue.status().state).toBe("readOnly");
});

test("the editing tab releases the lease on pagehide; a read-only tab does not", () => {
  const editingTab = setup();
  editingTab.page.dispatchEvent(new Event("pagehide"));
  expect(editingTab.released).toEqual(["s1"]);
  editing?.dispose();
  queue?.dispose();

  const readOnlyTab = setup(false);
  readOnlyTab.page.dispatchEvent(new Event("pagehide"));
  expect(readOnlyTab.released).toEqual([]);
});

// SPEC.md 3.9: a tab restored from the back and forward cache has given up its lease,
// so it is read-only until it takes over. It turns read-only as the page goes into the
// cache (pagehide with persisted), so it never sends a heartbeat when it comes back.
test("a page going into the back and forward cache turns read-only at once and sends no heartbeat", async () => {
  const { queue, beats, saves, released, time, page, visibility } = setup();
  queue.enqueue({ type: "rename", args: {} });
  page.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  expect(released).toEqual(["s1"]);
  expect(queue.status()).toMatchObject({ state: "readOnly", pending: 0, dropped: 1 });
  saves[0]?.answer({ kind: "saved", seq: 42, savedAt: "t42" });
  await time.advance(HEARTBEAT_MS * 3);
  expect(beats).toHaveLength(0);
  // Restored: shown again and visible again, and still no heartbeat.
  page.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  visibility.show("hidden");
  visibility.show("visible");
  await time.advance(HEARTBEAT_MS * 3);
  expect(beats).toHaveLength(0);
  expect(queue.status().state).toBe("readOnly");
});

test("a page that is going away for good keeps editing state, since it will not come back", async () => {
  const { queue, released, page } = setup();
  page.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false }));
  expect(released).toEqual(["s1"]);
  expect(queue.status().state).toBe("saved");
});

test("a page shown for the first time, not from the cache, keeps editing", async () => {
  const { queue, beats, time, page } = setup();
  page.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
  expect(queue.status().state).toBe("saved");
  await time.advance(HEARTBEAT_MS);
  expect(beats).toHaveLength(1);
});

test("a read-only page going into the cache stays as it was and releases nothing", () => {
  const { queue, released, page } = setup(false);
  const heard: unknown[] = [];
  queue.subscribe((status) => heard.push(status));
  page.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  expect(queue.status()).toMatchObject({ state: "readOnly", dropped: 0 });
  expect(released).toEqual([]);
  expect(heard).toEqual([]);
});

test("a restored page edits again after a takeover", async () => {
  const { queue, editing, beats, time, page } = setup();
  page.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  page.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  await editing.takeOver();
  expect(queue.status().state).toBe("saved");
  await time.advance(HEARTBEAT_MS);
  expect(beats.map((b) => b.editSessionId)).toEqual(["s2"]);
});

test("dispose stops the heartbeat and the listeners", async () => {
  const { queue, editing, beats, released, time, page, visibility } = setup();
  editing.dispose();
  await time.advance(HEARTBEAT_MS * 3);
  visibility.show("visible");
  page.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  expect(beats).toHaveLength(0);
  expect(released).toEqual([]);
  expect(queue.status().state).toBe("saved");
  expect(time.pending()).toBe(0);
});

test("an editing heartbeat whose version differs from the saved one turns the tab out of sync", async () => {
  const { queue, beats, time } = setup();
  await time.advance(HEARTBEAT_MS);
  await beats[0]?.answer({ kind: "ok", editing: true, version: 44 });
  expect(queue.status().state).toBe("outOfSync");
});

test.each([
  ["outOfSync", { kind: "outOfOrder", expected: 40 }],
  ["notFound", { kind: "notFound" }],
  ["tooLarge", { kind: "tooLarge" }],
  ["signedOut", { kind: "signedOut" }],
] as const)("no heartbeat is sent while the queue is %s", async (state, answer) => {
  const { queue, beats, saves, time } = setup();
  queue.enqueue({ type: "rename", args: {} });
  saves[0]?.answer(answer);
  await settle();
  expect(queue.status().state).toBe(state);
  await time.advance(HEARTBEAT_MS * 3);
  expect(beats).toHaveLength(0);
});

test("heartbeats start again once a signed-out queue sends again", async () => {
  const { queue, beats, saves, time } = setup();
  queue.enqueue({ type: "rename", args: {} });
  saves[0]?.answer({ kind: "signedOut" });
  await settle();
  await time.advance(HEARTBEAT_MS * 2);
  queue.retry();
  await time.advance(HEARTBEAT_MS);
  expect(beats.map((b) => b.editSessionId)).toEqual(["s1"]);
});
