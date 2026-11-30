import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type TestDb, createTestDb } from "../db/testing.ts";
import {
  LEASE_SECONDS,
  claimIfFree,
  heartbeat,
  holdsLease,
  leaseExpiry,
  newEditSessionId,
  release,
  takeOver,
} from "./editing.ts";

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

/** The clock moved on by `seconds` from the start. */
function at(seconds: number): Date {
  return new Date(start.getTime() + seconds * 1000);
}

let logins = 0;
async function project(): Promise<string> {
  logins += 1;
  const owner = await db
    .insertInto("accounts")
    .values({ login: `lease-${logins}` })
    .returning("id")
    .executeTakeFirstOrThrow();
  const row = await db
    .insertInto("projects")
    .values({ owner_account_id: owner.id, course_id: null, document: JSON.stringify({}) })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

async function lease(projectId: string) {
  return db
    .selectFrom("projects")
    .select(["editor_session_id", "editor_expires_at", "version"])
    .where("id", "=", projectId)
    .executeTakeFirstOrThrow();
}

describe("editing-session ids", () => {
  test("an id is 16 random bytes in base64url, new each time", () => {
    const id = newEditSessionId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(Buffer.from(id, "base64url")).toHaveLength(16);
    expect(newEditSessionId()).not.toBe(id);
  });

  test("a lease lasts 60 seconds (SPEC.md 3.9)", () => {
    expect(LEASE_SECONDS).toBe(60);
    expect(leaseExpiry(start)).toEqual(at(60));
  });
});

describe("claiming on open", () => {
  test("the first session to open a free project holds it for 60 seconds", async () => {
    const id = await project();
    expect(await claimIfFree(db, id, "a", start)).toBe(true);
    expect(await lease(id)).toMatchObject({ editor_session_id: "a", editor_expires_at: at(60) });
    expect(await holdsLease(db, id, "a", at(30))).toBe(true);
  });

  test("a second session is read-only while the lease is live", async () => {
    const id = await project();
    await claimIfFree(db, id, "a", start);
    expect(await claimIfFree(db, id, "b", at(59))).toBe(false);
    expect(await holdsLease(db, id, "b", at(59))).toBe(false);
    expect(await lease(id)).toMatchObject({ editor_session_id: "a", editor_expires_at: at(60) });
  });

  test("an expired lease is claimed on open", async () => {
    const id = await project();
    await claimIfFree(db, id, "a", start);
    expect(await claimIfFree(db, id, "b", at(60))).toBe(true);
    expect(await lease(id)).toMatchObject({ editor_session_id: "b", editor_expires_at: at(120) });
    expect(await holdsLease(db, id, "a", at(61))).toBe(false);
  });

  test("an unknown project is never claimed", async () => {
    expect(await claimIfFree(db, missing, "a", start)).toBe(false);
  });
});

describe("holdsLease", () => {
  test("the holder may still save after its lease lapses, while nobody else has claimed it", async () => {
    const id = await project();
    await claimIfFree(db, id, "a", start);
    expect(await holdsLease(db, id, "a", at(300))).toBe(true);
  });

  test("another session may save while the lease is free or lapsed, as a heartbeat may reclaim it", async () => {
    const free = await project();
    expect(await holdsLease(db, free, "b", start)).toBe(true);

    const lapsed = await project();
    await claimIfFree(db, lapsed, "a", start);
    expect(await holdsLease(db, lapsed, "b", at(60))).toBe(true);
  });

  test("an unknown project is held by nobody", async () => {
    expect(await holdsLease(db, missing, "a", start)).toBe(false);
  });

  test("it does not change the lease", async () => {
    const id = await project();
    await holdsLease(db, id, "a", start);
    expect(await lease(id)).toMatchObject({ editor_session_id: null, editor_expires_at: null });
  });

  test("it works inside a caller's transaction", async () => {
    const id = await project();
    await claimIfFree(db, id, "a", start);
    const held = await db.transaction().execute(async (trx) => {
      await trx.selectFrom("projects").select("id").where("id", "=", id).forUpdate().execute();
      return holdsLease(trx, id, "a", at(10));
    });
    expect(held).toBe(true);
  });
});

describe("heartbeat", () => {
  test("renews the holder's lease for another 60 seconds and reports the version", async () => {
    const id = await project();
    await db.updateTable("projects").set({ version: "57" }).where("id", "=", id).execute();
    await claimIfFree(db, id, "a", start);
    expect(await heartbeat(db, id, "a", at(20))).toEqual({ editing: true, version: 57 });
    expect(await lease(id)).toMatchObject({ editor_expires_at: at(80) });
  });

  test("a heartbeat keeps the lease past its first 60 seconds", async () => {
    const id = await project();
    await claimIfFree(db, id, "a", start);
    await heartbeat(db, id, "a", at(40));
    expect(await claimIfFree(db, id, "b", at(90))).toBe(false);
  });

  test("tells a session that does not hold a live lease it is not editing, and changes nothing", async () => {
    const id = await project();
    await claimIfFree(db, id, "a", start);
    expect(await heartbeat(db, id, "b", at(20))).toEqual({ editing: false, version: 0 });
    expect(await lease(id)).toMatchObject({ editor_session_id: "a", editor_expires_at: at(60) });
  });

  test("claims the lease when nobody holds it", async () => {
    const id = await project();
    expect(await heartbeat(db, id, "a", start)).toEqual({ editing: true, version: 0 });
    expect(await lease(id)).toMatchObject({ editor_session_id: "a", editor_expires_at: at(60) });
  });

  test("an unknown project answers undefined", async () => {
    expect(await heartbeat(db, missing, "a", start)).toBeUndefined();
  });
});

describe("takeOver", () => {
  test("moves the lease to a new editing-session id, even over a live lease", async () => {
    const id = await project();
    await claimIfFree(db, id, "a", start);
    const taken = await takeOver(db, id, at(10));
    expect(taken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(await lease(id)).toMatchObject({ editor_session_id: taken, editor_expires_at: at(70) });
    expect(await holdsLease(db, id, "a", at(11))).toBe(false);
    expect(await heartbeat(db, id, "a", at(11))).toEqual({ editing: false, version: 0 });
  });

  test("a tab that takes back a project it gave up gets a new id, never its old one", async () => {
    const id = await project();
    await claimIfFree(db, id, "a", start);
    const b = await takeOver(db, id, at(10));
    const again = await takeOver(db, id, at(20));
    expect(again).not.toBe("a");
    expect(again).not.toBe(b);
    expect(await holdsLease(db, id, b ?? "", at(21))).toBe(false);
  });

  test("an unknown project answers undefined", async () => {
    expect(await takeOver(db, missing, start)).toBeUndefined();
  });
});

describe("release", () => {
  test("a release frees the lease at once", async () => {
    const id = await project();
    await claimIfFree(db, id, "a", start);
    await release(db, id, "a");
    expect(await lease(id)).toMatchObject({ editor_session_id: null, editor_expires_at: null });
    expect(await claimIfFree(db, id, "b", at(1))).toBe(true);
  });

  test("a release from a session that does not hold the lease changes nothing", async () => {
    const id = await project();
    await claimIfFree(db, id, "a", start);
    await release(db, id, "b");
    expect(await lease(id)).toMatchObject({ editor_session_id: "a", editor_expires_at: at(60) });
  });
});
