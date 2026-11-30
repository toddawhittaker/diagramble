import { describe, expect, test } from "vitest";
import { compareRuleIds, findRule, rules } from "./registry.ts";

describe("compareRuleIds (SPEC.md section 5)", () => {
  test("orders ids as the catalogue does: DFD, then DD, then BAL, by number", () => {
    const ids = ["BAL-02", "DD-01", "DFD-10", "DFD-02", "BAL-01", "DD-03", "DFD-15"];
    expect([...ids].sort(compareRuleIds)).toEqual(["DFD-02", "DFD-10", "DFD-15", "DD-01", "DD-03", "BAL-01", "BAL-02"]);
  });

  test("an id of an unknown family follows the known ones, by family and then number", () => {
    expect(["ZZ-01", "AA-02", "AA-01", "BAL-01"].sort(compareRuleIds)).toEqual(["BAL-01", "AA-01", "AA-02", "ZZ-01"]);
  });

  test("an id that is not family and number falls back to plain text order", () => {
    expect(compareRuleIds("DFD-x", "DFD-y")).toBe(-1);
    expect(compareRuleIds("DFD-y", "DFD-x")).toBe(1);
    expect(compareRuleIds("DFD-x", "DFD-x")).toBe(0);
  });
});

describe("the rule list", () => {
  test("is in catalogue order, with no id twice", () => {
    const ids = rules.map((rule) => rule.id);
    expect(ids).toEqual([...ids].sort(compareRuleIds));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("finds a rule by id, and nothing for an unknown id", () => {
    for (const rule of rules) expect(findRule(rule.id)).toBe(rule);
    expect(findRule("NOPE-99")).toBeUndefined();
  });
});
