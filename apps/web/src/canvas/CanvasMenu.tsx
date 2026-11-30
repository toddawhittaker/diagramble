// The menu a right-click, a long press or the menu keys open on the canvas (docs/SPEC.md
// section 4.1): on a symbol, or on the empty canvas. An item the model refuses here is shown
// disabled with the model's reason, so the student learns why before trying it.
import { useRef } from "react";
import { createPortal } from "react-dom";
import { Menu, MenuItem, Popover, Text } from "react-aria-components";
import type { Point } from "./geometry.ts";

export type MenuEntry = {
  id: string;
  label: string;
  /** Why the item cannot be used here; set only when it is disabled. */
  refusal?: string;
};

type Props = {
  label: string;
  at: Point;
  entries: MenuEntry[];
  onAction: (id: string) => void;
  /** The menu closed without an action: Escape, or a press outside it. */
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
        triggerRef={anchor}
        isOpen
        onOpenChange={(open) => !open && onDismiss()}
        placement="bottom start"
        offset={2}
      >
        <Menu
          className="canvas-menu"
          aria-label={label}
          autoFocus="first"
          disabledKeys={entries.filter((e) => e.refusal !== undefined).map((e) => e.id)}
          onAction={(key) => onAction(String(key))}
        >
          {entries.map((entry) => (
            <MenuItem key={entry.id} id={entry.id} textValue={entry.label} className="canvas-menu-item">
              <Text slot="label">{entry.label}</Text>
              {entry.refusal !== undefined && <Text slot="description">{entry.refusal}</Text>}
            </MenuItem>
          ))}
        </Menu>
      </Popover>
    </>
  );
}
