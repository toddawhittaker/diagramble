import type { Id } from "@diagramble/model";
import type { CSSProperties } from "react";
import { Link } from "react-router";
import { useDocument } from "../store/hooks.ts";
import { diagramTree, type DiagramNode } from "./tree.ts";
import { diagramPathname, type DiagramView } from "./view.ts";

type Props = { current: Id | undefined; view: DiagramView };

/** The sidebar of diagrams, as a tree: each diagram sits under the one whose process it expands. */
export function Navigator({ current, view }: Props) {
  const tree = diagramTree(useDocument());
  return (
    <nav className="navigator" aria-labelledby="navigator-heading">
      <h2 id="navigator-heading" className="navigator-heading">Diagrams</h2>
      <DiagramList nodes={tree} depth={1} current={current} view={view} />
    </nav>
  );
}

function DiagramList({ nodes, depth, current, view }: Props & { nodes: DiagramNode[]; depth: number }) {
  return (
    <ul className="navigator-list">
      {nodes.map((node) => (
        <li key={node.id}>
          <Link
            className="navigator-row"
            to={diagramPathname(node.id, view)}
            aria-current={node.id === current ? "page" : undefined}
            style={{ "--depth": depth } as CSSProperties}
          >
            {node.title}
          </Link>
          {node.children.length > 0 && (
            <DiagramList nodes={node.children} depth={depth + 1} current={current} view={view} />
          )}
        </li>
      ))}
    </ul>
  );
}
