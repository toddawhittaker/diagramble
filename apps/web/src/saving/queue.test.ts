import { afterEach, describe, expect, test } from "vitest";
import type { SaveApi, SaveBody, SaveResult } from "./api.ts";
import { type Clock, createSaveQueue, LONGEST_RETRY_MS, type SaveQueue, type SaveStatus } from "./queue.ts";

// Designed from SPEC.md 3.2 (a refused id is replaced and the command sent again) and
// 3.9 (commands are saved in order, held while the connection is down, and closing the
// page while they wait asks first), and the save contract's replies.

type Sent = { body: SaveBody; answer: (result: SaveResult) => Promise<void> };

function fakeApi() {
  const sent: Sent[] = [];
  const api: SaveApi = {
    open: () => Promise.reject(new Error("not used")),
    heartbeat: () => Promise.reject(new Error("not used")),
    takeOver: () => Promise.reject(new Error("not used")),
    release: () => Promise.resolve(),
    save(_projectId, body) {
      return new Promise((resolve) => {
        // A copy, as the request body is sent as text.
        const copy = JSON.parse(JSON.stringify(body)) as SaveBody;
        sent.push({ body: copy, answer: (result) => (resolve(result), settle()) });
      });
    },
  };
  return { api, sent };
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
    for (const [id, timer] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
      if (timer.at <= now && timers.delete(id)) timer.callback();
    }
    await settle();
  }
  return { clock, advance, pending: () => [...timers.values()].map((t) => t.at - now) };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const command = (n: number, args: unknown = { id: `e${n}` }) => ({ type: "addProcess", args });

let queue: SaveQueue | undefined;
afterEach(() => queue?.dispose());

function setup(session = { editSessionId: "s1", version: 41, savedAt: "t41", editing: true }) {
  const { api, sent } = fakeApi();
  const time = fakeClock();
  const page = new EventTarget();
  const rewrites: Record<string, string>[] = [];
  let made = 0;
  queue = createSaveQueue({
    api,
    projectId: "p",
    session,
    clock: time.clock,
    makeId: () => `new${(made += 1)}`,
    page,
    onIdsRewritten: (map) => rewrites.push(map),
  });
  const statuses: SaveStatus[] = [];
  queue.subscribe((status) => statuses.push(status));
  return { queue, sent, time, page, rewrites, statuses };
}

const saved = (seq: number): SaveResult => ({ kind: "saved", seq, savedAt: `t${seq}` });

describe("order", () => {
  test("sends one command at a time, numbered from version + 1", async () => {
    const { queue, sent } = setup();
    queue.enqueue(command(1));
    queue.enqueue(command(2));
    queue.enqueue(command(3));
    expect(sent.map((s) => s.body)).toEqual([{ editSessionId: "s1", seq: 42, command: command(1) }]);
    expect(queue.status()).toEqual({ state: "saving", pending: 3, savedAt: "t41", dropped: 0 });

    await sent[0]?.answer(saved(42));
    expect(sent.map((s) => s.body.seq)).toEqual([42, 43]);
    await sent[1]?.answer(saved(43));
    await sent[2]?.answer(saved(44));
    expect(sent.map((s) => s.body.seq)).toEqual([42, 43, 44]);
    expect(queue.status()).toEqual({ state: "saved", pending: 0, savedAt: "t44", dropped: 0 });
  });

  test("numbers a command queued after the others were saved from the last saved seq", async () => {
    const { queue, sent } = setup();
    queue.enqueue(command(1));
    await sent[0]?.answer(saved(42));
    queue.enqueue(command(2));
    expect(sent[1]?.body.seq).toBe(43);
  });

  test("tells subscribers of each change, and stops after unsubscribe", async () => {
    const { queue, sent, statuses } = setup();
    const seen: string[] = [];
    const stop = queue.subscribe((status) => seen.push(status.state));
    queue.enqueue(command(1));
    queue.enqueue(command(2));
    stop();
    await sent[0]?.answer(saved(42));
    expect(seen).toEqual(["saving", "saving"]);
    expect(statuses.map((s) => [s.state, s.pending])).toEqual([
      ["saving", 1],
      ["saving", 2],
      ["saving", 1],
    ]);
  });
});

