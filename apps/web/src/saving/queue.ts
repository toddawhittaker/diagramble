// The browser's save queue (docs/SPEC.md section 3.9). The browser applies each
// command at once and queues it here; the queue sends one command at a time, in
// order, each numbered `version + 1` onwards, and sends the next only once the server
// has answered the one before. It lives in memory only: closing the page while
// commands wait asks the student first, and nothing goes to browser storage.
import type { Command } from "@diagramble/model";
import type { SaveApi, SaveResult } from "./api.ts";
import { rewriteIds } from "./rewrite-ids.ts";

export const FIRST_RETRY_MS = 1_000;
export const LONGEST_RETRY_MS = 30_000;

/**
 * - `saved`: nothing waits.
 * - `saving`: commands wait and are being sent.
 * - `offline`: the network or the server failed; the queue sends again later.
 * - `signedOut`: the session ended; the queue holds until `retry`.
 * - `readOnly`: another tab edits the project; `dropped` says how many commands
 *   made in this tab were not saved.
 * - `outOfSync`: the browser and the server disagree; the app reloads the project.
 * - `notFound`: the project is gone or not this account's.
 * - `tooLarge`: the command or the document is over the server's size limit.
 */
export type SaveState =
  | "saved"
  | "saving"
  | "offline"
  | "signedOut"
  | "readOnly"
  | "outOfSync"
  | "notFound"
  | "tooLarge";

export type SaveStatus = {
  state: SaveState;
  pending: number;
  savedAt: string;
  dropped: number;
};

