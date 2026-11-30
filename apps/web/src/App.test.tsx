import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { App } from "./App.tsx";

test("App renders a main landmark", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  root.render(<App />);
  await expect.element(page.getByRole("main")).toBeInTheDocument();
  root.unmount();
  host.remove();
});