describe("held while the connection is down", () => {
  test("sends the same body again after 1 second, doubling to 30 seconds", async () => {
    const { queue, sent, time } = setup();
    queue.enqueue(command(1));
    queue.enqueue(command(2));
    const delays: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      await sent[attempt]?.answer({ kind: "retry" });
      expect(queue.status().state).toBe("offline");
      const [delay] = time.pending();
      delays.push(delay ?? -1);
      await time.advance((delay ?? 0) - 1);
      expect(sent).toHaveLength(attempt + 1);
      await time.advance(1);
      expect(sent).toHaveLength(attempt + 2);
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, LONGEST_RETRY_MS, LONGEST_RETRY_MS]);
    expect(new Set(sent.map((s) => JSON.stringify(s.body))).size).toBe(1);

    await sent[7]?.answer(saved(42));
    expect(sent[8]?.body.seq).toBe(43);
    expect(queue.status().state).toBe("saving");
  });

  test("the delay starts again at 1 second after a save", async () => {
    const { queue, sent, time } = setup();
    queue.enqueue(command(1));
    await sent[0]?.answer({ kind: "retry" });
    await time.advance(1000);
    await sent[1]?.answer({ kind: "retry" });
    await time.advance(2000);
    await sent[2]?.answer(saved(42));
    queue.enqueue(command(2));
    await sent[3]?.answer({ kind: "retry" });
    expect(time.pending()).toEqual([1000]);
  });

  test("sends at once when the browser reports it is online", async () => {
    const { queue, sent, time, page } = setup();
    queue.enqueue(command(1));
    await sent[0]?.answer({ kind: "retry" });
    page.dispatchEvent(new Event("online"));
    expect(sent).toHaveLength(2);
    expect(time.pending()).toEqual([]);
  });

  test("an online event with nothing held sends nothing", () => {
    const { queue, sent, page } = setup();
    queue.enqueue(command(1));
    page.dispatchEvent(new Event("online"));
    expect(sent).toHaveLength(1);
  });

  test("the offline event shows waiting commands as not saved", () => {
    const { queue, page } = setup();
    page.dispatchEvent(new Event("offline"));
    expect(queue.status().state).toBe("saved");
    queue.enqueue(command(1));
    page.dispatchEvent(new Event("offline"));
    expect(queue.status().state).toBe("offline");
  });

  test("commands queued while offline arrive in order once it returns", async () => {
    const { queue, sent, page } = setup();
    queue.enqueue(command(1));
    await sent[0]?.answer({ kind: "retry" });
    queue.enqueue(command(2));
    queue.enqueue(command(3));
    expect(sent).toHaveLength(1);
    page.dispatchEvent(new Event("online"));
    await sent[1]?.answer(saved(42));
    await sent[2]?.answer(saved(43));
    await sent[3]?.answer(saved(44));
    expect(sent.map((s) => [s.body.seq, s.body.command])).toEqual([
      [42, command(1)],
      [42, command(1)],
      [43, command(2)],
      [44, command(3)],
    ]);
  });
});

