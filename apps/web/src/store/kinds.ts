// The three symbol kinds a data flow diagram draws (docs/SPEC.md section 3.5), and the
// words the canvas and the outline both use for them.
import type { SYMBOL_SIZE } from "./sizes.ts";

export type SymbolKind = keyof typeof SYMBOL_SIZE;

export const KIND_NAMES: Record<SymbolKind, string> = {
  externalEntity: "External entity",
  process: "Process",
  dataStore: "Data store",
};
