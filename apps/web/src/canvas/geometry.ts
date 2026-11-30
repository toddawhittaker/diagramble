// Plane geometry for drawing a diagram (docs/SPEC.md section 3.5). Pure functions over
// points and rectangles in canvas units; nothing here knows React or the model.

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type Side = "left" | "right" | "top" | "bottom";

/** The size of the note that stands for an off-diagram end, such as "To Process 2". */
export const NOTE_SIZE = { width: 136, height: 32 } as const;
/** The diameter of the dot that marks an unattached end. */
export const UNATTACHED_SIZE = 12;
/** The clear space between the symbols' box and an unattached end, and again between that and a note. */
export const END_MARGIN = 32;
/** The clear space between two notes stacked on one side. */
export const STACK_GAP = 12;
/** How far above its process a control flow's line starts; it has no source symbol. */
export const CONTROL_FLOW_OFFSET = 64;
/** The space between the starts of several control flows into one process. */
export const CONTROL_FLOW_SPREAD = 28;
/** The space between two flow lines drawn side by side between the same two symbols. */
export const PARALLEL_GAP = 28;

export type FreeEnd = "offDiagram" | "unattached";

export function center(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/** The rectangle centred on a point. */
export function rectAround(point: Point, width: number, height: number): Rect {
  return { x: point.x - width / 2, y: point.y - height / 2, width, height };
}

/** The smallest rectangle holding every one given; an empty rectangle at the origin for none. */
export function boundingBox(rects: readonly Rect[]): Rect {
  if (rects.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The side of the box nearest the point; on a tie, the first of left, right, top, bottom. */
export function nearestSide(box: Rect, point: Point): Side {
  const distances: [Side, number][] = [
    ["left", point.x - box.x],
    ["right", box.x + box.width - point.x],
    ["top", point.y - box.y],
    ["bottom", box.y + box.height - point.y],
  ];
  let best = distances[0] as [Side, number];
  for (const entry of distances) if (entry[1] < best[1]) best = entry;
  return best[0];
}

/**
 * Where to draw a flow end that has no symbol: outside the symbols' box, on the given
 * side, level with the reference point (the other end's symbol). An unattached end sits
 * at the box's edge and a note beyond it, so a line between the two never crosses
 * either. The stack index moves the second and later ends on the same spot along the
 * side by a note's length, so neither the ends nor the labels of their lines overlap.
 */
export function freeEndSpot(box: Rect, side: Side, reference: Point, kind: FreeEnd, stackIndex: number): Point {
  const horizontal = side === "left" || side === "right";
  const across = horizontal ? NOTE_SIZE.width : NOTE_SIZE.height;
  const along = horizontal ? NOTE_SIZE.height : NOTE_SIZE.width;
  const out = kind === "unattached"
    ? END_MARGIN + UNATTACHED_SIZE / 2
    : END_MARGIN + UNATTACHED_SIZE + END_MARGIN + across / 2;
  const shift = stackIndex * (along + STACK_GAP);
  switch (side) {
    case "left":
      return { x: box.x - out, y: reference.y + shift };
    case "right":
      return { x: box.x + box.width + out, y: reference.y + shift };
    case "top":
      return { x: reference.x + shift, y: box.y - out };
    case "bottom":
      return { x: reference.x + shift, y: box.y + box.height + out };
  }
}

/**
 * Where the line of a control flow starts: a fixed offset above its process. With
 * several control flows into one process, the starts are spread evenly about its centre.
 */
export function controlFlowStart(target: Rect, index: number, count: number): Point {
  const c = center(target);
  return { x: c.x + (index - (count - 1) / 2) * CONTROL_FLOW_SPREAD, y: target.y - CONTROL_FLOW_OFFSET };
}

/** Where the ray from the rectangle's centre towards a point leaves the rectangle. */
export function clipToRect(rect: Rect, toward: Point): Point {
  const c = center(rect);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const sx = dx === 0 ? Infinity : rect.width / 2 / Math.abs(dx);
  const sy = dy === 0 ? Infinity : rect.height / 2 / Math.abs(dy);
  const s = Math.min(sx, sy);
  return { x: c.x + dx * s, y: c.y + dy * s };
}

/** One end of a line: a box the line stops at the edge of, or a point it reaches. */
export type LineEnd = { rect: Rect } | { point: Point };

function endCenter(end: LineEnd): Point {
  return "rect" in end ? center(end.rect) : end.point;
}

function endTouch(end: LineEnd, toward: Point): Point {
  return "rect" in end ? clipToRect(end.rect, toward) : end.point;
}

/** The points of a line from one end to the other through the bend points, cut at the boxes. */
export function linePoints(source: LineEnd, target: LineEnd, bends: readonly Point[]): Point[] {
  const first = bends[0] ?? endCenter(target);
  const last = bends[bends.length - 1] ?? endCenter(source);
  return [endTouch(source, first), ...bends, endTouch(target, last)];
}

/** An SVG path through the points. */
export function pathThrough(points: readonly Point[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"} ${round(p.x)} ${round(p.y)}`).join(" ");
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/** The point halfway along the line, by length; where a flow's label goes. */
export function halfway(points: readonly Point[]): Point {
  return pointAlong(points, 0.5);
}

/** The point the given fraction of the way along the line, by length. */
export function pointAlong(points: readonly Point[], fraction: number): Point {
  const first = points[0];
  if (first === undefined) return { x: 0, y: 0 };
  const lengths = points.slice(1).map((p, i) => distance(points[i] as Point, p));
  let remaining = lengths.reduce((a, b) => a + b, 0) * fraction;
  for (const [i, length] of lengths.entries()) {
    const a = points[i] as Point;
    const b = points[i + 1] as Point;
    if (remaining <= length && length > 0) {
      const t = remaining / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    remaining -= length;
  }
  return first;
}

export function contains(rect: Rect, point: Point): boolean {
  return point.x > rect.x && point.x < rect.x + rect.width && point.y > rect.y && point.y < rect.y + rect.height;
}

/** Where the ray from a point inside the rectangle, going the given way, leaves it. */
function exitPoint(rect: Rect, from: Point, way: Point): Point {
  const along = (start: number, low: number, size: number, step: number) =>
    step > 0 ? (low + size - start) / step : step < 0 ? (low - start) / step : Infinity;
  const t = Math.min(along(from.x, rect.x, rect.width, way.x), along(from.y, rect.y, rect.height, way.y));
  return Number.isFinite(t) ? { x: from.x + way.x * t, y: from.y + way.y * t } : from;
}

/**
 * A straight line between two boxes, moved sideways by the offset so that several lines
 * between the same two boxes run side by side. A positive offset moves it to the left of
 * the way from `first` to `second`, whichever box the line starts at. The offset shrinks
 * when the boxes are too small to hold it.
 */
export function offsetLine(source: Rect, target: Rect, first: Rect, second: Rect, offset: number): Point[] {
  const a = center(first);
  const b = center(second);
  const length = distance(a, b);
  if (length === 0) return linePoints({ rect: source }, { rect: target }, []);
  const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  const room = (r: Rect) => Math.abs(normal.x) * r.width / 2 + Math.abs(normal.y) * r.height / 2;
  const limit = 0.8 * Math.min(room(source), room(target));
  const shift = Math.max(-limit, Math.min(limit, offset));
  const s = center(source);
  const t = center(target);
  const from = { x: s.x + normal.x * shift, y: s.y + normal.y * shift };
  const to = { x: t.x + normal.x * shift, y: t.y + normal.y * shift };
  const way = { x: to.x - from.x, y: to.y - from.y };
  return [exitPoint(source, from, way), exitPoint(target, to, { x: -way.x, y: -way.y })];
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
