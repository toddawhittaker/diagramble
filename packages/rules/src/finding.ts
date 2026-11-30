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
// carry quote marks of their own. Every other placeholder is inserted as given, except
// {item}, which writes the item named by `values.kind` and `values.name` together.
//
// The kind of an unnamed item comes from the value named after its placeholder (`childEnd`
// takes `childEndKind`), then from the table below, then, for {name}, from `values.kind`.
const UNNAMED_KIND: Record<string, string> = { data: "data definition", process: "process" };
const NAME_PLACEHOLDERS = ["name", "data", "process", "childEnd", "parentEnd"];

/** A name in double quotes, or "the unnamed <kind>" when it is empty. */
export function quoteName(name: string, kind: string): string {
  const trimmed = name.trim();
  return trimmed === "" ? `the unnamed ${kind}` : `"${trimmed}"`;
}

function unnamedKind(key: string, values: Finding["values"]): string {
  const own = values[`${key}Kind`];
  if (own !== undefined) return String(own);
  return UNNAMED_KIND[key] ?? (key === "name" ? String(values.kind ?? "item") : "item");
}

function fill(template: string, values: Finding["values"]): string {
  // A count of one reads "1 process" (SPEC.md section 5.3).
  const counted = values.count === 1 ? template.replaceAll("{count} processes", "1 process") : template;
  return counted.replace(/\{(\w+)\}/g, (placeholder, key: string, offset: number) => {
    if (key === "item") {
      const kind = String(values.kind ?? "item");
      const name = String(values.name ?? "").trim();
      return name === "" ? `an unnamed ${kind}` : `the ${kind} "${name}"`;
    }
    if (!Object.hasOwn(values, key)) return placeholder;
    const value = String(values[key]);
    if (!NAME_PLACEHOLDERS.includes(key)) return value;
    const phrase = quoteName(value, unnamedKind(key, values));
    if (!phrase.startsWith("the unnamed")) return phrase;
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
