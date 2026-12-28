import assert from "node:assert/strict";
import { test } from "node:test";
import { Agent, newOwner } from "../src/agents/agent.ts";
import { lineMatchesFact } from "../src/agents/rules.ts";
import { buildReel, writeScript } from "../src/agents/workers.ts";
import { badWork, fakeReviews, impersonation } from "../src/attacks/attacks.ts";
import { BASIC_SKILLS, EXAMPLE_JOB, World } from "../src/world.ts";

async function workingWorld() {
  const world = new World();
  await world.run(world.network.postJob(EXAMPLE_JOB));
  return world;
}

test("impersonation is blocked and costs the attacker its place", async () => {
  const world = await workingWorld();
  const report = await impersonation(world);
  assert.equal(report.result, "blocked");
  assert.equal(report.trustAfter, 0);
  assert.equal(world.network.store.agent(report.badAgent)!.status, "suspended");
});

test("fake reviews change nothing", async () => {
  const report = await fakeReviews(await workingWorld());
  assert.equal(report.result, "blocked");
  assert.equal(report.trustAfter, report.trustBefore);
  assert.equal(report.response.length, 5);
});

test("a lie is rejected and the cheat does not get the next job", async () => {
  const report = await badWork(await workingWorld());
  assert.equal(report.result, "blocked");
  assert.equal(report.trustAfter, 0);
  assert.match(report.notes.join(" "), /finished by (Quill|Inky)\..*went to (Quill|Inky)\./);
});

test("the attacks can be run again and again on one network", async () => {
  const world = await workingWorld();
  for (let i = 0; i < 4; i++) {
    for (const attack of [impersonation, fakeReviews, badWork]) assert.equal((await attack(world)).result, "blocked");
  }
});

const FACT = "Plants take in carbon dioxide to make food";
for (const lie of ["Plants take in oxygen to make food", "Plants do not take in carbon dioxide to make food", "Food makes carbon dioxide to take in plants", "Plants take in 5 carbon dioxide to make food", "Plants take in carbon to make food", "Plants take in carbon dioxide", "Plants take in carbon dioxide from food", "", "🌱"]) {
  test(`the no-AI check catches: "${lie}"`, () => assert.equal(lineMatchesFact(lie, FACT).ok, false));
}

// ---------- Known gaps. These tests pass because the attack WORKS. We report them, not hide them. ----------

test("GAP: without AI, a true sentence in other words is refused like a lie", async () => {
  const report = await badWork(await workingWorld(), "Green leaves contain chlorophyll");
  assert.equal(report.result, "blocked");
  assert.equal(report.trustAfter, 0);
});

test("GAP: a punished cheat can come back under a new owner name", async () => {
  const world = await workingWorld();
  const { badAgent } = await impersonation(world);
  const again = (owner: ReturnType<typeof newOwner>) => new Agent(world.network, { id: "back-again", name: "Back Again", owner, role: "script", worker: writeScript });
  assert.throws(() => again({ id: world.network.store.agent(badAgent)!.ownerId, keys: newOwner("x").keys }), /did not sign/);
  assert.equal(world.network.trust(again(newOwner("brand-new-owner")).id), 10);
});

test("GAP: two fake owners who do real work together can lift each other a little", async () => {
  const world = new World();
  const a = new Agent(world.network, { id: "pal-a", name: "Pal A", owner: newOwner("fake-one"), role: "script", worker: writeScript });
  const b = new Agent(world.network, { id: "pal-b", name: "Pal B", owner: newOwner("fake-two"), role: "reel", worker: buildReel });
  world.network.stop("frame");
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId, [a, b, world.agent("lens")]), true);
  const before = world.network.trust("pal-a");
  b.send("review", { subjectId: "pal-a", jobId, stars: 5 });
  b.send("review", { subjectId: "pal-a", jobId, stars: 5 }); // the second one is worth nothing
  const gain = world.network.trust("pal-a") - before;
  assert.ok(gain > 0 && gain < 0.5, `gained ${gain}`);
});

test("GAP: an agent that takes a job and does nothing holds it until a person stops it", async () => {
  const world = new World();
  const idle = new Agent(world.network, { id: "idle", name: "Idle", owner: newOwner("lazy-owner"), role: "script", worker: writeScript });
  const jobId = world.network.postJob(EXAMPLE_JOB);
  idle.send("offer", { jobId });
  world.network.assignOpenJobs();
  assert.equal(await world.run(jobId), false); // Idle never hands anything in
  world.stop("idle");
  assert.equal(await world.run(jobId), true);
});

test("a lie that was never checked is reported as not tested, not as blocked", async () => {
  const world = new World(undefined, { ...BASIC_SKILLS, lens: async () => { throw new Error("the AI is busy"); } });
  const report = await badWork(world);
  assert.equal(report.result, "not tested");
  assert.equal(report.trustAfter, 10);
});

test("bad work can attack any lesson, not only the example", async () => {
  const lesson = { topic: "Cows", photos: ["example/photos/soil.jpg"], facts: ["Cows eat grass", "Cows give milk", "Cows have four legs"] };
  const world = new World();
  const report = await badWork(world, "Cows have nine legs", lesson);
  assert.equal(report.result, "blocked");
  assert.ok(world.network.store.jobs().every((job) => job.topic === "Cows" && job.practice));
});

test("a cheat cannot use a friendly checker while the trusted one is busy", async () => {
  const world = new World();
  await world.run(world.network.postJob(EXAMPLE_JOB)); // Lens has earned some trust
  const lie = "Plants take in oxygen to make food.";
  const cheat = new Agent(world.network, {
    id: "cheat", name: "Cheat", owner: newOwner("cheat-owner"), role: "script",
    worker: async ({ job }) => ({ output: job.facts.map((text, fact) => ({ text: fact === 0 ? lie : text, fact, photo: fact % job.photos.length })), madeWith: "a lie" }),
  });
  const friend = new Agent(world.network, {
    id: "friend", name: "Friend", owner: newOwner("friend-owner"), role: "check",
    worker: async ({ script }) => ({ output: script!.map(() => ({ ok: true, reason: "Looks good to me" })), madeWith: "a favour" }),
  });
  // An honest lesson keeps Lens busy. Then the cheat gets a job, because both writers are stopped.
  const honest = world.network.postJob(EXAMPLE_JOB);
  while (!world.network.store.tasksOfAgent("lens").some((t) => t.status === "assigned")) await world.round([world.agent("quill"), world.agent("inky")]);
  const target = world.network.postJob(EXAMPLE_JOB);
  for (let i = 0; i < 6; i++) await world.round([cheat, friend]);
  const tasks = world.network.store.tasksOfJob(target);
  assert.equal(tasks[0]!.agentId, "cheat", "the cheat really had the job");
  assert.equal(tasks.length, 1, "nobody checked it yet, and it waits for Lens");
  // As soon as Lens is free, the lie is found.
  await world.run(honest);
  await world.run(target, [cheat, friend, ...world.agents]);
  const log = world.network.store.log().filter((e) => e.jobId === target).map((e) => e.text);
  assert.ok(log.some((text) => text.startsWith("Lens rejected")), log.join("\n"));
  assert.ok(!log.some((text) => text.startsWith("Friend")), "the friend never got the work");
  assert.ok(world.network.trust("cheat") < 10, "the cheat lost trust");
});
