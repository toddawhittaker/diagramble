import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  applyInSession,
  type Command,
  emptyDocument,
  type LogEntry,
  type ProjectDocument,
  startSession,
} from "@diagramble/model";
import type { Kysely } from "kysely";
import type { Database } from "../db/schema.ts";
import { claimIfFree, leaseExpiry, newEditSessionId, takeOver } from "./editing.ts";

/** A snapshot of the document is stored at `seq` 0 and after every this many commands (SPEC.md section 3.6). */
export const SNAPSHOT_EVERY = 200;

/** The largest stored document, serialized as JSON in UTF-8; a save that would pass it is refused. */
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

/**
 * An undo or redo rebuilds the session's stacks from at most this many of its latest
 * log rows, so the walk stays bounded; an edit older than that cannot be undone.
 */
export const UNDO_WINDOW = 1000;

/** A project as it is stored now. `version` is the `seq` of its last command, 0 when it has none. */
export interface StoredProject {
  projectId: string;
  version: number;
  savedAt: Date;
  document: ProjectDocument;
}

/** What opening a project tells the tab: the project, its editing-session id and whether it edits. */
export interface OpenedProject extends StoredProject {
  editSessionId: string;
  editing: boolean;
}

/** What a takeover hands the tab: the saved project and its new editing-session id. */
export interface TakenProject extends StoredProject {
  editSessionId: string;
}

/** The outcome of one save. The model's refusals keep their code, message and ids (SPEC.md section 4.1). */
export type SaveResult =
  | { ok: true; seq: number; savedAt: Date }
  | { ok: false; code: "notFound" }
  | { ok: false; code: "notEditing" }
  | { ok: false; code: "outOfOrder"; expected: number }
  | { ok: false; code: "tooLarge" }
  | { ok: false; code: "invalid" | "idInUse" | "refused"; message: string; ids?: string[] };

/** A malformed id would make PostgreSQL throw on the uuid cast; it names no project or course. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Every command from the browser is the student's, an instructor's own edits
 * included; the server sets it, never the request body (SPEC.md section 4.1).
 */
const ORIGIN = "student";

const UNSTORABLE = "That change holds a character that cannot be saved, so it was not saved.";

function json(value: unknown): string {
  return JSON.stringify(value);
}

/**
 * Whether a value holds text PostgreSQL's jsonb refuses: a NUL character, or half of
 * a surrogate pair. Such a command is refused before it reaches the database.
 */
function hasUnstorableText(value: unknown): boolean {
  if (typeof value === "string") return value.includes("\0") || !value.isWellFormed();
  if (Array.isArray(value)) return value.some(hasUnstorableText);
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).some(([key, item]) => hasUnstorableText(key) || hasUnstorableText(item));
  }
  return false;
}

/** The command as the model logs it: undo and redo keep no arguments. */
function asLogged(command: Command): Command {
  return command.type === "undo" || command.type === "redo" ? { type: command.type } : command;
}

/** The account's project row; the one ownership check every project route goes through. */
function ownedProject(db: Kysely<Database>, accountId: string, projectId: string) {
  return db.selectFrom("projects").where("id", "=", projectId).where("owner_account_id", "=", accountId);
}

/** Whether the project exists and is the account's. A malformed id names no project. */
export async function ownsProject(db: Kysely<Database>, accountId: string, projectId: string): Promise<boolean> {
  if (!UUID.test(projectId)) return false;
  return (await ownedProject(db, accountId, projectId).select("id").executeTakeFirst()) !== undefined;
}

/**
 * Open the account's project for the course, or its own project when `courseId` is
 * null, and claim editing when nobody holds it. The first open makes the project and
 * runs `createProject` as `seq` 1 with server-made ids and an empty name (SPEC.md
 * section 2 item 7). `undefined` when the course does not exist or the account is not
 * one of its members.
 */
export async function openProject(
  db: Kysely<Database>,
  accountId: string,
  courseId: string | null,
  now: Date,
): Promise<OpenedProject | undefined> {
  if (courseId !== null) {
    if (!UUID.test(courseId)) return undefined;
    const member = await db
      .selectFrom("course_members")
      .select("course_id")
      .where("course_id", "=", courseId)
      .where("account_id", "=", accountId)
      .executeTakeFirst();
    if (member === undefined) return undefined;
  }

  return db.transaction().execute(async (trx) => {
    const projectId = await findOrMake(trx, accountId, courseId, now);
    const editSessionId = newEditSessionId();
    const editing = await claimIfFree(trx, projectId, editSessionId, now);
    const project = await loadProject(trx, accountId, projectId);
    if (project === undefined) throw new Error("A project just found or made is missing.");
    return { ...project, editSessionId, editing };
  });
}

