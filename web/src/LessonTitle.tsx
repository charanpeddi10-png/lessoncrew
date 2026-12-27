import type { Mark } from "./scene.ts";

const STEPS = ["Written", "Checked", "Built"];
/** How many of the three steps are really finished. A script with mistakes is not a finished script. */
const FINISHED: Record<Mark, number> = { facts: 0, marked: 0, written: 1, passed: 2, reel: 3 };

/** The lesson's title. It starts as an outline and is coloured in as each agent finishes. */
export function LessonTitle({ topic, mark }: { topic: string; mark: Mark }) {
  const finished = FINISHED[mark];
  return (
    <div className="lesson-title">
      <h2><b aria-hidden="true">{topic}</b><span style={{ backgroundSize: `${(finished / STEPS.length) * 100}% 100%` }}>{topic}</span></h2>
      <p>{STEPS.map((step, i) => <span key={step} className={i < finished ? "done" : ""}>{i < finished ? "✓ " : ""}{step}{i >= finished && <span className="hidden"> not yet</span>}</span>)}{mark === "marked" && <span className="down">✗ Sent back to correct</span>}</p>
    </div>
  );
}
