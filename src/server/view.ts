import { randomUUID } from "node:crypto";
import type { LogEntry } from "../network/store.ts";
import type { AttackName, AttackReport } from "../attacks/attacks.ts";
import type { AgentStatus, Job, JobStatus, LineVerdict, Permission, Reel, Role, ScriptLine, TaskStatus, Video } from "../network/types.ts";
import type { World } from "../world.ts";

/** What the page is allowed to see. The page uses these same types. */
export interface AgentView {
  id: string;
  name: string;
  ownerId: string;
  role: Role;
  permissions: Permission[];
  publicKey: string;
  /** Made by a test attack. */
  attacker: boolean;
  status: AgentStatus;
  trust: number;
}
export interface StepView {
  role: Role;
  agentId: string;
  agentName: string;
  status: TaskStatus;
}
/** One script that was handed in, and what the checker said about it. */
export interface Draft {
  by: string;
  lines: ScriptLine[];
  verdicts: LineVerdict[] | null;
}
/** What lies on the desk. Every draft is kept, so the page can show each step when the log reaches it. */
export interface DeskJob {
  id: number;
  topic: string;
  photos: string[];
  facts: string[];
  drafts: Draft[];
}
export interface JobView extends DeskJob {
  status: JobStatus;
  steps: StepView[];
  script: ScriptLine[] | null;
  verdicts: LineVerdict[] | null;
  /** Lines the checker sent back, and why. */
  corrections: { before: string; reason: string }[];
  video: Video | null;
}
export interface StateView {
  /** Changes when the app restarts or a visitor starts fresh, so an open page knows to start again. */
  session: string;
  running: boolean;
  /** Why unfinished work is waiting, if it is. */
  problem: string | null;
  live: { ai: boolean; voice: boolean; /** The public site: recorded replies, and an own network for each visitor. */ demo: boolean; /** Public with live AI. Also an own network for each visitor. */ shared: boolean };
  agents: AgentView[];
  jobs: JobView[];
  /** The newest practice jobs, which the test attacks use. */
  practice: DeskJob[];
  attack: { name: AttackName; report: AttackReport | null } | null;
  /** Only the lines the page has not seen yet. */
  log: LogEntry[];
}

const PRACTICE_JOBS_SHOWN = 8;
/** One name for each World, so an open page notices a restart and also "Start fresh". */
const sessions = new WeakMap<World, string>();
function sessionOf(world: World): string {
  const session = sessions.get(world) ?? randomUUID();
  sessions.set(world, session);
  return session;
}

export function viewOf(world: World, running: boolean, attack: StateView["attack"], logAfter: number): StateView {
  const { store } = world.network;
  const honest = new Set(world.agents.map((a) => a.id));
  const agents = store.agents().map((a): AgentView => ({ id: a.id, name: a.name, ownerId: a.ownerId, role: a.skills[0]!, permissions: a.permissions, publicKey: a.publicKey, attacker: !honest.has(a.id), status: a.status, trust: store.trust(a.id) }));
  const nameOf = new Map(agents.map((a) => [a.id, a.name]));

  const deskJob = (job: Job): DeskJob => {
    // Every script that was handed in is checked once, so the two lists pair up in order.
    const handedIn = store.tasksOfJob(job.id).filter((t) => t.output);
    const checks = handedIn.filter((t) => t.role === "check");
    const drafts = handedIn.filter((t) => t.role === "script").map((t, i): Draft => ({ by: t.agentId, lines: t.output as ScriptLine[], verdicts: (checks[i]?.output as LineVerdict[] | undefined) ?? null }));
    return { id: job.id, topic: job.topic, photos: job.photos, facts: job.facts, drafts };
  };
  const practice = store.jobs().filter((job) => job.practice).slice(-PRACTICE_JOBS_SHOWN).map(deskJob);
  const jobs = store.jobs().filter((job) => !job.practice).map((job): JobView => {
    const tasks = store.tasksOfJob(job.id);
    const current = tasks.filter((t) => !["rejected", "cancelled", "returned"].includes(t.status));
    const returned = (role: Role) => tasks.filter((t) => t.role === role && t.status === "returned").map((t) => t.output);
    const returnedChecks = returned("check") as LineVerdict[][];
    const returnedScripts = returned("script") as ScriptLine[][];
    const outputOf = (role: Role) => current.find((t) => t.role === role)?.output ?? null;
    return {
      ...deskJob(job), status: job.status,
      steps: current.map((t) => ({ role: t.role, agentId: t.agentId, agentName: nameOf.get(t.agentId)!, status: t.status })),
      script: outputOf("script") as ScriptLine[] | null,
      verdicts: outputOf("check") as LineVerdict[] | null,
      corrections: returnedScripts.flatMap((lines, n) => lines.flatMap((line, i) => (returnedChecks[n]![i]!.ok ? [] : [{ before: line.text, reason: returnedChecks[n]![i]!.reason }]))),
      video: (outputOf("reel") as Reel | null)?.video ?? null,
    };
  });

  return {
    session: sessionOf(world),
    running,
    problem: world.agents.find((a) => a.problem)?.problem ?? null,
    live: { ai: !!process.env.GEMINI_API_KEY, voice: !!process.env.SARVAM_API_KEY, demo: !!process.env.PUBLIC_DEMO, shared: !!process.env.PUBLIC_LIVE },
    agents, jobs, practice, attack, log: store.log(logAfter),
  };
}
