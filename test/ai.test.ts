import assert from "node:assert/strict";
import { test } from "node:test";
import { firstGood } from "../src/skills/ai.ts";

const after = (ms: number, value: string, log: string[]) => () => {
  log.push(value);
  return new Promise<string>((resolve, reject) => setTimeout(() => (value.startsWith("bad") ? reject(new Error(value)) : resolve(value)), ms));
};

test("a quick good answer means nobody else is asked", async () => {
  const log: string[] = [];
  assert.equal(await firstGood([after(5, "a", log), after(5, "b", log)], 60), "a");
  await new Promise((done) => setTimeout(done, 90));
  assert.deepEqual(log, ["a"]);
});

test("a slow one gets company, and the first good answer wins", async () => {
  const log: string[] = [];
  assert.equal(await firstGood([after(300, "slow", log), after(5, "quick", log), after(5, "never", log)], 30), "quick");
  assert.deepEqual(log, ["slow", "quick"]);
});

test("a failure starts the next one at once, and null means that all failed", async () => {
  const log: string[] = [];
  assert.equal(await firstGood([after(5, "bad 1", log), after(5, "good", log)], 5_000), "good");
  assert.equal(await firstGood([after(5, "bad 2", log), after(5, "bad 3", log)]), null);
  assert.equal(await firstGood([]), null);
});
