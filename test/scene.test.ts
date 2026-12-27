import assert from "node:assert/strict";
import { test } from "node:test";
import { badWork, fakeReviews, impersonation } from "../src/attacks/attacks.ts";
import { EXAMPLE_JOB, PRACTICE_JOB, World } from "../src/world.ts";
import { sceneFrom } from "../web/src/scene.ts";

test("the map always agrees with the network, whatever happened", async () => {
  const world = new World();
  const { network } = world;
  const honest = new Set(world.agents.map((a) => a.id));
  const agree = () => {
    const scene = sceneFrom(network.store.log(), (id) => !honest.has(id));
    for (const agent of network.store.agents()) {
      assert.equal(scene.trust.get(agent.id), network.trust(agent.id), agent.name);
      assert.equal(scene.status.get(agent.id), agent.status, agent.name);
    }
    return scene;
  };
  await world.run(network.postJob(PRACTICE_JOB));
  assert.deepEqual(agree().links.map((l) => `${l.from}>${l.to}`), ["quill>teacher", "inky>teacher", "teacher>quill", "quill>lens", "lens>quill", "lens>frame"]);
  assert.deepEqual([...agree().papers.values()].map((p) => [p.at, p.mark]), [["teacher", "reel"]], "the finished lesson comes back to the teacher");
  await impersonation(world);
  assert.equal(agree().attackers.length, 1);
  assert.deepEqual([...agree().scribbles.values()], [{ to: "quill", kind: "signature", blocked: true }]);
  await fakeReviews(world);
  const reviews = agree();
  assert.equal(reviews.attackers.length, 6);
  assert.ok(reviews.links.every((l) => l.tone === "nothing"));
  assert.deepEqual([...reviews.scribbles.values()].map((s) => s.kind + s.blocked), Array(5).fill("startrue"));
  await badWork(world);
  assert.equal(agree().working.size, 0);
  assert.equal(agree().attackers.length, 1);
  network.postJob(EXAMPLE_JOB);
  assert.equal(agree().attackers.length, 0, "a new lesson clears the old attack");
  await world.round();
  assert.deepEqual([...agree().working], ["quill"]);
  world.stop("quill");
  assert.equal(agree().working.size, 0);
});

test("the paper goes where the log says, and shows what is on it", async () => {
  const world = new World();
  await badWork(world);
  const log = world.network.store.log();
  const lie = log.find((e) => e.type === "assigned" && e.agentId?.startsWith("liar"))!.jobId!;
  const seen: string[] = [];
  for (let i = 1; i <= log.length; i++) {
    const paper = sceneFrom(log.slice(0, i), () => false).papers.get(lie);
    const now = paper ? `${paper.at.replace(/^liar.*/, "liar")}:${paper.mark}` : "";
    if (now && now !== seen.at(-1)) seen.push(now);
  }
  const lieAt = (type: string) => [...sceneFrom(log.slice(0, log.findIndex((e) => e.type === type && e.agentId?.startsWith("liar")) + 1), (id) => id.startsWith("liar")).scribbles.values()][0]?.blocked;
  assert.deepEqual([lieAt("submitted"), lieAt("hired"), lieAt("returned"), lieAt("rejected")], [undefined, false, false, true], "a lie is rubbed out only when the network rejects it");
  assert.deepEqual(seen, [
    "teacher:facts", "liar:facts", "liar:written", "lens:written", "lens:marked", "liar:marked", "liar:written",
    "teacher:facts", "quill:facts", "quill:written", "lens:written", "lens:passed", "frame:passed", "frame:reel", "teacher:reel",
  ]);
});
