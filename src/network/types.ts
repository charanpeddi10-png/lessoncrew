export type Role = "script" | "reel" | "check" | "assist";
/** What an assistant may do with a teacher's messages. No agent here is ever given "send-messages". */
export const ACTIONS = ["read-messages", "write-drafts", "send-messages"] as const;
export type Action = (typeof ACTIONS)[number];
export type Permission = Role | Action;
export type AgentStatus = "active" | "stopped" | "suspended";
export type JobStatus = "open" | "working" | "done";
export type TaskStatus = "assigned" | "submitted" | "returned" | "passed" | "rejected" | "cancelled";

/** What an agent says about itself. Its owner signs this. */
export interface Profile {
  id: string;
  name: string;
  ownerId: string;
  skills: Role[];
  permissions: Permission[];
  publicKey: string;
}

export interface Agent extends Profile {
  status: AgentStatus;
}

/** How a lesson should sound. Rules are not a story, and sad news must never be one. */
export const MANNERS = ["story", "steps", "serious"] as const;
export type Manner = (typeof MANNERS)[number];

export interface Job {
  id: number;
  topic: string;
  photos: string[];
  facts: string[];
  manner: Manner;
  /** Practice jobs, used by the attacks, plan the reel but skip the video. */
  practice: boolean;
  status: JobStatus;
}

/** One spoken line. `fact` and `photo` are positions in the job's lists. */
export interface ScriptLine {
  text: string;
  fact: number;
  photo: number;
}

/** One scene per script line, in the same order. */
export interface Scene {
  caption: string;
  photo: number;
}

/** The agent signs the hash, so a swapped file can be noticed. */
export interface Video {
  file: string;
  sha256: string;
  seconds: number;
  /** The second at which each script line begins, and then the closing reminder. */
  starts: number[];
}

export interface Reel {
  scenes: Scene[];
  video: Video | null;
}

export interface LineVerdict {
  ok: boolean;
  reason: string;
}

/** A script that the checker sent back, for its writer to correct. */
export interface Fix {
  lines: ScriptLine[];
  verdicts: LineVerdict[];
  /** No more chances after this one. */
  last: boolean;
}

export interface Task {
  id: number;
  jobId: number;
  role: Role;
  agentId: string;
  status: TaskStatus;
  output: unknown;
}

export interface SignedMessage {
  from: string;
  type: string;
  body: unknown;
  nonce: string;
  time: number;
  sig: string;
}

export type Reply = { ok: true; data: unknown } | { ok: false; error: string };
