// The routes (EPIC-6.md ruling 8). `/` redirects to the top diagram's canvas and keeps the
// query string, because the Canvas launch arrives at `/?course=<id>` (docs/SPEC.md section 1).
import { replace, type RouteObject } from "react-router";
import { CanvasScreen } from "./canvas/index.tsx";
import { Frame } from "./frame/index.tsx";
import { OutlineScreen } from "./outline/index.tsx";
import { store as appStore, type Store } from "./store/store.ts";

export function routes(store: Store = appStore): RouteObject[] {
  return [
    {
      path: "/",
      Component: Frame,
      children: [
        {
          index: true,
          loader({ request }) {
            const top = store.getSession().doc.settings.topDiagramId;
            if (top === null) throw new Response("This project has no diagram to open.", { status: 404 });
            return replace(`/diagrams/${top}${new URL(request.url).search}`);
          },
        },
        { path: "diagrams/:diagramId", Component: CanvasScreen },
        { path: "diagrams/:diagramId/outline", Component: OutlineScreen },
      ],
    },
  ];
}
