// The app's start (docs/SPEC.md sections 1 "Canvas launch" and 3.9): read the course
// from the address, open the student's project on the server, show it, and connect the
// store to the save queue and the editing lease, so every accepted command is saved.
//
// The course lives in the path. A Canvas launch arrives at `/?course=<id>`, which is
// rewritten at once to `/courses/<id>/`, and the router takes `/courses/<id>` as its
// basename, so every link and reload keeps the course. A password account's own
// project has no course and stays at `/`.
import { createSaveApi, type OpenResult, type TakeOverResult } from "../saving/api.ts";
import { createEditing, type Editing } from "../saving/editing.ts";
import { type Clock, createSaveQueue, type SaveQueue, type SaveState, type SaveStatus } from "../saving/queue.ts";
import { newId } from "../store/ids.ts";
import { store as appStore, type Store } from "../store/store.ts";

export type Course = { courseId: string | null; basename: string };

export type LaunchEnv = {
  fetch: typeof fetch;
  location: { readonly pathname: string; readonly search: string; readonly hash: string; reload(): void };
  history: { replaceState(data: unknown, unused: string, url: string): void };
  /** The window: `online`, `offline`, `beforeunload` and `pagehide` are heard here. */
  page: EventTarget;
  /** The document: `visibilitychange` is heard here. */
  visibility: EventTarget & { readonly visibilityState: string };
  clock: Clock;
  store: Store;
};

export type Launch = Course & {
  /** The same object until the status changes, as React's `useSyncExternalStore` needs. */
  status(): SaveStatus;
  subscribe(listener: () => void): () => void;
  /** Takes editing from another tab and shows the saved project; resolves to how it went. */
  takeOver(): Promise<TakeOverResult["kind"]>;
  /** Sends the waiting changes again after signing in, or opens the project again if it never opened. */
  retry(): Promise<void>;
  /** Gives up the lease and reloads the page, which opens the saved project. */
  reloadProject(): void;
  /** Stops the heartbeat and gives up the lease if this tab holds it; resolves once the server has answered. */
  releaseEditing(): Promise<void>;
};

const COURSE_PATH = /^\/courses\/([^/]+)(?:\/|$)/;

/** Reads the course from the address, rewriting a launch's `/?course=<id>` into the path. */
export function readCourse(location: LaunchEnv["location"], history: LaunchEnv["history"]): Course {
  if (location.pathname === "/") {
    const params = new URLSearchParams(location.search);
    const course = params.get("course");
    if (course !== null && course !== "") {
      params.delete("course");
      const base = `/courses/${encodeURIComponent(course)}`;
      const query = params.toString();
      history.replaceState(null, "", `${base}/${query === "" ? "" : `?${query}`}${location.hash}`);
      return { courseId: course, basename: base };
    }
  }
  const segment = COURSE_PATH.exec(location.pathname)?.[1];
  if (segment === undefined) return { courseId: null, basename: "" };
  return { courseId: decodeSegment(segment), basename: `/courses/${segment}` };
}

// A malformed escape is passed on as written; the server answers notFound for it.
function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

const REFUSALS: Partial<Record<SaveState, string>> = {
  readOnly: "This tab is read-only, so the change was not made.",
  outOfSync: "This tab is out of step with the saved project, so the change was not made. Reload the project to go on.",
  notFound: "This project was not found, so the change was not made.",
  tooLarge: "The project has reached the size limit, so the change was not made.",
};

// How a failed open shows: no connection waits for the network, and anything the
// server answered that the app does not know leaves the tab out of step.
const OPEN_FAILURE: Record<Exclude<OpenResult, { kind: "opened" }>["kind"], SaveState> = {
  retry: "offline",
  unexpected: "outOfSync",
  signedOut: "signedOut",
  notFound: "notFound",
};

const NOT_OPEN = "The project has not opened, so the change was not made.";

/**
 * Why the store refuses a change, or null when it takes it (SPEC.md section 3.9). An
 * open project takes changes while saved, saving, offline or signed out, since the queue
 * keeps them; a project that never opened takes none, since there is nowhere to save them.
 */
