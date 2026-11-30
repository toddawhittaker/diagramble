import { createRoot } from "react-dom/client";
import { act } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { useCanRedo, useCanUndo, useDocument } from "./hooks.ts";
import { dispatch, store } from "./store.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  const doc = useDocument();
  return (
    <output>
      {doc.settings.name}|{String(useCanUndo())}|{String(useCanRedo())}|{Object.keys(doc.elements).length}
    </output>
  );
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  while (store.getSession().undo.length > 0) dispatch({ type: "undo" });
  while (store.getSession().redo.length > 0) dispatch({ type: "redo" });
});

test("the hooks follow the store: edit, undo and redo", () => {
  act(() => root.render(<Probe />));
  const text = () => host.querySelector("output")?.textContent;
  expect(text()).toBe("Untitled project|false|false|2");

  const top = store.getSession().doc.settings.topDiagramId ?? "";
  act(() => {
    dispatch({
      type: "addExternalEntity",
      args: { id: "hook-e", occurrenceId: "hook-o", diagramId: top, name: "Client", x: 300, y: 0, width: 120, height: 90 },
    });
  });
  expect(text()).toBe("Untitled project|true|false|3");

  act(() => {
    dispatch({ type: "undo" });
  });
  expect(text()).toBe("Untitled project|false|true|2");

  act(() => {
    dispatch({ type: "redo" });
  });
  expect(text()).toBe("Untitled project|true|false|3");
});
