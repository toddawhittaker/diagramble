// Helpers for tests of the rules and of the cases.
import { apply, emptyDocument, type Command, type ProjectDocument } from "@diagramble/model";

export { quoteName } from "./finding.ts";

/** Builds a document from commands, as a student would; throws on the first refusal. */
export function buildDocument(commands: Command[]): ProjectDocument {
  let doc = emptyDocument();
  for (const [index, command] of commands.entries()) {
    const result = apply(doc, command, "student");
    if (!result.ok) throw new Error(`Command ${index} (${command.type}) was refused: ${result.message}`);
    doc = result.doc;
  }
  return doc;
}

function reversed<T>(map: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(map).reverse());
}

/** The same document with every map's keys in the opposite order, as jsonb may store them. */
export function reverseKeyOrder(doc: ProjectDocument): ProjectDocument {
  return {
    ...doc,
    elements: reversed(doc.elements),
    views: { occurrences: reversed(doc.views.occurrences), routes: reversed(doc.views.routes) },
  };
}
