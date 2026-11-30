// The one list of rules. Each family file supplies an array, and a later family adds one
// import line here.
import { balancingRules } from "./families/balancing.ts";
import { dictionaryRules } from "./families/dictionary.ts";
import { elementRules } from "./families/element.ts";
import { structureRules } from "./families/structure.ts";
import type { RuleDefinition } from "./finding.ts";

/** The catalogue order of the rules, which is the order findings are listed in. */
const ORDER = [
  "DFD-01", "DFD-02", "DFD-03", "DFD-04", "DFD-05", "DFD-06", "DFD-07", "DFD-08", "DFD-09", "DFD-10", "DFD-11",
  "DFD-12", "DFD-13", "DFD-14", "DFD-15", "DD-01", "DD-02", "DD-03", "BAL-01", "BAL-02", "BAL-03", "BAL-04",
];

export function compareRuleIds(a: string, b: string): number {
  return ORDER.indexOf(a) - ORDER.indexOf(b);
}

export const rules: RuleDefinition[] = [
  ...elementRules,
  ...structureRules,
  ...dictionaryRules,
  ...balancingRules,
].sort((a, b) => compareRuleIds(a.id, b.id));

export function findRule(id: string): RuleDefinition | undefined {
  return rules.find((rule) => rule.id === id);
}
