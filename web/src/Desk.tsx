import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AgentView } from "../../src/server/view.ts";
import { AgentCard } from "./AgentCard.tsx";
import { TEACHER, type Link, type Scene } from "./scene.ts";
import { Scribble, type Place } from "./Scribble.tsx";

/** Reads in the order the work moves: the two writers, the checker, then the video maker. */
const CREW = ["quill", "inky", "lens", "frame"];
const LEFT = ["quill", "inky"];
/** Dealings in which the sheet itself is handed over. */
const HANDED_OVER = ["assigned", "hired", "checked"];

/** A card on the desk, from its middle. */
interface Box extends Place { halfWidth: number; halfHeight: number }

/** Where every card is, measured from the page, so the lines still fit when the layout changes. */
function usePlaces(key: string) {
  const desk = useRef<HTMLDivElement>(null);
  const [places, setPlaces] = useState<Map<string, Box>>(new Map());
  useLayoutEffect(() => {
    const measure = () => {
      const found = [...desk.current!.querySelectorAll<HTMLElement>("[data-agent]")];
      setPlaces(new Map(found.map((e) => [e.dataset.agent!, { x: e.offsetLeft + e.offsetWidth / 2, y: e.offsetTop + e.offsetHeight / 2, halfWidth: e.offsetWidth / 2, halfHeight: e.offsetHeight / 2, r: Math.min(e.offsetWidth, e.offsetHeight) / 2 }])));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(desk.current!);
    for (const card of desk.current!.querySelectorAll("[data-agent]")) watch.observe(card);
    return () => watch.disconnect();
  }, [key]);
  return { desk, places };
}

/** Where a line from the middle of a card towards somewhere else leaves the card. */
function edge(box: Box, to: Place): { x: number; y: number } {
  const [dx, dy] = [to.x - box.x, to.y - box.y];
  const part = Math.min(box.halfWidth / Math.abs(dx || 1), box.halfHeight / Math.abs(dy || 1), 1);
  return { x: box.x + dx * part, y: box.y + dy * part };
}

/** A pencil line that bends upwards, away from the words on the sheet. */
function bend(a: Box, b: Box): string {
  const [start, end, dx] = [edge(a, b), edge(b, a), b.x - a.x];
  return `M${start.x} ${start.y}Q${(start.x + end.x) / 2} ${(start.y + end.y) / 2 - Math.min(70, Math.abs(dx) * 0.2)} ${end.x} ${end.y}`;
}

/** Says how an agent got its work, using only the dealings in the log. */
function noteFor(id: string, scene: Scene, nameOf: (id: string) => string): string {
  const picked = scene.links.findLast((l) => l.to === id && l.tone === "work");
  if (picked) return picked.from === TEACHER ? "Won the writing job" : `Picked by ${nameOf(picked.from)}`;
  if (!scene.links.some((l) => l.from === id && l.to === TEACHER)) return "";
  return scene.links.some((l) => l.from === TEACHER) ? "Offered, not chosen" : "Offered to write";
}

interface Props {
  scene: Scene;
  agents: AgentView[];
  selected: string | null;
  onSelect: (id: string) => void;
  /** The chosen agent's profile, shown where its card is. */
  profile: ReactNode;
  /** Always beside the sheet, so nobody has to scroll to find it. */
  attacks: ReactNode;
  log: ReactNode;
  children: ReactNode;
}

/** The teacher's desk: the agents in a row, the sheet they share, and what is happening to it. */
export function Desk({ scene, agents, selected, onSelect, profile, attacks, log, children }: Props) {
  const { desk, places } = usePlaces([...scene.status.keys(), ...scene.attackers].join());
  const known = new Map(agents.map((a) => [a.id, a]));
  const nameOf = (id: string) => known.get(id)?.name ?? "another agent";
  const holder = scene.onDesk === null ? undefined : scene.papers.get(scene.onDesk)?.at;
  const lean = !holder || holder === TEACHER ? "" : LEFT.includes(holder) ? "to-left" : CREW.includes(holder) ? "to-right" : "to-attacker";
  const card = (id: string) => {
    const agent = known.get(id);
    if (!agent || !scene.status.has(id)) return null;
    return <AgentCard key={id} agent={agent} trust={scene.trust.get(id)!} status={scene.status.get(id)!} working={scene.working.has(id)} note={noteFor(id, scene, nameOf)} now={scene.now} selected={selected === id} onSelect={onSelect} />;
  };
  const line = (link: Link, kind: string) => {
    const [a, b] = [places.get(link.from), places.get(link.to)];
    return a && b && <path key={`${kind}-${link.from}-${link.to}`} className={`${kind} ${link.tone}`} pathLength="1" d={bend(a, b)} />;
  };
  const courier = (link: Link) => {
    const [a, b] = [places.get(link.from), places.get(link.to)];
    return a && b && <g className={`courier ${link.tone}`} style={{ offsetPath: `path("${bend(a, b)}")` }}><path d="M-15 -20H8L15 -13V20H-15Z" /><path d="M-9 -9H5M-9 -2H9M-9 5H9M-9 12H3" /></g>;
  };
  const box = selected ? places.get(selected) : undefined;
  return (
    <div className="desk" ref={desk}>
      <div className="seats">{CREW.map(card)}</div>
      <div className={`sheet-now ${lean}`} data-agent={TEACHER}>{children}</div>
      <div className="beside">
        {attacks}
        {scene.attackers.length > 0 && <div className="intruders">{scene.attackers.map(card)}</div>}
        {log}
      </div>
      <svg className="strokes" aria-hidden="true">
        {selected && scene.links.filter((l) => l.from === selected || l.to === selected).map((l) => line(l, "dealing"))}
        {scene.now && scene.nowLink && !scene.scribbles.has(scene.nowLink.from) && <g key={scene.now.id}>{line(scene.nowLink, "deal")}{HANDED_OVER.includes(scene.now.type) && courier(scene.nowLink)}</g>}
        {[...scene.scribbles].map(([id, s]) => s.kind !== "star" && places.has(id) && places.has(s.to) && <Scribble key={id} scribble={s} from={places.get(id)!} to={places.get(s.to)!} />)}
      </svg>
      {profile && <div key={selected} className="flipped" style={{ left: `clamp(0px, ${box ? box.x - box.halfWidth : 0}px, calc(100% - 340px))` }}>{profile}</div>}
    </div>
  );
}
