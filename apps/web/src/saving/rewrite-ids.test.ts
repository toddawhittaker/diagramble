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

test("leaves keys, longer strings and other ids alone", () => {
  const args = { a1: "a1x", name: "xa1", other: "b2" };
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
