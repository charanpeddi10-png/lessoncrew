import { handwritten } from "./handwriting.ts";

const PEN = <><g className="pen"><path d="M12 52L18 38L44 10C47 7 54 13 51 17L26 45Z" /><path d="M18 38L26 45M12 52L20 45M39 16L46 22" /></g><path className="ink" pathLength="1" d="M8 57C18 53 24 60 34 56S48 55 54 57" /></>;
const GLASS = <g className="glass"><path d="M27 7C12 6 5 18 8 29C11 42 28 45 38 36C48 26 44 8 25 8" /><path d="M39 36L55 53C58 57 54 60 50 57L35 40" /><path className="ink" pathLength="1" d="M17 26L24 32L35 18" /></g>;
const FILM = <><path d="M5 13C22 11 42 12 58 13C59 26 58 40 57 51C40 53 20 52 6 51C4 38 4 26 5 13" /><path d="M6 21L58 21M6 43L57 43" /><path className="holes" d="M14 13L14 20M24 12L24 20M34 12L34 20M44 12L44 20M14 44L14 51M24 44L24 52M34 44L34 52M44 44L44 52" /><path className="ink play" d="M27 26L27 38L38 32Z" /></>;
const LETTER = <><path d="M6 15C22 13 42 14 58 15C59 26 58 40 57 50C40 52 22 51 6 50C5 38 5 26 6 15" /><path className="ink" pathLength="1" d="M7 17L31 36L57 17" /></>;

/** What each kind of agent works with. */
export const DOODLE = { script: PEN, check: GLASS, reel: FILM, assist: LETTER };

/** An agent's name in pencil, or in plain letters if one of them has not been drawn. */
export function Name({ name }: { name: string }) {
  const drawn = handwritten(name);
  if (!drawn) return <b>{name}</b>;
  // Every name uses the same scale, so the letters match in size.
  return (
    <svg className="crew-name" viewBox={`-6 -4 ${drawn.width + 4} 134`} style={{ width: (drawn.width + 4) / 5 }} role="img" aria-label={name}>
      {drawn.strokes.map(([path, x], i) => <path key={i} d={path} transform={`translate(${x} 0)`} />)}
    </svg>
  );
}
