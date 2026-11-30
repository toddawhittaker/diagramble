// Runs rules over a whole document (docs/SPEC.md section 5.1): apply the profile, drop
// findings above the top diagram, and sort so the result never depends on map key order.
import {
  diagramShowing, elementById, type Id, type ProjectDocument,
} from "@diagramble/model";
import type { Finding, RuleDefinition } from "./finding.ts";
import type { Profile } from "./profile.ts";

/** Plain code-unit order, the one comparison every rule sorts by, so no locale or map key order enters. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The diagrams on the path from the context diagram down to, but not including, the top diagram. */
function diagramsAboveTop(doc: ProjectDocument): Set<Id> {
  const above = new Set<Id>();
  let current = doc.settings.topDiagramId === null ? undefined : elementById(doc, doc.settings.topDiagramId);
  while (current?.kind === "diagram" && current.decomposesProcessId !== null) {
    const parent = diagramShowing(doc, current.decomposesProcessId);
    if (parent === null || above.has(parent)) break;
    above.add(parent);
    current = elementById(doc, parent);
  }
  return above;
}

/** The diagrams that show an element: where it has an occurrence, or a route if it is a flow. */
function diagramsShowing(doc: ProjectDocument, elementId: Id): Id[] {
  return [
    ...Object.values(doc.views.occurrences).filter((o) => o.elementId === elementId).map((o) => o.diagramId),
    ...Object.values(doc.views.routes).filter((r) => r.flowId === elementId).map((r) => r.diagramId),
  ];
}

function isAboveTop(doc: ProjectDocument, finding: Finding, above: Set<Id>): boolean {
  if (finding.diagramId !== null) return above.has(finding.diagramId);
  const shown = finding.elementIds.map((id) => diagramsShowing(doc, id)).filter((on) => on.length > 0);
  return shown.length > 0 && shown.every((on) => on.every((id) => above.has(id)));
}

function compareDiagrams(a: Id | null, b: Id | null): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return compareText(a, b);
}

function compareIds(a: Id[], b: Id[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const order = compareText(a[i] as Id, b[i] as Id);
    if (order !== 0) return order;
  }
  return a.length - b.length;
}

/**
 * Every finding of the given rules, in the order the rules are listed, then by diagram
 * (none first), then by element ids. A rule absent from the profile runs at its default.
 */
export function runRules(rules: RuleDefinition[], doc: ProjectDocument, profile: Profile): Finding[] {
  const above = diagramsAboveTop(doc);
  const ranked: { rank: number; finding: Finding }[] = [];
  rules.forEach((rule, rank) => {
    const entry = Object.hasOwn(profile, rule.id) ? profile[rule.id] : undefined;
    const severity = entry?.level ?? rule.defaultSeverity;
    if (severity === "off") return;
    for (const found of rule.check(doc)) {
      const finding: Finding = { ruleId: rule.id, severity, ...found };
      if (!isAboveTop(doc, finding, above)) ranked.push({ rank, finding });
    }
  });
  return ranked
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        compareDiagrams(a.finding.diagramId, b.finding.diagramId) ||
        compareIds(a.finding.elementIds, b.finding.elementIds),
    )
    .map((r) => r.finding);
}
