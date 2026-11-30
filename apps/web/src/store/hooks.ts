import type { ProjectDocument } from "@diagramble/model";
import { useSyncExternalStore } from "react";
import { store } from "./store.ts";

export { dispatch } from "./store.ts";

export function useDocument(): ProjectDocument {
  return useSyncExternalStore(store.subscribe, () => store.getSession().doc);
}

export function useCanUndo(): boolean {
  return useSyncExternalStore(store.subscribe, () => store.getSession().undo.length > 0);
}

export function useCanRedo(): boolean {
  return useSyncExternalStore(store.subscribe, () => store.getSession().redo.length > 0);
}
