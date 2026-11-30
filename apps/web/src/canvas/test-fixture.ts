// A small original project for the canvas tests: a pet-grooming shop. The context
// diagram has process 0 and the Owner; level 0 has 1 Book Visit and 2 Groom Pet, a data
// store and a control flow; process 1 is expanded, so its child diagram has an
// off-diagram end and unattached ends.
import type { Command } from "@diagramble/model";
import { expandCommand } from "../store/expand.ts";
import { createStore, newProjectSession, type Store } from "../store/store.ts";

export type Shop = {
  store: Store;
  context: string;
  level0: string;
  child: string;
  ids: { process0: string; owner: string; ownerOnContext: string; book: string; bookOnLevel0: string; groom: string };
};

function counter(prefix: string): () => string {
  let n = 0;
  return () => `${prefix}${(n += 1)}`;
}

function must(store: Store, command: Command): void {
  const result = store.dispatch(command);
  if (!result.ok) throw new Error(`${command.type} was refused: ${result.message}`);
}

/** The shop with the context diagram only: process 0, the Owner and two flows. */
export function contextOnly(): Omit<Shop, "level0" | "child"> & { makeId: () => string } {
  const makeId = counter("x");
  const store = createStore(newProjectSession(counter("start")));
  const doc = store.getSession().doc;
  const context = doc.settings.topDiagramId as string;
  const process0 = Object.values(doc.elements).find((e) => e.kind === "process")?.id as string;
  must(store, { type: "rename", args: { elementId: process0, name: "Grooming Shop" } });
  must(store, {
    type: "addExternalEntity",
    args: { id: "owner", occurrenceId: "owner-c", diagramId: context, name: "Owner", x: -300, y: 0, width: 120, height: 90 },
  });
  must(store, {
    type: "addFlow",
    args: { id: "f-req", routeId: "r-req", diagramId: context, sourceId: "owner", targetId: process0, dataId: "d-req", newDataName: "Visit Request" },
  });
  must(store, {
    type: "addFlow",
    args: { id: "f-bill", routeId: "r-bill", diagramId: context, sourceId: process0, targetId: "owner", dataId: "d-bill", newDataName: "Bill" },
  });
  return {
    store, context, makeId,
    ids: { process0, owner: "owner", ownerOnContext: "owner-c", book: "book", bookOnLevel0: "book-o", groom: "groom" },
  };
}

export function shop(): Shop {
  const base = contextOnly();
  const { store, ids, makeId } = base;
  const expandZero = expandCommand(store.getSession().doc, ids.process0, makeId);
  must(store, expandZero);
  const level0 = expandZero.args.diagramId;
  must(store, {
    type: "addProcess",
    args: { id: "book", occurrenceId: "book-o", diagramId: level0, name: "Book Visit", x: 200, y: 0, width: 160, height: 120 },
  });
  must(store, {
    type: "addProcess",
    args: { id: "groom", occurrenceId: "groom-o", diagramId: level0, name: "Groom Pet", x: 200, y: 300, width: 160, height: 120 },
  });
  must(store, {
    type: "addDataStore",
    args: { id: "visits", occurrenceId: "visits-o", diagramId: level0, name: "Visits", x: 500, y: 150, width: 200, height: 56 },
  });
  must(store, {
    type: "addFlow",
    args: { id: "f-slot", routeId: "r-slot", diagramId: level0, sourceId: "book", targetId: "groom", dataId: "d-slot", newDataName: "Booked Slot" },
  });
  must(store, {
    type: "addFlow",
    args: { id: "f-ask", routeId: "r-ask", diagramId: level0, sourceId: "owner", targetId: "book", dataId: "d-req" },
  });
  must(store, {
    type: "addControlFlow",
    args: { id: "c-open", routeId: "r-open", diagramId: level0, targetId: "groom", name: "Shop Opens" },
  });
  const expandBook = expandCommand(store.getSession().doc, "book", makeId);
  must(store, expandBook);
  const child = expandBook.args.diagramId;
  return { store, context: base.context, level0, child, ids };
}

type At = { x: number; y: number };

/** The centre of an element on screen. */
export function centre(element: Element): At {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * A mouse drag between two points on screen, each event sent to what is under the pointer,
 * with a frame between moves so the canvas can draw what the drag changed.
 */
export async function drag(start: At, end: At): Promise<void> {
  const mouse = (type: string, at: At) =>
    (document.elementFromPoint(at.x, at.y) ?? document.body).dispatchEvent(new MouseEvent(type, {
      bubbles: true, cancelable: true, view: window, button: 0, buttons: type === "mouseup" ? 0 : 1,
      clientX: at.x, clientY: at.y,
    }));
  mouse("mousedown", start);
  for (let step = 1; step <= 8; step += 1) {
    mouse("mousemove", { x: start.x + ((end.x - start.x) * step) / 8, y: start.y + ((end.y - start.y) * step) / 8 });
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  mouse("mouseup", end);
}