describe("idInUse", () => {
  test("rewrites the ids in that command and every later one, reports the map, and sends the same seq", async () => {
    const { queue, sent, rewrites } = setup();
    queue.enqueue({ type: "addFlow", args: { id: "f1", dataId: "d1", diagramId: "ctx" } });
    queue.enqueue({ type: "rename", args: { id: "d1", name: "d1" } });
    queue.enqueue({ type: "rename", args: { id: "x", name: "f1 is mine" } });
    await sent[0]?.answer({ kind: "idInUse", ids: ["f1", "d1"] });

    expect(rewrites).toEqual([{ f1: "new1", d1: "new2" }]);
    expect(sent[1]?.body).toEqual({
      editSessionId: "s1",
      seq: 42,
      command: { type: "addFlow", args: { id: "new1", dataId: "new2", diagramId: "ctx" } },
    });
    await sent[1]?.answer(saved(42));
    expect(sent[2]?.body.command).toEqual({ type: "rename", args: { id: "new2", name: "new2" } });
    await sent[2]?.answer(saved(43));
    expect(sent[3]?.body.command).toEqual({ type: "rename", args: { id: "x", name: "f1 is mine" } });
  });

  test("replaces an id used as an object key, as expandProcess does, so the next command is not refused", async () => {
    const { queue, sent, rewrites } = setup();
    queue.enqueue({ type: "addFlow", args: { id: "f1", diagramId: "ctx" } });
    queue.enqueue({
      type: "expandProcess",
      args: {
        processId: "p0", diagramId: "d0",
        flowIds: { f1: { flowId: "k1", routeId: "kr1" } },
        occurrenceIds: { e1: "o1" },
      },
    });
    await sent[0]?.answer({ kind: "idInUse", ids: ["f1"] });
    expect(rewrites).toEqual([{ f1: "new1" }]);
    await sent[1]?.answer(saved(42));
    expect(sent[2]?.body.command).toEqual({
      type: "expandProcess",
      args: {
        processId: "p0", diagramId: "d0",
        flowIds: { new1: { flowId: "k1", routeId: "kr1" } },
        occurrenceIds: { e1: "o1" },
      },
    });
  });

  test("reports only the ids it actually replaced", async () => {
    const { queue, sent, rewrites } = setup();
    queue.enqueue({ type: "addFlow", args: { id: "f1", diagramId: "ctx" } });
    await sent[0]?.answer({ kind: "idInUse", ids: ["f1", "elsewhere"] });
    expect(rewrites).toEqual([{ f1: "new1" }]);
    expect(sent[1]?.body.command).toEqual({ type: "addFlow", args: { id: "new1", diagramId: "ctx" } });
  });

  test("a refusal naming no id the command holds stops instead of sending it again", async () => {
    const { queue, sent, rewrites } = setup();
    queue.enqueue(command(1));
    await sent[0]?.answer({ kind: "idInUse", ids: ["elsewhere"] });
    expect(sent).toHaveLength(1);
    expect(rewrites).toEqual([]);
    expect(queue.status().state).toBe("outOfSync");
  });
});

describe("notEditing", () => {
  test("drops every waiting command, turns read-only and says how many", async () => {
    const { queue, sent } = setup();
    queue.enqueue(command(1));
    queue.enqueue(command(2));
    queue.enqueue(command(3));
    await sent[0]?.answer({ kind: "notEditing" });
    expect(queue.status()).toEqual({ state: "readOnly", pending: 0, savedAt: "t41", dropped: 3 });
    expect(sent).toHaveLength(1);
    expect(() => queue.enqueue(command(4))).toThrow();
  });

  test("a queue opened read-only refuses commands and sends nothing", () => {
    const { queue, sent } = setup({ editSessionId: "s1", version: 3, savedAt: "t", editing: false });
    expect(queue.status()).toEqual({ state: "readOnly", pending: 0, savedAt: "t", dropped: 0 });
    expect(() => queue.enqueue(command(1))).toThrow();
    expect(sent).toHaveLength(0);
  });

  test("losing editing mid-request ignores the late reply and cancels a waiting retry", async () => {
    const { queue, sent, time } = setup();
    queue.enqueue(command(1));
    queue.enqueue(command(2));
    queue.loseEditing();
    await sent[0]?.answer(saved(42));
    expect(queue.status()).toEqual({ state: "readOnly", pending: 0, savedAt: "t41", dropped: 2 });
    expect(sent).toHaveLength(1);
    expect(time.pending()).toEqual([]);
  });

  test("a takeover starts a new session numbered from its version", async () => {
    const { queue, sent } = setup();
    queue.enqueue(command(1));
    await sent[0]?.answer({ kind: "notEditing" });
    queue.startEditing({ editSessionId: "s2", version: 57, savedAt: "t57" });
    expect(queue.status()).toEqual({ state: "saved", pending: 0, savedAt: "t57", dropped: 0 });
    expect(queue.editSessionId()).toBe("s2");
    queue.enqueue(command(2));
    expect(sent[1]?.body).toEqual({ editSessionId: "s2", seq: 58, command: command(2) });
  });
});

