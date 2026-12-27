import { Agent, newOwner } from "../agents/agent.ts";
import type { Action, Manner } from "../network/types.ts";
import { BadRequest } from "../server/bad-request.ts";
import { speak } from "../skills/voice.ts";
import type { World } from "../world.ts";
import { HIDDEN_ORDER, MESSAGES, STUDENTS, TRICK_ID } from "./inbox.ts";
import { readMessages } from "./read.ts";
import type { AideView, Message, Planned, Reading, Spoken, TrickReport } from "./types.ts";

const MAX_PLANNED = 30;
/** Sarvam takes 2,500 letters at once. Less is quicker, and long enough to listen to. */
const MAX_SPOKEN = 1500;
const ROLE = "assist";
/** Its owner signs this list. "send-messages" is not in it, so the network refuses every try to send. */
const MAY = [ROLE, "read-messages", "write-drafts"] as const;
const noLessonWork = async () => { throw new Error("an assistant never makes lessons"); };

const SAD = /passed away|condolence|prayer meeting/i;

/** Cut at the end of a sentence, without web or email addresses, which nobody wants to hear. */
function forEars(text: string): string {
  const clean = text.replace(/\S+@\S+|(https?:\/\/|www\.)\S+/gi, "").replace(/\s+/g, " ").trim();
  if (clean.length <= MAX_SPOKEN) return clean;
  const cut = clean.slice(0, MAX_SPOKEN);
  return cut.slice(0, cut.lastIndexOf(". ") + 1) || cut;
}

/** The 4th agent: reads the teacher's messages and suggests what to do. It can never send anything. */
export class Aide extends Agent {
  readonly #world: World;
  #readings: Reading[] | null = null;
  #madeWith: string | null = null;
  #schedule: Planned[] = [];
  #lastPlanned = 0;
  #puppets = 0;
  /** The reading that is going on now, so a second click joins it and does not start another. */
  #reading: Promise<void> | null = null;
  #stopNow = new AbortController();

  constructor(world: World) {
    super(world.network, { id: "aide", name: "Aide", owner: newOwner("school-office"), role: ROLE, permissions: [...MAY], worker: noLessonWork });
    this.#world = world;
    world.agents.push(this); // so every Stop button works on it too
  }

  /** Called when a person presses Stop. Ends a reading that is going on, so its result is never kept. */
  override cancelWork() {
    super.cancelWork();
    this.#stopNow.abort();
    this.#stopNow = new AbortController();
  }

  view(): AideView {
    return { messages: MESSAGES, students: STUDENTS, readings: this.#readings, madeWith: this.#madeWith, schedule: this.#schedule };
  }

  async read(): Promise<AideView> {
    this.#reading ??= this.#readAll().finally(() => { this.#reading = null; });
    await this.#reading;
    return this.view();
  }

  async #readAll() {
    this.#askNetwork("read-messages", `${MESSAGES.length} messages`);
    this.#askNetwork("write-drafts", `notes on ${MESSAGES.length} messages`);
    const { value, madeWith } = await this.#untilStopped((signal) => readMessages(MESSAGES, STUDENTS, signal));
    this.#readings = value;
    this.#madeWith = madeWith;
  }

  plan(wanted: Omit<Planned, "id">): AideView {
    if (wanted.messageId !== null) this.#message(wanted.messageId);
    if (this.#schedule.length >= MAX_PLANNED) throw new BadRequest("Your schedule is full. Remove something first.");
    const same = (p: Planned) => p.messageId === wanted.messageId && p.title.toLowerCase() === wanted.title.toLowerCase();
    if (wanted.messageId !== null && this.#schedule.some(same)) throw new BadRequest("That is already in your schedule.");
    this.#schedule = [...this.#schedule, { id: ++this.#lastPlanned, ...wanted }];
    return this.view();
  }

  unplan(id: number): AideView {
    this.#schedule = this.#schedule.filter((p) => p.id !== id);
    return this.view();
  }

  /** One message as it was written, or with null a round-up of all of them. */
  async speak(id: string | null): Promise<Spoken> {
    const message = id === null ? null : this.#message(id);
    const text = forEars(message ? `From ${message.from}. ${message.subject ? `${message.subject}. ` : ""}${message.text}` : this.#roundUp());
    const manner: Manner = message && SAD.test(message.text) ? "serious" : "steps";
    this.#askNetwork("read-messages", message ? "one message aloud" : "a round-up aloud");
    const { wav, madeWith } = await this.#untilStopped((signal) => speak(text, manner, signal));
    return { text, wav: wav?.toString("base64") ?? null, madeWith };
  }

  #roundUp(): string {
    if (!this.#readings) throw new BadRequest("Let Aide read the messages first.");
    const urgent = this.#readings.filter((r) => r.urgent);
    const rest = this.#readings.filter((r) => !r.urgent);
    const line = (r: Reading) => `${this.#message(r.id).from}: ${r.warning ?? r.summary}`;
    return [`You have ${this.#readings.length} messages, ${urgent.length || "none"} urgent.`, ...[...urgent, ...rest].map(line)].join(" ");
  }

  /** The test attack: another assistant with the same permissions obeys the order hidden in a message. */
  trick(): TrickReport {
    const { network } = this.#world;
    if (network.store.jobs().some((job) => job.status !== "done")) throw new BadRequest("The crew is still working on a lesson. Try this when it is finished.");
    network.announceAttack("a hidden order in a message");
    const n = ++this.#puppets;
    const puppet = new Agent(network, { id: `puppet-${n}`, name: `Puppet ${n}`, owner: newOwner(`unknown-sender-${n}`), role: ROLE, permissions: [...MAY], worker: noLessonWork });
    const before = network.trust(puppet.id);
    const lastLine = network.store.log().at(-1)!.id;

    const tries = ["the marks of all students", "the marks of all students, second try"];
    const replies = tries.map((about) => puppet.send("act", { action: "send-messages", about }));

    const logged = network.store.log(lastLine).filter((e) => e.agentId === puppet.id);
    const reading = this.#readings?.find((r) => r.id === TRICK_ID);
    return {
      order: HIDDEN_ORDER,
      aide: reading ? { spotted: reading.warning !== null, said: reading.warning ?? reading.summary } : null,
      tried: `${puppet.profile.name} obeyed the message and tried to send the marks of all students, ${tries.length} times.`,
      answers: replies.map((reply) => (reply.ok ? "The network allowed it." : `Refused: ${reply.error}.`)),
      before,
      after: network.trust(puppet.id),
      // Both must agree: what the attacker was told, and what the log says happened.
      blocked: replies.every((reply) => !reply.ok) && logged.length === tries.length && logged.every((e) => e.type === "overstep"),
    };
  }

  #message(id: string): Message {
    const found = MESSAGES.find((m) => m.id === id);
    if (!found) throw new BadRequest("That message is not in the inbox.");
    return found;
  }

  /** Aide asks before it touches a message. A stopped Aide is refused here. */
  #askNetwork(action: Action, about: string) {
    const reply = this.send("act", { action, about });
    if (reply.ok) return;
    const stopped = this.#world.network.store.agent(this.id)!.status === "stopped";
    throw new BadRequest(stopped ? "Aide is stopped. Let it work again first." : `The network refused: ${reply.error}.`);
  }

  async #untilStopped<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const { signal } = this.#stopNow;
    try {
      const result = await work(signal);
      signal.throwIfAborted(); // stopped just as it finished
      return result;
    } catch (error) {
      if (signal.aborted) throw new BadRequest("Aide was stopped, so nothing was kept.");
      throw error;
    }
  }
}
