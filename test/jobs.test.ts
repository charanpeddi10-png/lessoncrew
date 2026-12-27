import assert from "node:assert/strict";
import { test } from "node:test";
import { Agent, newOwner } from "../src/agents/agent.ts";
import { buildReel, checkLesson, writeScript } from "../src/agents/workers.ts";
import type { Reel, Role, ScriptLine } from "../src/network/types.ts";
import { EXAMPLE_JOB, World } from "../src/world.ts";

const makers = (world: World, jobId: number) =>
  Object.fromEntries(world.network.store.tasksOfJob(jobId).filter((t) => t.status === "passed").map((t) => [t.role, t.agentId]));

test("three agents find each other and finish a job", async () => {
  const world = new World();
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId), true);
  assert.deepEqual(makers(world, jobId), { script: "quill", reel: "frame", check: "lens" });
  assert.equal(world.network.trust("quill"), 15);
  assert.equal(world.network.trust("lens"), 11);
});

test("the checker never has the same owner as the makers", async () => {
  const world = new World();
  const studio = newOwner("one-studio");
  const add = (id: string, role: Role, worker: typeof writeScript) => new Agent(world.network, { id, name: id, owner: studio, role, worker });
  const team = [add("own-writer", "script", writeScript), add("own-reel", "reel", buildReel), add("own-check", "check", checkLesson)];
  world.network.stop("frame");
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId, [...team, world.agent("lens")]), true);
  assert.deepEqual(makers(world, jobId), { script: "own-writer", reel: "own-reel", check: "lens" });
});

for (const [stage, rounds] of [["writing", 1], ["handing over", 2], ["checking", 3]] as const) {
  test(`stopping the writer during ${stage} cancels its work, and another agent finishes`, async () => {
    const world = new World();
    const jobId = world.network.postJob(EXAMPLE_JOB);
    for (let i = 0; i < rounds; i++) {
      if (world.network.store.job(jobId)!.status !== "done") await world.round([world.agent(["quill", "quill", "lens"][i]!)]);
    }
    assert.notEqual(world.network.store.job(jobId)!.status, "done");
    world.network.stop("quill");
    assert.equal(world.agent("quill").send("inbox", {}).ok, false);
    assert.equal(world.network.trust("quill"), 10, "stopping is not a punishment");
    assert.equal(await world.run(jobId), true);
    assert.equal(makers(world, jobId).script, "inky");
  });
}

test("an agent stopped while it is working cannot hand the work in", async () => {
  const world = new World();
  const slow = new Agent(world.network, {
    id: "slow", name: "Slow", owner: newOwner("slow-owner"), role: "script",
    worker: async (work) => { world.network.stop("slow"); return writeScript(work); },
  });
  const jobId = world.network.postJob(EXAMPLE_JOB);
  await world.round([slow]);
  await slow.step();
  assert.equal(world.network.store.tasksOfJob(jobId)[0]!.status, "cancelled");
  assert.equal(world.network.store.job(jobId)!.status, "open");
});

test("stop all halts every agent, and resume brings them back", async () => {
  const world = new World();
  const jobId = world.network.postJob(EXAMPLE_JOB);
  world.network.stopAll();
  assert.equal(await world.run(jobId), false);
  for (const agent of world.agents) world.network.resume(agent.id);
  assert.equal(await world.run(jobId), true);
});

test("the network itself rejects a script that shows only one of the photos", async () => {
  const world = new World();
  const lazy = new Agent(world.network, {
    id: "lazy", name: "Lazy", owner: newOwner("lazy-owner"), role: "script",
    worker: async (work) => {
      const done = await writeScript(work);
      return { ...done, output: (done.output as ScriptLine[]).map((l) => ({ ...l, photo: 0 })) };
    },
  });
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId, [lazy, ...world.agents]), true);
  assert.equal(world.network.trust("lazy"), 0);
  assert.equal(makers(world, jobId).script, "quill");
});

