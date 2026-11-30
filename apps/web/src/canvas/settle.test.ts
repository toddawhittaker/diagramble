import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSettler, SETTLE_MS } from "./settle.ts";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("commits once, when the keys have been quiet for the settle time", () => {
  const commit = vi.fn();
  const settler = createSettler(commit);
  settler.touch("a");
  vi.advanceTimersByTime(SETTLE_MS - 100);
  settler.touch("a");
  vi.advanceTimersByTime(SETTLE_MS - 100);
  settler.touch("a");
  expect(commit).not.toHaveBeenCalled();
  vi.advanceTimersByTime(SETTLE_MS);
  expect(commit).toHaveBeenCalledTimes(1);
  expect(commit).toHaveBeenCalledWith(["a"]);
});

test("flush commits at once, and the timer then does nothing more", () => {
  const commit = vi.fn();
  const settler = createSettler(commit);
  settler.touch("a");
  settler.touch("b");
  settler.flush();
  expect(commit).toHaveBeenCalledWith(["a", "b"]);
  vi.advanceTimersByTime(SETTLE_MS * 2);
  expect(commit).toHaveBeenCalledTimes(1);
});

test("flush with nothing moved commits nothing", () => {
  const commit = vi.fn();
  createSettler(commit).flush();
  expect(commit).not.toHaveBeenCalled();
});
