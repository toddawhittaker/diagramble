// The whole-project findings list (docs/SPEC.md sections 2 and 5.1): every finding the rules
// report, in the rules' own order, each with its message, reason and fix. It is worked out
// from the document on each change and says nothing aloud, so a student typing is not
// interrupted by a list that changes under them.
//
// The list is a panel beside the main area, or under it in a narrow window. Its heading
// folds it to a strip that keeps the count, and a separator on its inner edge resizes it
// by keyboard, by dragging, or by a click that switches between the default and the largest
// size; the size and the fold are kept in this browser (./panel.ts).
import { describeFinding, getFindings, type Severity } from "@diagramble/rules";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components";
import { useDocument } from "../store/hooks.ts";
import { BESIDE_FROM, clamp, heightBounds, readPrefs, sizeForClick, sizeForKey, widthBounds, writePrefs } from "./panel.ts";
import "./findings.css";

const WORDS: Record<Severity, string> = { error: "Error", warning: "Warning" };

// The marks of docs/mockups/BRIEFS.md section 1.2: a shape as well as a colour, so the
// severity never rests on colour alone. The word beside the mark carries the meaning.
function Mark({ kind }: { kind: Severity | "ok" }) {
  return (
    <svg className={`finding-glyph finding-glyph-${kind}`} width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      {kind === "error" && (
        <>
          <circle cx="8" cy="8" r="8" fill="var(--error)" />
          <rect x="7" y="3.4" width="2" height="6" rx="0.6" fill="var(--on-error)" />
          <circle cx="8" cy="11.9" r="1.2" fill="var(--on-error)" />
        </>
      )}
      {kind === "warning" && (
        <>
          <path d="M8 0.8 15.8 15H0.2Z" fill="var(--warning)" stroke="var(--warning)" strokeWidth="0.8" strokeLinejoin="round" />
          <rect x="7.1" y="5.4" width="1.8" height="5" rx="0.5" fill="var(--on-warning)" />
          <circle cx="8" cy="12.5" r="1.1" fill="var(--on-warning)" />
        </>
      )}
      {kind === "ok" && (
        <path d="M2 8.6 6.2 13 14 3.4" fill="none" stroke="var(--ok)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

function onResize(listener: () => void): () => void {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}

export function FindingsList() {
  const doc = useDocument();
  const findings = useMemo(
    () => getFindings(doc).map((finding) => ({ finding, text: describeFinding(finding) })),
    [doc],
  );
  const headingId = useId();
  const bodyId = useId();
  const [prefs, setPrefs] = useState(readPrefs);
  useEffect(() => writePrefs(prefs), [prefs]);

  const windowWidth = useSyncExternalStore(onResize, () => window.innerWidth);
  const windowHeight = useSyncExternalStore(onResize, () => window.innerHeight);
  const beside = windowWidth >= BESIDE_FROM;
  const bounds = beside ? widthBounds(windowWidth) : heightBounds(windowHeight);
  const size = clamp(beside ? prefs.width : prefs.height, bounds);

  function resize(next: number): void {
    setPrefs((before) => (beside ? { ...before, width: next } : { ...before, height: next }));
  }

  function onKeyDown(event: KeyboardEvent): void {
    const next = sizeForKey(event.key, size, bounds, beside);
    if (next === null) return;
    event.preventDefault();
    resize(next);
  }

  // The drag is followed on the window, so it holds when the pointer leaves the edge. A press
  // that never moves is a click; any movement makes it a drag, even one that comes back.
  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    const start = beside ? event.clientX : event.clientY;
    let dragged = false;
    const move = (to: globalThis.PointerEvent) => {
      const at = beside ? to.clientX : to.clientY;
      if (at === start && !dragged) return;
      dragged = true;
      resize(clamp(size + start - at, bounds));
    };
    const up = () => {
      if (!dragged) resize(sizeForClick(size, bounds, beside));
      end();
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
  }

  return (
    <aside
      className="findings"
      aria-labelledby={headingId}
      data-place={beside ? "beside" : "under"}
      data-folded={prefs.folded || undefined}
      style={{ "--findings-size": `${size}px` } as CSSProperties}
    >
      {!prefs.folded && (
        <div
          className="findings-resize"
          role="separator"
          tabIndex={0}
          aria-label="Findings size"
          aria-controls={bodyId}
          aria-orientation={beside ? "vertical" : "horizontal"}
          aria-valuenow={size}
          aria-valuemin={bounds.min}
          aria-valuemax={bounds.max}
          aria-valuetext={`${size} pixels ${beside ? "wide" : "tall"}`}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
        />
      )}
      <h2 id={headingId} className="findings-heading">
        <Button
          className="findings-toggle"
          aria-expanded={!prefs.folded}
          aria-controls={bodyId}
          onPress={() => setPrefs((before) => ({ ...before, folded: !before.folded }))}
        >
          <svg className="findings-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Findings <span className="findings-count">{findings.length}</span>
        </Button>
      </h2>
      {/* Focusable, so a keyboard can scroll it in every browser. */}
      <div id={bodyId} className="findings-body" tabIndex={0} hidden={prefs.folded}>
        {findings.length === 0 ? (
          <p className="findings-none">
            <Mark kind="ok" />
            No findings. The project passes every rule.
          </p>
        ) : (
          <ol className="findings-list">
            {findings.map(({ finding, text }, index) => (
              // The rows hold no state, and a finding has no id of its own, so its place is its key.
              <li key={index} className="finding">
                <p className="finding-tags">
                  <span className={`finding-severity finding-severity-${finding.severity}`}>
                    <Mark kind={finding.severity} />
                    {WORDS[finding.severity]}
                  </span>{" "}
                  <span className="finding-rule">{finding.ruleId}</span>
                </p>
                <p className="finding-message">{text.message}</p>
                <dl className="finding-detail">
                  <dt>Why</dt>
                  <dd>{text.reason}</dd>
                  <dt>How to fix</dt>
                  <dd>{text.fix}</dd>
                </dl>
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  );
}
