// The one list of rules. Each family file supplies an array, and a later family adds one
// import line here.
import { balancingRules } from "./families/balancing.ts";
import { dictionaryRules } from "./families/dictionary.ts";
import { elementRules } from "./families/element.ts";
import { structureRules } from "./families/structure.ts";
import type { RuleDefinition } from "./finding.ts";

const FAMILIES = ["DFD", "DD", "BAL"];

/** Orders rule ids as the catalogue does: DFD-01 to DFD-15, DD-01 to DD-03, BAL-01 to BAL-04. */
export function compareRuleIds(a: string, b: string): number {
  const [familyA, numberA] = a.split("-");
  const [familyB, numberB] = b.split("-");
  const rank = (family: string | undefined) => {
    const place = FAMILIES.indexOf(family ?? "");
    return place === -1 ? FAMILIES.length : place;
  };
  const rankA = rank(familyA);
  const rankB = rank(familyB);
  if (rankA !== rankB) return rankA - rankB;
  if (familyA !== familyB) return (familyA ?? "") < (familyB ?? "") ? -1 : 1;
  const difference = Number(numberA) - Number(numberB);
  return difference !== 0 && !Number.isNaN(difference) ? difference : a < b ? -1 : a > b ? 1 : 0;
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
