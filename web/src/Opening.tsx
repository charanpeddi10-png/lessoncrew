import { useEffect, useRef, useState } from "react";
import { handwritten, type Stroke } from "./handwriting.ts";

const NAME = handwritten("LessonCrew")!.strokes;
/** Each agent's circle, then what it does: write, check, build. Lines join them in working order. */
const CREW: Stroke[] = [
  ["M30 -1 C-10 0 -11 60 30 60 C70 60 70 -2 26 0", 60], ["M16 20 L44 19 M16 30 L44 29 M16 40 L34 39", 60],
  ["M126 31 C162 24 200 38 262 30", 0],
  ["M30 -1 C-10 0 -11 60 30 60 C70 60 70 -2 26 0", 270], ["M16 31 L27 43 L46 18", 270],
  ["M336 31 C372 38 410 24 472 30", 0],
  ["M30 -1 C-10 0 -11 60 30 60 C70 60 70 -2 26 0", 480], ["M23 16 L23 45 L46 30 Z", 480],
];
const JOBS: [string, number][] = [["writes", 90], ["checks", 300], ["builds", 510]];

const NAME_MS = 1150;
const CREW_MS = 850;
const HOLD_MS = 350;
const LEAVE_MS = 450;
const SEEN = "lessoncrew-opening-seen";

/** Once per tab, only on the first page, and never for people who asked for less motion. */
export function shouldOpen(): boolean {
  try {
    return !sessionStorage.getItem(SEEN) && ["", "#", "#create"].includes(location.hash) && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** The pencil writes the name, then draws the three agents, and the sheet slides away. */
export function Opening({ onDone }: { onDone: () => void }) {
  const drawing = useRef<SVGSVGElement>(null);
  const pencil = useRef<SVGGElement>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const groups = [[".pen-name path", NAME_MS], [".pen-crew path", CREW_MS]] as const;
    let begins = 0;
    const strokes = groups.flatMap(([selector, time]) => {
      const paths = [...drawing.current!.querySelectorAll<SVGPathElement>(selector)];
      const lengths = paths.map((p) => p.getTotalLength());
      const total = lengths.reduce((a, b) => a + b, 0);
      return paths.map((path, i) => {
        const length = lengths[i]!;
        const start = begins;
        begins += (length / total) * time;
        path.style.strokeDasharray = `${length} ${length}`;
        path.style.strokeDashoffset = `${length}`;
        return { path, length, start, end: begins };
      });
    });

    const began = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const at = now - began;
      for (const { path, length, start, end } of strokes) {
        if (at < start) break;
        const done = Math.min(1, (at - start) / (end - start));
        path.style.strokeDashoffset = `${length * (1 - done)}`;
        if (done < 1) {
          const point = path.getPointAtLength(length * done).matrixTransform(path.getCTM()!.multiply(drawing.current!.getCTM()!.inverse()));
          pencil.current!.setAttribute("transform", `translate(${point.x} ${point.y})`);
        }
      }
      if (at < begins + HOLD_MS) frame = requestAnimationFrame(draw);
      else setLeaving(true);
    };
    frame = requestAnimationFrame(draw);
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setLeaving(true); };
    addEventListener("keydown", key);
    return () => { cancelAnimationFrame(frame); removeEventListener("keydown", key); };
  }, []);

  useEffect(() => {
    if (!leaving) return;
    try { sessionStorage.setItem(SEEN, "1"); } catch { /* It will simply play again. */ }
    const timer = setTimeout(onDone, LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving, onDone]);

  const draw = (strokes: Stroke[]) => strokes.map(([path, x], i) => <path key={i} d={path} transform={`translate(${x} 0)`} />);
  return (
    <div className={leaving ? "opening leaving" : "opening"} role="dialog" aria-label="LessonCrew: one agent writes, one checks, one builds">
      <svg ref={drawing} viewBox="-20 -20 650 270" aria-hidden="true">
        <g className="pen-name">{draw(NAME)}</g>
        <g className="pen-crew" transform="translate(0 145)">{draw(CREW)}</g>
        {JOBS.map(([job, x], i) => <text key={job} x={x} y={234} style={{ animationDelay: `${NAME_MS + (CREW_MS * (i + 0.6)) / 3}ms` }}>{job}</text>)}
        <g ref={pencil} className="pencil"><path className="wood" d="M0 0 L6 -17 L17 -6 Z" /><path className="lead" d="M0 0 L2.4 -6.8 L6.8 -2.4 Z" /><path className="body" d="M6 -17 L48 -59 L59 -48 L17 -6 Z" /></g>
      </svg>
      <button type="button" autoFocus onClick={() => setLeaving(true)}>Skip</button>
    </div>
  );
}
