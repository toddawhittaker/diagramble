// The whole-project findings list (docs/SPEC.md sections 2 and 5.1): every finding the rules
// report, in the rules' own order, each with its message, reason and fix. It is worked out
// from the document on each change and says nothing aloud, so a student typing is not
// interrupted by a list that changes under them.
import { describeFinding, getFindings, type Severity } from "@diagramble/rules";
import { useId, useMemo } from "react";
import { useDocument } from "../store/hooks.ts";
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

export function FindingsList() {
  const doc = useDocument();
  const findings = useMemo(
    () => getFindings(doc).map((finding) => ({ finding, text: describeFinding(finding) })),
    [doc],
  );
  const headingId = useId();

  return (
    <section className="findings" aria-labelledby={headingId}>
      <h2 id={headingId} className="findings-heading">
        Findings <span className="findings-count">{findings.length}</span>
      </h2>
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
    </section>
  );
}
