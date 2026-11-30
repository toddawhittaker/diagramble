// The drawing beside each tool's label in the tool strip (docs/mockups/BRIEFS.md section 3).
// The symbol tools show a small copy of their Gane and Sarson symbol as the canvas draws it
// (docs/SPEC.md section 3.5); the others show a plain matching glyph. Every stroke is
// currentColor, so an icon follows its button's colour in both themes and in forced colours,
// and each is hidden from assistive technology: the label is the button's name.
import type { ReactNode } from "react";
import type { Tool } from "./tools.ts";

export type IconName = Tool | "tidy";

// Drawn on a 16-unit grid. The flows' arrowheads are closed, like the canvas's.
const DRAWINGS: Record<IconName, ReactNode> = {
  select: <path d="M4 2.5v10l2.6-2.4 1.8 4 1.8-.8-1.8-4H12z" strokeLinejoin="round" />,
  move: (
    <>
      <path d="M8 2v12M2 8h12" />
      <path d="M6.2 3.8 8 2l1.8 1.8M6.2 12.2 8 14l1.8-1.8M3.8 6.2 2 8l1.8 1.8M12.2 6.2 14 8l-1.8 1.8" strokeLinejoin="round" />
    </>
  ),
  // The canvas's process is 4 by 3 with rounded corners and a band across the top.
  process: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="M2 6h12" />
    </>
  ),
  // Closed on the left, top and bottom, open on the right, with the box for its label.
  dataStore: <path d="M14 5H2v6h12M5.5 5v6" />,
  // A plain square-cornered rectangle, 4 by 3 like the canvas's.
  externalEntity: <rect x="2" y="3" width="12" height="9" />,
  dataFlow: (
    <>
      <path d="M2 8h8.5" />
      <path d="M10 5l4 3-4 3z" fill="currentColor" strokeLinejoin="round" />
    </>
  ),
  // Dotted like the canvas's control flow.
  controlFlow: (
    <>
      <path d="M2 8h8" strokeDasharray="1.5 2" />
      <path d="M10 5l4 3-4 3z" fill="currentColor" strokeLinejoin="round" />
    </>
  ),
  // Shapes brought into line against a guide.
  tidy: (
    <>
      <path d="M2.5 2v12" />
      <rect x="5" y="3.5" width="8.5" height="3.5" />
      <rect x="5" y="9" width="5.5" height="3.5" />
    </>
  ),
};

export function ToolIcon({ name }: { name: IconName }) {
  return (
    <svg
      className="tool-icon"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      aria-hidden="true"
      focusable="false"
    >
      {DRAWINGS[name]}
    </svg>
  );
}
