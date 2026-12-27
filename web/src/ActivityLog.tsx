import type { LogEntry } from "../../src/network/store.ts";

/** Newest first. A key means the line comes from a message the agent signed. */
export function ActivityLog({ log }: { log: LogEntry[] }) {
  return (
    <section className="panel activity" aria-label="Log">
      <div className="panel-head"><h2>Log</h2><span className="hint" title="The database refuses to edit or delete a line.">newest first, cannot be edited</span></div>
      {log.length === 0 ? <p className="hint">Nothing yet.</p> : (
        <ol className="log">
          {log.toReversed().map((entry) => (
            <li key={entry.id}>
              <time>{new Date(entry.time).toLocaleTimeString([], { hour12: false })}</time>
              <span>
                {entry.text}
                {entry.trustChange !== 0 && <b className={entry.trustChange > 0 ? "up" : "down"}> trust {entry.trustChange > 0 ? "+" : "−"}{Math.abs(entry.trustChange)}</b>}
                {entry.sig && <small title={entry.sig}> signed {entry.sig.slice(0, 8)}…</small>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
