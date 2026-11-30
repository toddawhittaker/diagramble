// The three symbol kinds a data flow diagram draws (docs/SPEC.md section 3.5), and the
// words the canvas and the outline both use for them and for each item.
import { elementById, processNumber, storeLabel, type Element, type ProjectDocument } from "@diagramble/model";
import type { SYMBOL_SIZE } from "./sizes.ts";

export type SymbolKind = keyof typeof SYMBOL_SIZE;

export const KIND_NAMES: Record<SymbolKind, string> = {
  externalEntity: "External entity",
  process: "Process",
  dataStore: "Data store",
};

export const isSymbolKind = (kind: Element["kind"]): kind is SymbolKind =>
  kind === "process" || kind === "externalEntity" || kind === "dataStore";

/** How a process, data store or external entity is named on a line: with its number or label. */
export function itemLabel(doc: ProjectDocument, id: string): string {
  const element = elementById(doc, id);
  if (element === undefined || !isSymbolKind(element.kind)) return "";
  const name = element.name === "" ? `Unnamed ${KIND_NAMES[element.kind].toLowerCase()}` : element.name;
  if (element.kind === "process") return `${processNumber(doc, id)} ${name}`;
  if (element.kind === "dataStore") return `${storeLabel(doc, id)} ${name}`;
  return name;
}