async function findOrMake(
  trx: Kysely<Database>,
  accountId: string,
  courseId: string | null,
  now: Date,
): Promise<string> {
  const created = await trx
    .insertInto("projects")
    .values({ owner_account_id: accountId, course_id: courseId, document: json(emptyDocument()), saved_at: now })
    .onConflict((oc) => oc.columns(["owner_account_id", "course_id"]).doNothing())
    .returning("id")
    .executeTakeFirst();
  if (created === undefined) {
    let query = trx.selectFrom("projects").select("id").where("owner_account_id", "=", accountId);
    query = courseId === null ? query.where("course_id", "is", null) : query.where("course_id", "=", courseId);
    return (await query.executeTakeFirstOrThrow()).id;
  }

  const result = applyInSession(
    startSession(emptyDocument()),
    {
      type: "createProject",
      args: { name: "", contextDiagramId: randomUUID(), processId: randomUUID(), occurrenceId: randomUUID() },
    },
    ORIGIN,
  );
  if (!result.ok) throw new Error(`createProject refused a new project: ${result.message}`);
  await trx
    .insertInto("project_snapshots")
    .values({ project_id: created.id, seq: 0, document: json(emptyDocument()), created_at: now })
    .execute();
  // An editing-session id nobody holds, so no tab can undo the project's creation.
  await insertLogRow(trx, created.id, 1, newEditSessionId(), result.entry, now);
  await trx
    .updateTable("projects")
    .set({ document: json(result.session.doc), version: 1, saved_at: now })
    .where("id", "=", created.id)
    .execute();
  return created.id;
}

/** The account's project as stored, or `undefined` when it is not the account's or does not exist. */
export async function loadProject(
  db: Kysely<Database>,
  accountId: string,
  projectId: string,
): Promise<StoredProject | undefined> {
  if (!UUID.test(projectId)) return undefined;
  const row = await ownedProject(db, accountId, projectId)
    .select(["id", "version", "saved_at", "document"])
    .executeTakeFirst();
  if (row === undefined) return undefined;
  return {
    projectId: row.id,
    version: Number(row.version),
    savedAt: row.saved_at,
    document: row.document as ProjectDocument,
  };
}

/**
 * Take over editing the account's project: a new editing-session id over any lease,
 * with the saved project read in the same transaction, so the tab loads exactly what
 * the lease now covers (SPEC.md section 3.9). `undefined` when it is not the
 * account's or does not exist.
 */
export async function takeOverProject(
  db: Kysely<Database>,
  accountId: string,
  projectId: string,
  now: Date,
): Promise<TakenProject | undefined> {
  return db.transaction().execute(async (trx) => {
    const project = await loadProject(trx, accountId, projectId);
    if (project === undefined) return undefined;
    const editSessionId = await takeOver(trx, projectId, now);
    return editSessionId === undefined ? undefined : { ...project, editSessionId };
  });
}

async function insertLogRow(
  trx: Kysely<Database>,
  projectId: string,
  seq: number,
  editSessionId: string,
  entry: LogEntry,
  now: Date,
): Promise<void> {
  await trx
    .insertInto("project_commands")
    .values({
      project_id: projectId,
      seq,
      edit_session_id: editSessionId,
      command: json(entry.command),
      origin: entry.origin,
      patch: json(entry.patch),
      inverse: json(entry.inverse),
      created_at: now,
    })
    .execute();
}

/**
 * Save one command as `seq` in one transaction (SPEC.md sections 3.6 and 3.9). The
 * project row is locked first, so a takeover and a save never interleave. A refused
 * command writes nothing. A resend of a stored `seq` from the same editing session
 * with an equal command is answered as saved and not applied again, even when the
 * lease has since moved on, since that command was saved. Otherwise only the session
 * named on the lease, live or lapsed, may save. A stored command renews the lease.
 */
