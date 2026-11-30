// The frame every screen shares (docs/mockups/BRIEFS.md 1.1): the top bar, the navigator,
// and the main area with the page header over the open view.
import { Link, Outlet, useMatch, useParams } from "react-router";
import { useDocument } from "../store/hooks.ts";
import { ColourSwitch } from "./ColourSwitch.tsx";
import { Navigator } from "./Navigator.tsx";
import { PageHeader } from "./PageHeader.tsx";
import { diagramTitle, isDiagram } from "./tree.ts";
import { diagramPathname, type DiagramView } from "./view.ts";
import { Wordmark } from "./Wordmark.tsx";
import "./frame.css";

export function Frame() {
  const doc = useDocument();
  const { diagramId } = useParams();
  const view: DiagramView = useMatch("/diagrams/:diagramId/outline") === null ? "canvas" : "outline";
  return (
    <div className="frame">
      <header className="topbar">
        <Link className="topbar-product" to="/">
          <Wordmark />
        </Link>
        <span className="topbar-project">{doc.settings.name}</span>
        <ColourSwitch />
      </header>
      <Navigator current={diagramId} view={view} />
      <main className="frame-main">
        {diagramId === undefined ? (
          <Outlet />
        ) : isDiagram(doc, diagramId) ? (
          <>
            <PageHeader diagramId={diagramId} view={view} />
            <div className="frame-view">
              <Outlet />
            </div>
          </>
        ) : (
          <MissingDiagram />
        )}
      </main>
    </div>
  );
}

function MissingDiagram() {
  const doc = useDocument();
  const top = doc.settings.topDiagramId;
  return (
    <div className="missing">
      <h1 className="page-title">This diagram does not exist</h1>
      <p>The link may be out of date, or the diagram was deleted.</p>
      {top !== null && (
        <p>
          <Link to={diagramPathname(top, "canvas")}>Open {diagramTitle(doc, top)}</Link>
        </p>
      )}
    </div>
  );
}
