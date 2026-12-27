import type { StateView } from "../../src/server/view.ts";

interface Props {
  state: StateView | null;
  /** Why there is no news from the server. Empty when all is well. */
  offline: string;
  error: string;
  /** Good news to show for a moment. */
  notice: string;
  starting: boolean;
  onStop: () => void;
  onResume: () => void;
  onFresh: () => void;
}

/** Always visible, so a person can stop the agents at any moment. */
export function StatusBar({ state, offline, error, notice, starting, onStop, onResume, onFresh }: Props) {
  const agents = state?.agents.filter((a) => !a.attacker) ?? [];
  const active = agents.filter((a) => a.status === "active").length;
  const stopped = agents.some((a) => a.status === "stopped");
  const [kind, text] = offline
    ? ["bad", offline]
    : !state ? ["idle", "Connecting…"]
    : active === 0 ? ["paused", "All agents are stopped"]
    : [state.running ? "working" : "idle", `${active} agents ${state.running ? "working" : "ready"}`];
  const ownNetwork = !!(state?.live.demo || state?.live.shared);
  return (
    <footer className={ownNetwork ? "status public" : "status"}>
      <span className={`state ${kind}`} role="status"><i aria-hidden="true" />{error || notice || text}</span>
      {stopped && <button type="button" onClick={onResume} disabled={!!offline}>Let them work</button>}
      {ownNetwork && <button type="button" onClick={onFresh} disabled={!!offline || starting}>{starting ? "Starting…" : "Start fresh"}</button>}
      <button type="button" className="stop" onClick={onStop} disabled={!!offline || active === 0}>Stop all agents</button>
    </footer>
  );
}
