import { describe, expect, test } from "vitest";
import {
  boundingBox, center, clipToRect, CONTROL_FLOW_OFFSET, CONTROL_FLOW_SPREAD, controlFlowStart, END_MARGIN,
  contains, freeEndSpot, linePoints, offsetLine, PARALLEL_GAP, pointAlong, nearestSide, NOTE_SIZE, pathThrough, rectAround, STACK_GAP, UNATTACHED_SIZE,
  type Rect,
} from "./geometry.ts";

const box: Rect = { x: 100, y: 50, width: 400, height: 300 };

describe("boundingBox", () => {
  test("holds every rectangle", () => {
    expect(boundingBox([
      { x: 10, y: 20, width: 30, height: 40 },
      { x: -5, y: 100, width: 10, height: 10 },
    ])).toEqual({ x: -5, y: 20, width: 45, height: 90 });
  });

  test("is an empty box at the origin when there is nothing to hold", () => {
    expect(boundingBox([])).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

test("rectAround centres a rectangle on a point", () => {
  expect(center(rectAround({ x: 7, y: 9 }, 20, 10))).toEqual({ x: 7, y: 9 });
});

describe("nearestSide", () => {
  test("picks the side of the box nearest the point", () => {
    expect(nearestSide(box, { x: 120, y: 200 })).toBe("left");
    expect(nearestSide(box, { x: 480, y: 200 })).toBe("right");
    expect(nearestSide(box, { x: 300, y: 60 })).toBe("top");
    expect(nearestSide(box, { x: 300, y: 340 })).toBe("bottom");
  });

  test("on a tie, prefers left, then right, then top", () => {
    expect(nearestSide({ x: 0, y: 0, width: 100, height: 100 }, { x: 50, y: 50 })).toBe("left");
    expect(nearestSide({ x: 0, y: 0, width: 100, height: 40 }, { x: 50, y: 20 })).toBe("top");
  });
});

// SPEC.md 3.5: an off-diagram end is a note outside the symbols' box, on the side facing
// the attached end; an unattached end sits at the diagram's edge.
describe("freeEndSpot", () => {
  const reference = { x: 150, y: 120 };

  test("puts a note outside the box, level with the reference point", () => {
    const spot = freeEndSpot(box, "left", reference, "offDiagram", 0);
    expect(spot).toEqual({ x: box.x - 2 * END_MARGIN - UNATTACHED_SIZE - NOTE_SIZE.width / 2, y: 120 });
    const note = rectAround(spot, NOTE_SIZE.width, NOTE_SIZE.height);
    expect(note.x + note.width).toBeLessThan(box.x);
  });

  test("puts the end outside each side of the box", () => {
    const right = freeEndSpot(box, "right", reference, "offDiagram", 0);
    expect(right.x - NOTE_SIZE.width / 2).toBeGreaterThan(box.x + box.width);
    const top = freeEndSpot(box, "top", reference, "offDiagram", 0);
    expect(top).toEqual({ x: 150, y: box.y - 2 * END_MARGIN - UNATTACHED_SIZE - NOTE_SIZE.height / 2 });
    const bottom = freeEndSpot(box, "bottom", reference, "unattached", 0);
    expect(bottom).toEqual({ x: 150, y: box.y + box.height + END_MARGIN + UNATTACHED_SIZE / 2 });
  });

  test("an unattached end sits at the box's edge, clear of a note beyond it", () => {
    for (const side of ["left", "right", "top", "bottom"] as const) {
      const dot = rectAround(freeEndSpot(box, side, reference, "unattached", 0), UNATTACHED_SIZE, UNATTACHED_SIZE);
      const note = rectAround(freeEndSpot(box, side, reference, "offDiagram", 0), NOTE_SIZE.width, NOTE_SIZE.height);
      const apart = (a: Rect, b: Rect) =>
        a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      expect(apart(dot, note)).toBe(true);
      expect(apart(dot, box)).toBe(true);
      expect(apart(note, box)).toBe(true);
    }
  });

  test("stacks later ends along the side so none hides another", () => {
    const first = freeEndSpot(box, "left", reference, "offDiagram", 0);
    const second = freeEndSpot(box, "left", reference, "offDiagram", 1);
    expect(second).toEqual({ x: first.x, y: first.y + NOTE_SIZE.height + STACK_GAP });
    const across = freeEndSpot(box, "top", reference, "unattached", 1);
    expect(across.x).toBe(reference.x + NOTE_SIZE.width + STACK_GAP);
  });
});

describe("controlFlowStart", () => {
  const process: Rect = { x: 0, y: 200, width: 160, height: 120 };

  test("is a fixed offset above the middle of its process", () => {
    expect(controlFlowStart(process, 0, 1)).toEqual({ x: 80, y: 200 - CONTROL_FLOW_OFFSET });
  });

  test("spreads several starts evenly about the middle", () => {
    const xs = [0, 1, 2].map((i) => controlFlowStart(process, i, 3).x);
    expect(xs).toEqual([80 - CONTROL_FLOW_SPREAD, 80, 80 + CONTROL_FLOW_SPREAD]);
  });
});

describe("clipToRect", () => {
  const rect: Rect = { x: 0, y: 0, width: 100, height: 50 };

  test("meets the side the ray leaves through", () => {
    expect(clipToRect(rect, { x: 500, y: 25 })).toEqual({ x: 100, y: 25 });
    expect(clipToRect(rect, { x: 50, y: -300 })).toEqual({ x: 50, y: 0 });
    expect(clipToRect(rect, { x: 150, y: 75 })).toEqual({ x: 100, y: 50 });
  });

  test("gives the centre when the point is the centre", () => {
    expect(clipToRect(rect, { x: 50, y: 25 })).toEqual({ x: 50, y: 25 });
  });
});

describe("linePoints", () => {
  const a: Rect = { x: 0, y: 0, width: 100, height: 100 };
  const b: Rect = { x: 300, y: 0, width: 100, height: 100 };

  test("runs between the edges of two boxes", () => {
    expect(linePoints({ rect: a }, { rect: b }, [])).toEqual([{ x: 100, y: 50 }, { x: 300, y: 50 }]);
  });

  test("ends exactly at a point end", () => {
    expect(linePoints({ point: { x: 50, y: -64 } }, { rect: a }, [])).toEqual([{ x: 50, y: -64 }, { x: 50, y: 0 }]);
  });

  test("passes through the bend points, cutting each box towards its nearest bend", () => {
    const bend = { x: 50, y: 300 };
    expect(linePoints({ rect: a }, { rect: b }, [bend, { x: 350, y: 300 }])).toEqual([
      { x: 50, y: 100 }, bend, { x: 350, y: 300 }, { x: 350, y: 100 },
    ]);
  });
});

test("pathThrough draws an SVG path through the points", () => {
  expect(pathThrough([{ x: 0, y: 0 }, { x: 10.123, y: 5 }])).toBe("M 0 0 L 10.12 5");
});

describe("pointAlong at one half, where a flow's label goes", () => {
  test("is the middle of a straight line", () => {
    expect(pointAlong([{ x: 0, y: 0 }, { x: 100, y: 0 }], 0.5)).toEqual({ x: 50, y: 0 });
  });

  test("is halfway by length along a bent line", () => {
    expect(pointAlong([{ x: 0, y: 0 }, { x: 0, y: 30 }, { x: 10, y: 30 }], 0.5)).toEqual({ x: 0, y: 20 });
  });

  test("is the only point of a line with no length", () => {
    expect(pointAlong([{ x: 4, y: 4 }, { x: 4, y: 4 }], 0.5)).toEqual({ x: 4, y: 4 });
    expect(pointAlong([], 0.5)).toEqual({ x: 0, y: 0 });
  });
});

describe("pointAlong", () => {
  test("is the given fraction of the way along the line, by length", () => {
    const line = [{ x: 0, y: 0 }, { x: 0, y: 30 }, { x: 10, y: 30 }];
    expect(pointAlong(line, 0)).toEqual({ x: 0, y: 0 });
    expect(pointAlong(line, 0.75)).toEqual({ x: 0, y: 30 });
    expect(pointAlong(line, 1)).toEqual({ x: 10, y: 30 });
  });
});

test("contains is true only strictly inside the rectangle", () => {
  const rect = { x: 0, y: 0, width: 10, height: 10 };
  expect(contains(rect, { x: 5, y: 5 })).toBe(true);
  expect(contains(rect, { x: 10, y: 5 })).toBe(false);
  expect(contains(rect, { x: 5, y: -1 })).toBe(false);
});

describe("offsetLine", () => {
  const left = { x: 0, y: 0, width: 100, height: 100 };
  const right = { x: 300, y: 0, width: 100, height: 100 };

  test("moves a line sideways, staying on each box's edge", () => {
    expect(offsetLine(left, right, left, right, PARALLEL_GAP)).toEqual([
      { x: 100, y: 50 + PARALLEL_GAP }, { x: 300, y: 50 + PARALLEL_GAP },
    ]);
  });

  test("the same offset on the line back runs on the same side of the way between the boxes", () => {
    expect(offsetLine(right, left, left, right, PARALLEL_GAP)).toEqual([
      { x: 300, y: 50 + PARALLEL_GAP }, { x: 100, y: 50 + PARALLEL_GAP },
    ]);
  });

  test("shrinks an offset too big for the boxes", () => {
    const [start] = offsetLine(left, right, left, right, 500);
    expect(start?.y).toBe(90);
  });

  test("falls back to a plain line between boxes with one centre", () => {
    expect(offsetLine(left, left, left, left, 10)).toEqual([{ x: 50, y: 50 }, { x: 50, y: 50 }]);
  });
});
