import assert from "node:assert/strict";
import { test } from "node:test";
import { World } from "../src/world.ts";
import { flourish, handwritten } from "../web/src/handwriting.ts";

test("every agent can sign its name, and unknown letters fall back to plain text", () => {
  for (const { name } of new World().network.store.agents()) assert.ok(handwritten(name), name);
  assert.equal(handwritten("Zed 9"), null);
});

test("a squiggle belongs to one signature", () => {
  assert.equal(flourish("zbJHE3CM9aQ1", 200), flourish("zbJHE3CM9aQ1", 200));
  assert.notEqual(flourish("zbJHE3CM9aQ1", 200), flourish("zbJHE3CM9aQ2", 200));
});
