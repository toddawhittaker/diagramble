// Light and dark mode (docs/mockups/STYLES.md, "Chosen"): the system setting first, then
// the student's own choice, kept in this browser only.
import { useSyncExternalStore } from "react";

export type ColourMode = "light" | "dark";

const storageKey = "diagramble.colour-mode";
const darkQuery = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();

function stored(): ColourMode | null {
  try {
    const value = localStorage.getItem(storageKey);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function system(): ColourMode {
  return matchMedia(darkQuery).matches ? "dark" : "light";
}

let chosen = stored();

/** The mode on screen: the student's choice, or the system's. */
export function colourMode(): ColourMode {
  return chosen ?? system();
}

function notify(): void {
  for (const listener of [...listeners]) listener();
}

/** Puts the student's choice on the root element; CSS follows the system without one. */
export function showColourMode(): void {
  if (chosen === null) delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = chosen;
}

export function setColourMode(mode: ColourMode): void {
  chosen = mode;
  try {
    localStorage.setItem(storageKey, mode);
  } catch {
    // The choice still holds until the page closes.
  }
  showColourMode();
  notify();
}

function subscribe(listener: () => void): () => void {
  const media = matchMedia(darkQuery);
  listeners.add(listener);
  media.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    media.removeEventListener("change", listener);
  };
}

/** The mode on screen, for what CSS variables cannot reach, such as React Flow's colorMode. */
export function useColourMode(): ColourMode {
  return useSyncExternalStore(subscribe, colourMode);
}
