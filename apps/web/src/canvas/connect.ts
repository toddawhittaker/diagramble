// A symbol's connection dots (docs/SPEC.md section 3.5): a drag from a dot to another
// symbol, or a press on a dot and then a click on another symbol, opens the Data flow
// tool's dialog. The press-then-click way is the single-pointer alternative to the drag
// (WCAG 2.5.7). This file holds what the press decides; the canvas does the rest.

export const LINK_PROMPT = "Click the symbol this flow goes to, or focus it and press Enter. Escape cancels.";
export const LINK_CANCELLED = "Data flow cancelled; nothing connected.";

/** The accessible name of each of a symbol's dots. */
export function dotName(symbol: { name: string; label: string }): string {
  return `Draw a data flow from ${symbol.name === "" ? symbol.label : symbol.name}`;
}

export type LinkStep = {
  /** The symbol a flow now waits to go from, by occurrence id, or null. */
  from: string | null;
  message?: string;
  connect?: { source: string; target: string };
};

/**
 * A press on a symbol's dot, given the symbol a flow already waits to go from: it starts
 * a flow from this symbol, ends the waiting one here, or, on the waiting symbol's own
 * dot, cancels it.
 */
export function pressDot(from: string | null, symbol: string): LinkStep {
  if (from === null) return { from: symbol, message: LINK_PROMPT };
  if (from === symbol) return { from: null, message: LINK_CANCELLED };
  return { from: null, connect: { source: from, target: symbol } };
}
