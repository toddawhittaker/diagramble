// The menu a right-click, a long press or the menu keys open on the canvas (docs/SPEC.md
// section 4.1): on a symbol, or on the empty canvas. An item the model refuses here says it
// is not available, with the model's reason, so the student learns why before trying it; it
// stays reachable with the arrow keys, and choosing it says the reason in the status line.
import { useRef } from "react";
import { createPortal } from "react-dom";
import { Menu, MenuItem, Popover, Text } from "react-aria-components";
import type { Point } from "./geometry.ts";

export type MenuEntry = {
  id: string;
  label: string;
  /** Why the model refuses the item here; unset when it can be used. */
  refusal?: string;
};

type Props = {
  label: string;
  at: Point;
  entries: MenuEntry[];
  onAction: (id: string) => void;
  /** The menu closed without an action: Escape, Tab, or a press outside it. */
  onDismiss: () => void;
};

export function CanvasMenu({ label, at, entries, onAction, onDismiss }: Props) {
  const anchor = useRef<HTMLSpanElement>(null);
  return (
    <>
      {/* A point to open at, on the page itself: the canvas contains its layout, which
          would otherwise hold a fixed position inside it. */}
      {createPortal(<span ref={anchor} className="canvas-menu-anchor" style={{ left: at.x, top: at.y }} />, document.body)}
      <Popover
        className="canvas-menu-popover"
        aria-label={label}
        triggerRef={anchor}
        isOpen
        onOpenChange={(open) => !open && onDismiss()}
        placement="bottom start"
        offset={2}
      >
        {/* Tab leaves a menu, as it leaves the browser's own: the menu closes and the
            focus goes back where it opened. */}
        <div
          onKeyDownCapture={(event) => {
            if (event.key !== "Tab") return;
            event.preventDefault();
            event.stopPropagation();
            onDismiss();
          }}
        >
          <Menu
            className="canvas-menu"
            aria-label={label}
            autoFocus="first"
            onAction={(key) => onAction(String(key))}
          >
            {entries.map((entry) => (
              <MenuItem
                key={entry.id}
                id={entry.id}
                textValue={entry.label}
                className={entry.refusal === undefined ? "canvas-menu-item" : "canvas-menu-item is-refused"}
              >
                <Text slot="label">
                  {entry.label}
                  {entry.refusal !== undefined && <span className="visually-hidden">, not available</span>}
                </Text>
                {entry.refusal !== undefined && <Text slot="description">{entry.refusal}</Text>}
              </MenuItem>
            ))}
          </Menu>
        </div>
      </Popover>
    </>
  );
}
