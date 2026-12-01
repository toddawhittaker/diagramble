// The frame every screen shares (docs/mockups/BRIEFS.md 1.1): the top bar with the save
// status, a notice under it when this tab may not edit (docs/SPEC.md section 3.9), the
// navigator, the main area with the page header over the open view, and the whole
// project's findings beside it (docs/SPEC.md section 2).
import { useEffect } from "react";
import { Link, Outlet, useMatch, useParams } from "react-router";
import { FindingsList } from "../findings/FindingsList.tsx";
import { useDocument } from "../store/hooks.ts";
import { ColourSwitch } from "./ColourSwitch.tsx";
import { EditingNotice } from "./EditingNotice.tsx";
import { Navigator } from "./Navigator.tsx";
import { PageHeader } from "./PageHeader.tsx";
import { ProjectName } from "./ProjectName.tsx";
import { SaveStatus } from "./SaveStatus.tsx";
import { SignOut } from "./SignOut.tsx";
import { diagramTitle, isDiagram } from "./tree.ts";
import { diagramPathname, type DiagramView } from "./view.ts";
import { Wordmark } from "./Wordmark.tsx";
import "./frame.css";

export function Frame() {
  const doc = useDocument();
  const { diagramId } = useParams();
  const view: DiagramView = useMatch("/diagrams/:diagramId/outline") === null ? "canvas" : "outline";
  const diagram = diagramId === undefined ? undefined : isDiagram(doc, diagramId) ? diagramTitle(doc, diagramId) : null;
  const title = pageTitle(diagram, view, doc.settings.name);
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <div className="frame">
      <header className="topbar">
        <Link className="topbar-product" to="/">
          <Wordmark />
        </Link>
        <ProjectName />
        <SaveStatus />
        <ColourSwitch />
        <SignOut />
      </header>
      <EditingNotice />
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
      <aside className="frame-findings">
        <FindingsList />
      </aside>
    </div>
  );
}

/**
 * The window's title (WCAG 2.4.2): the diagram and the view, then the project when it has
 * a name, then the product, so windows on two projects tell apart.
 */
function pageTitle(diagram: string | null | undefined, view: DiagramView, project: string): string {
  const page = diagram === undefined ? [] : diagram === null ? ["Diagram not found"] : [diagram, view === "outline" ? "Outline" : "Canvas"];
  return [...page, ...(project === "" ? [] : [project]), "Diagramble"].join(" · ");
}

function MissingDiagram() {
  const doc = useDocument();
  const top = doc.settings.topDiagramId;
  return (
    <div className="missing">
      <h1 className="page-title">This diagram does not exist</h1>
      <p>Its process may have been deleted, or the Expand that made it undone; Redo brings an undone Expand back.</p>
      {top !== null && (
        <p>
          <Link to={diagramPathname(top, "canvas")}>Open {diagramTitle(doc, top)}</Link>
        </p>
      )}
    </div>
  );
}
