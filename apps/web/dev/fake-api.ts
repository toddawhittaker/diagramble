// An in-memory stand-in for the save routes of SPEC.md sections 3.6 and 3.9, so
// `vite dev` and `vite preview` run the app with no server and no database. It answers
// the five requests of apps/server/src/projects/routes.ts (open, save one command,
// heartbeat, release, take over) with the same status codes, error codes and bodies,
// and keeps one project for each course, or for the signed-in account's own project
// when the course is null. Nothing is kept past the process: a restart empties it. It
// also answers `GET /api/me` with one invented person, for the account button.
//
// It does no sign-in, Origin or rate checks, and it keeps no snapshots; each project
// keeps its whole command log in memory, which a trial never outgrows. It is a Vite
// plugin only, never part of the production build: Vite calls the two server hooks for
// `dev` and `preview` and for nothing else.
//
// The handler uses only the Web platform's globals, so the browser test project runs it.

import { applyInSession, type Command, emptyDocument, type LogEntry, type ProjectDocument, startSession } from "@diagramble/model";
import type { Connect, Plugin } from "vite";
import { z } from "zod";

/** The editing lease runs this long from its last renewal (SPEC.md section 3.9). */
export const LEASE_SECONDS = 60;

/** A command body is at most this large; a larger one is refused with 413 (SPEC.md section 3.6). */
export const MAX_COMMAND_BODY_BYTES = 256 * 1024;

/** A stored document is at most this large; a save that would pass it is refused (SPEC.md section 3.6). */
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

/** An undo or redo rebuilds its stacks from at most this many of the session's latest log rows. */
const UNDO_WINDOW = 1000;

/** Open and editing bodies hold a few ids; anything near this is not one. */
const SMALL_BODY_BYTES = 4 * 1024;

const PREFIX = "/api/projects/";
const ME = "/api/me";

/** The person every session of the fake belongs to. */
export const FAKE_PERSON = { name: "Sam Student", login: "sam.student" } as const;

// The server makes these ids in base64url; nothing else names a session.
const editSessionId = z.string().regex(/^[A-Za-z0-9_-]{1,200}$/);
const openBody = z.object({ courseId: z.string().max(64).nullable() });
const commandBody = z.object({
  editSessionId,
  seq: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  command: z.object({ type: z.string().min(1).max(100), args: z.unknown().optional() }),
});
const editingBody = z.object({ editSessionId, action: z.enum(["heartbeat", "takeOver", "release"]) });

const NO_PROJECT = "That project was not found.";
const NO_COURSE_PROJECT = "This course has no project for you.";
const TAKEN_OVER = "Another tab took over editing this project.";
const BAD_REQUEST = "That request was not in the form the server expects.";
const BODY_TOO_LARGE = `That change is larger than ${MAX_COMMAND_BODY_BYTES / 1024} KB, so it was not saved.`;
const SMALL_BODY_TOO_LARGE = `That request is larger than ${SMALL_BODY_BYTES / 1024} KB, so the server did not read it.`;
const DOCUMENT_TOO_LARGE = `That change would make the project larger than ${MAX_DOCUMENT_BYTES / (1024 * 1024)} MB, so it was not saved.`;
const UNSTORABLE = "That change holds a character that cannot be saved, so it was not saved.";

/** A malformed id names no project. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One request to a route under /api/projects/, with its body as the text the browser
 * sent, or `null` when the body passed the largest size any route reads and was not kept.
 */
export type FakeRequest = { method: string; path: string; body: string | null };

/** One reply: a status and, except for 204, the JSON body. */
export type FakeReply = { status: number; body?: unknown };

/** Answers a request, or `undefined` when the path is neither /api/me nor under /api/projects/. */
export type FakeHandler = (request: FakeRequest) => FakeReply | undefined;

type LogRow = { seq: number; editSessionId: string; command: Command; entry: LogEntry; createdAt: number };

type Project = {
  id: string;
  document: ProjectDocument;
  version: number;
  savedAt: number;
  log: LogRow[];
  editor: { sessionId: string; expiresAt: number } | null;
};

export type FakeApiOptions = {
  /** The clock, in milliseconds; tests move it to lapse a lease. */
  now?: () => number;
};

function newEditSessionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function reply(status: number, body?: unknown): FakeReply {
  return body === undefined ? { status } : { status, body };
}

const notFound = (message = NO_PROJECT): FakeReply => reply(404, { code: "notFound", message });
const badRequest = (): FakeReply => reply(400, { code: "invalid", message: BAD_REQUEST });

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Whether a value holds text the real database refuses: a NUL character, or half of a surrogate pair. */
function hasUnstorableText(value: unknown): boolean {
  if (typeof value === "string") return value.includes("\0") || !value.isWellFormed();
  if (Array.isArray(value)) return value.some(hasUnstorableText);
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).some(([key, item]) => hasUnstorableText(key) || hasUnstorableText(item));
  }
  return false;
}