export function refusalFor(state: SaveState, opened: boolean): string | null {
  return REFUSALS[state] ?? (opened ? null : NOT_OPEN);
}

type Opened = { projectId: string; queue: SaveQueue; editing: Editing };

const NO_SAVE: SaveStatus = { state: "saved", pending: 0, savedAt: "", dropped: 0 };

function notStarted(): Launch {
  return {
    courseId: null,
    basename: "",
    status: () => NO_SAVE,
    subscribe: () => () => undefined,
    takeOver: () => Promise.resolve("unexpected"),
    retry: () => Promise.resolve(),
    reloadProject: () => undefined,
    releaseEditing: () => Promise.resolve(),
  };
}

let active: Launch = notStarted();

/** The launch the app started with; the hooks read it. */
export function activeLaunch(): Launch {
  return active;
}

/** Back to no launch, as before the app started, for tests that start launches of their own. */
export function resetActiveLaunch(): void {
  active = notStarted();
}

/** Reads the course, opens the project and connects the store; the hooks then read this launch. */
export async function startLaunch(env: LaunchEnv): Promise<Launch> {
  const course = readCourse(env.location, env.history);
  const api = createSaveApi(env.fetch);
  const listeners = new Set<() => void>();
  let current = NO_SAVE;
  let opened: Opened | null = null;
  let opening: Promise<void> | null = null;

  function show(next: SaveStatus): void {
    current = next;
    for (const listener of [...listeners]) listener();
  }

  async function open(): Promise<void> {
    const result = await api.open(course.courseId);
    if (result.kind !== "opened") {
      show({ ...NO_SAVE, state: OPEN_FAILURE[result.kind] });
      return;
    }
    const { reply } = result;
    env.store.load(reply.document);
    const queue = createSaveQueue({
      api,
      projectId: reply.projectId,
      session: reply,
      clock: env.clock,
      makeId: newId,
      page: env.page,
      onIdsRewritten: (map) => env.store.followIds(map),
    });
    const editing = createEditing({
      api,
      projectId: reply.projectId,
      queue,
      clock: env.clock,
      page: env.page,
      visibility: env.visibility,
    });
    opened = { projectId: reply.projectId, queue, editing };
    queue.subscribe(show);
    show(queue.status());
  }

  // One open at a time: a caller that arrives while one is in flight gets that one.
  function openOnce(): Promise<void> {
    opening ??= open().finally(() => {
      opening = null;
    });
    return opening;
  }

  // An open that failed for the network tries again when the browser is back online.
  env.page.addEventListener("online", () => {
    if (opened === null && current.state === "offline") void openOnce();
  });

  // The heartbeat stops at once; the lease is given up only while this tab holds it.
  function releaseLease(): Promise<void> {
    if (opened === null) return Promise.resolve();
    const { queue, editing, projectId } = opened;
    editing.dispose();
    return queue.status().state === "readOnly" ? Promise.resolve() : api.release(projectId, queue.editSessionId());
  }

  env.store.connect({
    refusal: () => refusalFor(current.state, opened !== null),
    enqueue: (command) => opened?.queue.enqueue(command),
  });

  const launch: Launch = {
    ...course,
    status: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async takeOver() {
      if (opened === null) return "unexpected";
      const result = await opened.editing.takeOver();
      if (result.kind === "ok") env.store.load(result.reply.document);
      return result.kind;
    },
    async retry() {
      if (opened === null) await openOnce();
      else opened.queue.retry();
    },
    reloadProject() {
      void releaseLease();
      opened?.queue.dispose();
      env.location.reload();
    },
    releaseEditing: releaseLease,
  };
  active = launch;
  await openOnce();
  return launch;
}

const browserClock: Clock = {
  setTimeout: (callback, ms) => window.setTimeout(callback, ms),
  clearTimeout: (handle) => window.clearTimeout(handle as number),
};

/** Starts the app's launch in this window, over the app's store. */
export function boot(): Promise<Launch> {
  return startLaunch({
    fetch: (input, init) => window.fetch(input, init),
    location: window.location,
    history: window.history,
    page: window,
    visibility: document,
    clock: browserClock,
    store: appStore,
  });
}
