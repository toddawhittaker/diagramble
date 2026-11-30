import { randomBytes } from "node:crypto";
import type { Kysely } from "kysely";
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
 * Claim the lease for a session opening the project, when nobody holds a live one.
 * True when the session now edits; false when another tab does, or the project is
 * unknown. Only an open, with a server-made id, and a takeover make a session the
 * editor; a save, heartbeat or release never claims a lease.
 */
export async function claimIfFree(
  db: Kysely<Database>,
  projectId: string,
  editSessionId: string,
  now: Date,
): Promise<boolean> {
  const row = await db
    .updateTable("projects")
    .set({ editor_session_id: editSessionId, editor_expires_at: leaseExpiry(now) })
    .where("id", "=", projectId)
    .where((eb) => eb.or([eb("editor_session_id", "is", null), eb("editor_expires_at", "<=", now)]))
    .returning("id")
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * A tab's heartbeat: renew the lease when this session holds it, live or lapsed, and
 * report whether it edits, with the project's version. Any other session is told it
 * does not edit, and nothing changes. `undefined` for an unknown project.
 */
export async function heartbeat(
  db: Kysely<Database>,
  projectId: string,
  editSessionId: string,
  now: Date,
): Promise<{ editing: boolean; version: number } | undefined> {
  const renewed = await db
    .updateTable("projects")
    .set({ editor_expires_at: leaseExpiry(now) })
    .where("id", "=", projectId)
    .where("editor_session_id", "=", editSessionId)
    .returning("version")
    .executeTakeFirst();
  if (renewed !== undefined) return { editing: true, version: Number(renewed.version) };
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
