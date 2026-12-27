import { newKeys, signData, signMessage, type Keys } from "../network/crypto.ts";
import type { Network } from "../network/network.ts";
import type { Ranked } from "../network/discovery.ts";
import type { Fix, Job, Permission, Profile, Reply, Role, ScriptLine } from "../network/types.ts";

export interface Owner {
  id: string;
  keys: Keys;
}
export const newOwner = (id: string): Owner => ({ id, keys: newKeys() });

export interface Assignment {
  taskId: number;
  role: Role;
  job: Job;
  script: ScriptLine[] | null;
  /** Set when the checker sent this writer's script back. */
  fix: Fix | null;
  /** Lines of this job that already passed a check. They are not judged again. */
  passed: ScriptLine[];
}
/** `madeWith` is shown to people, so they know what was live, recorded or done without AI. */
export interface Work {
  output: unknown;
  madeWith: string;
}
/** The skill itself. Everything else about an agent is the same. The signal fires when a person stops the agent. */
export type Worker = (work: Assignment & { signal: AbortSignal }) => Promise<Work>;

interface Inbox {
  openJobs: number[];
  tasks: Assignment[];
  needsPartner: { jobId: number; role: Role }[];
}

interface AgentOptions {
  id: string;
  name: string;
  owner: Owner;
  role: Role;
  worker: Worker;
  /** The role itself, unless the owner says otherwise. */
  permissions?: Permission[];
}

export class Agent {
  readonly profile: Profile;
  readonly #keys = newKeys(); // never leaves this object
  readonly #network: Network;
  readonly #worker: Worker;
  #stopWork = new AbortController();
  /** The last problem with doing the work, such as a busy AI. The task is tried again next turn. */
  problem: string | null = null;

  constructor(network: Network, { id, name, owner, role, worker, permissions = [role] }: AgentOptions) {
    this.#network = network;
    this.#worker = worker;
    this.profile = { id, name, ownerId: owner.id, skills: [role], permissions, publicKey: this.#keys.publicKey };
    const reply = this.send("register", {
      profile: this.profile,
      ownerPublicKey: owner.keys.publicKey,
      ownerSig: signData(owner.keys.privateKey, this.profile),
    });
    if (!reply.ok) throw new Error(`${name} could not join: ${reply.error}`);
  }

  get id() {
    return this.profile.id;
  }

  /** `claimedId` lets an attacker lie about who it is. Honest agents never set it. */
  send(type: string, body: unknown, claimedId = this.profile.id): Reply {
    return this.#network.handle(signMessage(this.#keys.privateKey, claimedId, type, body));
  }

  /** One turn: offer for open jobs, do assigned work, find the next partner. */
  async step(): Promise<void> {
    const reply = this.send("inbox", {});
    if (!reply.ok) return; // stopped or suspended
    const inbox = reply.data as Inbox;

    for (const jobId of inbox.openJobs) this.send("offer", { jobId });
    for (const work of inbox.tasks) await this.#doWork(work);
    for (const need of inbox.needsPartner) this.#hirePartner(need);
  }

  async #doWork(work: Assignment) {
    const { signal } = this.#stopWork;
    try {
      const done = await this.#worker({ ...work, signal });
      this.problem = null;
      this.send("submit", { taskId: work.taskId, ...done });
    } catch (error) {
      if (!signal.aborted) this.problem = error instanceof Error ? error.message : String(error);
    }
  }

  /** Ends work that is already running, including AI calls and video making. */
  cancelWork() {
    this.#stopWork.abort();
    this.#stopWork = new AbortController();
  }

  #hirePartner(need: { jobId: number; role: Role }) {
    const found = this.send("search", need);
    if (!found.ok) return;
    const best = (found.data as Ranked[])[0];
    if (best?.eligible) this.send("hire", { ...need, agentId: best.agentId });
  }
}
