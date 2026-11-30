import { randomBytes } from "node:crypto";
import type { ExpressionBuilder, Kysely } from "kysely";
import type { Database } from "../db/schema.ts";

/**
 * The editing lease of SPEC.md section 3.9: one tab edits a project at a time. The
 * lease is the project row's `editor_session_id` and `editor_expires_at`. The
 * editing tab renews it with a heartbeat well inside this time, so a tab that
 * closes without a release frees the project within a minute.
 */
export const LEASE_SECONDS = 60;

/** A new, unguessable editing-session id: 16 random bytes in base64url. */
export function newEditSessionId(): string {
  return randomBytes(16).toString("base64url");
}

/** When a lease taken or renewed at `now` ends. */
export function leaseExpiry(now: Date): Date {
  return new Date(now.getTime() + LEASE_SECONDS * 1000);
}

/**
 * A session may edit when the lease is its own, live or lapsed, or when nobody holds
 * a live one. A lapse costs the holder nothing until another session claims the
 * project; only then is it read-only.
 */
function mayEdit(editSessionId: string, now: Date) {
  return (eb: ExpressionBuilder<Database, "projects">) =>
    eb.or([
      eb("editor_session_id", "=", editSessionId),
      eb("editor_session_id", "is", null),
      eb("editor_expires_at", "<=", now),
    ]);
}

/**
 * Whether `editSessionId` may save to the project at `now`. It changes nothing: a
 * save calls it inside its transaction after locking the project row, and renews the
 * lease with `leaseExpiry` when it writes. False for an unknown project.
 */
export async function holdsLease(
  db: Kysely<Database>,
  projectId: string,
  editSessionId: string,
  now: Date,
): Promise<boolean> {
  const row = await db
    .selectFrom("projects")
    .select("id")
    .where("id", "=", projectId)
    .where(mayEdit(editSessionId, now))
    .executeTakeFirst();
  return row !== undefined;
}

/** Take or renew the lease for `editSessionId` when it may edit; the project's version, or `undefined` when it may not. */
async function renew(
  db: Kysely<Database>,
  projectId: string,
  editSessionId: string,
  now: Date,
): Promise<number | undefined> {
  const row = await db
    .updateTable("projects")
    .set({ editor_session_id: editSessionId, editor_expires_at: leaseExpiry(now) })
    .where("id", "=", projectId)
    .where(mayEdit(editSessionId, now))
    .returning("version")
    .executeTakeFirst();
  return row === undefined ? undefined : Number(row.version);
}

/**
 * Claim the lease for a session opening the project, when nobody holds a live one.
 * True when the session now edits; false when another tab does, or the project is
 * unknown.
 */
export async function claimIfFree(
  db: Kysely<Database>,
  projectId: string,
  editSessionId: string,
  now: Date,
): Promise<boolean> {
  return (await renew(db, projectId, editSessionId, now)) !== undefined;
}

/**
 * A tab's heartbeat: renew the lease when this session holds it or nobody does, and
 * report whether it edits, with the project's version. `undefined` for an unknown
 * project.
 */
export async function heartbeat(
  db: Kysely<Database>,
  projectId: string,
  editSessionId: string,
  now: Date,
): Promise<{ editing: boolean; version: number } | undefined> {
  const renewed = await renew(db, projectId, editSessionId, now);
  if (renewed !== undefined) return { editing: true, version: renewed };
  const row = await db
    .selectFrom("projects")
    .select("version")
    .where("id", "=", projectId)
    .executeTakeFirst();
  return row === undefined ? undefined : { editing: false, version: Number(row.version) };
}

/**
 * Move the lease to a new editing-session id, over any live lease. The id is always
 * new, so undo and redo never reach an edit made before the takeover (SPEC.md section
 * 3.9). The new id, or `undefined` for an unknown project.
 */
export async function takeOver(
  db: Kysely<Database>,
  projectId: string,
  now: Date,
): Promise<string | undefined> {
  const editSessionId = newEditSessionId();
  const row = await db
    .updateTable("projects")
    .set({ editor_session_id: editSessionId, editor_expires_at: leaseExpiry(now) })
    .where("id", "=", projectId)
    .returning("id")
    .executeTakeFirst();
  return row === undefined ? undefined : editSessionId;
}

/** Free the lease when `editSessionId` holds it; anything else changes nothing. */
export async function release(
  db: Kysely<Database>,
  projectId: string,
  editSessionId: string,
): Promise<void> {
  await db
    .updateTable("projects")
    .set({ editor_session_id: null, editor_expires_at: null })
    .where("id", "=", projectId)
    .where("editor_session_id", "=", editSessionId)
    .execute();
}