/** The text of a value with its keys in order, so two equal commands compare equal whatever their key order. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** The command as the model logs it: undo and redo keep no arguments. */
function asLogged(command: Command): Command {
  return command.type === "undo" || command.type === "redo" ? { type: command.type } : command;
}

/** A copy that shares nothing with the stored document, as a database read would give. */
function copyOf<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Rebuild the editing session's undo and redo stacks from its log rows, as the real
 * server does (SPEC.md section 3.6): only the rows after the last row of any other
 * session count, and at most the last UNDO_WINDOW are read.
 */
function undoStacks(project: Project, session: string): { undo: LogEntry[]; redo: LogEntry[] } {
  const lastOther = project.log.findLast((row) => row.editSessionId !== session)?.seq ?? 0;
  const rows = project.log.filter((row) => row.editSessionId === session && row.seq > lastOther).slice(-UNDO_WINDOW);
  const undo: LogEntry[] = [];
  const redo: LogEntry[] = [];
  for (const { entry } of rows) {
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

/** The request handler over a fresh, empty set of projects. */
export function createFakeApi(options: FakeApiOptions = {}): FakeHandler {
  const now = options.now ?? Date.now;
  const byId = new Map<string, Project>();
  // Keyed by course id, with "" for the account's own project, which a real course id never is.
  const byCourse = new Map<string, Project>();

  function leaseExpiry(): number {
    return now() + LEASE_SECONDS * 1000;
  }

  function isFree(project: Project): boolean {
    return project.editor === null || project.editor.expiresAt <= now();
  }

  function makeProject(): Project {
    const created = applyInSession(
      startSession(emptyDocument()),
      {
        type: "createProject",
        args: { name: "", contextDiagramId: crypto.randomUUID(), processId: crypto.randomUUID(), occurrenceId: crypto.randomUUID() },
      },
      "student",
    );
    if (!created.ok) throw new Error(`createProject refused a new project: ${created.message}`);
    const at = now();
    const project: Project = {
      id: crypto.randomUUID(),
      document: copyOf(created.session.doc),
      version: 1,
      savedAt: at,
      // An editing-session id nobody holds, so no tab can undo the project's creation.
      log: [{ seq: 1, editSessionId: newEditSessionId(), command: created.entry.command, entry: copyOf(created.entry), createdAt: at }],
      editor: null,
    };
    byId.set(project.id, project);
    return project;
  }

  function open(body: unknown): FakeReply {
    const parsed = openBody.safeParse(body);
    if (!parsed.success) return badRequest();
    // A course id that is not a UUID names no course, as on the server.
    if (parsed.data.courseId !== null && !UUID.test(parsed.data.courseId)) return notFound(NO_COURSE_PROJECT);
    const key = parsed.data.courseId ?? "";
    let project = byCourse.get(key);
    if (project === undefined) {
      project = makeProject();
      byCourse.set(key, project);
    }
    const session = newEditSessionId();
    const editing = isFree(project);
    if (editing) project.editor = { sessionId: session, expiresAt: leaseExpiry() };
    return reply(200, {
      projectId: project.id,
      editSessionId: session,
      editing,
      version: project.version,
      savedAt: new Date(project.savedAt).toISOString(),
      document: copyOf(project.document),
    });
  }

  function save(projectId: string, body: unknown): FakeReply {
    const parsed = commandBody.safeParse(body);
    if (!parsed.success) return badRequest();
    const { editSessionId: session, seq, command } = parsed.data;
    if (!UUID.test(projectId)) return notFound();
    if (hasUnstorableText(command)) return reply(422, { code: "invalid", message: UNSTORABLE });
    const project = byId.get(projectId);
    if (project === undefined) return notFound();

    if (seq <= project.version) {
      const stored = project.log.find((row) => row.seq === seq);
      // A resend of a stored command is answered as saved even after the lease moved on.
      if (stored !== undefined && stored.editSessionId === session && canonical(stored.command) === canonical(asLogged(command as Command))) {
        return reply(200, { seq, savedAt: new Date(stored.createdAt).toISOString() });
      }
    }
    if (project.editor?.sessionId !== session) return reply(409, { code: "notEditing", message: TAKEN_OVER });
    if (seq !== project.version + 1) {
      const expected = project.version + 1;
      return reply(409, {
        code: "outOfOrder",
        expected,
        message: `That change is numbered ${seq}, but the project is waiting for number ${expected}.`,
      });
    }

    const stacks = command.type === "undo" || command.type === "redo" ? undoStacks(project, session) : { undo: [], redo: [] };
    const result = applyInSession({ doc: copyOf(project.document), ...stacks }, command as Command, "student");
    if (!result.ok) {
      const { code, message, ids } = result;
      return reply(422, code === "idInUse" ? { code, ids: ids ?? [], message } : { code, message });
    }
    if (byteLength(JSON.stringify(result.session.doc)) > MAX_DOCUMENT_BYTES) {
      return reply(413, { code: "tooLarge", message: DOCUMENT_TOO_LARGE });
    }

    const at = now();
    project.log.push({ seq, editSessionId: session, command: copyOf(result.entry.command), entry: copyOf(result.entry), createdAt: at });
    project.document = copyOf(result.session.doc);
    project.version = seq;
    project.savedAt = at;
    project.editor = { sessionId: session, expiresAt: leaseExpiry() };
    return reply(200, { seq, savedAt: new Date(at).toISOString() });
  }

  function editing(projectId: string, body: unknown): FakeReply {
    const parsed = editingBody.safeParse(body);
    if (!parsed.success) return badRequest();
    const project = UUID.test(projectId) ? byId.get(projectId) : undefined;
    if (project === undefined) return notFound();
    const { editSessionId: session, action } = parsed.data;

    if (action === "takeOver") {
      const taken = newEditSessionId();
      project.editor = { sessionId: taken, expiresAt: leaseExpiry() };
      return reply(200, {
        editing: true,
        editSessionId: taken,
        version: project.version,
        savedAt: new Date(project.savedAt).toISOString(),
        document: copyOf(project.document),
      });
    }
    if (action === "release") {
      if (project.editor?.sessionId === session) project.editor = null;
      return reply(204);
    }
    // A heartbeat renews the lease when this session holds it, live or lapsed; any other session is told it does not edit.
    const holds = project.editor?.sessionId === session;
    if (holds) project.editor = { sessionId: session, expiresAt: leaseExpiry() };
    return reply(200, { editing: holds, version: project.version });
  }

  return ({ method, path, body }) => {
    if (path === ME) return method === "GET" ? reply(200, { ...FAKE_PERSON }) : notFound();
    if (!path.startsWith(PREFIX)) return undefined;
    const rest = path.slice(PREFIX.length).split("/");
    const [first, second, extra] = rest;
    const isOpen = first === "open" && second === undefined;
    const isCommands = first !== undefined && first !== "" && second === "commands" && extra === undefined;
    const isEditing = first !== undefined && first !== "" && second === "editing" && extra === undefined;
    if (method !== "POST" || !(isOpen || isCommands || isEditing)) return notFound();

    // The server refuses a body past its route's limit before reading it.
    const limit = isCommands ? MAX_COMMAND_BODY_BYTES : SMALL_BODY_BYTES;
    if (body === null || byteLength(body) > limit) {
      return reply(413, { code: "tooLarge", message: isCommands ? BODY_TOO_LARGE : SMALL_BODY_TOO_LARGE });
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return badRequest();
    }
    if (isOpen) return open(parsed);
    const projectId = decodeURIComponent(first ?? "");
    return isCommands ? save(projectId, parsed) : editing(projectId, parsed);
  };
}

/** Read a request's body as text, or `null` once it passes `limit` bytes, which no route reads. */
async function readBody(request: Connect.IncomingMessage, limit: number): Promise<string | null> {
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for await (const chunk of request as AsyncIterable<Uint8Array | string>) {
    bytes += typeof chunk === "string" ? chunk.length : chunk.byteLength;
    if (bytes > limit) return null;
    text += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/** The handler as Connect middleware: it answers /api/me and /api/projects/ and passes every other request on. */
export function fakeApiMiddleware(handler: FakeHandler = createFakeApi()): Connect.NextHandleFunction {
  return (request, response, next) => {
    const path = (request.url ?? "").split("?")[0] ?? "";
    if (path !== ME && !path.startsWith(PREFIX)) {
      next();
      return;
    }
    void readBody(request, MAX_COMMAND_BODY_BYTES)
      .then((body) => handler({ method: request.method ?? "GET", path, body }) ?? { status: 404 })
      // A request the handler cannot read, such as an escape that does not decode, is a
      // 400 as on the server, never a hung request.
      .catch(badRequest)
      .then((answer) => {
        response.statusCode = answer.status;
        if (answer.body === undefined) {
          response.end();
          return;
        }
        response.setHeader("Content-Type", "application/json; charset=utf-8");
        response.end(JSON.stringify(answer.body));
      });
  };
}

/** The Vite plugin: the fake answers /api/me and /api/projects/ under `vite dev` and `vite preview`, and in no build. */
export function fakeApi(): Plugin {
  const middleware = fakeApiMiddleware();
  return {
    name: "diagramble-fake-api",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
