import { describe, expect, test } from "vitest";
import type { RuleDefinition } from "./finding.ts";
import { builtInProfile, defaultProfile } from "./profile.ts";
import { rules } from "./registry.ts";

const rule = (id: string, defaultSeverity: "error" | "warning"): RuleDefinition => ({
  id, defaultSeverity, message: "", reason: "", fix: "", check: () => [],
});

describe("profiles (SPEC.md section 5.1)", () => {
  test("the default profile runs each rule at its own severity and blocks nothing", () => {
    expect(defaultProfile([rule("A-1", "error"), rule("A-2", "warning")])).toEqual({
      "A-1": { level: "error", block: false },
      "A-2": { level: "warning", block: false },
    });
  });

  test("the built-in profile holds every rule in the registry at its default", () => {
    expect(builtInProfile).toEqual(defaultProfile(rules));
    for (const rule of rules) expect(builtInProfile[rule.id]).toEqual({ level: rule.defaultSeverity, block: false });
    expect(Object.values(builtInProfile).some((entry) => entry.block)).toBe(false);
  });
});
