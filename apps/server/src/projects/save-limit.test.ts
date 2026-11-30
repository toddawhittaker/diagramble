import { expect, test } from "vitest";
import { createSaveLimiter, SAVE_BURST, SAVE_PER_SECOND } from "./save-limit.ts";

function limiter(maxAccounts?: number) {
  const time = { now: 0 };
  return { time, limit: createSaveLimiter({ now: () => time.now, maxAccounts }) };
}

function takeMany(take: () => { allowed: boolean }, count: number): number {
  let allowed = 0;
  for (let i = 0; i < count; i += 1) if (take().allowed) allowed += 1;
  return allowed;
}

test("an account may send a burst at once, then is refused with a wait of at least a second", () => {
  const { limit } = limiter();
  expect(takeMany(() => limit.take("a"), SAVE_BURST)).toBe(SAVE_BURST);
  expect(limit.take("a")).toEqual({ allowed: false, retryAfterSeconds: 1 });
});

test("the allowance refills at the steady rate, never past the burst", () => {
  const { time, limit } = limiter();
  takeMany(() => limit.take("a"), SAVE_BURST);
  time.now += 500;
  expect(takeMany(() => limit.take("a"), SAVE_BURST)).toBe(SAVE_PER_SECOND / 2);
  time.now += 3_600_000;
  expect(takeMany(() => limit.take("a"), SAVE_BURST * 2)).toBe(SAVE_BURST);
});

test("each account has its own allowance", () => {
  const { limit } = limiter();
  takeMany(() => limit.take("a"), SAVE_BURST + 1);
  expect(limit.take("b")).toEqual({ allowed: true });
});

test("a full map drops accounts whose allowance has refilled, and lets a new one through when none has", () => {
  const { time, limit } = limiter(2);
  takeMany(() => limit.take("a"), SAVE_BURST);
  takeMany(() => limit.take("b"), SAVE_BURST);
  // Both held accounts are busy, so "c" passes without being held.
  expect(takeMany(() => limit.take("c"), SAVE_BURST + 5)).toBe(SAVE_BURST + 5);
  expect(limit.take("a").allowed).toBe(false);
  time.now += 10_000;
  expect(takeMany(() => limit.take("c"), SAVE_BURST + 1)).toBe(SAVE_BURST);
});
