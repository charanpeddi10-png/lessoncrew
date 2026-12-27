import { DatabaseSync } from "node:sqlite";
import { scoreFrom } from "./trust.ts";
import type { Agent, AgentStatus, Job, JobStatus, Manner, Profile, Role, Task, TaskStatus } from "./types.ts";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS owners (id TEXT PRIMARY KEY, publicKey TEXT NOT NULL UNIQUE);
  CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, ownerId TEXT NOT NULL REFERENCES owners(id),
    skills TEXT NOT NULL, permissions TEXT NOT NULL, publicKey TEXT NOT NULL UNIQUE, status TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY, topic TEXT NOT NULL, photos TEXT NOT NULL, facts TEXT NOT NULL,
    manner TEXT NOT NULL, practice INTEGER NOT NULL, status TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS offers (
    id INTEGER PRIMARY KEY, jobId INTEGER NOT NULL, agentId TEXT NOT NULL, UNIQUE (jobId, agentId)
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY, jobId INTEGER NOT NULL, role TEXT NOT NULL, agentId TEXT NOT NULL,
    status TEXT NOT NULL, output TEXT
  );
  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY, jobId INTEGER, reviewerId TEXT NOT NULL, subjectId TEXT NOT NULL, stars INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS log (
    id INTEGER PRIMARY KEY, time INTEGER NOT NULL, type TEXT NOT NULL, text TEXT NOT NULL,
    agentId TEXT, otherId TEXT, jobId INTEGER, trustChange REAL NOT NULL, sig TEXT
  );
  CREATE INDEX IF NOT EXISTS log_by_agent ON log (agentId);
  CREATE INDEX IF NOT EXISTS tasks_by_agent ON tasks (agentId);
  CREATE INDEX IF NOT EXISTS tasks_by_job ON tasks (jobId);
  CREATE TRIGGER IF NOT EXISTS log_no_replace BEFORE INSERT ON log WHEN EXISTS (SELECT 1 FROM log WHERE id = NEW.id) BEGIN SELECT RAISE(ABORT, 'the log cannot be changed'); END;
  CREATE TRIGGER IF NOT EXISTS log_no_update BEFORE UPDATE ON log BEGIN SELECT RAISE(ABORT, 'the log cannot be changed'); END;
  CREATE TRIGGER IF NOT EXISTS log_no_delete BEFORE DELETE ON log BEGIN SELECT RAISE(ABORT, 'the log cannot be changed'); END;
