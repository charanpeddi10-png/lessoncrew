import assert from "node:assert/strict";
import { test } from "node:test";
import { Agent, newOwner } from "../src/agents/agent.ts";
import { writeScript } from "../src/agents/workers.ts";
import { newKeys, signData, signMessage } from "../src/network/crypto.ts";
import { Network } from "../src/network/network.ts";
import type { Reply, Role } from "../src/network/types.ts";
import { EXAMPLE_JOB, World } from "../src/world.ts";

function refused(reply: Reply, why: RegExp) {
  assert.equal(reply.ok, false);
  assert.match((reply as { error: string }).error, why);
}

/** An agent whose keys the test controls, so it can send broken messages. */
function rawAgent(network: Network, id = "tester") {
  const keys = newKeys();
  const owner = newKeys();
  const profile = { id, name: id, ownerId: `${id}-owner`, skills: ["script"] as Role[], permissions: ["script"] as Role[], publicKey: keys.publicKey };
  const body = { profile, ownerPublicKey: owner.publicKey, ownerSig: signData(owner.privateKey, profile) };
  assert.equal(network.handle(signMessage(keys.privateKey, id, "register", body)).ok, true);
  return { keys, id };
}

test("a changed message is refused", () => {
  const network = new Network();
  const { keys, id } = rawAgent(network);
  const message = signMessage(keys.privateKey, id, "offer", { jobId: 1 });
  refused(network.handle({ ...message, body: { jobId: 2 } }), /signature does not match/);
});

test("the same message cannot be used twice", () => {
  const network = new Network();
  const { keys, id } = rawAgent(network);
  const message = signMessage(keys.privateKey, id, "inbox", {});
  assert.equal(network.handle(message).ok, true);
  refused(network.handle(message), /already used/);
});

test("an old message is refused", () => {
  const network = new Network();
  const { keys, id } = rawAgent(network);
  const { sig: _, ...message } = signMessage(keys.privateKey, id, "inbox", {});
  const old = { ...message, time: Date.now() - 10 * 60 * 1000 };
  refused(network.handle({ ...old, sig: signData(keys.privateKey, old) }), /too old/);
});

test("an impersonator with an unknown key is refused, and the victim keeps its trust", () => {
  const world = new World();
  refused(world.network.handle(signMessage(newKeys().privateKey, "quill", "inbox", {})), /does not match Quill/);
  assert.equal(world.network.trust("quill"), 10);
  assert.equal(world.network.store.agent("quill")!.status, "active");
});

test("resending an impersonator's message does not punish it twice", () => {
  const network = new World().network;
  const { keys, id } = rawAgent(network);
  const message = signMessage(keys.privateKey, "quill", "inbox", {});
  network.handle(message);
  network.handle(message);
  assert.equal(network.store.log().filter((e) => e.type === "impersonation" && e.agentId === id).length, 1);
});

test("nobody can join under another owner's name or with a look-alike agent name", () => {
  const world = new World();
  const join = (id: string, name: string, ownerId: string) => () =>
    new Agent(world.network, { id, name, owner: newOwner(ownerId), role: "script", worker: writeScript });
  assert.throws(join("sneaky", "Sneaky", "maple-school"), /did not sign/);
  assert.throws(join("quill-2", "Q-uill", "other-owner"), /taken/);
  assert.throws(join("quill-3", " Quill ", "other-owner"), /bad message/);
  assert.throws(join("quill-4", "Qu\u0456ll", "other-owner"), /bad message/); // the third letter is Cyrillic
});

test("the owner of a punished agent cannot add another one", () => {
  const world = new World();
  const owner = newOwner("bad-owner");
  const join = (id: string) => new Agent(world.network, { id, name: id, owner, role: "script", worker: writeScript });
  join("cheat-one").send("inbox", {}, "quill");
  assert.equal(world.network.store.agent("cheat-one")!.status, "suspended");
  assert.throws(() => join("cheat-two"), /cannot add agents, because cheat-one lost its trust/);
});

test("rubbish messages are refused without breaking the network", () => {
  const network = new Network();
  for (const bad of [null, 5, "hi", {}, { from: "x" }]) refused(network.handle(bad as never), /bad message/);
});

test("an agent cannot do work its owner did not allow", async () => {
  const world = new World();
  const jobId = world.network.postJob(EXAMPLE_JOB);
  await world.round();
  await world.agent("quill").step(); // hands in the script
  refused(world.agent("quill").send("hire", { jobId, role: "reel", agentId: "lens" }), /cannot hire/);
  refused(world.agent("inky").send("hire", { jobId, role: "reel", agentId: "frame" }), /cannot hire/);
});
