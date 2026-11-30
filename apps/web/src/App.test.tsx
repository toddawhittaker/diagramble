import { createRoot } from "react-dom/client";
import { createMemoryRouter } from "react-router";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { App } from "./App.tsx";
import { routes } from "./routes.tsx";
import { createStore, newProjectSession } from "./store/store.ts";

test("App renders a main landmark for the route it is given", async () => {
  const router = createMemoryRouter(routes(createStore(newProjectSession())), {
    initialEntries: ["/diagrams/abc"],
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  root.render(<App router={router} />);
  await expect.element(page.getByRole("main")).toBeInTheDocument();
  root.unmount();
  host.remove();
});
