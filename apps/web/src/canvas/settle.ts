// Keyboard moves on the canvas commit once (docs/SPEC.md section 4.1, moveOccurrence):
// each arrow press moves the symbol on screen, and the move is sent when the keys have
// been quiet for a while or the symbol loses focus, so one move is one undo step and
// one saved change, not one per key press.

/** How long the keys must be quiet before a keyboard move is committed. */
export const SETTLE_MS = 500;

export type Settler = {
  /** Notes that this symbol moved; the commit waits until the keys are quiet. */
  touch: (id: string) => void;
  /** Commits every move noted so far, at once. */
  flush: () => void;
};

export function createSettler(commit: (ids: string[]) => void, delayMs: number = SETTLE_MS): Settler {
  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const flush = () => {
    stop();
    if (pending.size === 0) return;
    const ids = [...pending];
    pending.clear();
    commit(ids);
  };
  return {
    touch(id) {
      pending.add(id);
      stop();
      timer = setTimeout(flush, delayMs);
    },
    flush,
  };
}