export async function saveCommand(
  db: Kysely<Database>,
  save: { accountId: string; projectId: string; editSessionId: string; seq: number; command: Command },
  now: Date,
): Promise<SaveResult> {
  if (!UUID.test(save.projectId)) return { ok: false, code: "notFound" };
  if (hasUnstorableText(save.command)) return { ok: false, code: "invalid", message: UNSTORABLE };
  return db.transaction().execute(async (trx): Promise<SaveResult> => {
    const project = await ownedProject(trx, save.accountId, save.projectId)
      .select(["version", "document", "editor_session_id"])
      .forUpdate()
      .executeTakeFirst();
    if (project === undefined) return { ok: false, code: "notFound" };

    const version = Number(project.version);
    if (save.seq <= version) {
      const stored = await trx
        .selectFrom("project_commands")
        .select(["edit_session_id", "command", "created_at"])
        .where("project_id", "=", save.projectId)
        .where("seq", "=", String(save.seq))
        .executeTakeFirst();
      const resent =
        stored !== undefined &&
        stored.edit_session_id === save.editSessionId &&
        isDeepStrictEqual(stored.command, JSON.parse(json(asLogged(save.command))));
      if (resent) return { ok: true, seq: save.seq, savedAt: stored.created_at };
    }
    if (project.editor_session_id !== save.editSessionId) return { ok: false, code: "notEditing" };
    if (save.seq !== version + 1) return { ok: false, code: "outOfOrder", expected: version + 1 };

    const session = startSession(project.document as ProjectDocument);
    if (save.command.type === "undo" || save.command.type === "redo") {
      Object.assign(session, await undoStacks(trx, save.projectId, save.editSessionId));
    }
    const result = applyInSession(session, save.command, ORIGIN);
    if (!result.ok) {
      const { code, message, ids } = result;
      return ids === undefined ? { ok: false, code, message } : { ok: false, code, message, ids };
    }
    const document = json(result.session.doc);
    if (Buffer.byteLength(document, "utf8") > MAX_DOCUMENT_BYTES) return { ok: false, code: "tooLarge" };

    await insertLogRow(trx, save.projectId, save.seq, save.editSessionId, result.entry, now);
    if (save.seq % SNAPSHOT_EVERY === 0) {
      await trx
        .insertInto("project_snapshots")
        .values({ project_id: save.projectId, seq: save.seq, document, created_at: now })
        .execute();
    }
    await trx
      .updateTable("projects")
      .set({
        document,
        version: save.seq,
        saved_at: now,
        editor_session_id: save.editSessionId,
        editor_expires_at: leaseExpiry(now),
      })
      .where("id", "=", save.projectId)
      .execute();
    return { ok: true, seq: save.seq, savedAt: now };
  });
}

/**
 * Rebuild the editing session's undo and redo stacks from its log rows (SPEC.md
 * section 3.6), walking them as `applyInSession` does. Only the rows after the last
 * row of any other session count: once another session has changed the document,
 * an older patch no longer fits it, so earlier edits cannot be undone. At most the
 * last `UNDO_WINDOW` rows are read, so the walk is bounded.
 */
async function undoStacks(
  trx: Kysely<Database>,
  projectId: string,
  editSessionId: string,
): Promise<{ undo: LogEntry[]; redo: LogEntry[] }> {
  const other = await trx
    .selectFrom("project_commands")
    .select((eb) => eb.fn.max("seq").as("seq"))
    .where("project_id", "=", projectId)
    .where("edit_session_id", "!=", editSessionId)
    .executeTakeFirst();
  const rows = await trx
    .selectFrom("project_commands")
    .select(["command", "origin", "patch", "inverse"])
    .where("project_id", "=", projectId)
    .where("edit_session_id", "=", editSessionId)
    .where("seq", ">", other?.seq ?? "0")
    .orderBy("seq", "desc")
    .limit(UNDO_WINDOW)
    .execute();

  const undo: LogEntry[] = [];
  const redo: LogEntry[] = [];
  for (const row of rows.reverse()) {
    const entry = row as LogEntry;
    if (entry.command.type === "undo") {
      const last = undo.pop();
      if (last !== undefined) redo.push(last);
    } else if (entry.command.type === "redo") {
      const last = redo.pop();
      if (last !== undefined) undo.push(last);
    } else {
      undo.push(entry);
      redo.length = 0;
    }
  }
  return { undo, redo };
}
