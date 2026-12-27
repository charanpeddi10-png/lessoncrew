import type { LogEntry } from "../../src/network/store.ts";
import { scoreFrom } from "../../src/network/trust.ts";
import type { AgentStatus } from "../../src/network/types.ts";

export const TEACHER = "teacher";
type Tone = "work" | "good" | "bad" | "nothing";
export interface Link {
  from: string;
  to: string;
  tone: Tone;
}

/** facts: nothing written yet. marked: has lines the checker rejected. */
export type Mark = "facts" | "written" | "marked" | "passed" | "reel";
/** One job's sheet of paper: who holds it and what is on it. */
export interface Paper {
  at: string;
  mark: Mark;
  /** How many scripts were handed in and checked so far. */
  drafts: number;
  checks: number;
  /** How many times it changed hands. */
  moves: number;
  /** The log line that moved it last. */
  movedBy: number;
}

/** What an attacker did to someone. It stays on the map unless the log says the network refused it. */
export interface Scribble {
  to: string;
  kind: "signature" | "star" | "lie";
  blocked: boolean;
}

/** Everything the map shows. It is worked out only from the agents' real log. */
export interface Scene {
  trust: Map<string, number>;
  status: Map<string, AgentStatus>;
  working: Set<string>;
  /** Connections made during the current job or attack. */
  links: Link[];
  /** By job number. An attack can have several jobs at once. */
  papers: Map<number, Paper>;
  /** The job the newest line about any job belongs to. */
  onDesk: number | null;
  /** What fake reviews tried in this attack, with the network's answer. */
  reviews: LogEntry[];
  /** By attacker. */
  scribbles: Map<string, Scribble>;
  /** Test attackers that belong to the current attack. */
  attackers: string[];
  now: LogEntry | null;
  /** The connection that `now` made, if it made one. */
  nowLink: Link | null;
}

function linkFor(entry: LogEntry): Link | null {
  const { type, agentId, otherId, trustChange } = entry;
  if (!agentId) return null;
  if (type === "offer") return { from: agentId, to: TEACHER, tone: "work" };
  if (type === "assigned") return { from: TEACHER, to: agentId, tone: "work" };
  if (!otherId) return null;
  if (type === "hired") return { from: agentId, to: otherId, tone: "work" };
  if (type === "checked") return { from: agentId, to: otherId, tone: entry.text.includes(" rejected ") ? "bad" : "good" };
  if (type === "impersonation") return { from: agentId, to: otherId, tone: "bad" };
  if (type === "review") return { from: otherId, to: agentId, tone: trustChange === 0 ? "nothing" : trustChange > 0 ? "good" : "bad" };
  return null;
}

/** Moves or marks the paper that a log line is about. */
function followPaper(papers: Map<number, Paper>, entry: LogEntry): void {
  const { id, type, agentId, otherId, jobId } = entry;
  if (jobId === null) return;
  if (type === "job" || type === "practice") papers.set(jobId, { at: TEACHER, mark: "facts", drafts: 0, checks: 0, moves: 0, movedBy: id });
  const paper = papers.get(jobId);
  if (!paper || !agentId) return;
  const change = (to: Partial<Paper>) => papers.set(jobId, { ...paper, ...to });
  const give = (at: string, mark = paper.mark) => change({ at, mark, moves: paper.moves + 1, movedBy: id });
  if (type === "assigned") give(agentId);
  if (type === "hired" && otherId) give(otherId);
  if (type === "submitted") change(paper.mark === "passed" ? { mark: "reel" } : { mark: "written", drafts: paper.drafts + 1 });
  if (type === "checked") change({ mark: entry.text.includes(" rejected ") ? "marked" : "passed", checks: paper.checks + 1 });
  if (type === "returned") give(agentId);
  if (type === "rejected") give(TEACHER, "facts");
  if (type === "passed" && paper.at === agentId) give(TEACHER);
}

function followAttack(scribbles: Map<string, Scribble>, entry: LogEntry, isAttacker: (id: string) => boolean): void {
  const { type, agentId, otherId, trustChange } = entry;
  if (type === "review" && agentId && otherId && isAttacker(otherId)) scribbles.set(otherId, { to: agentId, kind: "star", blocked: trustChange <= 0 });
  if (!agentId || !isAttacker(agentId)) return;
  if (type === "impersonation" && otherId) scribbles.set(agentId, { to: otherId, kind: "signature", blocked: true });
  if (type === "hired" && otherId) scribbles.set(agentId, { to: otherId, kind: "lie", blocked: false });
  const lie = scribbles.get(agentId);
  if (type === "rejected" && lie) scribbles.set(agentId, { ...lie, blocked: true });
}

export function sceneFrom(log: LogEntry[], isAttacker: (id: string) => boolean): Scene {
  const changes = new Map<string, number[]>();
  const status = new Map<string, AgentStatus>();
  const working = new Set<string>();
  const papers = new Map<number, Paper>();
  const scribbles = new Map<string, Scribble>();
  let links: Link[] = [];
  let attackers: string[] = [];
  let nowLink: Link | null = null;
  let onDesk: number | null = null;
  let reviews: LogEntry[] = [];

  for (const entry of log) {
    const { type, agentId, otherId } = entry;
    if (type === "attack" || type === "job") [links, attackers] = [[], []];
    if (type === "attack" || type === "job") scribbles.clear();
    if (type === "practice") links = [];
    if (type === "attack" || type === "job") [onDesk, reviews] = [null, []];
    if (type === "attack") papers.clear();
    if (type === "review") reviews.push(entry);
    if (type === "job") for (const [id, paper] of papers) if (paper.at === TEACHER && paper.mark === "reel") papers.delete(id);
    followPaper(papers, entry);
    if (entry.jobId !== null && papers.has(entry.jobId)) onDesk = entry.jobId;
    followAttack(scribbles, entry, isAttacker);
    if (agentId) {
      if (type === "joined") {
        changes.set(agentId, []);
        status.set(agentId, "active");
        if (isAttacker(agentId)) attackers = [...attackers, agentId];
      }
      if (type === "stopped") status.set(agentId, "stopped");
      if (type === "resumed") status.set(agentId, "active");
      if (type === "impersonation") status.set(agentId, "suspended");
      if (type === "assigned") working.add(agentId);
      if (type === "returned") working.add(agentId);
      if (["submitted", "checked", "rejected", "released", "stopped"].includes(type)) working.delete(agentId);
      if (type === "hired" && otherId) working.add(otherId);
      changes.get(agentId)?.push(entry.trustChange);
    }
    const link = linkFor(entry);
    nowLink = link;
    if (link) links = [...links.filter((l) => l.from !== link.from || l.to !== link.to), link];
  }
  return { trust: new Map([...changes].map(([id, list]) => [id, scoreFrom(list)])), status, working, links, papers, onDesk, reviews, scribbles, attackers, now: log.at(-1) ?? null, nowLink };
}
