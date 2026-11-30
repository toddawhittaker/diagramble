// Which rules run, at what level, and whether they block (docs/SPEC.md section 5.1).
import type { RuleDefinition } from "./finding.ts";
import { rules } from "./registry.ts";

export type ProfileEntry = { level: "off" | "warning" | "error"; block: boolean };

/** A rule missing from a profile runs at its default. */
export type Profile = Record<string, ProfileEntry>;

export function defaultProfile(list: RuleDefinition[]): Profile {
  return Object.fromEntries(list.map((rule) => [rule.id, { level: rule.defaultSeverity, block: false }]));
}

/** Every rule at its default, and none blocking. */
export const builtInProfile: Profile = defaultProfile(rules);
