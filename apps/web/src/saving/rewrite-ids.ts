// The one walker that gives clashing ids new names. After the server refuses a new id as
// already in use (docs/SPEC.md section 3.2), the queue gives the waiting commands a new
// one, and the browser's own copy follows (SPEC.md section 3.9). Ids are opaque strings,
// and commands such as expandProcess use element ids as object keys, so the rewrite
// replaces every string and every object key that equals a clashing id. It never looks
// inside a longer string.

/** The rewritten value, and the old ids it held. */
export type Rewrite = { value: unknown; replaced: Set<string> };

export function rewriteIds(value: unknown, map: ReadonlyMap<string, string>): Rewrite {
  const replaced = new Set<string>();
  function follow(text: string): string {
    const next = map.get(text);
    if (next === undefined) return text;
    replaced.add(text);
    return next;
  }
  function walk(item: unknown): unknown {
    if (typeof item === "string") return follow(item);
    if (Array.isArray(item)) return item.map(walk);
    if (typeof item === "object" && item !== null) {
      return Object.fromEntries(Object.entries(item).map(([key, inner]) => [follow(key), walk(inner)]));
    }
    return item;
  }
  return { value: walk(value), replaced };
}
