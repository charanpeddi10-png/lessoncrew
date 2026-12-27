import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { Agent, newOwner } from "../src/agents/agent.ts";
import { writeScript } from "../src/agents/workers.ts";
import type { ScriptLine } from "../src/network/types.ts";
import { checkWithAi, inTeachersWords, LIVE_SKILLS, writeWithAi } from "../src/skills/live.ts";
import { captionFile, chunk, timeWords } from "../src/skills/captions.ts";
import { makeVideo } from "../src/skills/video.ts";
import { BASIC_SKILLS, EXAMPLE_JOB, World } from "../src/world.ts";

// These tests never use the internet or real keys.
const realFetch = globalThis.fetch;
beforeEach(() => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.SARVAM_API_KEY;
  delete process.env.NVIDIA_API_KEY;
  globalThis.fetch = async () => assert.fail("a test tried to use the internet");
});
afterEach(() => {
  delete process.env.GEMINI_API_KEY;
  globalThis.fetch = realFetch;
});

const never = () => new AbortController().signal;
const job = { id: 1, status: "working" as const, practice: false, ...EXAMPLE_JOB };

test("without keys, the example lesson uses recorded AI replies and says so", async () => {
  const world = new World(undefined, { ...LIVE_SKILLS, frame: BASIC_SKILLS.frame });
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId), true);
  const texts = world.network.store.log().map((e) => e.text);
  assert.ok(texts.some((t) => t.startsWith("Quill handed in the script (AI, recorded earlier)")));
  assert.ok(texts.some((t) => /^Lens (passed|rejected) .*\(AI, recorded earlier\)/.test(t)));
});

test("without keys, any other lesson uses the teacher's own words and says so", async () => {
  const other = { ...job, facts: ["Cows eat grass", "Cows give milk", "Cows have four legs"] };
  const done = await writeWithAi("calm")({ taskId: 1, role: "script", job: other, script: null, fix: null, passed: [], signal: never() });
  assert.deepEqual((done.output as ScriptLine[]).map((l) => l.text), other.facts);
  assert.match(done.madeWith, /no AI/);
});

test("a fact is never lost when its line is rejected, even if a teaser claims the same fact", () => {
  const job = { ...EXAMPLE_JOB, id: 1, practice: false, status: "open" as const };
  const lines: ScriptLine[] = [
    ...job.facts.slice(0, 3).map((text, i) => ({ text, fact: i, photo: i })),
    { text: "But something else happens that we never see.", fact: 3, photo: 0 },
    { text: "Plants give out oxygen all day.", fact: 3, photo: 0 },
  ];
  const verdicts = lines.map((_, i) => ({ ok: i < 4, reason: "" }));
  const fixed = inTeachersWords(job, { lines, verdicts, last: true });
  assert.equal(fixed.at(-1)!.text, "Plants give out oxygen.");
  const twice = [...lines.slice(0, 3), { ...lines[4]!, text: "Plants give out oxygen" }, lines[4]!];
  assert.equal(inTeachersWords(job, { lines: twice, verdicts, last: true }).length, 4, "but it is not said twice");
});

test("a photo that suits no line may be left out, and the log says so", async () => {
  const world = new World();
  const writer = new Agent(world.network, {
    id: "picky", name: "Picky", owner: newOwner("picky-owner"), role: "script",
    worker: async (work) => {
      const done = await writeScript(work);
      return { ...done, output: (done.output as ScriptLine[]).map((l) => ({ ...l, photo: l.photo % 2 })) };
    },
  });
  assert.equal(await world.run(world.network.postJob({ ...EXAMPLE_JOB, photos: EXAMPLE_JOB.photos.slice(0, 3) }), [writer, ...world.agents]), true);
  assert.ok(world.network.store.log().some((e) => e.text.includes("Picky") && e.text.includes("Photo 3 fits no line")));
});

test("when the AI is busy, the checker reports a problem and nobody loses trust", async () => {
  process.env.GEMINI_API_KEY = "made-up-key";
  globalThis.fetch = async () => new Response("busy", { status: 503 });
  const world = new World(undefined, { ...BASIC_SKILLS, lens: checkWithAi });
  world.network.stop("quill");
  world.network.stop("inky");
  const writer = new Agent(world.network, {
    id: "poet", name: "Poet", owner: newOwner("poet-owner"), role: "script",
    worker: async (work) => {
      const done = await writeScript(work);
      return { ...done, output: (done.output as ScriptLine[]).map((l) => ({ ...l, text: `Look! ${l.text}` })) };
    },
  });
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId, [writer, ...world.agents]), false);
  assert.match(world.agent("lens").problem!, /503/);
  assert.equal(world.network.trust("poet"), 10);
  assert.equal(world.network.trust("lens"), 10);
});

test("stopping an agent ends the work it is in the middle of", async () => {
  let started = () => {};
  const working = new Promise<void>((resolve) => (started = resolve));
  let ended = false;
  const world = new World(undefined, {
    ...BASIC_SKILLS,
    quill: ({ signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener("abort", () => { ended = true; reject(signal.reason); });
        started();
      }),
  });
  const jobId = world.network.postJob(EXAMPLE_JOB);
  const running = world.run(jobId);
  await working;
  world.stop("quill");
  assert.equal(await running, true, "another writer finishes the lesson");
  assert.equal(ended, true);
  assert.equal(world.agent("quill").problem, null);
});

test("captions keep every word, in order, inside the spoken time", () => {
  const text = "See these green leaves? They take in carbon dioxide to make food.";
  for (const pauses of [[{ start: 1.5, end: 1.9 }], []]) {
    const words = timeWords(text, { start: 0.3, end: 4 }, pauses);
    assert.equal(words.map((w) => w.text).join(" "), text);
    assert.ok(words.every((w, i) => w.end > w.start && w.start >= (words[i - 1]?.end ?? 0.3) - 1e-9 && w.end <= 4 + 1e-9));
    assert.ok(chunk(words).every((group) => group.length <= 4));
    assert.equal(chunk(words).flat().length, words.length);
  }
  const words = timeWords(text, { start: 0.3, end: 4 }, [{ start: 1.5, end: 1.9 }]);
  assert.equal(words[4]!.start, 1.9, "a new phrase starts after the real pause");
});

test("a real video is made, even with strange characters, and its hash is right", async () => {
  const video = await makeVideo(
    { topic: "Test: 100% 'odd' [text]", topicWav: null, facts: ["{\\b1} one", "two; [v]", "three"], shots: [{ caption: "%{pts} it's; a:b, \\N [v] \"ok\"", photo: "example/photos/plant.jpg", wav: null }] },
    never(),
  );
  const file = join(import.meta.dirname, "..", video.file);
  try {
    assert.equal(createHash("sha256").update(await readFile(file)).digest("hex"), video.sha256);
    assert.ok(video.seconds >= 3);
    const [line, reminder] = video.starts;
    assert.equal(video.starts.length, 2, "one script line, then the reminder");
    assert.ok(line! > 0 && reminder! > line! && reminder! < video.seconds, "in order, and inside the video");
  } finally {
    await rm(file);
  }
});

test("captions sit right under a picture that is shown whole", () => {
  const words = timeWords("Carry your admit card.", { start: 0, end: 2 }, []);
  assert.match(captionFile("Exam rules", words, 2, 1200), /Under,,0,0,1200,,/);
  assert.match(captionFile("Exam rules", words, 2), /Caption,,0,0,0,,/);
});
