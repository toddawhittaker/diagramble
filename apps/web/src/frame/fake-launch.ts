// Starts a launch for the frame's tests over the in-memory save routes, with a fetch that
// can be told to fail, so every save state of docs/SPEC.md section 3.9 can be reached.
import { vi } from "vitest";
import type { FakeHandler } from "../../dev/fake-api.ts";
import { resetActiveLaunch, startLaunch } from "../launch/boot.ts";
import type { Clock } from "../saving/queue.ts";
import { createStore, newProjectSession, type Store } from "../store/store.ts";

/** How the next requests are answered: the fake routes, a network failure, no answer, or a fixed reply. */
export type Answer = "routes" | "network" | "never" | { status: number; body?: unknown };

export type FakeLaunch = {
  store: Store;
  reload: ReturnType<typeof vi.fn>;
  /** The `action` of each editing request sent so far: heartbeat, takeOver or release. */
  editing: string[];
  /** The window the launch listens to, for `online` and the like. */
  page: EventTarget;
  answer(next: Answer): void;
};

// Timers never fire, so a failed send waits for Retry rather than trying again by itself.
const clock: Clock = { setTimeout: () => 0, clearTimeout: () => undefined };
const pages: EventTarget[] = [];

/** Opens the project at `path` ("/" or "/courses/<id>/") and makes it the active launch. */
export async function fakeLaunch(path: string, routes: FakeHandler, first: Answer = "routes"): Promise<FakeLaunch> {
  let answer = first;
  const editing: string[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = String(init?.body);
    if (String(input).endsWith("/editing")) editing.push((JSON.parse(body) as { action: string }).action);
    if (answer === "network") throw new TypeError("Failed to fetch");
    if (answer === "never") return new Promise<Response>(() => undefined);
    if (answer !== "routes") return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status });
    const reply = routes({ method: "POST", path: String(input), body });
    return new Response(reply?.body === undefined ? null : JSON.stringify(reply.body), { status: reply?.status ?? 404 });
  }) as typeof fetch;
  const reload = vi.fn();
  const store = createStore(newProjectSession());
  const page = new EventTarget();
  pages.push(page);
  await startLaunch({
    fetch: fetchFn,
    location: { pathname: path, search: "", hash: "", reload },
    history: { replaceState: () => undefined },
    page,
    visibility: Object.assign(new EventTarget(), { visibilityState: "visible" }),
    clock,
    store,
  });
  return { store, reload, editing, page, answer: (next) => void (answer = next) };
}

/** Lets every launch go, as closing their pages would, and leaves no launch active. */
export function endLaunches(): void {
  for (const page of pages.splice(0)) page.dispatchEvent(new Event("pagehide"));
  resetActiveLaunch();
}

/** A change for the active project, so the queue has something to send. */
export function edit(launch: FakeLaunch, name: string): void {
  const result = launch.store.dispatch({ type: "renameProject", args: { name } });
  if (!result.ok) throw new Error(result.message);
}
