import type { Kysely } from "kysely";
import { sql } from "kysely";

/**
 * Saved projects: a project's current document and editing lease, its command
 * log, and the snapshots that bound a replay (SPEC.md sections 3.6 and 3.9).
 * Deleting an account or a course deletes the projects under it, and a
 * project deletes its log and snapshots.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable("projects")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("owner_account_id", "uuid", (col) =>
      col.notNull().references("accounts.id").onDelete("cascade"),
    )
    // A password account's own project has no course. A course project is one per
    // account and course.
    .addColumn("course_id", "uuid", (col) => col.references("courses.id").onDelete("cascade"))
    .addColumn("document", "jsonb", (col) => col.notNull())
    // The seq of the last log row.
    .addColumn("version", "bigint", (col) => col.notNull().defaultTo(0))
    // The editing lease: the tab that holds it and when it lapses.
    .addColumn("editor_session_id", "text")
    .addColumn("editor_expires_at", "timestamptz")
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn("saved_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    // Nulls count as equal, so an account has one project with no course.
    .addUniqueConstraint("projects_owner_account_id_course_id_key", ["owner_account_id", "course_id"], (uc) =>
      uc.nullsNotDistinct(),
    )
    .execute();

  await db.schema
    .createTable("project_commands")
    .addColumn("project_id", "uuid", (col) =>
      col.notNull().references("projects.id").onDelete("cascade"),
    )
    .addColumn("seq", "bigint", (col) => col.notNull().check(sql`seq >= 1`))
    .addColumn("edit_session_id", "text", (col) => col.notNull())
    .addColumn("command", "jsonb", (col) => col.notNull())
    .addColumn("origin", "text", (col) =>
      col.notNull().check(sql`origin in ('student', 'starter', 'ai')`),
    )
    .addColumn("patch", "jsonb", (col) => col.notNull())
    .addColumn("inverse", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint("project_commands_pkey", ["project_id", "seq"])
    .execute();

  await db.schema
    .createTable("project_snapshots")
    .addColumn("project_id", "uuid", (col) =>
      col.notNull().references("projects.id").onDelete("cascade"),
    )
    .addColumn("seq", "bigint", (col) => col.notNull().check(sql`seq >= 0`))
    .addColumn("document", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint("project_snapshots_pkey", ["project_id", "seq"])
    .execute();
}
