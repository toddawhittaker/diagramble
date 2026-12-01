// The findings panel's bounds, keys and kept size (docs/SPEC.md section 2): the main area
// always keeps room, and anything unusable in storage falls back to the defaults.
import { afterEach, expect, test } from "vitest";
import { clamp, DEFAULT_PREFS, heightBounds, readPrefs, sizeForKey, STEP, widthBounds, writePrefs } from "./panel.ts";

const KEY = "diagramble.findings-panel";

afterEach(() => localStorage.removeItem(KEY));

test("the width leaves the navigator and the main area their room, between fixed limits", () => {
  expect(widthBounds(1280)).toEqual({ min: 240, max: 560 });
  expect(widthBounds(1100)).toEqual({ min: 240, max: 380 });
  expect(widthBounds(2560)).toEqual({ min: 240, max: 640 });
  // Never a maximum below the minimum.
  expect(widthBounds(600)).toEqual({ min: 240, max: 240 });
});

test("the height leaves the main area its room", () => {
  expect(heightBounds(800)).toEqual({ min: 128, max: 400 });
  expect(heightBounds(400)).toEqual({ min: 128, max: 128 });
});

test("a size is held within its bounds and rounded to a whole pixel", () => {
  expect(clamp(100, { min: 240, max: 560 })).toBe(240);
  expect(clamp(900, { min: 240, max: 560 })).toBe(560);
  expect(clamp(300.4, { min: 240, max: 560 })).toBe(300);
});

test("keys move the edge: away from the panel grows it, Home and End reach the bounds", () => {
  const bounds = { min: 240, max: 560 };
  expect(sizeForKey("ArrowLeft", 320, bounds, true)).toBe(320 + STEP);
  expect(sizeForKey("ArrowRight", 320, bounds, true)).toBe(320 - STEP);
  expect(sizeForKey("ArrowUp", 320, bounds, true)).toBeNull();
  expect(sizeForKey("ArrowUp", 320, bounds, false)).toBe(320 + STEP);
  expect(sizeForKey("ArrowDown", 320, bounds, false)).toBe(320 - STEP);
  expect(sizeForKey("ArrowLeft", 320, bounds, false)).toBeNull();
  expect(sizeForKey("ArrowLeft", 555, bounds, true)).toBe(560);
  expect(sizeForKey("Home", 320, bounds, true)).toBe(240);
  expect(sizeForKey("End", 320, bounds, false)).toBe(560);
  expect(sizeForKey("Enter", 320, bounds, true)).toBeNull();
});

test("the kept size and fold come back, and anything unusable falls back to the defaults", () => {
  expect(readPrefs()).toEqual(DEFAULT_PREFS);
  writePrefs({ width: 400, height: 300, folded: true });
  expect(readPrefs()).toEqual({ width: 400, height: 300, folded: true });
  localStorage.setItem(KEY, JSON.stringify({ width: "wide", height: -5, folded: "yes" }));
  expect(readPrefs()).toEqual(DEFAULT_PREFS);
  localStorage.setItem(KEY, "not json");
  expect(readPrefs()).toEqual(DEFAULT_PREFS);
  localStorage.setItem(KEY, "null");
  expect(readPrefs()).toEqual(DEFAULT_PREFS);
});
