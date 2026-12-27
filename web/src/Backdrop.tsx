import { useEffect, useRef } from "react";

const LEAF = "M8 56C10 30 26 10 56 8C56 38 38 54 14 50M8 56C20 40 32 28 46 18M22 40L20 28M22 40L36 40M32 29L31 19M32 29L44 30";
const SUN = "M32 20C24 20 19 26 20 33C21 41 28 45 35 43C43 41 46 33 42 26C40 22 36 20 32 20M32 12V4M46 18L52 11M52 32H60M46 46L52 53M31 52V60M18 46L11 53M12 32H4M18 18L11 12";
const ATOM = "M32 28C28 28 28 36 32 36C36 36 36 28 32 28M6 32C6 20 58 20 58 32C58 44 6 44 6 32M19 10C30 4 56 48 45 54C34 60 8 16 19 10M45 10C56 16 30 60 19 54C8 48 34 4 45 10";
const RULER = "M4 44L44 4L60 20L20 60ZM12 36L18 42M20 28L24 32M28 20L34 26M36 12L40 16";
const FLASK = "M24 6H40M27 6V24L10 52C8 57 11 60 16 60H48C53 60 56 57 54 52L37 24V6M17 44C25 40 34 48 47 43M26 52H27M37 51H38";
const DROP = "M32 6C22 22 14 32 14 42C14 53 22 59 32 59C42 59 50 53 50 42C50 32 42 22 32 6M23 42C23 48 27 51 31 51";

/** Mostly at the sides, where the page is empty. Bigger ones seem closer, so they move further. */
const SKETCHES: { path: string; left: string; top: string; size: number; turn: number; drift: number }[] = [
  { path: LEAF, left: "1.5%", top: "16%", size: 92, turn: -12, drift: 16 },
  { path: ATOM, left: "92%", top: "13%", size: 84, turn: 10, drift: -12 },
  { path: RULER, left: "2%", top: "70%", size: 78, turn: 8, drift: -10 },
  { path: SUN, left: "94%", top: "74%", size: 74, turn: 0, drift: 18 },
  { path: FLASK, left: "0.5%", top: "44%", size: 62, turn: -6, drift: 9 },
  { path: DROP, left: "95%", top: "46%", size: 54, turn: 12, drift: -8 },
];

/** Decoration only. It moves when the mouse does and otherwise costs nothing. */
export function Backdrop() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      box.current!.style.setProperty("--mx", `${(e.clientX / innerWidth) * 2 - 1}px`);
      box.current!.style.setProperty("--my", `${(e.clientY / innerHeight) * 2 - 1}px`);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => removeEventListener("pointermove", move);
  }, []);
  return (
    <div className="backdrop" ref={box} aria-hidden="true">
      {SKETCHES.map(({ path, left, top, size, turn, drift }) => (
        <svg key={left + top} viewBox="0 0 64 64" style={{ left, top, "--size": `${size}px`, "--drift": drift, rotate: `${turn}deg` }}><path d={path} /></svg>
      ))}
    </div>
  );
}
