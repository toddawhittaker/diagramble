// The zoom control in the canvas's bottom left corner (docs/mockups/BRIEFS.md section 3):
// zoom out, the zoom as a percentage, zoom in.
import { Panel, useReactFlow, useViewport } from "@xyflow/react";
import { Button } from "react-aria-components";

export function ZoomControl() {
  const { zoomIn, zoomOut } = useReactFlow();
  const { zoom } = useViewport();
  return (
    <Panel position="bottom-left" className="zoom-control" role="group" aria-label="Zoom">
      <Button className="zoom-button" aria-label="Zoom out" onPress={() => void zoomOut()}>
        −
      </Button>
      <span className="zoom-level">{Math.round(zoom * 100)}%</span>
      <Button className="zoom-button" aria-label="Zoom in" onPress={() => void zoomIn()}>
        +
      </Button>
    </Panel>
  );
}
