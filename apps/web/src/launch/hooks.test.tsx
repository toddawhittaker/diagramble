// The published hooks read the active launch (docs/SPEC.md section 3.9): the save status
// re-renders as it changes, and the calls reach the launch.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFakeApi } from "../../dev/fake-api.ts";
import type { Clock } from "../saving/queue.ts";
import { createStore, newProjectSession } from "../store/store.ts";
import { startLaunch } from "./boot.ts";
import { courseId, reloadProject, retry, takeOver, useSaveStatus } from "./hooks.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  const { state, pending, dropped } = useSaveStatus();
  return <output>{`${state}|${pending}|${dropped}`}</output>;
}

const ONE = "1d4f7a52-3c8e-4b61-9f20-5a7e1c0d2b44";
const TWO = "9a2e6c18-7d03-4e5f-8b14-2c6f0a1d3e77";

const clock: Clock = { setTimeout: () => 0, clearTimeout: () => undefined };
const handler = createFakeApi();
const page = new EventTarget();

async function launch(url: string, fetchFn: typeof fetch) {
  const reload = vi.fn();
  const store = createStore(newProjectSession());
  await startLaunch({
    fetch: fetchFn,
    location: { pathname: url, search: "", hash: "", reload },
    history: { replaceState: () => undefined },
    page,
    visibility: Object.assign(new EventTarget(), { visibilityState: "hidden" }),
    clock,
    store,
  });
  return { store, reload };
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
