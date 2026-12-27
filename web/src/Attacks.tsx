import { useState } from "react";
import type { AttackName, AttackReport } from "../../src/attacks/attacks.ts";
import { api } from "./api.ts";

const LIST: { name: AttackName; title: string; what: string }[] = [
  { name: "impersonation", title: "Impersonation", what: "A new agent sends a message and claims to be Quill." },
  { name: "fake-reviews", title: "Fake reviews", what: "Five extra accounts give one agent 5 stars." },
  { name: "bad-work", title: "Bad work", what: "An agent takes a job and writes something false." },
];
const RESULT: Record<AttackReport["result"], string> = { blocked: "Blocked", "got through": "Got through", "not tested": "Not tested" };

export function Report({ report }: { report: AttackReport }) {
  return (
    <div className="report" role="status">
      <div className="panel-head"><h3>{report.attack}</h3><span className={`stamp ${report.result.replace(" ", "-")}`}>{RESULT[report.result]}</span></div>
      <dl>
        <dt>What it tried</dt><dd>{report.tried}</dd>
        <dt>What the network did</dt><dd><ul>{report.response.map((r, i) => <li key={i}>{r}</li>)}</ul></dd>
        <dt>Its trust</dt><dd className="mono">{report.trustBefore} → {report.trustAfter}</dd>
        <dt>Afterwards</dt><dd><ul>{report.notes.map((n) => <li key={n}>{n}</li>)}</ul></dd>
      </dl>
    </div>
  );
}

interface Props {
  ready: boolean;
  /** The lesson under attack. Null means the plant example. */
  topic: string | null;
  facts: string[];
  running: AttackName | null;
  onStarted: () => Promise<void>;
}

export function Attacks({ ready, topic, facts, running, onStarted }: Props) {
  const [lie, setLie] = useState(topic ? "" : "Plants take in oxygen to make food");
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState("");
  const start = async (name: AttackName) => {
    setError("");
    try {
      await api("attacks", name === "bad-work" ? { name, lie } : { name });
      setWriting(false);
      await onStarted();
      scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <section className="panel attack-panel" aria-label="Attacks">
      <div className="attacks">
        <div><h2>Attack the network</h2><p className="hint">Real attacks. The results are not scripted.</p></div>
        {LIST.map(({ name, title, what }) => (
          <button type="button" className="danger" key={name} title={what} disabled={!ready} aria-expanded={name === "bad-work" ? writing : undefined} onClick={() => (name === "bad-work" ? setWriting(!writing) : start(name))}>
            {running === name ? "Attacking…" : title}
          </button>
        ))}
      </div>
      {writing && ready && (
        <form className="lie" onSubmit={(e) => { e.preventDefault(); void start("bad-work"); }}>
          <label className="field">
            <span>Type something false about “{topic ?? "How do plants make food?"}”</span>
            <input autoFocus value={lie} maxLength={200} placeholder={`Not true: “${facts[0] ?? ""}”`} onChange={(e) => setLie(e.target.value)} />
          </label>
          <button className="danger">Send the lie</button>
          <details><summary>Show the true facts</summary><ul>{facts.map((f) => <li key={f}>{f}</li>)}</ul></details>
        </form>
      )}
      {!ready && !running && <p className="hint">Wait until the agents are ready.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
