import type { LogEntry } from "../../src/network/store.ts";
import type { JobView, StepView } from "../../src/server/view.ts";
import { flourish, handwritten } from "./handwriting.ts";

/** Wide enough for the longest agent name, so every name is written at the same size. */
const LINE = 310;
const DID = { script: "Wrote it", check: "Checked it", reel: "Built it", assist: "Helped with it" };

function Signature({ step, signature }: { step: StepView; signature: string }) {
  const name = handwritten(step.agentName);
  return (
    <li>
      <span className="hint">{DID[step.role]}</span>
      {name
        ? (
          <svg viewBox={`-10 -4 ${LINE} 180`} role="img" aria-label={step.agentName}>
            {name.strokes.map(([path, x], i) => <path key={i} d={path} transform={`translate(${x} 0)`} />)}
            <path className="flourish" d={flourish(signature, name.width)} transform="translate(0 150)" />
          </svg>
        )
        : <b>{step.agentName}</b>}
      <small className="signature">{signature.slice(0, 8)}…</small>
    </li>
  );
}

/** Who made the lesson, in their own signatures. Shown only when the whole lesson is finished and signed. */
export function SignedNote({ job, log }: { job: JobView; log: LogEntry[] }) {
  const signed = job.steps.map((step) => ({
    step,
    signature: log.findLast((e) => e.jobId === job.id && e.agentId === step.agentId && e.type === (step.role === "check" ? "checked" : "submitted"))?.sig,
  }));
  if (job.status !== "done" || signed.some((s) => !s.signature)) return null;
  const fixed = job.corrections.length;
  return (
    <section className="signed-note" aria-label="Signed lesson note">
      <h3>This lesson is signed.</h3>
      <p>{fixed === 0 ? "Every line passed the check the first time." : `${fixed} ${fixed === 1 ? "line was" : "lines were"} sent back and corrected.`}</p>
      <ul>{signed.map(({ step, signature }) => <Signature key={step.role} step={step} signature={signature!} />)}</ul>
      <p className="hint">Each squiggle is drawn from that agent's real digital signature. Another signature would give another shape.</p>
    </section>
  );
}
