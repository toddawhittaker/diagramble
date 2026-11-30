// After the server refuses a new id as already in use (docs/SPEC.md section 3.2), the
// queue gives the item a new one. Ids are opaque strings, so the rewrite replaces
// whole string values that equal a clashing id and never looks inside a string or
// at object keys.

export type Rewrite = { value: unknown; replaced: number };

export function rewriteIds(value: unknown, map: ReadonlyMap<string, string>): Rewrite {
  if (typeof value === "string") {
    const next = map.get(value);
    return next === undefined ? { value, replaced: 0 } : { value: next, replaced: 1 };
  }
  if (Array.isArray(value)) {
    let replaced = 0;
    const items = value.map((item) => {
      const result = rewriteIds(item, map);
      replaced += result.replaced;
      return result.value;
    });
    return { value: items, replaced };
  }
  if (typeof value === "object" && value !== null) {
    let replaced = 0;
    const entries = Object.entries(value).map(([key, item]) => {
      const result = rewriteIds(item, map);
      replaced += result.replaced;
      return [key, result.value] as const;
    });
    return { value: Object.fromEntries(entries), replaced };
  }
  return { value, replaced: 0 };
}
