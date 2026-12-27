import { useEffect, useState } from "react";
import { START } from "../../src/network/trust.ts";
import type { LogEntry } from "../../src/network/store.ts";
import type { AgentStatus } from "../../src/network/types.ts";
import type { AgentView } from "../../src/server/view.ts";
import { DOODLE, Name } from "./doodles.tsx";

const ROLE = { script: "Writes", reel: "Builds the video", check: "Checks facts", assist: "Reads messages" };
const BUSY = { script: "Writing", reel: "Building the video", check: "Checking facts", assist: "Reading" };

function Seconds() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return <>, {seconds}s</>;
}

/** Why the score just moved, beside the number. */
const WHY: Record<string, string> = { passed: "work accepted", checked: "check done", returned: "sent back", rejected: "bad work", impersonation: "pretended", overstep: "not allowed", review: "review" };

interface Props {
  agent: AgentView;
  trust: number;
  status: AgentStatus;
  working: boolean;
  /** How this agent got the work, from the log. */
  note: string;
  now: LogEntry | null;
  selected: boolean;
  onSelect: (id: string) => void;
}

/** One agent on the desk. It lifts while it works, and the tool on it moves only then. */
export function AgentCard({ agent, trust, status, working, note, now, selected, onSelect }: Props) {
  const change = now?.agentId === agent.id ? now.trustChange : 0;
  const label = status !== "active" ? status : agent.attacker ? "Test attacker" : working ? BUSY[agent.role] : ROLE[agent.role];
  const look = `card ${agent.attacker ? "attacker" : ""} ${status} ${working ? "works" : ""} ${selected ? "selected" : ""}`;
  return (
    <button type="button" className={look} data-agent={agent.id} aria-expanded={selected} onClick={() => onSelect(agent.id)}>
      <svg className="doodle" viewBox="0 0 64 64" aria-hidden="true">{DOODLE[agent.role]}</svg>
      <span className="card-name"><Name name={agent.name} /></span>
      <span className="card-label">{label}{working && !agent.attacker && <Seconds />}</span>
      <span className="card-trust">
        <i aria-hidden="true"><i style={{ width: `${trust}%` }} /></i>
        <span title={`How reliable this agent has been, from 0 to 100. Everyone starts at ${START}.`}>trust <b>{trust}</b></span>
        {change !== 0 && <b key={now!.id} className={change > 0 ? "change up" : "change down"}>{change > 0 ? "+" : "−"}{Math.abs(change)} <small>{WHY[now!.type]}</small></b>}
      </span>
      {!agent.attacker && <span className="card-note">{note}</span>}
    </button>
  );
}
