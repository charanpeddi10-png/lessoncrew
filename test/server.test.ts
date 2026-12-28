import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createApp } from "../src/server/app.ts";
import type { StateView } from "../src/server/view.ts";
import { BASIC_SKILLS, EXAMPLE_JOB, World } from "../src/world.ts";

let base = "";
// The first script is never finished, so there is always time to press Stop. The later ones are only slow.
let firstScript = true;
const world = new World(undefined, {
  ...BASIC_SKILLS,
  quill: async (work) => {
    const endless = firstScript;
    firstScript = false;
    await new Promise<void>((resolve, reject) => {
      const timer = endless ? undefined : setTimeout(resolve, 600);
      work.signal.addEventListener("abort", () => { clearTimeout(timer); reject(work.signal.reason); });
    });
    return BASIC_SKILLS.quill(work);
  },
});
const server = createApp(world);
before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const post = (path: string, body: unknown, headers = {}) =>
  fetch(`${base}/api/${path}`, { method: "POST", headers, body: Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body) });
const state = async () => (await (await fetch(`${base}/api/state`)).json()) as StateView;
async function until(what: string, ready: (s: StateView) => boolean): Promise<StateView> {
  for (let i = 0; i < 100; i++) {
    const now = await state();
    if (ready(now)) return now;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  return assert.fail(`never happened: ${what}`);
}

test("a job can be created, stopped in the middle, continued and finished", async () => {
  const { id } = await (await post("jobs", EXAMPLE_JOB)).json();
  await until("writing", (s) => s.jobs[0]?.steps[0]?.status === "assigned");
  await post("stop", {});
  const paused = await until("paused", (s) => !s.running);
  assert.equal(paused.jobs[0]!.status, "open");
  assert.ok(paused.agents.every((a) => a.status === "stopped" && a.trust === 10));
  await post("resume", {});
  const done = await until("done", (s) => s.jobs.some((j) => j.id === id && j.status === "done"));
  assert.deepEqual(done.jobs[0]!.steps.map((s) => s.agentName), ["Quill", "Lens", "Frame"]);
});

test("a photo is saved as a clean JPEG, and junk is refused", async () => {
  const saved = await post("photos", await readFile("example/photos/soil.jpg"));
  const { file } = await saved.json();
  const image = await fetch(`${base}/${file}`);
  assert.equal(image.headers.get("content-type"), "image/jpeg");
  for (const junk of [Buffer.from("#!/bin/sh"), Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]), Buffer.alloc(0)]) {
    assert.equal((await post("photos", junk)).status, 400);
  }
});

test("three facts are enough for six photos, and the lesson is finished", async () => {
  const photos = Array.from({ length: 6 }, (_, i) => EXAMPLE_JOB.photos[i % EXAMPLE_JOB.photos.length]!);
  const reply = await post("jobs", { ...EXAMPLE_JOB, facts: EXAMPLE_JOB.facts.slice(0, 3), photos });
  assert.equal(reply.status, 200, await reply.clone().text());
  const { id } = await reply.json();
  await until("done", (s) => s.jobs.some((j) => j.id === id && j.status === "done"));
});

test("bad jobs are refused with a message a person can use", async () => {
  const cases: [object, RegExp][] = [
    [{ ...EXAMPLE_JOB, facts: ["One fact here"] }, /at least 3 facts/],
    [{ ...EXAMPLE_JOB, topic: " " }, /topic/],
    [{ ...EXAMPLE_JOB, photos: [] }, /at least one photo/],
    [{ ...EXAMPLE_JOB, photos: ["../.env"] }, /Upload that photo again/],
    [{ ...EXAMPLE_JOB, photos: ["data/uploads/../../.env"] }, /Upload that photo again/],
  ];
  for (const [job, message] of cases) {
    const reply = await post("jobs", job);
    assert.equal(reply.status, 400);
    assert.match((await reply.json()).error, message);
  }
  assert.equal((await fetch(`${base}/api/jobs`, { method: "POST", body: "{" })).status, 400);
});

test("a title about something else is refused, and a better one is offered", async () => {
  const review = { about: "plants", titleFits: false, betterTitle: "How plants make food", manner: "story" };
  const realFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "made-up-key";
  globalThis.fetch = async (url, options) =>
    String(url).includes("googleapis") ? Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(review) }] } }] }) : realFetch(url, options);
  try {
    const before = (await state()).jobs.length;
    const reply = await post("jobs", { ...EXAMPLE_JOB, topic: "How to buy a car" });
    assert.equal(reply.status, 400);
    const { error, title } = await reply.json();
    assert.match(error, /does not match your facts/);
    assert.equal(title, "How plants make food");
    assert.equal((await state()).jobs.length, before, "no agent starts work on it");
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.GEMINI_API_KEY;
  }
});

test("private files are never served, and other websites cannot press buttons", async () => {
  for (const path of ["/.env", "/..%2f.env", "/data/../.env", "/package.json", "/assets/../../.env", "/recorded/x.json"]) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
  assert.equal((await post("stop", {}, { origin: "https://example.com" })).status, 403);
  assert.ok((await state()).agents.some((a) => a.status === "active"));
});

test("part of a file can be asked for, as video players do", async () => {
  const reply = await fetch(`${base}/example/photos/soil.jpg`, { headers: { range: "bytes=0-9" } });
  assert.equal(reply.status, 206);
  assert.equal((await reply.arrayBuffer()).byteLength, 10);
});

test("an attack can be started from the page, but not while the agents are busy", async () => {
  await until("ready", (s) => !s.running);
  const lastLine = (await state()).log.at(-1)!.id;
  assert.equal((await post("attacks", { name: "bad-work", lie: "Do plants eat pizza?" })).status, 400);
  assert.equal((await post("attacks", { name: "bad-work", lie: "Plants eat pizza" })).status, 200);
  assert.equal((await post("attacks", { name: "impersonation" })).status, 400);
  const after = await until("report", (s) => !!s.attack?.report && !s.running);
  assert.equal(after.attack!.report!.result, "blocked");
  assert.match(after.attack!.report!.tried, /Plants eat pizza/);
  assert.ok(after.agents.some((a) => a.attacker && a.trust === 0));
  assert.ok(after.jobs.every((j) => j.status === "done"));
  const fresh = (await (await fetch(`${base}/api/state?after=${lastLine}`)).json()) as StateView;
  assert.equal(fresh.log[0]!.id, lastLine + 1);
  assert.equal(fresh.log[0]!.type, "attack");
  assert.equal((await post("attacks", { name: "toString" })).status, 400);
});

test("suggesting facts without an AI key gives a clear message", async () => {
  delete process.env.GEMINI_API_KEY;
  const reply = await post("facts", { topic: EXAMPLE_JOB.topic, photos: EXAMPLE_JOB.photos });
  assert.equal(reply.status, 400);
  assert.match((await reply.json()).error, /type the facts yourself/);
});
