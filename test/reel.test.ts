import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { promisify } from "node:util";
import { Agent, newOwner } from "../src/agents/agent.ts";
import { writeScript } from "../src/agents/workers.ts";
import { saysTwice } from "../src/network/checks.ts";
import type { ScriptLine } from "../src/network/types.ts";
import { checkWithAi, inTeachersWords, LIVE_SKILLS, writeWithAi } from "../src/skills/live.ts";
import { captionFile, chunk, factSize, recapSeconds, timeWords } from "../src/skills/captions.ts";
import { cutAt, makeVideo } from "../src/skills/video.ts";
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

test("a rejected line is left out when another line already says all of its fact, and the beginning stays", () => {
  const job = { ...EXAMPLE_JOB, id: 1, status: "open", practice: false, facts: ["Melting is the change from ice to liquid water", "Ice is not warm", "Heat melts ice"] } as unknown as Parameters<typeof inTeachersWords>[0];
  const line = (text: string, fact: number) => ({ text, fact, photo: fact });
  const texts = (lines: ScriptLine[], bad: number[]) => inTeachersWords(job, { lines, verdicts: lines.map((_, i) => ({ ok: !bad.includes(i), reason: "" })), last: true }).map((l) => l.text);
  const told = line("But then it melts... the change from ice to liquid water.", 0);
  assert.deepEqual(texts([told, line("Ice is not warm.", 1), line("Heat melts ice.", 2), line("And melting is magic!", 0)], [3]).length, 3);
  // "warm" alone does not say "not warm".
  assert.ok(texts([told, line("Ice likes to be warm.", 1), line("Warm ice?", 1), line("Heat melts ice.", 2)], [2]).includes("Ice is not warm."));
  // Two rejected lines with the same fact: the first one stays, because the story starts there.
  assert.equal(texts([line("Magic!", 0), line("Ice is not warm.", 1), line("Heat melts ice.", 2), line("More magic!", 0)], [0, 3])[0], "Melting is the change from ice to liquid water.");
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

test("a voice on the last page changes only the sound, not the pictures or the length", async () => {
  const folder = await mkdtemp(join(tmpdir(), "remember-"));
  const ffmpeg = async (...args: string[]) => (await promisify(execFile)("ffmpeg", args)).stdout;
  const wav = join(folder, "voice.wav");
  await ffmpeg("-v", "error", "-f", "lavfi", "-i", "sine=d=1", wav);
  const plan = { topic: "Leaves", topicWav: null, facts: ["one", "two", "three"], shots: [{ caption: "Leaves are green.", photo: "example/photos/plant.jpg", wav: null }] };
  const quiet = await makeVideo(plan, never());
  const spoken = await makeVideo({ ...plan, recapWav: await readFile(wav) }, never());
  const files = [quiet, spoken].map((v) => join(import.meta.dirname, "..", v.file));
  try {
    const [before, after] = await Promise.all(files.map((file) => ffmpeg("-v", "error", "-i", file, "-map", "0:v", "-f", "md5", "-")));
    assert.equal(after, before, "every picture is the same");
    assert.deepEqual([spoken.seconds, spoken.starts], [quiet.seconds, quiet.starts]);
    assert.notEqual(spoken.sha256, quiet.sha256, "the voice is there");
  } finally {
    await Promise.all([...new Set(files)].map((file) => rm(file)));
    await rm(folder, { recursive: true });
  }
});

test("captions sit right under a picture that is shown whole", () => {
  const words = timeWords("Carry your admit card.", { start: 0, end: 2 }, []);
  assert.match(captionFile("Exam rules", words, 2, 1200), /Under,,0,0,1200,,/);
  assert.match(captionFile("Exam rules", words, 2), /Caption,,0,0,0,,/);
});

test("a corrected line that repeats another line is never used", async () => {
  process.env.GEMINI_API_KEY = "made-up-key";
  const job = { ...EXAMPLE_JOB, id: 1, status: "open", practice: false };
  const lines = [
    { text: "Quietly, plants take in carbon dioxide to make food.", fact: 0, photo: 0 },
    { text: "Leaves use sunlight to make food at night.", fact: 1, photo: 1 },
    { text: "Roots take in water from the soil.", fact: 2, photo: 2 },
    { text: "And plants give out oxygen.", fact: 3, photo: 0 },
  ];
  const again = lines.map((line, i) => (i === 1 ? { ...line, text: "Quietly, the plants take in carbon dioxide to make food!" } : line));
  assert.equal(saysTwice(again), true);
  assert.equal(saysTwice(lines), false);
  globalThis.fetch = async (_url, init) => {
    const asksPhotos = String(init!.body).includes("cannot see them");
    const reply = asksPhotos ? { photos: job.photos.map(() => ({ shows: "a green plant", words: "" })) } : { lines: again };
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] });
  };
  const fix = { lines, verdicts: lines.map((_, i) => ({ ok: i !== 1, reason: "" })), last: false };
  const { output } = await writeWithAi("calm")({ job, fix, signal: never() } as unknown as Parameters<ReturnType<typeof writeWithAi>>[0]);
  assert.equal((output as ScriptLine[])[1]!.text, "Leaves use sunlight to make food.");
});

test("a long line gets two looks, cut at the pause nearest to the middle", () => {
  assert.equal(cutAt(4, []), null);
  assert.equal(cutAt(8, []), 4);
  assert.equal(cutAt(8, [{ start: 0.5, end: 1 }, { start: 4.4, end: 4.7 }, { start: 7.2, end: 7.5 }]), 4.7);
});

test("no word stands alone when it can have company", () => {
  const words = timeWords("It reaches out wide with its green leaves, then waits.", { start: 0, end: 5 }, []);
  assert.deepEqual(chunk(words).map((group) => group.map((w) => w.text).join(" ")), ["It reaches out wide", "with its", "green leaves,", "then waits."]);
});

test("the reminder uses big letters for few words, and gives time to read", () => {
  const [short, long] = [["Plants give out oxygen", "Roots take in water", "Leaves use sunlight"], Array.from({ length: 6 }, () => "x".repeat(200))];
  assert.ok(factSize(short) > 70);
  assert.ok(factSize(long) >= 40 && factSize(long) < factSize(short));
  assert.ok(recapSeconds(long) > recapSeconds(short) && recapSeconds(short) >= 4.5 && recapSeconds(long) <= 9);
});

test("a wide photo that is shown twice still makes a video", async () => {
  const folder = await mkdtemp(join(tmpdir(), "wide-"));
  const photo = join(folder, "wide.jpg");
  await promisify(execFile)("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=1600x1057", "-frames:v", "1", photo]);
  const shot = { caption: "This line is long enough to be shown in two different ways on the screen.", photo, wav: null };
  const { file } = await makeVideo({ topic: "Wide", topicWav: null, facts: ["one", "two", "three"], shots: [shot, shot] }, never());
  await rm(join(import.meta.dirname, "..", file));
  await rm(folder, { recursive: true });
});
