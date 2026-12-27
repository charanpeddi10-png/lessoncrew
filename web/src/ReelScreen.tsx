import { useRef, useState } from "react";
import type { JobView, StateView } from "../../src/server/view.ts";
import { SignedNote } from "./SignedNote.tsx";

/** What this line said before, when the checker sent it back. Newest first. */
function sentBack(job: JobView, line: number) {
  const final = job.drafts.at(-1);
  return job.drafts.slice(0, -1).filter((d) => d.by === final?.by && d.lines.length === final.lines.length && d.verdicts?.[line]?.ok === false)
    .map((d) => ({ text: d.lines[line]!.text, reason: d.verdicts![line]!.reason })).toReversed();
}

/** The script beside the video. The line being spoken lights up, and choosing a line plays it. */
function Script({ job, speaking, onPlay }: { job: JobView; speaking: number; onPlay: ((line: number) => void) | null }) {
  return (
    <ol className="script">
      {job.script!.map((line, i) => {
        const verdict = job.verdicts?.[i];
        return (
          <li key={i} className={speaking === i ? "speaking" : ""}>
            <button type="button" className="script-line" disabled={!onPlay} aria-current={speaking === i || undefined} onClick={() => onPlay?.(i)}>
              <img src={`/${job.photos[line.photo]}`} alt={`Photo ${line.photo + 1}`} />
              <span><span className="spoken">{line.text}</span></span>
            </button>
            <div className="proof">
              {sentBack(job, i).map((was) => <p key={was.text} className="was"><s>{was.text}</s><span>✗ Sent back: {was.reason}</span></p>)}
              <details><summary className={verdict?.ok ? "ok" : ""}>{verdict ? (verdict.ok ? "✓ Checked" : "✗ Rejected") : "Not checked yet"} against “{job.facts[line.fact]}”</summary>{verdict && <p className="hint">The checker said: {verdict.reason}.</p>}</details>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** The lesson is finished, but this computer could not make the video. */
function NoVideo({ demo }: { demo: boolean }) {
  return (
    <div className="panel">
      <h3>No video for this lesson</h3>
      <p className="hint">{demo
        ? "This public copy cannot make new videos. It only has one for the plant example, made earlier."
        : "FFmpeg, the program that builds the video, is not installed on this computer."}</p>
      <p className="hint">The script, the checks and the signatures are here.</p>
      <a className="button" href="#create">Make another lesson</a>
    </div>
  );
}

/** The finished video, the script behind it, and proof of who made and checked it. */
export function ReelScreen({ state }: { state: StateView }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [time, setTime] = useState(0);
  const player = useRef<HTMLVideoElement>(null);
  const job = state.jobs.find((j) => j.id === chosen) ?? state.jobs.at(-1);
  if (!job) return <main className="narrow"><section className="panel"><h2>No reel yet</h2><p className="hint">Add photos and a topic, and the agents will make one.</p><a className="button" href="#create">Create a lesson</a></section></main>;

  const done = job.status === "done";
  const video = done ? job.video : null;
  const maker = job.steps.find((s) => s.role === "reel")?.agentId;
  const madeEarlier = /video made earlier/i.test(state.log.findLast((e) => e.jobId === job.id && e.agentId === maker && e.type === "submitted")?.text ?? "");
  // The last start is the closing reminder, which is not a script line.
  const started = video ? video.starts.filter((s) => s <= time + 0.05).length - 1 : -1;
  const speaking = started < (job.script?.length ?? 0) ? started : -1;
  const play = (line: number) => {
    player.current!.currentTime = video!.starts[line]! + 0.1;
    void player.current!.play();
  };
  const madeWith = state.log.filter((e) => e.jobId === job.id && (e.type === "submitted" || e.type === "checked"));
  return (
    <main className="reel">
      <section className="reel-video" aria-label="The video">
        {video
          ? <video key={video.file} ref={player} src={`/${video.file}`} controls playsInline preload="metadata" onLoadedMetadata={() => setTime(0)} onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} />
          : done ? <NoVideo demo={state.live.demo} />
          : <div className="panel"><p className="hint">The agents are not finished with this one.</p><a className="button" href="#network">See what they are doing</a></div>}
        {video && madeEarlier && <p><span className="tag">Video made earlier</span></p>}
        {video && <a className="button" href={`/${video.file}`} download={`lesson-${job.id}.mp4`}>Download the reel</a>}
        {video && <a className="button" href="#create">Make another lesson</a>}
      </section>

      <section className="panel sheet reel-script">
        {state.jobs.length > 1 && (
          <label className="field"><span>Lesson</span>
            <select value={job.id} onChange={(e) => { setChosen(Number(e.target.value)); setTime(0); }}>{state.jobs.toReversed().map((j) => <option key={j.id} value={j.id}>{j.topic}</option>)}</select>
          </label>
        )}
        <div><h2>{job.topic}</h2><p className="hint">{video ? "Each line lights up as it is spoken. Choose a line to hear it." : done ? "The finished script, with the check for each line." : job.script ? "The script so far." : "The script is not written yet."}</p></div>
        {job.script && <Script job={job} speaking={speaking} onPlay={video ? play : null} />}
      </section>

      <div className="reel-proof">
        <SignedNote job={job} log={state.log} />
        {madeWith.length > 0 && (
          <details className="panel activity"><summary>Signed messages</summary>
            <ol className="log short">{madeWith.map((e) => <li key={e.id}><span>{e.text} <small className="signature">{e.sig}</small></span></li>)}</ol>
            {job.video && <p className="hint">Video fingerprint, signed by its maker: <small className="signature">{job.video.sha256}</small></p>}
          </details>
        )}
      </div>
    </main>
  );
}
