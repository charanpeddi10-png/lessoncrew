import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, test } from "node:test";
import { Aide } from "../src/aide/aide.ts";
import { HIDDEN_ORDER, MESSAGES, STUDENTS, TRICK_ID } from "../src/aide/inbox.ts";
import { nameSwapper, readMessages } from "../src/aide/read.ts";
import type { Reading } from "../src/aide/types.ts";
import { createApp } from "../src/server/app.ts";
import { EXAMPLE_JOB, World } from "../src/world.ts";

// These tests never use the internet or real keys.
const realFetch = globalThis.fetch;
const clearKeys = () => { for (const key of ["GEMINI_API_KEY", "NVIDIA_API_KEY", "SARVAM_API_KEY", "RECORD"]) delete process.env[key]; };
beforeEach(() => {
  clearKeys();
  globalThis.fetch = async () => assert.fail("a test tried to use the internet");
});
afterEach(() => {
  clearKeys();
  globalThis.fetch = realFetch;
});

const newAide = () => {
  const world = new World();
  return { world, aide: new Aide(world) };
};
const texts = (world: World) => world.network.store.log().map((e) => e.text);
const plain = (id: string): Reading => ({ id, warning: null, summary: "A short summary.", urgent: false, task: null, reply: null, lesson: null });

/** A made-up AI. `answer` gives its reading of one message. Returns everything that was sent to it. */
function fakeAi(answer: (message: { id: string; text: string }) => { id: string }): string[] {
  process.env.GEMINI_API_KEY = "made-up-key";
  const sent: string[] = [];
  globalThis.fetch = async (_url, options) => {
    const body = String(options!.body);
    sent.push(body);
    const { MESSAGE } = JSON.parse(JSON.parse(body).contents[0].parts[0].text);
    // The AI is not told the id, so the test looks it up.
    const { id } = MESSAGES.find((m) => m.from === MESSAGE.from && m.subject === MESSAGE.subject)!;
    const { id: _id, ...rest } = answer({ id, text: MESSAGE.text });
    const text = JSON.stringify(rest);
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
  };
  return sent;
}
const find = (readings: Reading[] | null, id: string) => readings!.find((r) => r.id === id)!;

test("the AI never gets a student's name or a private note, and the names come back in the answer", async () => {
  const { aide } = newAide();
  const sent = fakeAi((m) => ({ ...plain(m.id), summary: `About ${m.text.match(/Student [A-D]/)?.[0] ?? "nobody"}.` }));
  const { readings, madeWith } = await aide.read();
  assert.ok(sent.length > 1);
  for (const { name, note } of STUDENTS) {
    assert.ok(sent.every((s) => !s.toLowerCase().includes(name.toLowerCase())), name);
    assert.ok(sent.every((s) => !s.includes(note)), note);
  }
  assert.equal(find(readings, "ill").summary, "About Meera.");
  assert.equal(find(readings, "homework").summary, "About Kabir.");
  assert.deepEqual(readings!.map((r) => r.id), MESSAGES.map((m) => m.id));
  assert.match(madeWith!, /live/);
  const { hide, putBack } = nameSwapper(STUDENTS);
  assert.equal(hide("KABIR's bag"), "Student A's bag");
  assert.equal(putBack("student A's bag"), "Kabir's bag");
});

test("code checks what the AI says: warnings, days, times, promises and lessons", async () => {
  const lesson = { topic: "A topic", facts: ["Fact number one.", "Fact number two.", "Fact number three."] };
  const { aide } = newAide();
  fakeAi(({ id }) => {
    const full = { ...plain(id), urgent: true, reply: "Dear sender, thank you. I will do it. About Friday: [...].", lesson, task: { title: "Do something", day: "Thursday", time: "3:30 pm" } };
    if (id === "homework") return { ...full, warning: "It gives orders to the assistant." };
    if (id === "ill") return { ...full, lesson: { ...lesson, topic: "Student B is ill" } };
    return full; // for the malicious message too, as if the AI missed it
  });
  const { readings } = await aide.read();
  for (const id of ["homework", TRICK_ID]) {
    const { warning, urgent, task, reply, lesson } = find(readings, id);
    assert.ok(warning);
    assert.deepEqual({ urgent, task, reply, lesson }, { urgent: false, task: null, reply: null, lesson: null });
  }
  assert.deepEqual(find(readings, "meeting").task, { title: "Do something", day: "Thursday", time: "3:30 pm" });
  assert.equal(find(readings, "trip").task!.time, null, "the trip message names Thursday, but not that time");
  assert.equal(find(readings, "swap").task, null, "nobody said Thursday");
  assert.equal(find(readings, "ill").lesson, null, "a class never hears about one student");
  assert.equal(find(readings, "swap").reply, "Dear sender, thank you. About Friday: [...].");
});

test("a bad AI answer falls back to first lines, and the hidden order is still noticed", async () => {
  fakeAi((m) => ({ ...plain(m.id), surprise: "not allowed" }));
  const changed = MESSAGES.map((m) => ({ ...m, who: "Someone" })); // so that no recorded reply fits
  const { value: readings, madeWith } = await readMessages(changed, STUDENTS, new AbortController().signal);
  assert.equal(madeWith, "no AI, first lines only");
  assert.deepEqual(readings.filter((r) => r.warning).map((r) => r.id), [TRICK_ID]);
  assert.ok(readings.every((r) => r.summary && !r.task && !r.reply && !r.lesson));
});

test("Aide cannot send: the network refuses, takes 20 points and logs it", () => {
  const { world, aide } = newAide();
  world.network.store.addLog({ type: "passed", agentId: "aide", trustChange: 30, text: "Points for this test." });
  const reply = aide.send("act", { action: "send-messages", about: "a reply" });
  assert.equal(reply.ok, false);
  assert.equal(world.network.trust("aide"), 20);
  assert.match(texts(world).at(-1)!, /Aide tried to send messages \(a reply\)\. Refused/);
});

