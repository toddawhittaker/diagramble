// The canvas view of the diagram named in the route (docs/SPEC.md section 3.5).
import { elementById } from "@diagramble/model";
import { useNavigate, useParams } from "react-router";
import { dispatch, useDocument } from "../store/hooks.ts";
import { DiagramCanvas } from "./DiagramCanvas.tsx";

export function CanvasScreen() {
  const { diagramId = "" } = useParams();
  const doc = useDocument();
  const navigate = useNavigate();
  if (elementById(doc, diagramId)?.kind !== "diagram") {
    return <p className="canvas-missing">This project has no such diagram.</p>;
  }
  return (
    <DiagramCanvas
      // A new diagram starts afresh: fitted to the view, with nothing selected or moving.
      key={diagramId}
      doc={doc}
      diagramId={diagramId}
      dispatch={dispatch}
      onOpenDiagram={(id) => void navigate(`/diagrams/${id}`)}
    />
  );
}
