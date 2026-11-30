// Only one tab edits a project at a time (docs/SPEC.md section 3.9). The editing
// tab holds a lease of a minute on the server and renews it with a heartbeat while
// it is visible, and at once when it becomes visible again. It gives the lease up as
// the page goes away. A read-only tab sends no heartbeat, so it never claims a free
// lease for a document it has not loaded; it edits only through a takeover.
import type { SaveApi, TakeOverResult } from "./api.ts";
import type { Clock, SaveQueue } from "./queue.ts";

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

  const isEditing = () => queue.status().state !== "readOnly";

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
    void api.heartbeat(projectId, sentFor).then((result) => {
      if (result.kind === "ok" && !result.editing && queue.editSessionId() === sentFor) {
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

  function onPageHide(): void {
    if (isEditing()) api.release(projectId, queue.editSessionId());
  }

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
      visibility.removeEventListener("visibilitychange", onVisibilityChange);
      page.removeEventListener("pagehide", onPageHide);
    },
  };
}
