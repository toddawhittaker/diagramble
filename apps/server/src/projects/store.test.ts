import { type Command, type LogEntry, type ProjectDocument, replay } from "@diagramble/model";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type TestDb, createTestDb } from "../db/testing.ts";
import { leaseExpiry, release, takeOver } from "./editing.ts";
import {
  MAX_DOCUMENT_BYTES,
  SNAPSHOT_EVERY,
  UNDO_WINDOW,
  loadProject,
  openProject,
  ownsProject,
  saveCommand,
  takeOverProject,
} from "./store.ts";

let testDb: TestDb;
let db: TestDb["db"];
beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
});
afterAll(async () => {
  await testDb.drop();
});

const missing = "00000000-0000-4000-8000-000000000000";
const start = new Date("2026-11-30T17:00:00.000Z");

function at(seconds: number): Date {
  return new Date(start.getTime() + seconds * 1000);
}

let logins = 0;
async function account(): Promise<string> {
  logins += 1;
  const row = await db
    .insertInto("accounts")
    .values({ login: `store-${logins}` })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

async function course(): Promise<string> {
  logins += 1;
  const row = await db
    .insertInto("courses")
    .values({ issuer: "https://canvas.example", context_id: `ctx-${logins}`, title: "Systems analysis" })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

async function join(courseId: string, accountId: string): Promise<void> {
  await db
    .insertInto("course_members")
    .values({ course_id: courseId, account_id: accountId, role: "student" })
    .execute();
}

/** An opened project of a new account's own, editing. */
async function opened() {
  const accountId = await account();
  const project = await openProject(db, accountId, null, start);
  if (project === undefined) throw new Error("open failed");
  return { accountId, ...project };
}

type Opened = Awaited<ReturnType<typeof opened>>;

function contextDiagram(doc: ProjectDocument): string {
  const id = doc.settings.topDiagramId;
  if (id === null) throw new Error("no context diagram");
  return id;
}

let made = 0;
/** An external entity on the context diagram, with fresh ids. */
function addEntity(doc: ProjectDocument, name = "Customer"): Command {
  made += 1;
  return {
    type: "addExternalEntity",
    args: {
      id: `ent-${made}`, occurrenceId: `occ-${made}`, diagramId: contextDiagram(doc),
      name, x: 10, y: 10, width: 100, height: 60,
    },
  };
}

function save(p: Opened, seq: number, command: Command, now = start) {
  return saveCommand(
    db,
    { accountId: p.accountId, projectId: p.projectId, editSessionId: p.editSessionId, seq, command },
    now,
  );
}

async function row(projectId: string) {
  return db
    .selectFrom("projects")
    .selectAll()
    .where("id", "=", projectId)
    .executeTakeFirstOrThrow();
}

async function logRows(projectId: string) {
  return db
    .selectFrom("project_commands")
    .selectAll()
    .where("project_id", "=", projectId)
    .orderBy("seq")
    .execute();
}

async function snapshotSeqs(projectId: string): Promise<number[]> {
  const rows = await db
    .selectFrom("project_snapshots")
    .select("seq")
    .where("project_id", "=", projectId)
    .orderBy("seq")
    .execute();
  return rows.map((r) => Number(r.seq));
}

describe("opening a project", () => {
  test("the first open makes the project, stores a snapshot at 0 and runs createProject as seq 1", async () => {
    const p = await opened();
    expect(p).toMatchObject({ editing: true, version: 1, savedAt: start });
    expect(p.editSessionId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(p.document.settings.name).toBe("");
    const top = contextDiagram(p.document);
    expect(p.document.elements[top]).toMatchObject({ kind: "diagram", diagramKind: "context" });
    expect(Object.values(p.document.elements)).toContainEqual(
      expect.objectContaining({ kind: "process", ordinal: 0, name: "", origin: "student" }),
    );

    expect(await snapshotSeqs(p.projectId)).toEqual([0]);
    const log = await logRows(p.projectId);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ seq: "1", origin: "student", command: { type: "createProject" } });
    expect(log[0]?.edit_session_id).not.toBe(p.editSessionId);
  });

  test("a second open finds the same project, read-only while the first holds it", async () => {
    const p = await opened();
    const again = await openProject(db, p.accountId, null, at(10));
    expect(again).toMatchObject({ projectId: p.projectId, editing: false, version: 1, document: p.document });
    expect(again?.editSessionId).not.toBe(p.editSessionId);
    expect(await logRows(p.projectId)).toHaveLength(1);
  });

  test("a second open after the lease has lapsed claims it", async () => {
    const p = await opened();
    const again = await openProject(db, p.accountId, null, at(61));
    expect(again?.editing).toBe(true);
    expect((await row(p.projectId)).editor_session_id).toBe(again?.editSessionId);
  });

  test("two opens at once make one project", async () => {
    const accountId = await account();
    const [a, b] = await Promise.all([
      openProject(db, accountId, null, start),
      openProject(db, accountId, null, start),
    ]);
    expect(a?.projectId).toBe(b?.projectId);
    expect([a?.editing, b?.editing].sort()).toEqual([false, true]);
  });

  test("a member gets one project per course, apart from the account's own", async () => {
    const accountId = await account();
    const first = await course();
    const second = await course();
    await join(first, accountId);
    await join(second, accountId);
    const own = await openProject(db, accountId, null, start);
    const inFirst = await openProject(db, accountId, first, start);
    const inSecond = await openProject(db, accountId, second, start);
    const ids = new Set([own?.projectId, inFirst?.projectId, inSecond?.projectId]);
    expect(ids.size).toBe(3);
    expect((await openProject(db, accountId, first, at(1)))?.projectId).toBe(inFirst?.projectId);
  });

  test("a course the account is not in, an unknown course and a malformed id open nothing", async () => {
    const accountId = await account();
    const other = await course();
    expect(await openProject(db, accountId, other, start)).toBeUndefined();
    expect(await openProject(db, accountId, missing, start)).toBeUndefined();
    expect(await openProject(db, accountId, "not-a-uuid", start)).toBeUndefined();
    const count = await db
      .selectFrom("projects")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("owner_account_id", "=", accountId)
      .executeTakeFirstOrThrow();
    expect(count.n).toBe("0");
  });
});

describe("loading a project", () => {
  test("loads the owner's project as stored", async () => {
    const p = await opened();
    expect(await loadProject(db, p.accountId, p.projectId)).toEqual({
      projectId: p.projectId, version: 1, savedAt: start, document: p.document,
    });
  });

  test("another account, an unknown project and a malformed id load nothing", async () => {
    const p = await opened();
    expect(await loadProject(db, await account(), p.projectId)).toBeUndefined();
    expect(await loadProject(db, p.accountId, missing)).toBeUndefined();
    expect(await loadProject(db, p.accountId, "nope")).toBeUndefined();
  });
});

describe("saving a command", () => {
  test("a stored command updates the document, version, saved time, log and lease", async () => {
    const p = await opened();
    const command = addEntity(p.document);
    expect(await save(p, 2, command, at(5))).toEqual({ ok: true, seq: 2, savedAt: at(5) });

    const stored = await row(p.projectId);
    expect(stored).toMatchObject({
      version: "2", saved_at: at(5), editor_session_id: p.editSessionId, editor_expires_at: leaseExpiry(at(5)),
    });
    expect(Object.values((stored.document as ProjectDocument).elements)).toContainEqual(
      expect.objectContaining({ kind: "externalEntity", name: "Customer" }),
    );
    const log = await logRows(p.projectId);
    expect(log[1]).toMatchObject({
      seq: "2", edit_session_id: p.editSessionId, command, origin: "student", created_at: at(5),
    });
    expect(log[1]?.patch).not.toEqual([]);
    expect(log[1]?.inverse).not.toEqual([]);
  });

  test("the origin is the student's, whatever the command says", async () => {
    const p = await opened();
    const command = addEntity(p.document);
    await save(p, 2, { ...command, origin: "ai" } as Command);
    expect((await logRows(p.projectId))[1]?.origin).toBe("student");
  });

  test.each([
    ["invalid", { type: "noSuchCommand" }],
    ["invalid", { type: "rename", args: { elementId: "x" } }],
    ["refused", { type: "rename", args: { elementId: "nothing-here", name: "A" } }],
    ["refused", { type: "undo" }],
  ])("a command the model refuses as %s writes nothing", async (code, command) => {
    const p = await opened();
    const before = await row(p.projectId);
    const result = await save(p, 2, command, at(30));
    expect(result).toMatchObject({ ok: false, code });
    expect(await row(p.projectId)).toEqual(before);
    expect(await logRows(p.projectId)).toHaveLength(1);
  });

  test("a new item's id already in the document is refused with the clashing ids", async () => {
    const p = await opened();
    const command = addEntity(p.document);
    await save(p, 2, command);
    const clash = { ...command, args: { ...(command.args as object), occurrenceId: "occ-new" } };
    const before = await row(p.projectId);
    const result = await save(p, 3, clash);
    expect(result).toMatchObject({ ok: false, code: "idInUse", ids: [(command.args as { id: string }).id] });
    expect(await row(p.projectId)).toEqual(before);
  });

  test("a document over 5 MB is refused and nothing is written", async () => {
    const p = await opened();
    const big = { type: "describe", args: { elementId: contextDiagram(p.document), description: "x".repeat(MAX_DOCUMENT_BYTES) } };
    const before = await row(p.projectId);
    expect(await save(p, 2, big)).toEqual({ ok: false, code: "tooLarge" });
    expect(await row(p.projectId)).toEqual(before);
    expect(await logRows(p.projectId)).toHaveLength(1);
  });

  test("an out-of-order seq is refused with the one expected, and writes nothing", async () => {
    const p = await opened();
    const before = await row(p.projectId);
    expect(await save(p, 3, addEntity(p.document))).toEqual({ ok: false, code: "outOfOrder", expected: 2 });
    expect(await save(p, 0, addEntity(p.document))).toEqual({ ok: false, code: "outOfOrder", expected: 2 });
    expect(await row(p.projectId)).toEqual(before);
  });

  test("a resent command is answered as saved and not applied twice", async () => {
    const p = await opened();
    const command = addEntity(p.document);
    expect(await save(p, 2, command, at(1))).toEqual({ ok: true, seq: 2, savedAt: at(1) });
    const after = await row(p.projectId);
    expect(await save(p, 2, command, at(9))).toEqual({ ok: true, seq: 2, savedAt: at(1) });
    expect(await row(p.projectId)).toEqual(after);
    expect(await logRows(p.projectId)).toHaveLength(2);
  });

  test("a stored seq with another command, or from another session, is out of order", async () => {
    const p = await opened();
    await save(p, 2, addEntity(p.document));
    expect(await save(p, 2, addEntity(p.document))).toEqual({ ok: false, code: "outOfOrder", expected: 3 });
    // createProject at seq 1 is in no tab's session.
    const first = (await logRows(p.projectId))[0]?.command as Command;
    expect(await save(p, 1, first)).toEqual({ ok: false, code: "outOfOrder", expected: 3 });
  });

  test("a session that does not hold the lease is refused while another holds it", async () => {
    const p = await opened();
    const newId = await takeOver(db, p.projectId, at(1));
    const before = await row(p.projectId);
    expect(await save(p, 2, addEntity(p.document), at(2))).toEqual({ ok: false, code: "notEditing" });
    expect(await row(p.projectId)).toEqual(before);
    expect(newId).not.toBe(p.editSessionId);
  });

  test("a session that never held the lease cannot save, even while the lease is free or lapsed", async () => {
    const free = await opened();
    await release(db, free.projectId, free.editSessionId);
    const lapsed = await opened();
    for (const p of [free, lapsed]) {
      const before = await row(p.projectId);
      expect(await save({ ...p, editSessionId: "made-up" }, 2, addEntity(p.document), at(600)))
        .toEqual({ ok: false, code: "notEditing" });
      expect(await row(p.projectId)).toEqual(before);
    }
  });

  test("a session that released the lease cannot save until it opens or takes over again", async () => {
    const p = await opened();
    await release(db, p.projectId, p.editSessionId);
    expect(await save(p, 2, addEntity(p.document), at(1))).toEqual({ ok: false, code: "notEditing" });
  });

  test("a resend of a stored command is answered as saved even after another tab took over", async () => {
    const p = await opened();
    const command = addEntity(p.document);
    expect(await save(p, 2, command, at(1))).toEqual({ ok: true, seq: 2, savedAt: at(1) });
    await takeOver(db, p.projectId, at(2));
    expect(await save(p, 2, command, at(3))).toEqual({ ok: true, seq: 2, savedAt: at(1) });
    expect(await save(p, 3, addEntity(p.document), at(3))).toEqual({ ok: false, code: "notEditing" });
  });

  test("a resent undo or redo is recognised whatever args it carried, as the log keeps none", async () => {
    const p = await opened();
    await save(p, 2, addEntity(p.document));
    expect(await save(p, 3, { type: "undo", args: {} }, at(1))).toEqual({ ok: true, seq: 3, savedAt: at(1) });
    expect(await save(p, 3, { type: "undo", args: {} }, at(2))).toEqual({ ok: true, seq: 3, savedAt: at(1) });
    expect(await save(p, 4, { type: "redo", args: { ignored: true } }, at(3))).toEqual({ ok: true, seq: 4, savedAt: at(3) });
    expect(await save(p, 4, { type: "redo", args: { ignored: true } }, at(4))).toEqual({ ok: true, seq: 4, savedAt: at(3) });
    expect(await logRows(p.projectId)).toHaveLength(4);
  });

  test.each([
    ["a NUL character", "before\u0000after"],
    ["a lone high surrogate", "before\ud800after"],
    ["a lone low surrogate", "\udc00"],
  ])("a command holding %s is refused as invalid before it is written", async (_name, text) => {
    const p = await opened();
    const before = await row(p.projectId);
    const command = { type: "describe", args: { elementId: contextDiagram(p.document), description: text } };
    expect(await save(p, 2, command)).toEqual({
      ok: false,
      code: "invalid",
      message: "That change holds a character that cannot be saved, so it was not saved.",
    });
    expect(await row(p.projectId)).toEqual(before);
    expect(await logRows(p.projectId)).toHaveLength(1);
  });

  test("a NUL in a key is refused too, and a paired surrogate is saved", async () => {
    const p = await opened();
    const keyed = { type: "describe", args: { elementId: contextDiagram(p.document), description: "x", ["a\u0000"]: 1 } };
    expect(await save(p, 2, keyed)).toMatchObject({ ok: false, code: "invalid" });
    const emoji = { type: "describe", args: { elementId: contextDiagram(p.document), description: "\ud83d\ude00" } };
    expect(await save(p, 2, emoji)).toMatchObject({ ok: true });
  });

  test("a session whose lease lapsed with nobody else editing saves and renews it", async () => {
    const p = await opened();
    expect(await save(p, 2, addEntity(p.document), at(600))).toMatchObject({ ok: true });
    expect(await row(p.projectId)).toMatchObject({ editor_expires_at: leaseExpiry(at(600)) });
  });

  test("another account's project and an unknown one are not found", async () => {
    const p = await opened();
    const stranger = await account();
    const before = await row(p.projectId);
    const command = addEntity(p.document);
    const base = { editSessionId: p.editSessionId, seq: 2, command };
    expect(await saveCommand(db, { ...base, accountId: stranger, projectId: p.projectId }, start))
      .toEqual({ ok: false, code: "notFound" });
    expect(await saveCommand(db, { ...base, accountId: p.accountId, projectId: missing }, start))
      .toEqual({ ok: false, code: "notFound" });
    expect(await saveCommand(db, { ...base, accountId: p.accountId, projectId: "nope" }, start))
      .toEqual({ ok: false, code: "notFound" });
    expect(await row(p.projectId)).toEqual(before);
  });
});

describe("undo and redo", () => {
  test("undo and redo walk the session's own log, stored as rows of their own", async () => {
    const p = await opened();
    const original = p.document;
    await save(p, 2, addEntity(p.document, "One"));
    const afterOne = (await row(p.projectId)).document;
    await save(p, 3, addEntity(p.document, "Two"));
    const afterTwo = (await row(p.projectId)).document;

    expect(await save(p, 4, { type: "undo" })).toMatchObject({ ok: true });
    expect((await row(p.projectId)).document).toEqual(afterOne);
    expect(await save(p, 5, { type: "undo" })).toMatchObject({ ok: true });
    expect((await row(p.projectId)).document).toEqual(original);
    // createProject belongs to no tab's session, so there is nothing left to undo.
    expect(await save(p, 6, { type: "undo" })).toMatchObject({ ok: false, code: "refused" });
    expect(await save(p, 6, { type: "redo" })).toMatchObject({ ok: true });
    expect((await row(p.projectId)).document).toEqual(afterOne);
    expect(await save(p, 7, { type: "redo" })).toMatchObject({ ok: true });
    expect((await row(p.projectId)).document).toEqual(afterTwo);
    expect(await save(p, 8, { type: "redo" })).toMatchObject({ ok: false, code: "refused" });

    const log = await logRows(p.projectId);
    expect(log.map((r) => (r.command as Command).type)).toEqual([
      "createProject", "addExternalEntity", "addExternalEntity", "undo", "undo", "redo", "redo",
    ]);
    expect(log[3]?.patch).toEqual(log[2]?.inverse);
  });

  test("a new command after an undo clears the redo stack", async () => {
    const p = await opened();
    await save(p, 2, addEntity(p.document, "One"));
    await save(p, 3, { type: "undo" });
    await save(p, 4, addEntity(p.document, "Two"));
    expect(await save(p, 5, { type: "redo" })).toMatchObject({ ok: false, code: "refused" });
  });

  test("undo reaches only the current editing session, not edits before a takeover", async () => {
    const p = await opened();
    await save(p, 2, addEntity(p.document, "Before"));
    const newId = await takeOver(db, p.projectId, at(1));
    if (newId === undefined) throw new Error("takeover failed");
    const taker = { ...p, editSessionId: newId };
    expect(await save(taker, 3, { type: "undo" }, at(2))).toMatchObject({ ok: false, code: "refused" });
    await save(taker, 3, addEntity(p.document, "After"), at(2));
    expect(await save(taker, 4, { type: "undo" }, at(3))).toMatchObject({ ok: true });
    expect(await save(taker, 5, { type: "undo" }, at(4))).toMatchObject({ ok: false, code: "refused" });
  });

  test("a session whose lapsed lease another tab claimed on open can no longer save, undo included", async () => {
    const p = await opened();
    await save(p, 2, addEntity(p.document, "Mine"), at(0));
    // The lease lapses; a second tab opens, claims it, edits and lapses in turn.
    const second = await openProject(db, p.accountId, null, at(61));
    if (second === undefined) throw new Error("open failed");
    await save({ ...p, editSessionId: second.editSessionId }, 3, addEntity(p.document, "Theirs"), at(62));
    expect(await save(p, 4, { type: "undo" }, at(200))).toEqual({ ok: false, code: "notEditing" });
  });

  test(`the rebuild reads only the session's last ${UNDO_WINDOW} rows, so an older edit cannot be undone`, async () => {
    expect(UNDO_WINDOW).toBe(1000);
    // Rows that change nothing in the walk: a redo with nothing to redo.
    async function fillers(p: Opened, from: number, count: number): Promise<number> {
      const rows = Array.from({ length: count }, (_, i) => ({
        project_id: p.projectId,
        seq: String(from + i),
        edit_session_id: p.editSessionId,
        command: JSON.stringify({ type: "redo" }),
        origin: "student" as const,
        patch: "[]",
        inverse: "[]",
      }));
      await db.insertInto("project_commands").values(rows).execute();
      const version = from + count - 1;
      await db.updateTable("projects").set({ version: String(version) }).where("id", "=", p.projectId).execute();
      return version;
    }

    const within = await opened();
    await save(within, 2, addEntity(within.document));
    const v1 = await fillers(within, 3, UNDO_WINDOW - 1);
    expect(await save(within, v1 + 1, { type: "undo" })).toMatchObject({ ok: true });

    const past = await opened();
    await save(past, 2, addEntity(past.document));
    const v2 = await fillers(past, 3, UNDO_WINDOW);
    expect(await save(past, v2 + 1, { type: "undo" })).toMatchObject({ ok: false, code: "refused" });
  });
});

describe("snapshots", () => {
  test(`a snapshot is stored at seq 0 and every ${SNAPSHOT_EVERY}, and a snapshot plus replay equals the document`, async () => {
    expect(SNAPSHOT_EVERY).toBe(200);
    const p = await opened();
    const target = contextDiagram(p.document);
    for (let seq = 2; seq <= SNAPSHOT_EVERY + 5; seq += 1) {
      const result = await save(p, seq, { type: "describe", args: { elementId: target, description: `step ${seq}` } });
      expect(result).toMatchObject({ ok: true });
    }
    expect(await snapshotSeqs(p.projectId)).toEqual([0, SNAPSHOT_EVERY]);

    const stored = (await row(p.projectId)).document;
    const log = await logRows(p.projectId);
    const entries = (from: number) =>
      log.filter((r) => Number(r.seq) > from).map((r) => r as unknown as LogEntry);
    for (const seq of [0, SNAPSHOT_EVERY]) {
      const snapshot = await db
        .selectFrom("project_snapshots")
        .select("document")
        .where("project_id", "=", p.projectId)
        .where("seq", "=", String(seq))
        .executeTakeFirstOrThrow();
      expect(replay(snapshot.document as ProjectDocument, entries(seq))).toEqual({ ok: true, doc: stored });
    }
  }, 60_000);
});

describe("ownership and takeover", () => {
  test("ownsProject is true only for the account's own project, and false for a malformed id", async () => {
    const p = await opened();
    const stranger = await account();
    expect(await ownsProject(db, p.accountId, p.projectId)).toBe(true);
    expect(await ownsProject(db, stranger, p.projectId)).toBe(false);
    expect(await ownsProject(db, p.accountId, missing)).toBe(false);
    expect(await ownsProject(db, p.accountId, "nope")).toBe(false);
  });

  test("takeOverProject hands over a new editing session with the saved project", async () => {
    const p = await opened();
    await save(p, 2, addEntity(p.document), at(1));
    const taken = await takeOverProject(db, p.accountId, p.projectId, at(5));
    expect(taken).toMatchObject({ projectId: p.projectId, version: 2, savedAt: at(1) });
    expect(taken?.editSessionId).not.toBe(p.editSessionId);
    expect(taken?.document).toEqual((await row(p.projectId)).document);
    expect(await row(p.projectId)).toMatchObject({ editor_session_id: taken?.editSessionId, editor_expires_at: leaseExpiry(at(5)) });
  });

  test("takeOverProject of another account's project or an unknown one changes nothing", async () => {
    const p = await opened();
    const stranger = await account();
    const before = await row(p.projectId);
    expect(await takeOverProject(db, stranger, p.projectId, at(5))).toBeUndefined();
    expect(await takeOverProject(db, p.accountId, missing, at(5))).toBeUndefined();
    expect(await takeOverProject(db, p.accountId, "nope", at(5))).toBeUndefined();
    expect(await row(p.projectId)).toEqual(before);
  });
});