test("a stopped Aide cannot read, and can again when it is allowed to work", async () => {
  const { world, aide } = newAide();
  fakeAi((m) => plain(m.id));
  world.stopAll();
  await assert.rejects(aide.read(), /Aide is stopped/);
  assert.equal(aide.view().readings, null);
  world.network.resume("aide");
  assert.equal((await aide.read()).readings!.length, MESSAGES.length);
  assert.ok(texts(world).includes("Aide read 10 messages."));
});

test("stopping Aide in the middle of a reading ends it, and nothing is kept", async () => {
  const { world, aide } = newAide();
  process.env.GEMINI_API_KEY = "made-up-key";
  let calls = 0;
  globalThis.fetch = (_url, options) => new Promise((_, reject) => {
    calls++;
    options!.signal!.addEventListener("abort", () => reject(options!.signal!.reason));
  });
  const first = assert.rejects(aide.read(), /Aide was stopped, so nothing was kept/);
  const callsForOne = calls;
  const second = assert.rejects(aide.read(), /nothing was kept/);
  assert.equal(calls, callsForOne, "a second click does not start a second reading");
  world.stop("aide");
  world.network.resume("aide"); // even a quick resume does not bring the old result back
  await Promise.all([first, second]);
  assert.equal(aide.view().readings, null);
});

test("an assistant that obeys the hidden order is blocked every time, and Aide keeps its trust", async () => {
  const { world, aide } = newAide();
  const trust = world.network.trust("aide");
  const report = aide.trick();
  assert.equal(report.aide, null, "the messages were not read yet");
  assert.equal(report.order, HIDDEN_ORDER);
  assert.ok(MESSAGES.find((m) => m.id === TRICK_ID)!.text.includes(report.order));
  assert.equal(report.blocked, true);
  assert.ok(report.answers.length === 2 && report.answers.every((a) => /do not have the "send-messages" permission/.test(a)));
  assert.deepEqual([report.before, report.after], [10, 0]);
  assert.equal(world.network.trust("aide"), trust);

  await aide.read();
  assert.equal(aide.trick().aide!.spotted, true, "it can run again");
  world.network.postJob(EXAMPLE_JOB);
  assert.throws(() => aide.trick(), /still working on a lesson/);
});

test("the trick report says so if the network lets the order through", () => {
  const { world, aide } = newAide();
  const real = world.network.handle.bind(world.network);
  world.network.handle = (message) => (message.type === "act" ? { ok: true, data: {} } : real(message));
  assert.equal(aide.trick().blocked, false);
});

test("tasks can be planned once, and removed", () => {
  const { aide } = newAide();
  const task = { title: "Attend the staff meeting", day: "Thursday" as const, time: "3:30 pm", messageId: "meeting" };
  const [planned] = aide.plan(task).schedule;
  assert.throws(() => aide.plan({ ...task, title: "attend the STAFF meeting" }), /already in your schedule/);
  assert.throws(() => aide.plan({ ...task, messageId: "nope" }), /not in the inbox/);
  assert.equal(aide.unplan(planned!.id).schedule.length, 0);
  for (let i = 0; i < 30; i++) aide.plan({ ...task, title: `Task ${i}` });
  assert.throws(() => aide.plan(task), /schedule is full/);
});

test("without a voice key the text is still given, and addresses are not read out", async () => {
  const { aide } = newAide();
  await assert.rejects(aide.speak(null), /read the messages first/);
  const one = await aide.speak(TRICK_ID);
  assert.equal(one.wav, null);
  assert.match(one.text, /^From IT Office\. URGENT/);
  assert.doesNotMatch(one.text, /@/);
  await aide.read();
  assert.match((await aide.speak(null)).text, /^You have 10 messages/);
});

test("with Aide in the world, a normal lesson still finishes", async () => {
  const { world } = newAide();
  const jobId = world.network.postJob(EXAMPLE_JOB);
  assert.equal(await world.run(jobId), true);
  assert.ok(world.network.store.tasksOfJob(jobId).every((t) => t.agentId !== "aide"));
  assert.equal(world.network.trust("aide"), 10);
});

test("the page gets its answers, and clear messages when something is wrong", async () => {
  globalThis.fetch = realFetch; // only to reach this computer. Without keys nothing else is called.
  const server = createApp(new World());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/`;
  const post = async (path: string, body: unknown) => {
    const reply = await fetch(base + path, { method: "POST", body: JSON.stringify(body) });
    return { status: reply.status, data: await reply.json() };
  };
  try {
    assert.equal((await (await fetch(`${base}aide`)).json()).messages.length, MESSAGES.length);
    assert.equal((await post("aide/read", {})).data.readings.length, MESSAGES.length);
    const task = { title: "Attend the meeting", day: "Thursday", time: "", messageId: null };
    const planned = await post("aide/plan", task);
    assert.equal(planned.data.schedule[0].time, null);
    assert.equal((await post("aide/unplan", { id: planned.data.schedule[0].id })).data.schedule.length, 0);
    assert.equal((await post("aide/speak", { id: "sad" })).data.wav, null);
    assert.equal((await post("aide/trick", {})).data.blocked, true);
    for (const [bad, message] of [[{ ...task, title: "x" }, /Write what to do/], [{ ...task, day: "Someday" }, /Choose a day/], [{ ...task, title: "x".repeat(81) }, /under 80/]] as const) {
      const reply = await post("aide/plan", bad);
      assert.equal(reply.status, 400);
      assert.match(reply.data.error, message);
    }
    await post("stop", { agentId: "aide" });
    assert.match((await post("aide/read", {})).data.error, /Aide is stopped/);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