describe("replies that stop the queue", () => {
  test.each([
    [{ kind: "outOfOrder", expected: 40 }, "outOfSync"],
    [{ kind: "mismatch" }, "outOfSync"],
    [{ kind: "unexpected", status: 400 }, "outOfSync"],
    [{ kind: "notFound" }, "notFound"],
    [{ kind: "tooLarge" }, "tooLarge"],
  ] as const)("%j leaves the queue %s and sends nothing more", async (result, state) => {
    const { queue, sent, time } = setup();
    queue.enqueue(command(1));
    queue.enqueue(command(2));
    await sent[0]?.answer(result);
    queue.enqueue(command(3));
    await time.advance(60_000);
    expect(queue.status()).toEqual({ state, pending: 3, savedAt: "t41", dropped: 0 });
    expect(sent).toHaveLength(1);
  });

  test("a signed-out queue holds its commands until retry", async () => {
    const { queue, sent, time, page } = setup();
    queue.enqueue(command(1));
    await sent[0]?.answer({ kind: "signedOut" });
    queue.enqueue(command(2));
    page.dispatchEvent(new Event("online"));
    await time.advance(60_000);
    expect(queue.status()).toEqual({ state: "signedOut", pending: 2, savedAt: "t41", dropped: 0 });
    expect(sent).toHaveLength(1);

    queue.retry();
    expect(sent[1]?.body.seq).toBe(42);
    await sent[1]?.answer(saved(42));
    await sent[2]?.answer(saved(43));
    expect(queue.status().state).toBe("saved");
  });

  test("retry does nothing unless signed out", () => {
    const { queue, sent } = setup();
    queue.enqueue(command(1));
    queue.retry();
    expect(sent).toHaveLength(1);
  });
});

describe("closing the page", () => {
  const unload = () => new Event("beforeunload", { cancelable: true });

  test("asks first while commands wait, and not once they are saved", async () => {
    const { queue, sent, page } = setup();
    const quiet = unload();
    page.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);

    queue.enqueue(command(1));
    const waiting = unload();
    page.dispatchEvent(waiting);
    expect(waiting.defaultPrevented).toBe(true);

    await sent[0]?.answer(saved(42));
    const done = unload();
    page.dispatchEvent(done);
    expect(done.defaultPrevented).toBe(false);
  });

  test("dispose stops listening and cancels a waiting retry", async () => {
    const { queue, sent, time, page } = setup();
    queue.enqueue(command(1));
    await sent[0]?.answer({ kind: "retry" });
    queue.dispose();
    const event = unload();
    page.dispatchEvent(event);
    page.dispatchEvent(new Event("online"));
    await time.advance(60_000);
    expect(event.defaultPrevented).toBe(false);
    expect(sent).toHaveLength(1);
  });
});

describe("a heartbeat's version", () => {
  test("a version other than the saved one, with nothing being sent, means the project changed elsewhere", () => {
    const { queue } = setup();
    queue.watchVersion()(45);
    expect(queue.status().state).toBe("outOfSync");
  });

  test("the saved version keeps the tab editing", () => {
    const { queue } = setup();
    queue.watchVersion()(41);
    expect(queue.status().state).toBe("saved");
  });

  test("a reply that crossed a save in flight is not judged", async () => {
    const { queue, sent } = setup();
    queue.enqueue(command(1));
    const check = queue.watchVersion();
    await sent[0]?.answer(saved(42));
    check(41);
    expect(queue.status().state).toBe("saved");
  });

  test("a reply sent before a save and answered after it is not judged", async () => {
    const { queue, sent } = setup();
    const check = queue.watchVersion();
    queue.enqueue(command(1));
    await sent[0]?.answer(saved(42));
    check(41);
    expect(queue.status().state).toBe("saved");
  });

  test("while a send waits to be retried the server may hold it, so it is not judged", async () => {
    const { queue, sent } = setup();
    queue.enqueue(command(1));
    await sent[0]?.answer({ kind: "retry" });
    queue.watchVersion()(42);
    expect(queue.status().state).toBe("offline");
  });
});
