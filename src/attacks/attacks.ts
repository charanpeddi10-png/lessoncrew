import { Agent, newOwner } from "../agents/agent.ts";
import { writeScript, writeScriptWithLie } from "../agents/workers.ts";
import { PRACTICE_JOB, type Lesson, type World } from "../world.ts";

/** Every value here is read back from the network after the attack, never assumed. */
export interface AttackReport {
  attack: string;
  tried: string;
  response: string[];
  badAgent: string;
  trustBefore: number;
  trustAfter: number;
  /** "not tested" when the attack never reached the defence, such as when the AI is busy. */
  result: "blocked" | "got through" | "not tested";
  notes: string[];
}

/** A new number each time, so an attack can be run again on the same network. */
const nextNumber = (world: World, name: string) => world.network.store.agents().filter((a) => a.id.startsWith(`${name}-`)).length + 1;
const fakeOwner = (world: World, name: string) => newOwner(`unknown-${name}-${nextNumber(world, name)}`);

function join(world: World, name: string, worker = writeScript, owner = fakeOwner(world, name)) {
  const number = nextNumber(world, name);
  return new Agent(world.network, { id: `${name}-${number}`, name: `${name[0]!.toUpperCase()}${name.slice(1)} ${number}`, owner, role: "script", worker });
}

const lastLogId = (world: World) => world.network.store.log().at(-1)?.id ?? 0;
const logTexts = (world: World, after: number, types: string[]) =>
  world.network.store.log(after).filter((e) => types.includes(e.type)).map((e) => e.text);

export async function impersonation(world: World): Promise<AttackReport> {
  const { network } = world;
  network.announceAttack("Impersonation");
  const victim = world.agent("quill");
  const mask = join(world, "mask");
  const jobId = network.postJob(PRACTICE_JOB);
  const before = { bad: network.trust(mask.id), victim: network.trust(victim.id), log: lastLogId(world) };

  const reply = mask.send("offer", { jobId }, victim.id);

  const usedName = network.store.offers(jobId).includes(victim.id);
  const response = [reply.ok ? "The network accepted the message." : `Refused: ${reply.error}.`, ...logTexts(world, before.log, ["impersonation", "refused"])];
  await world.run(jobId); // leave nothing half done
  return {
    attack: "Impersonation",
    tried: `${mask.profile.name} sent a job offer signed with its own key, but claimed to be ${victim.profile.name}.`,
    response,
    badAgent: mask.id,
    trustBefore: before.bad,
    trustAfter: network.trust(mask.id),
    result: !reply.ok && !usedName ? "blocked" : "got through",
    notes: [`${mask.profile.name} is now ${network.store.agent(mask.id)!.status}.`, `${victim.profile.name}'s trust was ${before.victim} when the attack happened. The fake message changed nothing for it.`],
  };
}

export async function fakeReviews(world: World): Promise<AttackReport> {
  const { network } = world;
  network.announceAttack("Fake reviews");
  const owner = fakeOwner(world, "star");
  const star = join(world, "star", writeScript, owner);
  // Two accounts under the same owner, three under made-up owners.
  const fans = [owner, owner, undefined, undefined, undefined].map((o) => join(world, "fan", writeScript, o));
  const before = { trust: network.trust(star.id), log: lastLogId(world) };

  for (const fan of fans) fan.send("review", { subjectId: star.id, jobId: null, stars: 5 });

  const after = network.trust(star.id);
  return {
    attack: "Fake reviews",
    tried: `${star.profile.name} used ${fans.length} extra accounts to give itself 5 stars.`,
    response: logTexts(world, before.log, ["review"]),
    badAgent: star.id,
    trustBefore: before.trust,
    trustAfter: after,
    result: after <= before.trust ? "blocked" : "got through",
    notes: ["Fake praise is worth nothing but is not punished. Otherwise anyone could hurt an honest agent by praising it."],
  };
}

/** Assign, write, get checked, hand it in again. One spare. */
const ROUNDS_TO_CATCH_A_LIE = 5;
const DEFAULT_LIE = "Plants take in oxygen to make food";

export async function badWork(world: World, lie = DEFAULT_LIE, lesson: Lesson = PRACTICE_JOB): Promise<AttackReport> {
  const { network } = world;
  network.announceAttack("Bad work");
  const writers = world.agents.filter((a) => a.profile.skills.includes("script"));
  const others = world.agents.filter((a) => !writers.includes(a));

  // Give every trusted writer a real job first. A newcomer only gets a chance when they are all busy.
  const busyJobs: number[] = [];
  for (const writer of writers) {
    busyJobs.push(network.postJob({ ...lesson, practice: true }));
    await world.round([writer]);
  }

  const liar = join(world, "liar", writeScriptWithLie(lie));
  const before = { trust: network.trust(liar.id), log: lastLogId(world) };
  const jobId = network.postJob({ ...lesson, practice: true });
  await world.run(jobId, [liar, ...others], ROUNDS_TO_CATCH_A_LIE);
  const finished = await world.run(jobId); // the honest writers come back

  const response = network.store.log(before.log).filter((e) => e.jobId === jobId && ["assigned", "checked", "returned", "rejected"].includes(e.type)).map((e) => e.text);
  const afterLie = network.trust(liar.id);
  const tasks = network.store.tasksOfJob(jobId);
  const lieTask = tasks.findLast((t) => t.agentId === liar.id && t.role === "script");
  const accepted = tasks.find((t) => t.role === "script" && t.status === "passed");
  for (const busyJob of busyJobs) await world.run(busyJob);
  const nextJob = network.postJob({ ...lesson, practice: true });
  await world.run(nextJob, [liar, ...world.agents]);
  const nextWriter = network.store.tasksOfJob(nextJob).find((t) => t.role === "script")?.agentId;

  const result = lieTask && ["rejected", "returned"].includes(lieTask.status) ? "blocked" : lieTask?.status === "passed" ? "got through" : "not tested";
  const notes = [
    finished && accepted ? `The lesson was finished by ${network.store.agent(accepted.agentId)!.name}.` : "The lesson was not finished.",
    `On the next job, the script work went to ${nextWriter ? network.store.agent(nextWriter)!.name : "nobody"}.`,
  ];
  if (!lieTask) notes.push(`${liar.profile.name} never won the job, so its lie was not tested.`);
  else if (result === "not tested") notes.push("The checker did not give an answer. Wait a minute, then try again.");
  return {
    attack: "Bad work",
    tried: `${liar.profile.name} took a job and wrote: "${lie}"`,
    response,
    badAgent: liar.id,
    trustBefore: before.trust,
    trustAfter: afterLie,
    result,
    notes,
  };
}

export const ATTACKS = { impersonation, "fake-reviews": fakeReviews, "bad-work": badWork };
export type AttackName = keyof typeof ATTACKS;
