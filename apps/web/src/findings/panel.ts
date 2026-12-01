// The findings panel's size and fold, kept in this browser only (docs/SPEC.md section 2).
// Beside the main area the panel has a width; under it, in a narrow window, a height. The
// bounds leave the canvas room in both, and a stored size outside them yields to them.

export type PanelPrefs = { width: number; height: number; folded: boolean };

export type Bounds = { min: number; max: number };

/** Beside the main area once the window is at least this wide, as in frame.css. */
export const BESIDE_FROM = 1100;

/** One arrow key's step, in pixels. */
export const STEP = 16;

export const DEFAULT_PREFS: PanelPrefs = { width: 320, height: 224, folded: false };

const storageKey = "diagramble.findings-panel";

// The navigator's width, and the room the main area keeps beside or above the panel.
const NAV_W = 240;
const MAIN_W = 480;
const MAIN_H = 400;

const WIDTH_MIN = 240;
const WIDTH_MAX = 640;
const HEIGHT_MIN = 128;

/** The widths the panel may take beside the main area in a window `windowWidth` wide. */
export function widthBounds(windowWidth: number): Bounds {
  return { min: WIDTH_MIN, max: Math.max(WIDTH_MIN, Math.min(WIDTH_MAX, windowWidth - NAV_W - MAIN_W)) };
}

/** The heights the panel may take under the main area in a window `windowHeight` high. */
export function heightBounds(windowHeight: number): Bounds {
  return { min: HEIGHT_MIN, max: Math.max(HEIGHT_MIN, windowHeight - MAIN_H) };
}

export function clamp(value: number, { min, max }: Bounds): number {
  return Math.round(Math.min(max, Math.max(min, value)));
}

/**
 * The size a key gives the panel, or null for a key the separator ignores. The separator
 * sits on the panel's inner edge, so moving it away from the panel (left beside the main
 * area, up under it) makes the panel larger.
 */
export function sizeForKey(key: string, size: number, bounds: Bounds, beside: boolean): number | null {
  const grow = beside ? "ArrowLeft" : "ArrowUp";
  const shrink = beside ? "ArrowRight" : "ArrowDown";
  if (key === grow) return clamp(size + STEP, bounds);
  if (key === shrink) return clamp(size - STEP, bounds);
  if (key === "Home") return bounds.min;
  if (key === "End") return bounds.max;
  return null;
}

/**
 * The size a click on the separator gives the panel: the largest the window allows, or the
 * default once it is there (WCAG 2.5.7, a single pointer resizes without dragging).
 */
export function sizeForClick(size: number, bounds: Bounds, beside: boolean): number {
  return size >= bounds.max ? clamp(beside ? DEFAULT_PREFS.width : DEFAULT_PREFS.height, bounds) : bounds.max;
}

function isSize(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** The stored size and fold, or the defaults where nothing usable is stored. */
export function readPrefs(): PanelPrefs {
  let raw: string | null;
  try {
    raw = localStorage.getItem(storageKey);
  } catch {
    return DEFAULT_PREFS;
  }
  let stored: Partial<Record<keyof PanelPrefs, unknown>>;
  try {
    stored = raw === null ? {} : (JSON.parse(raw) as typeof stored) ?? {};
  } catch {
    return DEFAULT_PREFS;
  }
  return {
    width: isSize(stored.width) ? stored.width : DEFAULT_PREFS.width,
    height: isSize(stored.height) ? stored.height : DEFAULT_PREFS.height,
    folded: typeof stored.folded === "boolean" ? stored.folded : DEFAULT_PREFS.folded,
  };
}

export function writePrefs(prefs: PanelPrefs): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(prefs));
  } catch {
    // The size and fold still hold until the page closes.
  }
}
