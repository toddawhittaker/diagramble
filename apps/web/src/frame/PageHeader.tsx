import type { Id } from "@diagramble/model";
import { useEffect, useRef } from "react";
import { Button } from "react-aria-components";
import { Link, useLocation } from "react-router";
import { dispatch, useCanRedo, useCanUndo, useDocument } from "../store/hooks.ts";
import { diagramPath, diagramTitle } from "./tree.ts";
import { diagramPathname, wantsHeadingFocus, type DiagramView } from "./view.ts";

type Props = { diagramId: Id; view: DiagramView };

/** The strip above a diagram (BRIEFS 1.1, 3): breadcrumb, title, the view switch, Undo and Redo. */
export function PageHeader({ diagramId, view }: Props) {
  const doc = useDocument();
  const path = diagramPath(doc, diagramId);
  const heading = useRef<HTMLHeadingElement>(null);
  const location = useLocation();
  // After Expand or Open diagram the old view is gone, so the focus starts again at the new
  // page's heading rather than at the top of the document (WCAG 2.4.3).
  useEffect(() => {
    if (wantsHeadingFocus(location.state)) heading.current?.focus();
  }, [location.key, location.state]);
  return (
    <div className="page-header">
      <div className="page-header-text">
        <nav aria-label="Breadcrumb">
          <ol className="breadcrumb">
            {path.map((id) => (
              <li key={id}>
                {id === diagramId ? (
                  <span aria-current="page">{diagramTitle(doc, id)}</span>
                ) : (
                  <Link to={diagramPathname(id, view)}>{diagramTitle(doc, id)}</Link>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <h1 className="page-title" ref={heading} tabIndex={-1}>{diagramTitle(doc, diagramId)}</h1>
      </div>
      <div className="page-header-controls">
        <nav aria-label="View" className="switch">
          <ViewLink diagramId={diagramId} view="canvas" current={view}>Canvas</ViewLink>
          <ViewLink diagramId={diagramId} view="outline" current={view}>Outline</ViewLink>
        </nav>
        <UndoRedo />
      </div>
    </div>
  );
}

function ViewLink({ diagramId, view, current, children }: { diagramId: Id; view: DiagramView; current: DiagramView; children: string }) {
  return (
    <Link className="switch-option" to={diagramPathname(diagramId, view)} aria-current={view === current ? "page" : undefined}>
      {children}
    </Link>
  );
}

function UndoRedo() {
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();
  return (
    <div className="undo-redo">
      <Button className="btn" isDisabled={!canUndo} onPress={() => dispatch({ type: "undo" })}>Undo</Button>
      <Button className="btn" isDisabled={!canRedo} onPress={() => dispatch({ type: "redo" })}>Redo</Button>
    </div>
  );
}
