import type { ReactNode } from "react";
import { DOODLE, Name } from "./doodles.tsx";

const CREW: { names: string[]; doodle: ReactNode; does: string }[] = [
  { names: ["Quill", "Inky"], doodle: DOODLE.script, does: "Both offer to write. The more trusted one gets the job." },
  { names: ["Lens"], doodle: DOODLE.check, does: "Checks every line against your facts." },
  { names: ["Frame"], doodle: DOODLE.reel, does: "Builds the video when every line has passed." },
];

/** Who does the work. They take turns in the real order: write, check, build. Small pencil drawings beside the form, or in a strip above it on a phone. */
export function Crew() {
  return (
    <aside className="crew" aria-labelledby="crew-title">
      <h2 id="crew-title">Meet the crew</h2>
      <ul>
        {CREW.map(({ names, doodle, does }) => (
          <li key={names[0]}>
            <svg className="doodle" viewBox="0 0 64 64" aria-hidden="true">{doodle}</svg>
            <div>
              <h3>{names.map((name, i) => <span key={name}>{i > 0 && <small>or</small>}<Name name={name} /></span>)}</h3>
              <p className="hint">{does}</p>
            </div>
          </li>
        ))}
      </ul>
      <svg className="desk-bit" viewBox="0 0 190 30" width="190" aria-hidden="true">
        <path className="wood" d="M4 17L27 8L27 25Z" /><path className="lead" d="M4 17L12 14L12 20Z" />
        <path className="blue" d="M27 8L158 5L159 22L27 25Z" /><path className="edge" d="M27 14L158 11M27 19L159 16" />
        <path className="metal" d="M158 5L170 4.7L171 21.7L159 22Z" /><path className="rubber" d="M170 4.7C184 4 185 21 171 21.7Z" />
      </svg>
    </aside>
  );
}
