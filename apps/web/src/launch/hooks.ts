// What the screens read and call about saving and the launch (docs/SPEC.md section
// 3.9): the save status, a takeover, sending again after signing in, reloading an
// out-of-sync project, giving up editing before signing out, and the course the app was
// launched for.
import { useSyncExternalStore } from "react";
import type { TakeOverResult } from "../saving/api.ts";
import type { SaveStatus } from "../saving/queue.ts";
import { activeLaunch } from "./boot.ts";

export type { SaveState, SaveStatus } from "../saving/queue.ts";

/** The save status, re-rendering as it changes. */
export function useSaveStatus(): SaveStatus {
  const launch = activeLaunch();
  return useSyncExternalStore(launch.subscribe, launch.status);
}

/** Takes editing from another tab and shows the saved project. */
export function takeOver(): Promise<TakeOverResult["kind"]> {
  return activeLaunch().takeOver();
}

/** Sends the waiting changes again after signing in, or opens the project again if it never opened. */
export function retry(): Promise<void> {
  return activeLaunch().retry();
}

/** Gives up the lease and reloads the page, which opens the saved project. */
export function reloadProject(): void {
  activeLaunch().reloadProject();
}

/** Stops the heartbeat and gives up the lease if this tab holds it, leaving the page as it is. */
export function releaseEditing(): Promise<void> {
  return activeLaunch().releaseEditing();
}

/** The course the app was launched for, or null for a password account's own project. */
export function courseId(): string | null {
  return activeLaunch().courseId;
}
