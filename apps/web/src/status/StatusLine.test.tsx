import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { StatusLine, useStatusMessage } from "./StatusLine.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let say: (text: string) => void = () => {};
function Harness() {
  const [message, setSay] = useStatusMessage();
  say = setSay;
  return <StatusLine message={message} className="status" />;
}

const host = document.createElement("div");
afterEach(() => host.replaceChildren());

// WCAG 4.1.3: a live region announces what is added to it, so the same sentence twice must
// arrive as a new node, or the second refusal is never heard.
test("the same sentence twice is put into the live region as a new node", () => {
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Harness />));
  const region = host.querySelector('[role="status"]');
  expect(region?.textContent).toBe("");
  act(() => say("That name is taken."));
  const first = region?.firstElementChild;
  expect(first?.textContent).toBe("That name is taken.");
  act(() => say("That name is taken."));
  const second = region?.firstElementChild;
  expect(second?.textContent).toBe("That name is taken.");
  expect(second).not.toBe(first);
  act(() => say(""));
  expect(region?.childElementCount).toBe(0);
  act(() => root.unmount());
});
