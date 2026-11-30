// The canvas view of the diagram named in the route (docs/SPEC.md section 3.5). The frame
// shows this only for a diagram the project has.
import { useNavigate, useParams } from "react-router";
import { diagramPathname, FOCUS_HEADING } from "../frame/view.ts";
import { dispatch, useDocument } from "../store/hooks.ts";
import { CanvasTools } from "./CanvasTools.tsx";

export function CanvasScreen() {
  const { diagramId = "" } = useParams();
  const doc = useDocument();
  const navigate = useNavigate();
  return (
    <CanvasTools
      // A new diagram starts afresh: fitted to the view, with nothing selected or moving.
      key={diagramId}
      doc={doc}
      diagramId={diagramId}
      dispatch={dispatch}
      onOpenDiagram={(id) => void navigate(diagramPathname(id, "canvas"), { state: FOCUS_HEADING })}
    />
  );
}
