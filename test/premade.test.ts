import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import type { Reel } from "../src/network/types.ts";
import { createApp } from "../src/server/app.ts";
import { LIVE_SKILLS } from "../src/skills/live.ts";
import { EXAMPLE_JOB, World, type Lesson } from "../src/world.ts";

// A computer without FFmpeg, keys or internet.
const ROOT = join(import.meta.dirname, "..");
const before = { ...process.env };
const realFetch = globalThis.fetch;
beforeEach(() => {
  for (const name of ["GEMINI_API_KEY", "SARVAM_API_KEY", "NVIDIA_API_KEY", "PUBLIC_DEMO", "RECORD"]) delete process.env[name];
  process.env.PATH = "";
  globalThis.fetch = async () => assert.fail("a test tried to use the internet");
});
afterEach(() => {
  process.env.PATH = before.PATH;
  delete process.env.PUBLIC_DEMO;
  globalThis.fetch = realFetch;
});

async function teach(world: World, lesson: Lesson) {
  const { store } = world.network;
  const jobId = world.network.postJob(lesson);
  assert.equal(await world.run(jobId), true, "the lesson is finished");
  const reel = store.tasksOfJob(jobId).find((t) => t.role === "reel" && t.status === "passed")!;
  const note = store.log().findLast((e) => e.jobId === jobId && e.agentId === "frame" && e.type === "submitted")!.text;
  return { video: (reel.output as Reel).video, lines: (reel.output as Reel).scenes.length, note };
}

test("without FFmpeg the example still ends with its reel, and the log says it was made earlier", async () => {
  const world = new World(undefined, LIVE_SKILLS);
  for (const lesson of ["first", "second"]) {
    const { video, lines, note } = await teach(world, EXAMPLE_JOB);
    assert.ok(video, lesson);
    assert.equal(video.starts.length, lines + 1);
    assert.match(note, /video made earlier; Sarvam voice, recorded earlier/);
  }
});

test("if the other writer gets the job, its own words have a ready-made reel too", async () => {
  const world = new World(undefined, LIVE_SKILLS);
  const quill = await teach(world, EXAMPLE_JOB);
  world.stop("quill");
  const inky = await teach(world, EXAMPLE_JOB);
  assert.match(inky.note, /video made earlier; captions only, no voice/);
  assert.notEqual(inky.video!.sha256, quill.video!.sha256);
});

test("another manner of speaking still has a reel", async () => {
  for (const manner of ["steps", "serious"] as const) assert.ok((await teach(new World(undefined, LIVE_SKILLS), { ...EXAMPLE_JOB, manner })).video, manner);
});

test("other facts, another title or other photos never get the wrong video", async () => {
  const others: Lesson[] = [
    { ...EXAMPLE_JOB, facts: [...EXAMPLE_JOB.facts.slice(0, 3), "Plants give out oxygen in the day"] },
    { ...EXAMPLE_JOB, topic: "Plants" },
    { ...EXAMPLE_JOB, photos: EXAMPLE_JOB.photos.toReversed() },
  ];
  for (const lesson of others) {
    const { video, note } = await teach(new World(undefined, LIVE_SKILLS), lesson);
    assert.equal(video, null);
    assert.match(note, /no video, because FFmpeg is not installed/);
  }
});

test("the public page never makes a video, even where FFmpeg is installed", async () => {
  process.env.PATH = before.PATH;
  process.env.PUBLIC_DEMO = "1";
  const reels = () => (existsSync(join(ROOT, "data/reels")) ? readdirSync(join(ROOT, "data/reels")).length : 0);
  const had = reels();
  assert.match((await teach(new World(undefined, LIVE_SKILLS), EXAMPLE_JOB)).note, /video made earlier/);
  const other = await teach(new World(undefined, LIVE_SKILLS), { ...EXAMPLE_JOB, topic: "Plants" });
  assert.equal(other.video, null);
  assert.match(other.note, /this public page cannot make new ones/);
  assert.equal(reels(), had);
});

test("the ready-made reel is served, and the other recordings stay private", async () => {
  globalThis.fetch = realFetch;
  const world = new World(undefined, LIVE_SKILLS);
  const { video } = await teach(world, EXAMPLE_JOB);
  const server = createApp(world);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const reply = await fetch(`${base}/${video!.file}`);
    assert.equal(reply.headers.get("content-type"), "video/mp4");
    assert.equal(createHash("sha256").update(Buffer.from(await reply.arrayBuffer())).digest("hex"), video!.sha256);
    assert.equal((await fetch(`${base}/${video!.file}`, { headers: { range: "bytes=0-9" } })).status, 206);
    const saved = readdirSync(join(ROOT, "recorded")).flatMap((name) => [`/recorded/${name}`, `/data/reels/${name}`]);
    for (const path of saved.filter((p) => p !== `/${video!.file}` && !/reels\/[0-9a-f]{16}\.mp4$/.test(p))) assert.equal((await fetch(base + path)).status, 404, path);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
