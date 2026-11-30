import { describe, expect, test } from "vitest";
import { describeFinding, describeWith, quoteName, type Finding, type RuleDefinition } from "./finding.ts";

const rule = (message: string, reason = "", fix = ""): RuleDefinition => ({
  id: "T-01", defaultSeverity: "error", message, reason, fix, check: () => [],
});

const finding = (values: Finding["values"]): Finding => ({
  ruleId: "T-01", severity: "error", elementIds: ["x"], diagramId: null, values,
});

describe("describeWith (SPEC.md section 5.1)", () => {
  test("fills the placeholders of the message, the reason and the fix", () => {
    const text = describeWith(
      rule("{name} receives {data}.", "{name} must send something.", "Give {name} an output for {data}."),
      finding({ kind: "process", name: "Check Order", data: "Order" }),
    );
    expect(text).toEqual({
      message: '"Check Order" receives "Order".',
      reason: '"Check Order" must send something.',
      fix: 'Give "Check Order" an output for "Order".',
    });
  });

  test("puts the names in double quotes, and inserts other values as they are", () => {
    const text = describeWith(
      rule("This {kind} is {how}. {process}, {childEnd} and {parentEnd}: {missing}."),
      finding({ kind: "data store", how: "written to", process: "P", childEnd: "A", parentEnd: "B", missing: "x, y" }),
    );
    expect(text.message).toBe('This data store is written to. "P", "A" and "B": x, y.');
  });

  test("an item with no name is the unnamed item of its kind", () => {
    const named = (values: Finding["values"]) => describeWith(rule("{name} has no description. See {data}."), finding(values)).message;
    expect(named({ kind: "external entity", name: "", data: "Order" })).toBe('The unnamed external entity has no description. See "Order".');
    expect(named({ kind: "process", name: "A", data: "" })).toBe('"A" has no description. See the unnamed data definition.');
  });

  test("a name of only spaces is empty, and the unnamed phrase is capitalised only at a sentence start", () => {
    const text = describeWith(rule("Look. {name} is next to {process} and {childEnd}!"), finding({ name: "  ", process: "", childEnd: "" }));
    expect(text.message).toBe("Look. The unnamed item is next to the unnamed process and the unnamed item!");
  });

  test("an unnamed end reads with its own kind, from the value named after its placeholder", () => {
    const text = describeWith(
      rule("From {childEnd} to {parentEnd}, {process} and {data}."),
      finding({ childEnd: "", childEndKind: "external entity", parentEnd: " ", parentEndKind: "data store", process: "" , data: "" }),
    );
    expect(text.message).toBe(
      "From the unnamed external entity to the unnamed data store, the unnamed process and the unnamed data definition.",
    );
  });

  test("{item} writes a named item with its kind, and an unnamed one as an unnamed kind", () => {
    const shows = rule("It shows {item}.");
    expect(describeWith(shows, finding({ kind: "data store", name: "Orders" })).message).toBe('It shows the data store "Orders".');
    expect(describeWith(shows, finding({ kind: "data store", name: " " })).message).toBe("It shows an unnamed data store.");
  });

  test("a count of one reads '1 process', other counts '{count} processes'", () => {
    const counted = rule("This diagram has {count} processes. It needs three.", "{count} processes is few.", "Add to the {count} processes.");
    expect(describeWith(counted, finding({ count: 1 }))).toEqual({
      message: "This diagram has 1 process. It needs three.",
      reason: "1 process is few.",
      fix: "Add to the 1 process.",
    });
    expect(describeWith(counted, finding({ count: 2 })).message).toBe("This diagram has 2 processes. It needs three.");
    expect(describeWith(counted, finding({ count: 0 })).message).toBe("This diagram has 0 processes. It needs three.");
  });

  test("a placeholder with no value is left as written", () => {
    expect(describeWith(rule("{name} {missing}"), finding({ name: "A" })).message).toBe('"A" {missing}');
    expect(describeWith(rule("{toString}"), finding({})).message).toBe("{toString}");
  });
});

describe("describeFinding", () => {
  test("a finding of a rule that does not exist is a mistake in the caller", () => {
    expect(() => describeFinding(finding({}))).toThrow('There is no rule called "T-01".');
  });
});

describe("quoteName", () => {
  test("puts a name in double quotes, and an empty one reads as the unnamed kind", () => {
    expect(quoteName(" Order ", "data definition")).toBe('"Order"');
    expect(quoteName("", "data definition")).toBe("the unnamed data definition");
  });
});
