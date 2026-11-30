import type { Command } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { buildDocument, reverseKeyOrder } from "./testing.ts";

const commands: Command[] = [
  { type: "createProject", args: { name: "Shop", contextDiagramId: "d-ctx", processId: "p0", occurrenceId: "o-p0" } },
  { type: "addExternalEntity", args: { id: "ee-a", occurrenceId: "o-a", diagramId: "d-ctx", name: "Buyer", x: 0, y: 0, width: 100, height: 60 } },
  { type: "defineData", args: { id: "ds-x", dataKind: "structure", name: "Order" } },
  { type: "addFlow", args: { id: "f-1", routeId: "r-1", diagramId: "d-ctx", sourceId: "ee-a", targetId: "p0", dataId: "ds-x" } },
];

describe("buildDocument", () => {
  test("applies the commands in order from an empty document", () => {
    const doc = buildDocument(commands);
    expect(doc.settings.topDiagramId).toBe("d-ctx");
    expect(Object.keys(doc.elements)).toEqual(["d-ctx", "p0", "ee-a", "ds-x", "f-1"]);
  });

  test("throws at the first refusal, naming its index and command", () => {
    expect(() => buildDocument([commands[0] as Command, { type: "addProcess", args: {} }])).toThrow(
      /Command 1 \(addProcess\) was refused/,
    );
  });
});

describe("reverseKeyOrder", () => {
  test("reverses the key order of every map and changes nothing else", () => {
    const doc = buildDocument(commands);
    const reversed = reverseKeyOrder(doc);
    expect(Object.keys(reversed.elements)).toEqual(["f-1", "ds-x", "ee-a", "p0", "d-ctx"]);
    expect(Object.keys(reversed.views.occurrences)).toEqual(["o-a", "o-p0"]);
    expect(Object.keys(reversed.views.routes)).toEqual(["r-1"]);
    expect(reversed.settings).toEqual(doc.settings);
    expect(reversed.elements["p0"]).toEqual(doc.elements["p0"]);
  });
});
