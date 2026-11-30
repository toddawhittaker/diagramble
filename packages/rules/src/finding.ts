// A finding and the text that explains it (docs/SPEC.md section 5.1).
import type { Id, ProjectDocument } from "@diagramble/model";
import { findRule } from "./registry.ts";

export type Severity = "error" | "warning";

export type Finding = {
  ruleId: string;
  /** After the profile is applied. */
  severity: Severity;
  /** Most relevant first. */
  elementIds: Id[];
  diagramId: Id | null;
  /** Fills the message; holds `kind` when the message names an item. */
  values: Record<string, string | number>;
};

export type RuleDefinition = {
  id: string;
  defaultSeverity: Severity;
  /** Templates with {placeholders}; see describeWith. */
  message: string;
  reason: string;
  fix: string;
  check(doc: ProjectDocument): Omit<Finding, "ruleId" | "severity">[];
};

// These placeholders hold the name of an item. They are written in double quotes, or as
// "the unnamed <kind>" when the name is empty (SPEC.md section 5.2). Templates never
// carry quote marks of their own. Every other placeholder is inserted as given.
const UNNAMED_KIND: Record<string, string> = { data: "data definition", process: "process" };
const NAME_PLACEHOLDERS = ["name", "data", "process", "childEnd", "parentEnd"];

function fill(template: string, values: Finding["values"]): string {
  // A count of one reads "1 process" (SPEC.md section 5.3).
  const counted = values.count === 1 ? template.replaceAll("{count} processes", "1 process") : template;
  return counted.replace(/\{(\w+)\}/g, (placeholder, key: string, offset: number) => {
    if (!Object.hasOwn(values, key)) return placeholder;
    const value = String(values[key]);
    if (!NAME_PLACEHOLDERS.includes(key)) return value;
    const name = value.trim();
    if (name !== "") return `"${name}"`;
    const kind = UNNAMED_KIND[key] ?? (key === "name" ? String(values.kind ?? "item") : "item");
    const phrase = `the unnamed ${kind}`;
    const startsSentence = /(^|[.!?]\s+)$/.test(counted.slice(0, offset));
    return startsSentence ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : phrase;
  });
}

/** The message, reason and fix of one rule, filled from a finding's values. */
export function describeWith(
  rule: RuleDefinition,
  finding: Finding,
): { message: string; reason: string; fix: string } {
  return {
    message: fill(rule.message, finding.values),
    reason: fill(rule.reason, finding.values),
    fix: fill(rule.fix, finding.values),
  };
}

export function describeFinding(finding: Finding): { message: string; reason: string; fix: string } {
  const rule = findRule(finding.ruleId);
  if (rule === undefined) throw new Error(`There is no rule called "${finding.ruleId}".`);
  return describeWith(rule, finding);
}
