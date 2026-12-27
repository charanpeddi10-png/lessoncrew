import { useState } from "react";
import type { LogEntry } from "../../src/network/store.ts";
import type { StateView } from "../../src/server/view.ts";
import { ActivityLog } from "./ActivityLog.tsx";
import { AgentProfile } from "./AgentProfile.tsx";
import { Attacks, Report } from "./Attacks.tsx";
import { Desk } from "./Desk.tsx";
import { LessonTitle } from "./LessonTitle.tsx";
import { sceneFrom, TEACHER } from "./scene.ts";
import { FakeReviews, Sheet } from "./Sheet.tsx";

const ATTACK_TITLE = { impersonation: "Attack: impersonation", "fake-reviews": "Attack: fake reviews", "bad-work": "Attack: bad work" };

interface Props {
  state: StateView;
  facts: string[];
  log: LogEntry[];
  behind: number;
  onSkip: () => void;
  onAction: (action: "stop" | "resume", agentId?: string) => void;
  onChanged: () => Promise<void>;
}

export function NetworkScreen({ state, facts, log, behind, onSkip, onAction, onChanged }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const attackers = new Set(state.agents.filter((a) => a.attacker).map((a) => a.id));
  const scene = sceneFrom(log, (id) => attackers.has(id));
  const agent = state.agents.find((a) => a.id === selected);
  const nameOf = (id: string | null) => state.agents.find((a) => a.id === id)?.name ?? "someone";

  const lesson = state.jobs.at(-1);
  const paper = scene.onDesk === null ? undefined : scene.papers.get(scene.onDesk);
  const onDesk = [...state.jobs, ...state.practice].find((j) => j.id === scene.onDesk);
  const holder = paper && paper.at !== TEACHER ? paper.at : null;
  const work = holder && scene.working.has(holder) ? state.agents.find((a) => a.id === holder)!.role : null;

  const allStopped = scene.now?.type === "stopped" && state.agents.every((a) => a.attacker || a.status === "stopped");
  const paused = !!lesson && lesson.status !== "done" && !state.running;
  const attack = state.attack && (state.running || behind > 0 || state.attack.report) ? state.attack : null;
  const attackShown = attack && scene.attackers.length > 0 ? attack : null;
  // The report waits until the desk has shown the whole attack.
  const report = behind === 0 ? attackShown?.report ?? null : null;
  const ready = !state.running && behind === 0 && !paused && state.agents.every((a) => a.attacker || a.role === "assist" || a.status === "active");
  const finished = behind === 0 && lesson?.status === "done";
  const quiet = !scene.now || (scene.now.type === "joined" && scene.attackers.length === 0);

  return (
    <main className="network">
      <section className="stage" aria-label="The agents at work">
        <div className="stage-head">
          {attackShown ? <h2 className="attack-title">{ATTACK_TITLE[attackShown.name]}</h2> : onDesk && paper ? <LessonTitle topic={onDesk.topic} mark={paper.mark} /> : <h2>The desk is clear</h2>}
          <p className="now" aria-live="polite">{allStopped ? "A person stopped all the agents." : quiet ? "The agents are ready and waiting for work." : scene.now!.text}</p>
        </div>
        <Desk scene={scene} agents={state.agents} selected={selected} onSelect={(id) => setSelected(selected === id ? null : id)}
          profile={agent && scene.status.has(agent.id) && <AgentProfile agent={agent} log={log} onAction={onAction} onClose={() => setSelected(null)} />}
          attacks={<Attacks key={lesson?.id ?? 0} ready={ready} topic={lesson?.topic ?? null} facts={lesson?.facts ?? facts} running={report ? null : attack?.name ?? null} onStarted={onChanged} />}
          log={<ActivityLog log={log} />}>
          {report ? <Report report={report} />
            : onDesk && paper ? <Sheet job={onDesk} paper={paper} holder={holder && nameOf(holder)} work={work} />
            : attackShown?.name === "fake-reviews" ? <FakeReviews reviews={scene.reviews} nameOf={nameOf} />
            : <div className="blank"><h3>{attackShown ? "The attack is starting" : "No lesson here yet"}</h3>{!attackShown && <><p className="hint">Give the agents a lesson and watch them share the work. Or attack them, to see what the network does.</p><a className="button" href="#create">Create a lesson</a></>}</div>}
          {(behind > 1 || (behind === 0 && paused) || finished) && (
            <div className="sheet-foot">
              {behind > 1 && <button type="button" onClick={onSkip}>Playing slower than real time. Skip ahead</button>}
              {behind === 0 && paused && <button type="button" onClick={() => onAction("resume")}>{state.problem ? "The AI did not answer. Try again" : "Paused. Let them continue"}</button>}
              {finished && !attackShown && <a className="button" href="#create">Make another lesson</a>}
              {finished && <a className={attackShown ? "button" : "button primary"} href="#reel">{lesson!.video ? "Watch the reel" : "See the finished lesson"}</a>}
            </div>
          )}
        </Desk>
      </section>
    </main>
  );
}
