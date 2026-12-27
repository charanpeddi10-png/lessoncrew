import { Agent, newOwner, type Worker } from "./agents/agent.ts";
import { buildReel, checkLesson, writeScript } from "./agents/workers.ts";
import { Network } from "./network/network.ts";
import type { Store } from "./network/store.ts";
import type { Manner } from "./network/types.ts";

const MAX_ROUNDS = 20;
const MAX_TROUBLED_ROUNDS = 2;

/** What the honest agents can do. The default needs no keys, internet or FFmpeg. */
export interface Skills {
  quill: Worker;
  inky: Worker;
  frame: Worker;
  lens: Worker;
}
export const BASIC_SKILLS: Skills = { quill: writeScript, inky: writeScript, frame: buildReel, lens: checkLesson };

export interface Lesson {
  topic: string;
  photos: string[];
  facts: string[];
  manner?: Manner;
}

export const EXAMPLE_JOB = {
  topic: "How do plants make food?",
  photos: ["example/photos/plant.jpg", "example/photos/leaves.jpg", "example/photos/soil.jpg"],
  facts: [
    "Plants take in carbon dioxide to make food",
    "Leaves use sunlight to make food",
    "Roots take in water from the soil",
    "Plants give out oxygen",
  ],
  manner: "story" as const,
};
export const PRACTICE_JOB = { ...EXAMPLE_JOB, practice: true };

/** The network plus its four honest agents. Two of them compete to write scripts. */
export class World {
  readonly network: Network;
  readonly agents: Agent[];

  constructor(store?: Store, skills = BASIC_SKILLS) {
    const network = (this.network = new Network(store));
    this.agents = [
      new Agent(network, { id: "quill", name: "Quill", owner: newOwner("maple-school"), role: "script", worker: skills.quill }),
      new Agent(network, { id: "inky", name: "Inky", owner: newOwner("river-school"), role: "script", worker: skills.inky }),
      new Agent(network, { id: "frame", name: "Frame", owner: newOwner("lake-studio"), role: "reel", worker: skills.frame }),
      new Agent(network, { id: "lens", name: "Lens", owner: newOwner("open-facts"), role: "check", worker: skills.lens }),
    ];
  }

  agent(id: string): Agent {
    const found = this.agents.find((a) => a.id === id);
    if (!found) throw new Error(`no agent called ${id}`);
    return found;
  }

  /** Stops one agent now, even in the middle of its work. */
  stop(id: string) {
    this.network.stop(id);
    this.agents.find((a) => a.id === id)?.cancelWork();
  }

  stopAll() {
    this.network.stopAll();
    for (const agent of this.agents) agent.cancelWork();
  }

  /** Every agent gets one turn, then open jobs are handed out. */
  async round(agents = this.agents) {
    for (const agent of agents) await agent.step();
    this.network.assignOpenJobs();
  }

  /** Returns whether the job was finished. `agents` limits who gets a turn. */
  async run(jobId: number, agents = this.agents, maxRounds = MAX_ROUNDS): Promise<boolean> {
    let troubled = 0;
    for (let i = 0; i < maxRounds && this.network.store.job(jobId)?.status !== "done"; i++) {
      await this.round(agents);
      troubled = agents.some((a) => a.problem) ? troubled + 1 : 0;
      if (troubled >= MAX_TROUBLED_ROUNDS) break;
    }
    return this.network.store.job(jobId)?.status === "done";
  }
}
