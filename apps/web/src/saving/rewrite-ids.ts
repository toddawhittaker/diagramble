// After the server refuses a new id as already in use (docs/SPEC.md section 3.2), the
// queue gives the item a new one. Ids are opaque strings, so the rewrite replaces
// whole string values that equal a clashing id and never looks inside a string or
// at object keys.

/** The rewritten value, and the old ids it held. */
export type Rewrite = { value: unknown; replaced: Set<string> };

export function rewriteIds(value: unknown, map: ReadonlyMap<string, string>): Rewrite {
  const replaced = new Set<string>();
  function walk(item: unknown): unknown {
    if (typeof item === "string") {
      const next = map.get(item);
      if (next === undefined) return item;
      replaced.add(item);
      return next;
    }
    if (Array.isArray(item)) return item.map(walk);
    if (typeof item === "object" && item !== null) {
      return Object.fromEntries(Object.entries(item).map(([key, inner]) => [key, walk(inner)]));
    }
    return item;
  }
  return { value: walk(value), replaced };
}
