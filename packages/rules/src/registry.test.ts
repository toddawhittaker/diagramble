import { describe, expect, test } from "vitest";
import { compareRuleIds, findRule, rules } from "./registry.ts";

describe("compareRuleIds (SPEC.md section 5)", () => {
  test("orders ids as the catalogue does: DFD, then DD, then BAL, by number", () => {
    const ids = ["BAL-02", "DD-01", "DFD-10", "DFD-02", "BAL-01", "DD-03", "DFD-15"];
    expect([...ids].sort(compareRuleIds)).toEqual(["DFD-02", "DFD-10", "DFD-15", "DD-01", "DD-03", "BAL-01", "BAL-02"]);
  });
});

describe("the rule list", () => {
  test("is in catalogue order, with no id twice", () => {
    const ids = rules.map((rule) => rule.id);
    expect(ids).toEqual([...ids].sort(compareRuleIds));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("holds the 22 rules of the catalogue", () => {
    expect(rules.map((rule) => rule.id)).toEqual([
      "DFD-01", "DFD-02", "DFD-03", "DFD-04", "DFD-05", "DFD-06", "DFD-07", "DFD-08", "DFD-09", "DFD-10", "DFD-11",
      "DFD-12", "DFD-13", "DFD-14", "DFD-15", "DD-01", "DD-02", "DD-03", "BAL-01", "BAL-02", "BAL-03", "BAL-04",
    ]);
  });

  test("finds a rule by id, and nothing for an unknown id", () => {
    for (const rule of rules) expect(findRule(rule.id)).toBe(rule);
    expect(findRule("NOPE-99")).toBeUndefined();
  });
});
