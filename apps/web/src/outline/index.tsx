import { useNavigate, useParams } from "react-router";
import { diagramPathname, FOCUS_HEADING } from "../frame/view.ts";
import { useDocument, dispatch } from "../store/hooks.ts";
import { newId } from "../store/ids.ts";
import { Outline } from "./Outline.tsx";
import "./outline.css";

export function OutlineScreen() {
  const { diagramId = "" } = useParams();
  const doc = useDocument();
  const navigate = useNavigate();
  return (
    <Outline
      key={diagramId}
      doc={doc}
      diagramId={diagramId}
      dispatch={dispatch}
      makeId={newId}
      onOpenDiagram={(id) => void navigate(diagramPathname(id, "outline"), { state: FOCUS_HEADING })}
    />
  );
}
