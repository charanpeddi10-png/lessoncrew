import { DAYS, type Planned } from "../../../src/aide/types.ts";

/** Things without a time come first. */
const clock = (p: Planned) => Date.parse(`1 Jan 2000 ${p.time ?? ""}`) || 0;

/** What the teacher chose to do, day by day. */
export function Week({ schedule, busy, onRemove }: { schedule: Planned[]; busy: boolean; onRemove: (id: number) => void }) {
  const days = DAYS.map((day) => ({ day, things: schedule.filter((p) => p.day === day).sort((a, b) => clock(a) - clock(b)) })).filter((d) => d.things.length);
  return (
    <section className={days.length ? "panel week" : "panel week empty"} aria-label="My week">
      <h3>My week</h3>
      {days.length === 0 && <p className="hint">Nothing planned yet. When you press “Add to my week”, it shows here.</p>}
      {days.map(({ day, things }) => (
        <div key={day}>
          <h4>{day}</h4>
          <ul>
            {things.map((p) => (
              <li key={p.id}>
                <span>{p.time && <small>{p.time}</small>}{p.title}</span>
                <button type="button" className="quiet" disabled={busy} aria-label={`Remove ${p.title}`} onClick={() => onRemove(p.id)}>×</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
