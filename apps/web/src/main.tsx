import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { App } from "./App.tsx";
import { boot } from "./launch/boot.ts";
import { routes } from "./routes.tsx";
import "./theme/index.ts";

const root = document.getElementById("root");
if (root === null) {
  throw new Error("index.html has no #root element");
}
const { basename } = await boot();
createRoot(root).render(
  <StrictMode>
    <App router={createBrowserRouter(routes(), { basename })} />
  </StrictMode>,
);
