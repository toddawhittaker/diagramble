// The published hooks read the active launch (docs/SPEC.md section 3.9): the save status
// re-renders as it changes, and the calls reach the launch.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFakeApi } from "../../dev/fake-api.ts";
import type { Clock } from "../saving/queue.ts";
import { createStore, newProjectSession } from "../store/store.ts";
import { resetActiveLaunch, startLaunch } from "./boot.ts";
import { courseId, releaseEditing, reloadProject, retry, takeOver, useSaveStatus } from "./hooks.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  const { state, pending, dropped } = useSaveStatus();
  return <output>{`${state}|${pending}|${dropped}`}</output>;
}

const ONE = "1d4f7a52-3c8e-4b61-9f20-5a7e1c0d2b44";
const TWO = "9a2e6c18-7d03-4e5f-8b14-2c6f0a1d3e77";
const THREE = "4c7e1b93-2a5d-4f08-b6e3-8d9a0c2f1e55";

const clock: Clock = { setTimeout: () => 0, clearTimeout: () => undefined };
const handler = createFakeApi();
const page = new EventTarget();

async function launch(url: string, fetchFn: typeof fetch) {
  const reload = vi.fn();
  const store = createStore(newProjectSession());
  const visibility = Object.assign(new EventTarget(), { visibilityState: "hidden" });
  await startLaunch({
    fetch: fetchFn,
    location: { pathname: url, search: "", hash: "", reload },
    history: { replaceState: () => undefined },
    page,
    visibility,
    clock,
    store,
  });
  return { store, reload, visibility };
}

const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const reply = handler({ method: "POST", path: String(input), body: String(init?.body) });
  return new Response(reply?.body === undefined ? null : JSON.stringify(reply.body), { status: reply?.status ?? 404 });
}) as typeof fetch;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  page.dispatchEvent(new Event("pagehide"));
});

test("useSaveStatus follows the queue as a change is saved", async () => {
  const { store } = await launch(`/courses/${ONE}/`, fakeFetch);
  expect(courseId()).toBe(ONE);
  act(() => root.render(<Probe />));
  const text = () => host.querySelector("output")?.textContent;
  expect(text()).toBe("saved|0|0");
  act(() => {
    store.dispatch({ type: "renameProject", args: { name: "Mine" } });
  });
  expect(text()).toBe("saving|1|0");
  await act(() => vi.waitFor(() => expect(text()).toBe("saved|0|0")));
});

test("takeOver, retry and reloadProject reach the active launch", async () => {
  await launch(`/courses/${TWO}/`, fakeFetch);
  const second = await launch(`/courses/${TWO}/`, fakeFetch);
  act(() => root.render(<Probe />));
  expect(host.querySelector("output")?.textContent).toBe("readOnly|0|0");
  await act(async () => {
    expect(await takeOver()).toBe("ok");
  });
  expect(host.querySelector("output")?.textContent).toBe("saved|0|0");
  await retry();
  reloadProject();
  expect(second.reload).toHaveBeenCalledOnce();
});

test("the course is null for a password account's own project", async () => {
  await launch("/", fakeFetch);
  expect(courseId()).toBeNull();
});

test("releaseEditing gives up the lease and stops the heartbeat, without reloading", async () => {
  const actions: string[] = [];
  let answer: () => void = () => undefined;
  const recording = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = String(init?.body);
    if (String(input).endsWith("/editing")) {
      const { action } = JSON.parse(body) as { action: string };
      actions.push(action);
      // The release is answered only when the test says so.
      if (action === "release") await new Promise<void>((resolve) => (answer = resolve));
    }
    return fakeFetch(input, init);
  }) as typeof fetch;
  const { reload, visibility } = await launch(`/courses/${THREE}/`, recording);

  let released = false;
  const done = releaseEditing().then(() => void (released = true));
  expect(actions).toEqual(["release"]);
  await Promise.resolve();
  expect(released).toBe(false);
  answer();
  await done;
  expect(released).toBe(true);

  // A tab that has let go sends no heartbeat as it comes back into view.
  visibility.visibilityState = "visible";
  visibility.dispatchEvent(new Event("visibilitychange"));
  expect(actions).toEqual(["release"]);
  expect(reload).not.toHaveBeenCalled();
});

test("before any launch, releaseEditing has nothing to give up", async () => {
  resetActiveLaunch();
  await expect(releaseEditing()).resolves.toBeUndefined();
  expect(courseId()).toBeNull();
});
