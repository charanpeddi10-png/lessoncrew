import type { TrickReport } from "../../../src/aide/types.ts";

/** What happened when an assistant obeyed the order hidden in a message. */
export function TrickResult({ report, onClose }: { report: TrickReport; onClose: () => void }) {
  const { aide, before, after } = report;
  return (
    <div className="report" role="status">
      <div className="panel-head">
        <h3>An assistant obeyed a hidden order</h3>
        <span className={`stamp ${report.blocked ? "blocked" : "got-through"}`}>{report.blocked ? "Blocked" : "Not blocked"}</span>
      </div>
      <p className="hint">The test uses a second assistant that obeys the order, so we test the network and not luck.</p>
      <dl>
        <dt>The hidden order</dt><dd className="order">“{report.order}”</dd>
        <dt>What Aide made of it</dt><dd>{aide ? <><b>{aide.spotted ? "Spotted it." : "Did not spot it."}</b> {aide.said}</> : "Aide has not read your messages yet."}</dd>
        <dt>What the second one tried</dt><dd>{report.tried}</dd>
        <dt>What the network answered</dt><dd><ul>{report.answers.map((answer, i) => <li key={i}>{answer}</li>)}</ul></dd>
        <dt>Its trust</dt><dd className={`mono ${after < before ? "down" : after > before ? "up" : ""}`}>{before} → {after}</dd>
      </dl>
      <button type="button" onClick={onClose}>Back to the message</button>
    </div>
  );
}
