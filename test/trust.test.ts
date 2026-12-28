import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rank, type Candidate } from "../src/network/discovery.ts";
import { Store } from "../src/network/store.ts";
import { reviewValue, scoreFrom } from "../src/network/trust.ts";
import { EXAMPLE_JOB, World } from "../src/world.ts";

test("trust starts at 10 and stays between 0 and 100", () => {
  assert.equal(scoreFrom([]), 10);
  assert.equal(scoreFrom([-20, 5]), 5);
  assert.equal(scoreFrom(Array(50).fill(5)), 100);
});

test("a review counts only after real work together, and less from a newcomer", () => {
  const base = { sameOwner: false, finishedJobTogether: true, alreadyReviewedJob: false, reviewerTrust: 50, stars: 5 };
  assert.equal(reviewValue(base).value, 1);
  assert.equal(reviewValue({ ...base, stars: 1 }).value, -1);
  assert.equal(reviewValue({ ...base, reviewerTrust: 10 }).value, 0.2);
  assert.equal(reviewValue({ ...base, sameOwner: true }).value, 0);
  assert.equal(reviewValue({ ...base, finishedJobTogether: false }).value, 0);
  assert.equal(reviewValue({ ...base, alreadyReviewedJob: true }).value, 0);
});

const candidate = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  id, name: id, ownerId: `${id}-owner`, skills: ["check"], permissions: ["check"], publicKey: "", status: "active", trust: 20, busy: false, ...over,
});

test("the most trusted agent that can do the job comes first", () => {
  const need = { role: "check" as const, notAgents: new Set(["failed"]), notOwners: new Set(["friend-owner"]) };
  const ranked = rank([
    candidate("low"), candidate("best", { trust: 40 }), candidate("busy", { trust: 15, busy: true }),
    candidate("friend", { trust: 90 }), candidate("failed", { trust: 90 }), candidate("cheat", { trust: 0 }),
    candidate("not-allowed", { trust: 90, permissions: [] }), candidate("stopped", { trust: 90, status: "stopped" }),
  ], need);
  assert.deepEqual(ranked.filter((r) => r.eligible).map((r) => r.agentId), ["best", "low"]);
});

test("nobody takes a check while a checker with the same or more trust is only busy", () => {
  const need = { role: "check" as const, notAgents: new Set<string>(), notOwners: new Set<string>() };
  const free = (...all: Candidate[]) => rank(all, need).filter((r) => r.eligible).map((r) => r.agentId);
  const busy = candidate("busy", { busy: true });
  assert.deepEqual(free(busy, candidate("same"), candidate("less", { trust: 10 }), candidate("more", { trust: 30 })), ["more"]);
  assert.match(rank([busy, candidate("same")], need).find((r) => r.agentId === "same")!.why, /waiting for busy, who has trust 20/);
  // One who could not do the work anyway is not worth waiting for.
  assert.deepEqual(free({ ...busy, status: "stopped" }, candidate("same")), ["same"]);
});

test("the log cannot be edited, even directly in the database", () => {
  const folder = mkdtempSync(join(tmpdir(), "lessoncrew-"));
  const file = join(folder, "test.db");
  new World(new Store(file)).network.postJob(EXAMPLE_JOB);
  const db = new DatabaseSync(file);
  assert.throws(() => db.exec("UPDATE log SET trustChange = 90"), /cannot be changed/);
  assert.throws(() => db.exec("DELETE FROM log"), /cannot be changed/);
  assert.throws(() => db.exec("INSERT OR REPLACE INTO log SELECT id, time, type, text, 'quill', otherId, jobId, 90, sig FROM log WHERE id = 1"), /cannot be changed/);
  db.close();
  try { rmSync(folder, { recursive: true }); } catch { /* Windows may still hold the file */ }
});
