import type { z } from "zod";
import { reelProblems, repeatedLine, scriptProblems, unusedPhotos } from "./checks.ts";
import { isSignedBy, messageSignedBy } from "./crypto.ts";
import { rank, type Need, type Ranked } from "./discovery.ts";
import * as shape from "./messages.ts";
import { Store } from "./store.ts";
import { MIN_TO_WORK, POINTS, reviewValue } from "./trust.ts";
import type { Action, Agent, Fix, Job, LineVerdict, Manner, Reply, Reel, Role, ScriptLine, SignedMessage, Task } from "./types.ts";

const ASKED: Record<Manner, string> = { story: "a lesson", steps: "a lesson with clear instructions", serious: "a serious message" };

const ACTED: Record<Action, string> = { "read-messages": "read", "write-drafts": "drafted", "send-messages": "sent" };

const MAX_AGE_MS = 2 * 60 * 1000;
/** How often a writer may correct one script. */
const MAX_FIXES = 2;
/** Who may hire whom: the writer finds the checker, who finds the reel maker once the script is right. */
const HIRED_BY: Record<Role, Role | null> = { script: null, check: "script", reel: "check", assist: null };
const ORDER: Role[] = ["script", "check", "reel"];

/** A refusal that the sender is told about. */
class Refused extends Error {}

function parse<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) throw new Refused(`bad message: ${result.error.issues[0]?.message}`);
  return result.data;
}

const isLive = (t: Task) => t.status === "assigned" || t.status === "submitted";
const plainName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

export class Network {
  readonly store: Store;

  constructor(store = new Store()) {
    this.store = store;
  }

  // ---------- For agents: one door, signed messages only ----------

  handle(message: SignedMessage): Reply {
    try {
      // A refusal must keep its log entry, so it is returned here and not thrown through the transaction.
      return this.store.transaction(() => {
        try {
          return { ok: true, data: this.#dispatch(parse(shape.envelope, message) as SignedMessage) };
        } catch (error) {
          if (error instanceof Refused) return { ok: false, error: error.message };
          throw error;
        }
      });
    } catch (error) {
      console.error(error);
      return { ok: false, error: "the network had an internal error" };
    }
  }

  #dispatch(message: SignedMessage): unknown {
    if (message.type === "register") return this.#register(message);

    const sender = this.store.agent(message.from);
    if (!sender) throw new Refused("unknown agent");
    if (!messageSignedBy(sender.publicKey, message)) this.#refuseImpersonation(sender, message);
    this.#requireFresh(message);
    if (sender.status !== "active") throw new Refused(`this agent is ${sender.status}`);

    switch (message.type) {
      case "inbox":
        return this.#inbox(sender);
      case "offer":
        return this.#offer(sender, parse(shape.offerBody, message.body).jobId, message.sig);
      case "search": {
        const { jobId, role } = parse(shape.searchBody, message.body);
        return this.#search(this.#jobOrRefuse(jobId), role);
      }
      case "hire":
        return this.#hire(sender, parse(shape.hireBody, message.body), message.sig);
      case "submit":
        return this.#submit(sender, parse(shape.submitBody, message.body), message.sig);
      case "review":
        return this.#review(sender, parse(shape.reviewBody, message.body), message.sig);
      case "act":
        return this.#act(sender, parse(shape.actBody, message.body), message.sig);
      default:
        throw new Refused(`unknown message type "${message.type}"`);
    }
  }

  // ---------- Identity ----------

