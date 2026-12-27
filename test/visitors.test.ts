import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { createApp } from "../src/server/app.ts";
import type { StateView } from "../src/server/view.ts";
import { createPublicApp, Visitors } from "../src/server/visitors.ts";
import { BASIC_SKILLS, EXAMPLE_JOB, World } from "../src/world.ts";

const servers: ReturnType<typeof createApp>[] = [];
after(() => servers.forEach((server) => { server.closeAllConnections(); server.close(); }));

async function open(server: ReturnType<typeof createApp>): Promise<string> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
async function publicSite(limits = {}, skills = BASIC_SKILLS) {
  const visitors = new Visitors(limits, () => new World(undefined, skills));
  return { visitors, base: await open(createPublicApp(visitors)) };
}

/** A browser that opens the page and keeps its cookie. */
async function visit(base: string) {
  const page = await fetch(base);
  await page.arrayBuffer();
  const cookie = page.headers.get("set-cookie")!.split(";")[0]!;
  const get = (path: string) => fetch(`${base}/api/${path}`, { headers: { cookie } });
  const post = (path: string, body: unknown, headers = {}) => fetch(`${base}/api/${path}`, { method: "POST", headers: { cookie, ...headers }, body: JSON.stringify(body) });
  const state = async () => (await (await get("state")).json()) as StateView;
  const finished = async () => {
    for (let i = 0; i < 100; i++) {
      const now = await state();
      if (!now.running) return now;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return assert.fail("the agents never finished");
  };
  return { cookie, get, post, state, finished };
}
const errorOf = async (reply: Response) => ((await reply.json()) as { error: string }).error;

/** A writer that waits until a person stops it. */
const WAITING = {
  ...BASIC_SKILLS,
  quill: ({ signal }: { signal: AbortSignal }) => new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
};

test("two visitors never see or stop the work of each other", async () => {
  const { base } = await publicSite();
  const [ann, bob] = [await visit(base), await visit(base)];
  assert.equal((await ann.post("jobs", EXAMPLE_JOB)).status, 200);
  assert.equal((await ann.finished()).jobs[0]!.status, "done");
  await bob.post("stop", {});
  const [annSees, bobSees] = [await ann.state(), await bob.state()];
  assert.equal(bobSees.jobs.length, 0);
  assert.ok(bobSees.agents.every((a) => a.status === "stopped"));
  assert.ok(annSees.agents.every((a) => a.status === "active"));
  assert.notEqual(annSees.session, bobSees.session);
});

test("Start fresh stops the old agents and gives a new network", async () => {
  const worlds: World[] = [];
  const visitors = new Visitors({}, () => {
    const world = new World(undefined, WAITING);
    worlds.push(world);
    return world;
  });
  const ann = await visit(await open(createPublicApp(visitors)));
  const before = await ann.state();
  await ann.post("attacks", { name: "impersonation" });
  await ann.post("jobs", EXAMPLE_JOB);
  assert.equal((await ann.state()).running, true);
  assert.equal((await ann.post("fresh", {})).status, 200);
  const now = await ann.state();
  assert.notEqual(now.session, before.session);
  assert.deepEqual([now.jobs, now.practice, now.attack, now.running], [[], [], null, false]);
  assert.deepEqual(now.agents.map((a) => a.trust), before.agents.map((a) => a.trust));
  assert.ok(worlds[0]!.network.store.agents().every((a) => a.status !== "active"), "the old agents were stopped");
  assert.equal(visitors.count, 1);
});

test("a made-up cookie never opens a World, and a new cookie is given", async () => {
  const { base, visitors } = await publicSite();
  const ann = await visit(base);
  const { session } = await ann.state();
  const id = ann.cookie.split(".")[0]!;
  for (const cookie of ["visitor=made.up", id, `${id}.wrong`, ann.cookie.slice(0, -1), ""]) {
    const refused = await fetch(`${base}/api/state`, { headers: { cookie } });
    assert.equal(refused.status, 400, cookie);
    assert.equal(visitors.count, 1);
    const given = refused.headers.get("set-cookie")!.split(";")[0]!;
    assert.notEqual(given, ann.cookie);
  }
  const page = await fetch(base, { headers: { cookie: "visitor=made.up" } });
  const given = page.headers.get("set-cookie")!.split(";")[0]!;
  const view = (await (await fetch(`${base}/api/state`, { headers: { cookie: given } })).json()) as StateView;
  assert.notEqual(view.session, session);
});

test("the cookie is private, and is only sent over https when the site has it", async () => {
  const { base } = await publicSite();
  const plain = (await fetch(base)).headers.get("set-cookie")!;
  assert.match(plain, /HttpOnly; SameSite=Lax; Path=\/$/);
  const https = await fetch(base, { headers: { "x-forwarded-proto": "https" } });
  assert.match(https.headers.get("set-cookie")!, /; Secure$/);
});

test("photos of visitors are refused, but their own false fact is allowed", async () => {
  const { base } = await publicSite();
  const ann = await visit(base);
  const photos = ["data/uploads/0123456789abcdef.jpg"];
  const { topic } = EXAMPLE_JOB;
  for (const [path, body] of [["photos", {}], ["jobs", { ...EXAMPLE_JOB, photos }], ["facts", { topic, photos }], ["research", { topic, photos }]] as const) {
    const reply = await ann.post(path, body);
    assert.equal(reply.status, 400, path);
    assert.match(await errorOf(reply), /only uses the example photos/, path);
  }
  assert.equal((await ann.post("attacks", { name: "bad-work", lie: "Plants eat pizza" })).status, 200);
  const { attack } = await ann.finished();
  assert.match(attack!.report!.tried, /Plants eat pizza/);
  assert.equal(attack!.report!.result, "blocked");
});

test("when it is full, the visitor who was away longest makes room, but never one with working agents", async () => {
  const { base, visitors } = await publicSite({ visitors: 2, recentMs: 0 }, WAITING);
  const [ann, bob, cem, dan] = [await visit(base), await visit(base), await visit(base), await visit(base)];
  await ann.post("jobs", EXAMPLE_JOB); // the oldest, but busy
  const [annBefore, bobBefore] = [await ann.state(), await bob.state()];
  await cem.state();
  assert.equal(visitors.count, 2);
  assert.equal((await ann.state()).session, annBefore.session);
  await cem.post("jobs", EXAMPLE_JOB);
  const full = await dan.get("state");
  assert.equal(full.status, 400);
  assert.match(await errorOf(full), /Too many people/);
  await cem.post("stop", {});
  await cem.finished();
  assert.notEqual((await bob.state()).session, bobBefore.session, "bob was dropped and starts again");
  await ann.post("stop", {});
});

test("a flood of newcomers cannot push out somebody who was just here", async () => {
  const { base } = await publicSite({ visitors: 1 });
  const ann = await visit(base);
  const { session } = await ann.state();
  const bob = await visit(base);
  assert.match(await errorOf(await bob.get("state")), /Too many people/);
  assert.equal((await ann.state()).session, session);
});

test("a World is forgotten when nobody uses it", async () => {
  const { base } = await publicSite({ unusedMs: 30 });
  const ann = await visit(base);
  const { session } = await ann.state();
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.notEqual((await ann.state()).session, session);
});

test("files, health checks and visitors without a cookie cost no World", async () => {
  const { base, visitors } = await publicSite();
  const health = await fetch(`${base}/healthz`);
  assert.deepEqual([health.status, await health.text(), health.headers.get("set-cookie")], [200, "ok", null]);
  for (const path of ["/", "/example/photos/soil.jpg", "/api/state", "/nothing"]) await (await fetch(base + path)).arrayBuffer();
  assert.equal(visitors.count, 0);
});

test("the first requests of a page come together, and still give one World and one cookie", async () => {
  const { base, visitors } = await publicSite();
  const ann = await visit(base);
  const replies = await Promise.all(["state", "example", "state", "state"].map(ann.get));
  assert.deepEqual(replies.map((r) => [r.status, r.headers.get("set-cookie")]), replies.map(() => [200, null]));
  assert.equal(visitors.count, 1);
  const example = await fetch(`${base}/api/example`);
  assert.deepEqual([example.status, example.headers.get("set-cookie")], [200, null]);
  assert.deepEqual(await example.json(), EXAMPLE_JOB);
  assert.equal(visitors.count, 1);
});

test("too many clicks are refused, but Stop always works", async () => {
  const { base } = await publicSite({ changesPerMinute: 0 });
  const ann = await visit(base);
  assert.match(await errorOf(await ann.post("resume", {})), /a lot at once/);
  assert.equal((await ann.post("stop", {})).status, 200);
});

test("other websites cannot press buttons", async () => {
  const { base } = await publicSite();
  const ann = await visit(base);
  for (const origin of ["https://example.com", "null"]) assert.equal((await ann.post("fresh", {}, { origin })).status, 403);
  assert.equal((await ann.post("stop", {}, { origin: base })).status, 200);
});

test("the usual app has a health check too, and no Start fresh", async () => {
  const base = await open(createApp(new World()));
  assert.equal(await (await fetch(`${base}/healthz`)).text(), "ok");
  assert.equal((await fetch(`${base}/api/fresh`, { method: "POST", body: "{}" })).status, 404);
});

test("the live copy takes own photos, and has one hourly limit for everybody", async () => {
  const visitors = new Visitors({ livePerHour: 2 }, () => new World(undefined, BASIC_SKILLS), true);
  const base = await open(createPublicApp(visitors));
  const [ann, bob] = [await visit(base), await visit(base)];
  assert.match(await errorOf(await ann.post("photos", {})), /not a photo/, "looked at, not refused as a public copy");
  assert.equal((await ann.post("attacks", { name: "impersonation" })).status, 200);
  assert.match(await errorOf(await bob.post("attacks", { name: "impersonation" })), /limit for this hour/);
  assert.equal((await bob.post("stop", {})).status, 200);
  assert.notEqual((await ann.state()).session, (await bob.state()).session);
});
