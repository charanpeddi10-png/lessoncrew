import type { Scribble as ScribbleState } from "./scene.ts";

interface Point { x: number; y: number }
/** Something on the desk with a round space of its own. */
export interface Place extends Point { r: number }

/** The same "random" number every time, so a line does not jump when the page is drawn again. */
const scatter = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** A nervous red line from the attacker to its target, always the same for the same two places. */
function crawl(from: Place, to: Place): { path: string; end: Point } {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const length = Math.hypot(dx, dy) || 1;
  const along = { x: dx / length, y: dy / length };
  const reach = length - from.r - to.r - 14;
  const steps = Math.max(4, Math.round(reach / 13));
  const at = (i: number): Point => {
    const far = from.r + 4 + (reach * i) / steps;
    const side = i === 0 ? 0 : (i % 2 ? 1 : -1) * (5 + scatter(i * 13 + steps) * 9);
    return { x: from.x + along.x * far - along.y * side, y: from.y + along.y * far + along.x * side };
  };
  let path = `M${at(0).x} ${at(0).y}`;
  for (let i = 1; i < steps; i++) path += `Q${at(i).x} ${at(i).y} ${(at(i).x + at(i + 1).x) / 2} ${(at(i).y + at(i + 1).y) / 2}`;
  return { path, end: at(steps) };
}

/** Loops like a badly copied signature, carrying on from where the line stopped. */
const FORGERY = "q10 -34 20 -4q-14 22 -8 -4q12 -26 18 2q-8 16 -4 -6q10 -22 16 4q0 10 12 -8q4 10 18 -2";

/** What the attacker draws. The eraser comes only when the log says the network refused it. */
export function Scribble({ scribble, from, to }: { scribble: ScribbleState; from: Place; to: Place }) {
  const { kind, blocked } = scribble;
  const line = crawl(from, to);
  const path = line.path + (kind === "signature" ? `L${line.end.x} ${line.end.y}${FORGERY}` : "");
  return (
    <g className={`scribble ${blocked ? "blocked" : ""}`} aria-hidden="true">
      {blocked && <path className="smudge" d={path} />}
      <path className="scrawl" pathLength="1" d={path} />
      {blocked && <g className="eraser" style={{ offsetPath: `path("${path}")` }}><rect x="-13" y="-8" width="26" height="16" rx="3" /><path d="M3 -8V8" /></g>}
    </g>
  );
}
