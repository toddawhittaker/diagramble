import { useNavigate, useParams } from "react-router";
import { useDocument, dispatch } from "../store/hooks.ts";
import { newId } from "../store/ids.ts";
import { Outline } from "./Outline.tsx";
import "./outline.css";

export function OutlineScreen() {
  const { diagramId = "" } = useParams();
  const doc = useDocument();
  const navigate = useNavigate();
  if (doc.elements[diagramId]?.kind !== "diagram") {
    return <p>Outline: this project has no diagram at this address.</p>;
  }
  return (
    <Outline
      key={diagramId}
      doc={doc}
      diagramId={diagramId}
      dispatch={dispatch}
      makeId={newId}
      onOpenDiagram={(id) => navigate(`/diagrams/${id}/outline`)}
    />
  );
}
