import { ATTACKS, type AttackName, type AttackReport } from "../attacks/attacks.ts";
import type { World } from "../world.ts";

/** Keeps the agents working on unfinished lessons, one at a time. */
export class Runner {
  readonly #world: World;
  #running = false;
  #again = false;
  attack: { name: AttackName; report: AttackReport | null } | null = null;

  constructor(world: World) {
    this.#world = world;
  }

  get running() {
    return this.#running;
  }

  /** Safe to call at any time: after a new job, after "resume" and after a problem. */
  async start(): Promise<void> {
    this.#again = true;
    if (this.#running) return;
    this.#running = true;
    try {
      while (this.#again) {
        this.#again = false;
        await this.#finishJobs();
      }
    } finally {
      this.#running = false;
    }
  }

  /** Runs one attack while nothing else is running. False if the agents are not free. */
  startAttack(name: AttackName, lie?: string): boolean {
    const { store } = this.#world.network;
    // The assistant takes no part in lessons, so it may be stopped.
    const crew = this.#world.agents.filter((a) => !a.profile.skills.includes("assist"));
    const free = !this.#running && store.jobs().every((j) => j.status === "done") && crew.every((a) => store.agent(a.id)!.status === "active");
    if (!free) return false;
    this.#running = true;
    const attack: Runner["attack"] = (this.attack = { name, report: null });
    // The attack uses the teacher's latest lesson, if there is one.
    const latest = store.jobs().findLast((j) => !j.practice);
    const lesson = latest && { topic: latest.topic, photos: latest.photos, facts: latest.facts, manner: latest.manner };
    ATTACKS[name](this.#world, lie, lesson)
      .then((report) => { attack.report = report; })
      .catch((error) => { console.error(error); this.attack = null; })
      .finally(() => {
        this.#running = false;
        void this.start(); // finishes anything the attack left behind
      });
    return true;
  }

  async #finishJobs() {
    const { store } = this.#world.network;
    for (let job = store.jobs().find((j) => j.status !== "done"); job; job = store.jobs().find((j) => j.status !== "done")) {
      // Stopped agents or a busy AI. It waits here until a person continues.
      if (!(await this.#world.run(job.id))) return;
    }
  }
}