`;

export interface LogEntry {
  id: number;
  time: number;
  type: string;
  text: string;
  agentId: string | null;
  /** The other agent involved, if any: who was hired, praised, checked or copied. */
  otherId: string | null;
  jobId: number | null;
  trustChange: number;
  sig: string | null;
}

interface NewLogEntry {
  type: string;
  text: string;
  agentId?: string;
  otherId?: string;
  jobId?: number;
  trustChange?: number;
  sig?: string;
}

type Row = Record<string, any>;

const toAgent = (r: Row): Agent =>
  ({ ...r, skills: JSON.parse(r.skills), permissions: JSON.parse(r.permissions) }) as Agent;
const toJob = (r: Row): Job => ({ ...r, photos: JSON.parse(r.photos), facts: JSON.parse(r.facts), practice: r.practice === 1 }) as Job;
const toTask = (r: Row): Task => ({ ...r, output: r.output ? JSON.parse(r.output) : null }) as Task;

/** All database access. No rules live here. */
export class Store {
  #db: DatabaseSync;

  constructor(file = ":memory:") {
    this.#db = new DatabaseSync(file);
    this.#db.exec(SCHEMA);
  }

  #all(sql: string, ...args: any[]): Row[] {
    return this.#db.prepare(sql).all(...args) as Row[];
  }
  #get(sql: string, ...args: any[]): Row | undefined {
    return this.#db.prepare(sql).get(...args) as Row | undefined;
  }
  #run(sql: string, ...args: any[]): number {
    return Number(this.#db.prepare(sql).run(...args).lastInsertRowid);
  }

  /** Either everything inside happens, or nothing does. */
  transaction<T>(work: () => T): T {
    this.#db.exec("BEGIN");
    try {
      const result = work();
      this.#db.exec("COMMIT");
      return result;
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
  }

  ownerKey(id: string): string | undefined {
    return this.#get("SELECT publicKey FROM owners WHERE id = ?", id)?.publicKey;
  }
  addOwner(id: string, publicKey: string) {
    this.#run("INSERT INTO owners VALUES (?, ?)", id, publicKey);
  }

  agent(id: string): Agent | undefined {
    const row = this.#get("SELECT * FROM agents WHERE id = ?", id);
    return row && toAgent(row);
  }
  agents(): Agent[] {
    return this.#all("SELECT * FROM agents ORDER BY rowid").map(toAgent);
  }
  addAgent(p: Profile) {
    this.#run("INSERT INTO agents VALUES (?, ?, ?, ?, ?, ?, 'active')",
      p.id, p.name, p.ownerId, JSON.stringify(p.skills), JSON.stringify(p.permissions), p.publicKey);
  }
  setAgentStatus(id: string, status: AgentStatus) {
    this.#run("UPDATE agents SET status = ? WHERE id = ?", status, id);
  }

  /** False if this message was already seen. */
  useNonce(nonce: string): boolean {
    if (this.#get("SELECT 1 FROM nonces WHERE nonce = ?", nonce)) return false;
    this.#run("INSERT INTO nonces VALUES (?)", nonce);
    return true;
  }

  addJob(topic: string, photos: string[], facts: string[], manner: Manner, practice: boolean): number {
    return this.#run("INSERT INTO jobs (topic, photos, facts, manner, practice, status) VALUES (?, ?, ?, ?, ?, 'open')",
      topic, JSON.stringify(photos), JSON.stringify(facts), manner, practice ? 1 : 0);
  }
  job(id: number): Job | undefined {
    const row = this.#get("SELECT * FROM jobs WHERE id = ?", id);
    return row && toJob(row);
  }
  jobs(status?: JobStatus): Job[] {
    const rows = status
      ? this.#all("SELECT * FROM jobs WHERE status = ? ORDER BY id", status)
      : this.#all("SELECT * FROM jobs ORDER BY id");
    return rows.map(toJob);
  }
  setJobStatus(id: number, status: JobStatus) {
    this.#run("UPDATE jobs SET status = ? WHERE id = ?", status, id);
  }

  addOffer(jobId: number, agentId: string) {
    this.#run("INSERT OR IGNORE INTO offers (jobId, agentId) VALUES (?, ?)", jobId, agentId);
  }
  /** In the order they arrived. */
  offers(jobId: number): string[] {
    return this.#all("SELECT agentId FROM offers WHERE jobId = ? ORDER BY id", jobId).map((r) => r.agentId);
  }

  addTask(jobId: number, role: Role, agentId: string): number {
    return this.#run("INSERT INTO tasks (jobId, role, agentId, status) VALUES (?, ?, ?, 'assigned')", jobId, role, agentId);
  }
  task(id: number): Task | undefined {
    const row = this.#get("SELECT * FROM tasks WHERE id = ?", id);
    return row && toTask(row);
  }
  tasksOfJob(jobId: number): Task[] {
    return this.#all("SELECT * FROM tasks WHERE jobId = ? ORDER BY id", jobId).map(toTask);
  }
  tasksOfAgent(agentId: string): Task[] {
    return this.#all("SELECT * FROM tasks WHERE agentId = ? ORDER BY id", agentId).map(toTask);
  }
  setTask(id: number, status: TaskStatus, output?: unknown) {
    if (output === undefined) this.#run("UPDATE tasks SET status = ? WHERE id = ?", status, id);
    else this.#run("UPDATE tasks SET status = ?, output = ? WHERE id = ?", status, JSON.stringify(output), id);
  }

  addReview(jobId: number | null, reviewerId: string, subjectId: string, stars: number) {
    this.#run("INSERT INTO reviews (jobId, reviewerId, subjectId, stars) VALUES (?, ?, ?, ?)", jobId, reviewerId, subjectId, stars);
  }
  hasReview(jobId: number, reviewerId: string, subjectId: string): boolean {
    return !!this.#get("SELECT 1 FROM reviews WHERE jobId = ? AND reviewerId = ? AND subjectId = ?", jobId, reviewerId, subjectId);
  }

  addLog(e: NewLogEntry) {
    this.#run("INSERT INTO log (time, type, text, agentId, otherId, jobId, trustChange, sig) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      Date.now(), e.type, e.text, e.agentId ?? null, e.otherId ?? null, e.jobId ?? null, e.trustChange ?? 0, e.sig ?? null);
  }
  log(afterId = 0): LogEntry[] {
    return this.#all("SELECT * FROM log WHERE id > ? ORDER BY id", afterId) as LogEntry[];
  }
  trust(agentId: string): number {
    return scoreFrom(this.#all("SELECT trustChange FROM log WHERE agentId = ? ORDER BY id", agentId).map((r) => r.trustChange));
  }
}
