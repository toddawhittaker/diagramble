// Only one tab edits a project at a time (docs/SPEC.md section 3.9). The editing
// tab holds a lease of a minute on the server and renews it with a heartbeat while
// it is visible, and at once when it becomes visible again. It gives the lease up as
// the page goes away, and a page going into the back and forward cache turns read-only
// then, so a tab restored from the cache comes back read-only until it takes over. A read-only tab sends no heartbeat, so it never claims a free
// lease for a document it has not loaded; it edits only through a takeover.
import type { SaveApi, TakeOverResult } from "./api.ts";
import { type Clock, type SaveQueue, sends } from "./queue.ts";

export const HEARTBEAT_MS = 20_000;

export type EditingOptions = {
  api: SaveApi;
  projectId: string;
  queue: SaveQueue;
  clock: Clock;
  /** The window: `pagehide` is heard here. */
  page: EventTarget;
  /** The document: `visibilitychange` is heard here and `visibilityState` read. */
  visibility: EventTarget & { readonly visibilityState: string };
};

export type Editing = {
  /** Takes editing from another tab. On success the owner loads `reply.document`. */
  takeOver(): Promise<TakeOverResult>;
  dispose(): void;
};

export function createEditing(options: EditingOptions): Editing {
  const { api, projectId, queue, clock, page, visibility } = options;
  let timer: unknown = null;

  // A queue that cannot send (out of sync, signed out, read-only and the rest) keeps
  // no lease alive: its tab is not editing until the queue sends again.
  const isEditing = () => sends(queue.status().state);

  function stop(): void {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
  }

  function schedule(): void {
    stop();
    if (isEditing() && visibility.visibilityState === "visible") {
      timer = clock.setTimeout(beat, HEARTBEAT_MS);
    }
  }

  function beat(): void {
    timer = null;
    if (!isEditing()) return;
    const sentFor = queue.editSessionId();
    const checkVersion = queue.watchVersion();
    void api.heartbeat(projectId, sentFor).then((result) => {
      if (result.kind !== "ok" || queue.editSessionId() !== sentFor) return;
      if (result.editing) {
        checkVersion(result.version);
      } else {
        queue.loseEditing();
        stop();
      }
    });
    schedule();
  }

  function onVisibilityChange(): void {
    if (visibility.visibilityState === "visible") beat();
    else stop();
  }

  // The lease is given up as the page goes. A page going into the back and forward cache
  // may come back, so it turns read-only now, before it can be shown again: a restored
  // tab then sends no heartbeat and edits only through a takeover.
  function onPageHide(event: Event): void {
    if (queue.status().state === "readOnly") return;
    api.release(projectId, queue.editSessionId());
    if ((event as PageTransitionEvent).persisted) {
      stop();
      queue.loseEditing();
    }
  }

  // Stop when the queue stops sending, and start again when it sends once more.
  const unsubscribe = queue.subscribe(({ state }) => {
    if (!sends(state)) stop();
    else if (timer === null) schedule();
  });

  visibility.addEventListener("visibilitychange", onVisibilityChange);
  page.addEventListener("pagehide", onPageHide);
  schedule();

  return {
    async takeOver() {
      const result = await api.takeOver(projectId, queue.editSessionId());
      if (result.kind === "ok") {
        const { editSessionId, version, savedAt } = result.reply;
        queue.startEditing({ editSessionId, version, savedAt });
        schedule();
      }
      return result;
    },
    dispose() {
      stop();
      unsubscribe();
      visibility.removeEventListener("visibilitychange", onVisibilityChange);
      page.removeEventListener("pagehide", onPageHide);
    },
  };
}
