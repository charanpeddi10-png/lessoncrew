import type { DeskJob } from "../../src/server/view.ts";
import type { LogEntry } from "../../src/network/store.ts";
import type { Role } from "../../src/network/types.ts";
import { DOODLE } from "./doodles.tsx";
import type { Paper } from "./scene.ts";

interface Props {
  job: DeskJob;
  paper: Paper;
  /** Who has the sheet, or null for the teacher. */
  holder: string | null;
  /** The work being done on it at this moment. */
  work: Role | null;
}

/** The lesson itself. It shows only what the log has reached, never what comes next. */
export function Sheet({ job, paper, holder, work }: Props) {
  const { mark, drafts, checks } = paper;
  const draft = mark === "facts" ? undefined : job.drafts[drafts - 1];
  const verdicts = checks >= drafts ? draft?.verdicts : null;
  const last = job.drafts[drafts - 2];
  const before = last && last.by === draft?.by ? last : undefined;
  return (
    <>
      <p className="held">{mark === "reel" ? "Finished" : holder ? `${holder} has the sheet` : "On the teacher's desk"}</p>
      <div className="sheet-photos">{job.photos.map((p, i) => <img key={p} src={`/${p}`} alt={`Photo ${i + 1}`} />)}</div>
      <div className="lines">
        {!draft && <p className="hint">{drafts > 0 ? "That script was thrown out. The next writer starts again from the facts." : "The teacher's facts"}</p>}
        <ol key={`${job.id}-${mark === "facts" ? 0 : drafts}`} className={draft ? "written" : ""}>
          {draft
            ? draft.lines.map((line, i) => {
                const verdict = verdicts?.[i];
                const fixed = before?.verdicts?.[i]?.ok === false ? before.lines[i]?.text : undefined;
                return (
                  <li key={i} className={verdict ? (verdict.ok ? "ok" : "wrong") : ""} style={{ animationDelay: `${i * 380}ms` }}>
                    <b>{verdict ? (verdict.ok ? "✓" : "✗") : i + 1}</b>
                    <svg key={verdict ? "check" : "write"} className="nib" viewBox="0 0 64 64" aria-hidden="true">{verdict ? DOODLE.check : DOODLE.script}</svg>
                    <span>
                      {fixed && fixed !== line.text && <><s>{fixed}</s><br /></>}
                      <span className="line-text">{line.text}</span>
                      {verdict?.ok === false && <small>{verdict.reason}</small>}
                    </span>
                  </li>
                );
              })
            : job.facts.map((fact, i) => <li key={fact}><b>{i + 1}</b><span>{fact}</span></li>)}
        </ol>
        {work && work !== "reel" && <svg className={`tool ${work}`} viewBox="0 0 64 64" aria-hidden="true">{DOODLE[work]}</svg>}
      </div>
      {work === "reel" && <p className="building"><svg className="doodle" viewBox="0 0 64 64" aria-hidden="true">{DOODLE.reel}</svg>Turning these lines into a video</p>}
    </>
  );
}

/** What the extra accounts said, crossed out when the network gave it no value. */
export function FakeReviews({ reviews, nameOf }: { reviews: LogEntry[]; nameOf: (id: string | null) => string }) {
  return (
    <div className="lines">
      <p className="hint">Reviews handed in</p>
      {reviews.length === 0 && <p>Waiting for the first one…</p>}
      <ol className="written">
        {reviews.map((r) => (
          <li key={r.id} className={r.trustChange > 0 ? "" : "wrong"}>
            <b>{r.trustChange > 0 ? "✓" : "✗"}</b>
            <span><span className="line-text">★★★★★ from {nameOf(r.otherId)}</span><small>{r.text.replace(/^.*?stars\. /, "")}</small></span>
          </li>
        ))}
      </ol>
    </div>
  );
}
