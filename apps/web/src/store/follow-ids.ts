// After the server refuses a new id as already in use, the save queue gives the
// waiting commands a new id and reports `{ old: new }` (docs/SPEC.md sections 3.2 and
// 3.9). The browser's own copy follows at once, so later edits and undo carry the new
// ids: every document key and string value equal to an old id, and every segment of an
// undo or redo patch path, takes the new one. Ids are opaque, so nothing looks inside
// a longer string.
import {
  escapePointerToken,
  type JsonValue, type LogEntry, type Patch, type PatchOperation, type Session,
} from "@diagramble/model";

type IdMap = Readonly<Record<string, string>>;

function follow(map: IdMap, text: string): string {
  return Object.hasOwn(map, text) ? (map[text] as string) : text;
}

function walk<T>(map: IdMap, value: T): T {
  if (typeof value === "string") return follow(map, value) as T;
  if (Array.isArray(value)) return value.map((item: unknown) => walk(map, item)) as T;
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [follow(map, key), walk(map, item)]),
    ) as T;
  }
  return value;
}

function unescapePointerToken(token: string): string {
  return token.replaceAll("~1", "/").replaceAll("~0", "~");
}

function followPath(map: IdMap, path: string): string {
  return path
    .split("/")
    .map((token) => escapePointerToken(follow(map, unescapePointerToken(token))))
    .join("/");
}

function followOperation(map: IdMap, operation: PatchOperation): PatchOperation {
  const path = followPath(map, operation.path);
  if (operation.op === "remove") return { op: "remove", path };
  return { op: operation.op, path, value: walk<JsonValue>(map, operation.value) };
}

function followPatch(map: IdMap, patch: Patch): Patch {
  return patch.map((operation) => followOperation(map, operation));
}

function followEntry(map: IdMap, entry: LogEntry): LogEntry {
  return {
    command: walk(map, entry.command),
    origin: entry.origin,
    patch: followPatch(map, entry.patch),
    inverse: followPatch(map, entry.inverse),
  };
}

/** The session with every old id replaced by its new one, all at once. */
export function followIds(session: Session, map: IdMap): Session {
  return {
    doc: walk(map, session.doc),
    undo: session.undo.map((entry) => followEntry(map, entry)),
    redo: session.redo.map((entry) => followEntry(map, entry)),
  };
}
