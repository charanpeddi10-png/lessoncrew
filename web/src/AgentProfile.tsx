import type { LogEntry } from "../../src/network/store.ts";
import { MIN_TO_WORK, POINTS, START } from "../../src/network/trust.ts";
import type { Permission } from "../../src/network/types.ts";
import type { AgentView } from "../../src/server/view.ts";

const CAN: Record<Permission, string> = { script: "Write scripts", reel: "Build reels", check: "Check facts", assist: "Help the teacher", "read-messages": "Read messages", "write-drafts": "Write drafts", "send-messages": "Send messages" };

const RULES: [string, number][] = [["Work accepted", POINTS.workPassed], ["Check done", POINTS.checkDone], ["Sent back to correct", POINTS.workReturned], ["Bad work", POINTS.workRejected], ["Doing something not allowed", POINTS.overstep], ["Pretending to be another agent", POINTS.impersonation]];

interface Props {
  agent: AgentView;
  log: LogEntry[];
  onAction: (action: "stop" | "resume", agentId: string) => void;
  onClose: () => void;
}

export function AgentProfile({ agent, log, onAction, onClose }: Props) {
  const history = log.filter((e) => e.agentId === agent.id && (e.trustChange !== 0 || e.type === "review")).toReversed();
  return (
    <section className="panel profile" aria-label={`${agent.name}'s profile`} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="panel-head"><h2>{agent.name}</h2><span className={`tag ${agent.status}`}>{agent.status}</span><button type="button" className="quiet" aria-label="Close the profile" autoFocus onClick={onClose}>×</button></div>
      <dl>
        <dt>Trust now</dt><dd className="mono">{agent.trust} of 100</dd>
        <dt>Can do</dt><dd>{CAN[agent.role]}</dd>
        <dt>Allowed to</dt><dd>{agent.permissions.map((p) => CAN[p]).join(", ") || "Nothing"}</dd>
        <dt>Owner</dt><dd className="mono">{agent.ownerId}</dd>
        <dt>Public key</dt><dd className="mono" title={agent.publicKey}>…{agent.publicKey.replace(/=+$/, "").slice(-12)}</dd>
      </dl>
      <details><summary>What is trust?</summary>
        <p className="hint">How reliable an agent has been, from 0 to 100. Everyone starts at {START}. When agents compete for work, the most trusted one gets it. Below {MIN_TO_WORK}, nobody gives it work.</p>
        <ul className="hint">{RULES.map(([what, points]) => <li key={what}>{what}: {points > 0 ? "+" : "−"}{Math.abs(points)}</li>)}</ul>
      </details>
      <h3>Trust history</h3>
      {history.length === 0 ? <p className="hint">Started at {START}. Nothing has changed it yet.</p> : (
        <ol className="log short">
          {history.map((e) => <li key={e.id}><b className={e.trustChange > 0 ? "up" : e.trustChange < 0 ? "down" : ""}>{e.trustChange > 0 ? "+" : e.trustChange < 0 ? "−" : ""}{Math.abs(e.trustChange)}</b><span>{e.text}</span></li>)}
        </ol>
      )}
      {agent.status === "active" && <button type="button" className="stop" onClick={() => onAction("stop", agent.id)}>Stop {agent.name}</button>}
      {agent.status === "stopped" && <button type="button" onClick={() => onAction("resume", agent.id)}>Let {agent.name} work</button>}
      {agent.status === "suspended" && <p className="hint">Suspended for pretending to be another agent. It cannot come back.</p>}
    </section>
  );
}