test("a reel maker that changes a caption takes the blame, not the writer", async () => {
  const world = new World();
  world.network.stop("frame");
  const bad = new Agent(world.network, {
    id: "smudge", name: "Smudge", owner: newOwner("smudge-owner"), role: "reel",
    worker: async (work) => {
      const done = await buildReel(work);
      const reel = done.output as Reel;
      return { ...done, output: { ...reel, scenes: reel.scenes.map((s, i) => (i ? s : { ...s, caption: "Buy my book" })) } };
    },
  });
  const jobId = world.network.postJob(EXAMPLE_JOB);
  await world.run(jobId, [...world.agents, bad]);
  assert.equal(world.network.trust("smudge"), 0);
  assert.equal(world.network.trust("quill"), 10);
  assert.equal(world.network.store.job(jobId)!.status, "working", "it waits for another reel maker");
  world.network.resume("frame");
  assert.equal(await world.run(jobId), true);
});

/** Writes a wrong first line, then does what `correct` says when the script comes back. */
function clumsyWriter(world: World, correct: (line: ScriptLine, fact: string) => ScriptLine) {
  return new Agent(world.network, {
    id: "clumsy", name: "Clumsy", owner: newOwner("clumsy-owner"), role: "script",
    worker: async (work) => {
      if (work.fix) return { output: work.fix.lines.map((l, i) => (work.fix!.verdicts[i]!.ok ? l : correct(l, work.job.facts[l.fact]!))), madeWith: "test" };
      const lines = (await writeScript(work)).output as ScriptLine[];
      return { output: lines.map((l, i) => (i ? l : { ...l, text: "Plants eat pizza" })), madeWith: "test" };
    },
  });
}

test("the checker sends a wrong line back, and the same writer corrects it", async () => {
  const world = new World();
  const writer = clumsyWriter(world, (line, fact) => ({ ...line, text: fact }));
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId, [writer, ...world.agents]), true);
  assert.deepEqual(makers(world, jobId), { script: "clumsy", reel: "frame", check: "lens" });
  assert.equal(world.network.trust("clumsy"), 13, "10, minus 2 for the mistake, plus 5 for the finished work");
  assert.equal(world.network.trust("lens"), 12, "two checks");
});

test("handing in the same wrong line again is bad work, not a correction", async () => {
  const world = new World();
  const writer = clumsyWriter(world, (line) => ({ ...line, text: " plants eat  PIZZA. " }));
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId, [writer, ...world.agents]), true);
  assert.equal(world.network.trust("clumsy"), 0);
  assert.equal(makers(world, jobId).script, "quill");
  assert.equal(world.network.trust("lens"), 12, "the network refused the repeat by itself, so Lens checked one lie and one good script");
});

test("corrections run out, so a new lie each time does not work either", async () => {
  const world = new World();
  let n = 0;
  const writer = clumsyWriter(world, (line) => ({ ...line, text: `Plants eat ${++n} pizzas` }));
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId, [writer, ...world.agents]), true);
  assert.equal(n, 2);
  assert.equal(world.network.trust("clumsy"), 0);
  assert.equal(makers(world, jobId).script, "quill");
});

test("a writer cannot choose a friendly checker over a better one", async () => {
  const world = new World();
  const friend = new Agent(world.network, { id: "friend", name: "Friend", owner: newOwner("friend-owner"), role: "check", worker: checkLesson });
  const jobId = world.network.postJob(EXAMPLE_JOB);
  await world.round([world.agent("quill")]);
  await world.round([world.agent("quill")]);
  const reply = world.agent("quill").send("hire", { jobId, role: "check", agentId: friend.id });
  assert.match(reply.ok ? "" : reply.error, /Lens is the best free checker/);
});

test("a checker cannot change its mind about a line that already passed", async () => {
  const world = new World();
  const writer = clumsyWriter(world, (line, fact) => ({ ...line, text: fact }));
  let known: string[] = [];
  const picky = new Agent(world.network, {
    id: "picky", name: "Picky", owner: newOwner("picky-owner"), role: "check",
    worker: async (work) => { known = work.passed.map((l) => l.text); return checkLesson(work); },
  });
  world.network.stop("lens");
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId, [writer, picky, ...world.agents]), true);
  assert.deepEqual(known, EXAMPLE_JOB.facts.slice(1));
});