export type Clock = {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

export type EditingSession = { editSessionId: string; version: number; savedAt: string };

export type SaveQueueOptions = {
  api: SaveApi;
  projectId: string;
  /** From the open reply: `editing: false` starts the queue read-only. */
  session: EditingSession & { editing: boolean };
  clock: Clock;
  makeId: () => string;
  /** The window: `online`, `offline` and `beforeunload` are heard here. */
  page: EventTarget;
  /** Told `{ old: new }` each time ids are rewritten, so the owner's copy follows. */
  onIdsRewritten: (map: Record<string, string>) => void;
};

export type SaveQueue = {
  enqueue(command: Command): void;
  status(): SaveStatus;
  subscribe(listener: (status: SaveStatus) => void): () => void;
  editSessionId(): string;
  /** Drops every waiting command and turns read-only (another tab took over). */
  loseEditing(): void;
  /** Starts a new editing session after a takeover, with nothing waiting. */
  startEditing(session: EditingSession): void;
  /**
   * Call as a heartbeat is sent, and call what it returns with the reply's version.
   * When no save was in flight or waiting to be sent again across the heartbeat, the
   * server's version must be the one this tab last saved; any other means the project
   * changed elsewhere, and the queue turns `outOfSync` (SPEC.md section 3.9).
   */
  watchVersion(): (serverVersion: number) => void;
  /** Sends again after the student signed in again. */
  retry(): void;
  dispose(): void;
};

type Queued = { seq: number; command: Command };

const SENDING: ReadonlySet<SaveState> = new Set(["saved", "saving", "offline"]);

/** Whether a queue in this state sends commands, and so whether its tab edits. */
export function sends(state: SaveState): boolean {
  return SENDING.has(state);
}

export function createSaveQueue(options: SaveQueueOptions): SaveQueue {
  const { api, projectId, clock, makeId, page, onIdsRewritten } = options;
  let editSessionId = options.session.editSessionId;
  let version = options.session.version;
  let savedAt = options.session.savedAt;
  let state: SaveState = options.session.editing ? "saved" : "readOnly";
  let dropped = 0;
  let items: Queued[] = [];
  let inFlight = false;
  let retryTimer: unknown = null;
  let delay = FIRST_RETRY_MS;
  // A reply to a request sent before the queue was emptied or restarted is stale.
  let generation = 0;
  // How many requests have been sent, so a heartbeat can tell whether a save crossed it.
  let sendCount = 0;
  const listeners = new Set<(status: SaveStatus) => void>();

  function status(): SaveStatus {
    return { state, pending: items.length, savedAt, dropped };
  }

  function notify(): void {
    const current = status();
    for (const listener of listeners) listener(current);
  }

  function setState(next: SaveState): void {
    state = next;
    notify();
  }

  function cancelRetry(): void {
    if (retryTimer !== null) clock.clearTimeout(retryTimer);
    retryTimer = null;
  }

  function pump(): void {
    if (inFlight || retryTimer !== null || !SENDING.has(state)) return;
    const head = items[0];
    if (head === undefined) return;
    inFlight = true;
    sendCount += 1;
    const sentIn = generation;
    void api
      .save(projectId, { editSessionId, seq: head.seq, command: head.command })
      .then((result) => {
        if (sentIn !== generation) return;
        inFlight = false;
        handle(result);
      });
  }

  function handle(result: SaveResult): void {
    switch (result.kind) {
      case "saved":
        items.shift();
        version = result.seq;
        savedAt = result.savedAt;
        delay = FIRST_RETRY_MS;
        setState(items.length > 0 ? "saving" : "saved");
        pump();
        return;
      case "notEditing":
        loseEditing();
        return;
      case "idInUse":
        if (rewrite(result.ids)) pump();
        else setState("outOfSync");
        return;
      case "retry":
        retryTimer = clock.setTimeout(() => {
          retryTimer = null;
          pump();
        }, delay);
        delay = Math.min(delay * 2, LONGEST_RETRY_MS);
        setState("offline");
        return;
      case "signedOut":
        setState("signedOut");
        return;
      case "notFound":
        setState("notFound");
        return;
      case "tooLarge":
        setState("tooLarge");
        return;
      case "outOfOrder":
      case "mismatch":
      case "unexpected":
        setState("outOfSync");
        return;
    }
  }

  // Returns false when the refused command holds none of the ids, since sending it
  // again unchanged would only be refused again.
  function rewrite(ids: string[]): boolean {
    const map = new Map(ids.map((id) => [id, makeId()]));
    let headReplaced = 0;
    const used = new Set<string>();
    items = items.map((item, index) => {
      const { value, replaced } = rewriteIds(item.command.args, map);
      if (index === 0) headReplaced = replaced.size;
      for (const id of replaced) used.add(id);
      return { seq: item.seq, command: { ...item.command, args: value } };
    });
    if (headReplaced === 0) return false;
    onIdsRewritten(Object.fromEntries([...map].filter(([id]) => used.has(id))));
    return true;
  }

  function loseEditing(): void {
    generation += 1;
    inFlight = false;
    cancelRetry();
    dropped += items.length;
    items = [];
    setState("readOnly");
  }

  function onOnline(): void {
    if (retryTimer === null) return;
    cancelRetry();
    pump();
  }

  function onOffline(): void {
    if (items.length > 0 && SENDING.has(state)) setState("offline");
  }

  function onBeforeUnload(event: Event): void {
    if (items.length === 0) return;
    event.preventDefault();
    // Older browsers show the prompt only when returnValue is set.
    (event as BeforeUnloadEvent).returnValue = "";
  }

  page.addEventListener("online", onOnline);
  page.addEventListener("offline", onOffline);
  page.addEventListener("beforeunload", onBeforeUnload);

  return {
    enqueue(command) {
      if (state === "readOnly") throw new Error("A read-only tab cannot save a command.");
      const last = items.at(-1);
      items.push({ seq: (last === undefined ? version : last.seq) + 1, command });
      if (state === "saved") setState("saving");
      else notify();
      pump();
    },
    status,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    editSessionId: () => editSessionId,
    loseEditing,
    startEditing(session) {
      generation += 1;
      inFlight = false;
      cancelRetry();
      items = [];
      editSessionId = session.editSessionId;
      version = session.version;
      savedAt = session.savedAt;
      dropped = 0;
      delay = FIRST_RETRY_MS;
      setState("saved");
    },
    watchVersion() {
      const settled = () => !inFlight && retryTimer === null;
      const before = { settled: settled(), sendCount, generation };
      return (serverVersion) => {
        const quiet =
          before.settled && settled() && sendCount === before.sendCount && generation === before.generation;
        if (quiet && SENDING.has(state) && serverVersion !== version) setState("outOfSync");
      };
    },
    retry() {
      if (state !== "signedOut") return;
      setState("saving");
      pump();
    },
    dispose() {
      generation += 1;
      cancelRetry();
      listeners.clear();
      page.removeEventListener("online", onOnline);
      page.removeEventListener("offline", onOffline);
      page.removeEventListener("beforeunload", onBeforeUnload);
    },
  };
}
