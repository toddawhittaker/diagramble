import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type TestDb, createTestDb } from "./testing.ts";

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
const emptyDoc = JSON.stringify({ nodes: [] });

async function account(login: string): Promise<string> {
  const row = await db.insertInto("accounts").values({ login }).returning("id").executeTakeFirstOrThrow();
  return row.id;
}

async function course(contextId: string): Promise<string> {
  const row = await db
    .insertInto("courses")
    .values({ issuer: "https://lms.example", context_id: contextId, title: "Course" })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

async function project(ownerAccountId: string, courseId: string | null): Promise<string> {
  const row = await db
    .insertInto("projects")
    .values({ owner_account_id: ownerAccountId, course_id: courseId, document: emptyDoc })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

function logRow(projectId: string, seq: number | string, extra: Record<string, unknown> = {}) {
  return {
    project_id: projectId,
    seq,
    edit_session_id: "s1",
    command: JSON.stringify({ type: "addProcess" }),
    origin: "student" as const,
    patch: JSON.stringify([]),
    inverse: JSON.stringify([]),
    ...extra,
  };
}

describe("0003_projects: projects", () => {
  test("a new project has defaults: version 0, no lease, both timestamps set", async () => {
    const owner = await account("p-defaults");
    const id = await project(owner, null);
    const row = await db.selectFrom("projects").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
    expect(row.version).toBe("0");
    expect(row.editor_session_id).toBeNull();
    expect(row.editor_expires_at).toBeNull();
    expect(row.course_id).toBeNull();
    expect(row.created_at).toBeInstanceOf(Date);
    expect(row.saved_at).toBeInstanceOf(Date);
    expect(row.document).toEqual({ nodes: [] });
  });

  test("stores the document as jsonb that comes back as an object", async () => {
    const owner = await account("p-jsonb");
    const doc = { name: "é", list: [1, { a: null }] };
    const row = await db
      .insertInto("projects")
      .values({ owner_account_id: owner, document: JSON.stringify(doc) })
      .returning(["document"])
      .executeTakeFirstOrThrow();
    expect(row.document).toEqual(doc);
    const type = await sql<{ data_type: string }>`
      select data_type from information_schema.columns
      where table_name = 'projects' and column_name = 'document'`.execute(db);
    expect(type.rows[0]?.data_type).toBe("jsonb");
  });

  test("needs a document and an owner", async () => {
    const owner = await account("p-notnull");
    await expect(sql`insert into projects (owner_account_id) values (${owner})`.execute(db)).rejects.toMatchObject({
      code: "23502",
    });
    await expect(sql`insert into projects (document) values ('{}')`.execute(db)).rejects.toMatchObject({
      code: "23502",
    });
  });

  test("the owner and the course must exist", async () => {
    const owner = await account("p-fk");
    await expect(project(missing, null)).rejects.toMatchObject({ code: "23503" });
    await expect(project(owner, missing)).rejects.toMatchObject({ code: "23503" });
  });

  test("one project per owner and course", async () => {
    const owner = await account("p-unique");
    const c = await course("p-unique");
    await project(owner, c);
    await expect(project(owner, c)).rejects.toMatchObject({ code: "23505" });
    // Another course, and another owner in the same course, are fine.
    await project(owner, await course("p-unique-2"));
    await project(await account("p-unique-other"), c);
  });

  test("a password account has one project with no course, not two", async () => {
    const owner = await account("p-nulls");
    await project(owner, null);
    await expect(project(owner, null)).rejects.toMatchObject({ code: "23505" });
    // Another account's own project does not clash.
    await project(await account("p-nulls-other"), null);
  });

  test("the unique key is a named constraint over owner and course", async () => {
    const result = await sql<{ conname: string; def: string }>`
      select conname, pg_get_constraintdef(oid) as def from pg_constraint
      where conrelid = 'projects'::regclass and contype = 'u'`.execute(db);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.def).toMatch(/UNIQUE NULLS NOT DISTINCT \(owner_account_id, course_id\)/);
  });

  test("deleting the owner's account deletes the project, its log and its snapshots", async () => {
    const owner = await account("p-cascade-owner");
    const keep = await account("p-cascade-keep");
    const id = await project(owner, null);
    const keepId = await project(keep, null);
    await db.insertInto("project_commands").values(logRow(id, 1)).execute();
    await db.insertInto("project_snapshots").values({ project_id: id, seq: 0, document: emptyDoc }).execute();
    await db.insertInto("project_commands").values(logRow(keepId, 1)).execute();

    await db.deleteFrom("accounts").where("id", "=", owner).execute();

    expect(await db.selectFrom("projects").select("id").where("id", "=", id).execute()).toEqual([]);
    expect(await db.selectFrom("project_commands").select("seq").where("project_id", "=", id).execute()).toEqual([]);
    expect(await db.selectFrom("project_snapshots").select("seq").where("project_id", "=", id).execute()).toEqual([]);
    expect(await db.selectFrom("projects").select("id").where("id", "=", keepId).execute()).toHaveLength(1);
    expect(await db.selectFrom("project_commands").select("seq").where("project_id", "=", keepId).execute()).toHaveLength(1);
  });

  test("deleting a course deletes its projects, but not the owners", async () => {
    const owner = await account("p-course-cascade");
    const c = await course("p-course-cascade");
    const inCourse = await project(owner, c);
    const own = await project(owner, null);
    await db.insertInto("project_commands").values(logRow(inCourse, 1)).execute();

    await db.deleteFrom("courses").where("id", "=", c).execute();

    expect(await db.selectFrom("projects").select("id").where("id", "=", inCourse).execute()).toEqual([]);
    expect(await db.selectFrom("project_commands").select("seq").where("project_id", "=", inCourse).execute()).toEqual([]);
    expect(await db.selectFrom("projects").select("id").where("id", "=", own).execute()).toHaveLength(1);
    expect(await db.selectFrom("accounts").select("id").where("id", "=", owner).execute()).toHaveLength(1);
  });

  test("version is a bigint, so a count past 2^31 is kept", async () => {
    const owner = await account("p-bigint");
    const id = await project(owner, null);
    await db.updateTable("projects").set({ version: "3000000000" }).where("id", "=", id).execute();
    const row = await db.selectFrom("projects").select("version").where("id", "=", id).executeTakeFirstOrThrow();
    expect(row.version).toBe("3000000000");
  });

  test("the lease columns hold a session id and an expiry, and clear again", async () => {
    const owner = await account("p-lease");
    const id = await project(owner, null);
    const expires = new Date("2030-01-01T00:00:00Z");
    await db.updateTable("projects").set({ editor_session_id: "tab-1", editor_expires_at: expires }).where("id", "=", id).execute();
    const held = await db.selectFrom("projects").select(["editor_session_id", "editor_expires_at"]).where("id", "=", id).executeTakeFirstOrThrow();
    expect(held.editor_session_id).toBe("tab-1");
    expect(held.editor_expires_at?.toISOString()).toBe(expires.toISOString());
    await db.updateTable("projects").set({ editor_session_id: null, editor_expires_at: null }).where("id", "=", id).execute();
    const freed = await db.selectFrom("projects").select(["editor_session_id", "editor_expires_at"]).where("id", "=", id).executeTakeFirstOrThrow();
    expect(freed).toEqual({ editor_session_id: null, editor_expires_at: null });
  });
});

describe("0003_projects: project_commands", () => {
  test("keeps a row with its command, origin, patch and inverse as jsonb", async () => {
    const id = await project(await account("c-row"), null);
    await db
      .insertInto("project_commands")
      .values(logRow(id, 1, { command: JSON.stringify({ type: "x", args: { n: 1 } }), patch: JSON.stringify([{ op: "add" }]) }))
      .execute();
    const row = await db.selectFrom("project_commands").selectAll().where("project_id", "=", id).executeTakeFirstOrThrow();
    expect(row.seq).toBe("1");
    expect(row.command).toEqual({ type: "x", args: { n: 1 } });
    expect(row.patch).toEqual([{ op: "add" }]);
    expect(row.inverse).toEqual([]);
    expect(row.origin).toBe("student");
    expect(row.created_at).toBeInstanceOf(Date);
  });

  test("is keyed by project and seq", async () => {
    const id = await project(await account("c-pk"), null);
    await db.insertInto("project_commands").values(logRow(id, 1)).execute();
    await expect(db.insertInto("project_commands").values(logRow(id, 1)).execute()).rejects.toMatchObject({
      constraint: "project_commands_pkey",
    });
    // The same seq in another project, and the next seq in this one, are fine.
    await db.insertInto("project_commands").values(logRow(await project(await account("c-pk-2"), null), 1)).execute();
    await db.insertInto("project_commands").values(logRow(id, 2)).execute();
  });

  test("refuses a seq below 1", async () => {
    const id = await project(await account("c-seq"), null);
    await expect(db.insertInto("project_commands").values(logRow(id, 0)).execute()).rejects.toMatchObject({
      code: "23514",
    });
    await expect(db.insertInto("project_commands").values(logRow(id, -1)).execute()).rejects.toMatchObject({
      code: "23514",
    });
    await db.insertInto("project_commands").values(logRow(id, 1)).execute();
  });

  test("takes only the origins student, starter and ai", async () => {
    const id = await project(await account("c-origin"), null);
    let seq = 1;
    for (const origin of ["student", "starter", "ai"] as const) {
      await db.insertInto("project_commands").values(logRow(id, seq++, { origin })).execute();
    }
    for (const origin of ["instructor", "", "STUDENT"]) {
      await expect(
        db.insertInto("project_commands").values(logRow(id, seq, { origin })).execute(),
      ).rejects.toMatchObject({ code: "23514" });
    }
  });

  test("needs every column", async () => {
    const id = await project(await account("c-notnull"), null);
    for (const column of ["edit_session_id", "command", "origin", "patch", "inverse"] as const) {
      const row = { ...logRow(id, 1), [column]: null };
      await expect(db.insertInto("project_commands").values(row as never).execute()).rejects.toMatchObject({
        code: "23502",
      });
    }
  });

  test("needs a project that exists", async () => {
    await expect(db.insertInto("project_commands").values(logRow(missing, 1)).execute()).rejects.toMatchObject({
      code: "23503",
    });
  });
});

describe("0003_projects: project_snapshots", () => {
  test("is keyed by project and seq, and takes seq 0", async () => {
    const id = await project(await account("s-pk"), null);
    await db.insertInto("project_snapshots").values({ project_id: id, seq: 0, document: emptyDoc }).execute();
    await expect(
      db.insertInto("project_snapshots").values({ project_id: id, seq: 0, document: emptyDoc }).execute(),
    ).rejects.toMatchObject({ constraint: "project_snapshots_pkey" });
    await db.insertInto("project_snapshots").values({ project_id: id, seq: 200, document: emptyDoc }).execute();
    const row = await db.selectFrom("project_snapshots").selectAll().where("seq", "=", "200").where("project_id", "=", id).executeTakeFirstOrThrow();
    expect(row.document).toEqual({ nodes: [] });
    expect(row.created_at).toBeInstanceOf(Date);
  });

  test("refuses a negative seq", async () => {
    const id = await project(await account("s-seq"), null);
    await expect(
      db.insertInto("project_snapshots").values({ project_id: id, seq: -1, document: emptyDoc }).execute(),
    ).rejects.toMatchObject({ code: "23514" });
  });

  test("needs a document and a project that exists", async () => {
    const id = await project(await account("s-notnull"), null);
    await expect(sql`insert into project_snapshots (project_id, seq) values (${id}, 0)`.execute(db)).rejects.toMatchObject({
      code: "23502",
    });
    await expect(
      db.insertInto("project_snapshots").values({ project_id: missing, seq: 0, document: emptyDoc }).execute(),
    ).rejects.toMatchObject({ code: "23503" });
  });
});