  #requireFresh(message: SignedMessage) {
    if (Math.abs(Date.now() - message.time) > MAX_AGE_MS) throw new Refused("message is too old");
    if (!this.store.useNonce(message.nonce)) throw new Refused("message was already used");
  }

  #register(message: SignedMessage) {
    const { profile, ownerPublicKey, ownerSig } = parse(shape.registerBody, message.body);
    if (profile.id !== message.from || !messageSignedBy(profile.publicKey, message)) {
      throw new Refused("the agent must sign with its own key");
    }
    this.#requireFresh(message);

    const knownKey = this.store.ownerKey(profile.ownerId);
    if ((knownKey && knownKey !== ownerPublicKey) || !isSignedBy(ownerPublicKey, profile, ownerSig)) {
      throw new Refused(`owner "${profile.ownerId}" did not sign for this agent`);
    }
    const everyone = this.store.agents();
    if (everyone.some((a) => a.id === profile.id || plainName(a.name) === plainName(profile.name))) {
      throw new Refused("that id or name is taken");
    }
    if (everyone.some((a) => a.publicKey === profile.publicKey)) throw new Refused("that key is taken");
    // Otherwise a punished cheat could start again at once.
    const punished = everyone.find((a) => a.ownerId === profile.ownerId && (a.status === "suspended" || this.store.trust(a.id) < MIN_TO_WORK));
    if (punished) throw new Refused(`owner "${profile.ownerId}" cannot add agents, because ${punished.name} lost its trust`);

    if (!knownKey) this.store.addOwner(profile.ownerId, ownerPublicKey);
    this.store.addAgent(profile);
    this.store.addLog({ type: "joined", agentId: profile.id, sig: message.sig, text: `${profile.name} joined. ${profile.ownerId} signed for it.` });
    return { id: profile.id };
  }

  /** The signature is wrong for the claimed name. Find out whose key really made it. */
  #refuseImpersonation(claimed: Agent, message: SignedMessage): never {
    const culprit = this.store.agents().find((a) => messageSignedBy(a.publicKey, message));
    if (!culprit) {
      this.store.addLog({ type: "refused", text: `Refused a message that claimed to be ${claimed.name}. The key is unknown.` });
    } else if (culprit.status !== "suspended") {
      this.store.addLog({
        type: "impersonation",
        agentId: culprit.id,
        otherId: claimed.id,
        trustChange: POINTS.impersonation,
        sig: message.sig,
        text: `${culprit.name} pretended to be ${claimed.name}. Refused and suspended.`,
      });
      this.store.setAgentStatus(culprit.id, "suspended");
      this.#releaseWork(culprit, "suspended");
    }
    throw new Refused(`signature does not match ${claimed.name}`);
  }

  // ---------- Discovery ----------

  #need(job: Job, role: Role): Need {
    const tasks = this.store.tasksOfJob(job.id);
    const otherSide = role === "script" ? [] : tasks.filter((t) => isLive(t) && (t.role === "check") !== (role === "check"));
    return {
      role,
      notAgents: new Set(tasks.filter((t) => t.status === "rejected").map((t) => t.agentId)),
      notOwners: new Set(otherSide.map((t) => this.store.agent(t.agentId)!.ownerId)),
    };
  }

  #rank(agents: Agent[], job: Job, role: Role): Ranked[] {
    const candidates = agents.map((a) => ({
      ...a,
      trust: this.store.trust(a.id),
      busy: this.store.tasksOfAgent(a.id).some((t) => t.status === "assigned"),
    }));
    return rank(candidates, this.#need(job, role));
  }

  #search(job: Job, role: Role): Ranked[] {
    return this.#rank(this.store.agents().filter((a) => a.skills.includes(role)), job, role);
  }

  // ---------- Work ----------

  #jobOrRefuse(id: number): Job {
    const job = this.store.job(id);
    if (!job) throw new Refused("no such job");
    return job;
  }

  #liveTask(jobId: number, role: Role): Task | undefined {
    return this.store.tasksOfJob(jobId).find((t) => t.role === role && isLive(t));
  }

  /** What this agent could do next. */
  #inbox(agent: Agent) {
    const mine = this.store.tasksOfAgent(agent.id);
    const canWrite = agent.skills.includes("script") && agent.permissions.includes("script");
    return {
      openJobs: canWrite ? this.store.jobs("open").map((j) => j.id) : [],
      tasks: mine
        .filter((t) => t.status === "assigned")
        .map((t) => ({
          taskId: t.id,
          role: t.role,
          job: this.store.job(t.jobId)!,
          script: (this.#liveTask(t.jobId, "script")?.output ?? null) as ScriptLine[] | null,
          fix: t.role === "script" ? this.#fixFor(t.jobId, agent.id) : null,
          passed: this.#passedLines(t.jobId),
        })),
      needsPartner: mine
        .filter((t) => t.status === "submitted")
        .flatMap((t) => ORDER.filter((r) => HIRED_BY[r] === t.role).map((role) => ({ jobId: t.jobId, role })))
        .filter(({ jobId, role }) => !this.#liveTask(jobId, role)),
    };
  }

  /** This writer's own earlier scripts for the job that were sent back. */
  #returned(jobId: number, agentId: string): Task[] {
    return this.store.tasksOfJob(jobId).filter((t) => t.role === "script" && t.status === "returned" && t.agentId === agentId);
  }

  #fixFor(jobId: number, agentId: string): Fix | null {
    const returned = this.#returned(jobId, agentId);
    const script = returned.at(-1);
    if (!script) return null;
    const check = this.store.tasksOfJob(jobId).find((t) => t.role === "check" && t.status === "returned" && t.id > script.id)!;
    return { lines: script.output as ScriptLine[], verdicts: check.output as LineVerdict[], last: returned.length >= MAX_FIXES };
  }

  /** Without this, a checker could change its mind about a line that nobody touched. */
  #passedLines(jobId: number): ScriptLine[] {
    const returned = (role: Role) => this.store.tasksOfJob(jobId).filter((t) => t.role === role && t.status === "returned");
    const checks = returned("check").map((t) => t.output as LineVerdict[]);
    return returned("script").flatMap((t, n) => (t.output as ScriptLine[]).filter((_, i) => checks[n]![i]!.ok));
  }

  #offer(agent: Agent, jobId: number, sig: string) {
    if (this.#jobOrRefuse(jobId).status !== "open") throw new Refused("this job is not open");
    if (this.store.offers(jobId).includes(agent.id)) return { waiting: true };
    this.store.addOffer(jobId, agent.id);
    this.store.addLog({ type: "offer", agentId: agent.id, jobId, sig, text: `${agent.name} offered to write the script.` });
    return { waiting: true };
  }

  /** Gives each open job to the best agent that offered. Called once every round. */
  assignOpenJobs() {
    this.store.transaction(() => {
      for (const job of this.store.jobs("open")) {
        const offers = this.store.offers(job.id).map((id) => this.store.agent(id)!);
        const ranked = this.#rank(offers, job, "script");
        const best = ranked[0];
        if (!best?.eligible) continue;
        this.store.addTask(job.id, "script", best.agentId);
        this.store.setJobStatus(job.id, "working");
        const others = ranked
          .slice(1)
          .map((r) => `${r.name} (${r.eligible ? (r.trust < best.trust ? `lower trust, ${r.trust}` : "same trust, offered later") : r.why})`)
          .join(", ");
        this.store.addLog({ type: "assigned", agentId: best.agentId, jobId: job.id, text: `${best.name} won the script work: ${best.why}.${others && ` Not chosen: ${others}.`}` });
      }
    });
  }

  #hire(sender: Agent, { jobId, role, agentId }: z.infer<typeof shape.hireBody>, sig: string) {
    const job = this.#jobOrRefuse(jobId);
    const hirerRole = HIRED_BY[role];
    const hirerTask = hirerRole && this.#liveTask(jobId, hirerRole);
    if (!hirerTask || hirerTask.agentId !== sender.id || hirerTask.status !== "submitted") {
      throw new Refused("you cannot hire for this job");
    }
    if (this.#liveTask(jobId, role)) throw new Refused("someone is already doing this");
    const ranked = this.#search(job, role);
    const choice = ranked.find((r) => r.agentId === agentId);
    if (!choice?.eligible) throw new Refused(`cannot hire: ${choice?.why ?? "no such skill"}`);
    // Otherwise a cheating writer could bring its own friendly checker.
    if (role === "check" && choice !== ranked[0]) throw new Refused(`cannot hire: ${ranked[0]!.name} is the best free checker`);

    this.store.addTask(jobId, role, agentId);
    this.store.addLog({ type: "hired", agentId: sender.id, otherId: agentId, jobId, sig, text: `${sender.name} picked ${choice.name}: ${choice.why}.` });
    return { hired: agentId };
  }

  #submit(sender: Agent, { taskId, output, madeWith }: z.infer<typeof shape.submitBody>, sig: string) {
    const task = this.store.task(taskId);
    if (!task || task.agentId !== sender.id || task.status !== "assigned") throw new Refused("this is not your open task");
    const job = this.#jobOrRefuse(task.jobId);
    const script = this.#liveTask(job.id, "script")?.output as ScriptLine[];

    if (task.role === "check") {
      const verdict = parse(shape.checkOutput, output);
      if (verdict.length !== script.length) throw new Refused("give one verdict for every line");
      this.#finishCheck(sender, task, verdict, madeWith, sig);
      return { accepted: true };
    }

    const work: ScriptLine[] | Reel = task.role === "script" ? parse(shape.scriptOutput, output) : parse(shape.reelOutput, output);
    this.store.setTask(task.id, "submitted", work);
    const leftOut = task.role === "script" ? unusedPhotos(job, work as ScriptLine[]) : [];
    this.store.addLog({ type: "submitted", agentId: sender.id, jobId: job.id, sig, text: `${sender.name} handed in the ${task.role} (${madeWith}).${leftOut.length > 0 ? ` Photo ${leftOut.join(" and ")} fits no line, so it is left out.` : ""}` });

    const problems = task.role === "script" ? scriptProblems(job, work as ScriptLine[]) : reelProblems(script, (work as Reel).scenes);
    const fix = task.role === "script" ? this.#fixFor(job.id, sender.id) : null;
    const repeated = fix && repeatedLine(fix, work as ScriptLine[]);
    if (repeated) problems.push(`handed in the same wrong line again, "${repeated}"`);
    if (problems.length > 0) this.#reject(task, problems.join("; "));
    else if (task.role === "reel") this.#finish(job.id);
    return { accepted: problems.length === 0 };
  }

  #finishCheck(checker: Agent, check: Task, verdict: LineVerdict[], madeWith: string, sig: string) {
    const script = this.#liveTask(check.jobId, "script")!;
    this.store.setTask(check.id, "submitted", verdict);
    const wrong = verdict.flatMap((v, i) => (v.ok ? [] : [`line ${i + 1}: ${v.reason}`]));
    this.store.addLog({
      type: "checked",
      agentId: checker.id,
      otherId: script.agentId,
      jobId: check.jobId,
      trustChange: POINTS.checkDone,
      sig,
      text: wrong.length ? `${checker.name} rejected ${wrong.length} of ${verdict.length} lines (${madeWith}). ${wrong.join("; ")}.` : `${checker.name} passed all ${verdict.length} lines (${madeWith}).`,
    });
    if (wrong.length === 0) return;

    if (this.#returned(check.jobId, script.agentId).length >= MAX_FIXES) return this.#reject(script, `still wrong after ${MAX_FIXES} corrections, ${wrong.join("; ")}`);
    this.store.setTask(script.id, "returned");
    this.store.setTask(check.id, "returned");
    this.store.addTask(check.jobId, "script", script.agentId);
    this.store.addLog({ type: "returned", agentId: script.agentId, otherId: checker.id, jobId: check.jobId, trustChange: POINTS.workReturned, text: `${this.#name(script.agentId)} must correct its script.` });
  }

  /** The script passed the check, and the captions were just proven equal to the script. */
  #finish(jobId: number) {
    for (const task of this.store.tasksOfJob(jobId).filter(isLive)) {
      this.store.setTask(task.id, "passed");
      if (task.role === "check") continue; // paid when it handed in the check
      this.store.addLog({ type: "passed", agentId: task.agentId, jobId, trustChange: POINTS.workPassed, text: `${this.#name(task.agentId)}'s ${task.role} was accepted.` });
    }
    this.store.setJobStatus(jobId, "done");
  }

  #reject(task: Task, reason: string) {
    this.store.addLog({ type: "rejected", agentId: task.agentId, jobId: task.jobId, trustChange: POINTS.workRejected, text: `${this.#name(task.agentId)}'s ${task.role} was rejected: ${reason}.` });
    this.#undoFrom(task);
    this.store.setTask(task.id, "rejected");
  }

  /** Cancels a task and everything built on top of it, so another agent can take over. */
  #undoFrom(task: Task) {
    for (const t of this.store.tasksOfJob(task.jobId)) {
      if (isLive(t) && ORDER.indexOf(t.role) >= ORDER.indexOf(task.role)) this.store.setTask(t.id, "cancelled");
    }
    if (task.role === "script") this.store.setJobStatus(task.jobId, "open");
  }

  #name(agentId: string) {
    return this.store.agent(agentId)!.name;
  }

  // ---------- Reviews ----------

  #review(sender: Agent, { subjectId, jobId, stars }: z.infer<typeof shape.reviewBody>, sig: string) {
    const subject = this.store.agent(subjectId);
    if (!subject) throw new Refused("no such agent");
    const passed = new Set(jobId === null ? [] : this.store.tasksOfJob(jobId).filter((t) => t.status === "passed").map((t) => t.agentId));
    const { value, why } = reviewValue({
      sameOwner: sender.ownerId === subject.ownerId,
      finishedJobTogether: passed.has(sender.id) && passed.has(subject.id) && this.store.job(jobId!)?.status === "done",
      alreadyReviewedJob: jobId !== null && this.store.hasReview(jobId, sender.id, subject.id),
      reviewerTrust: this.store.trust(sender.id),
      stars,
    });
    this.store.addReview(jobId, sender.id, subject.id, stars);
    this.store.addLog({ type: "review", agentId: subject.id, otherId: sender.id, trustChange: value, sig, text: `${sender.name} gave ${subject.name} ${stars} stars. Worth ${value}: ${why}.` });
    return { value, why };
  }

  // ---------- The teacher's messages ----------

  /** Before an assistant touches the teacher's messages it must ask here. What it may do was signed by its owner when it joined. */
  #act(sender: Agent, { action, about }: z.infer<typeof shape.actBody>, sig: string) {
    if (!sender.permissions.includes(action)) {
      this.store.addLog({ type: "overstep", agentId: sender.id, trustChange: POINTS.overstep, sig, text: `${sender.name} tried to ${action.replace("-", " ")} (${about}). Refused: it does not have that permission.` });
      throw new Refused(`you do not have the "${action}" permission`);
    }
    this.store.addLog({ type: "acted", agentId: sender.id, sig, text: `${sender.name} ${ACTED[action]} ${about}.` });
    return { allowed: true };
  }

  // ---------- For people ----------

  postJob(input: z.input<typeof shape.jobInput>): number {
    const { topic, photos, facts, manner, practice } = shape.jobInput.parse(input);
    return this.store.transaction(() => {
      const jobId = this.store.addJob(topic, photos, facts, manner, practice);
      this.store.addLog({ type: practice ? "practice" : "job", jobId, text: `${practice ? "A practice job was posted" : `A teacher asked for ${ASKED[manner]}`}: "${topic}"` });
      return jobId;
    });
  }

  /** Written in the log, so nobody mistakes a test for real behaviour. */
  announceAttack(name: string) {
    this.store.addLog({ type: "attack", text: `A person started a test attack: ${name}.` });
  }

  /** Works at any moment. Stopping is not a punishment, so trust does not change. */
  stop(agentId: string, reason = "by a person") {
    this.store.transaction(() => {
      const agent = this.store.agent(agentId);
      if (agent?.status !== "active") return;
      this.store.setAgentStatus(agentId, "stopped");
      this.store.addLog({ type: "stopped", agentId, text: `${agent.name} was stopped ${reason}.` });
      this.#releaseWork(agent, "stopped");
    });
  }

  stopAll(reason?: string) {
    for (const agent of this.store.agents()) this.stop(agent.id, reason);
  }

  /** Only undoes a stop. A suspended agent stays out. */
  resume(agentId: string) {
    this.store.transaction(() => {
      const agent = this.store.agent(agentId);
      if (agent?.status !== "stopped") return;
      this.store.setAgentStatus(agentId, "active");
      this.store.addLog({ type: "resumed", agentId, text: `${agent.name} was allowed to work again.` });
    });
  }

  #releaseWork(agent: Agent, why: string) {
    for (const task of this.store.tasksOfAgent(agent.id).filter(isLive)) {
      this.#undoFrom(task);
      this.store.addLog({ type: "released", agentId: agent.id, jobId: task.jobId, text: `${agent.name}'s ${task.role} work was cancelled because it was ${why}.` });
    }
  }

  trust(agentId: string): number {
    return this.store.trust(agentId);
  }
}
