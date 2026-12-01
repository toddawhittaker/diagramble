import { expect, test } from "vitest";
import { rewriteIds } from "./rewrite-ids.ts";

const map = new Map([["a1", "z9"]]);

test("replaces every string value equal to a clashing id, at any depth", () => {
  const args = { id: "a1", diagramId: "d1", flows: [{ id: "a1" }, "a1", 3, null, true] };
  expect(rewriteIds(args, map)).toEqual({
    value: { id: "z9", diagramId: "d1", flows: [{ id: "z9" }, "z9", 3, null, true] },
    replaced: new Set(["a1"]),
  });
});

test("replaces an id used as an object key, at any depth", () => {
  const args = { flowIds: { a1: { flowId: "f", routeId: "r" } }, a1: "a1x" };
  expect(rewriteIds(args, map)).toEqual({
    value: { flowIds: { z9: { flowId: "f", routeId: "r" } }, z9: "a1x" },
    replaced: new Set(["a1"]),
  });
});

test("leaves longer strings and other ids alone", () => {
  const args = { name: "xa1", a1x: "a1 and more", other: "b2" };
  expect(rewriteIds(args, map)).toEqual({ value: args, replaced: new Set() });
});

test("does not change the value it was given", () => {
  const args = { id: "a1" };
  rewriteIds(args, map);
  expect(args).toEqual({ id: "a1" });
});

test("handles a missing value", () => {
  expect(rewriteIds(undefined, map)).toEqual({ value: undefined, replaced: new Set() });
});
