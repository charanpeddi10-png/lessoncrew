import { ATTACKS, type AttackName, type AttackReport } from "./attacks/attacks.ts";
import { existsSync } from "node:fs";
import type { Reel } from "./network/types.ts";
import { LIVE_SKILLS } from "./skills/live.ts";
import { BASIC_SKILLS, EXAMPLE_JOB, PRACTICE_JOB, World, type Skills } from "./world.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
if (process.argv.includes("--record")) process.env.RECORD = "1";

function printTrust(world: World) {
  console.log("\nTrust");
  for (const a of world.network.store.agents()) console.log(`  ${a.name.padEnd(22)} ${String(world.network.trust(a.id)).padStart(5)}  ${a.status}`);
}

function printReport(r: AttackReport) {
  console.log(`\n=== ${r.attack}: ${r.result.toUpperCase()} ===`);
  console.log(`Tried:      ${r.tried}`);
  console.log(`Response:   ${r.response.join("\n            ") || "none"}`);
  console.log(`Reputation: ${r.trustBefore} -> ${r.trustAfter}`);
  for (const note of r.notes) console.log(`Note:       ${note}`);
}

/** A fresh network where the honest agents have finished one real job. */
async function workingWorld(skills: Skills) {
  const world = new World(undefined, skills);
  await world.run(world.network.postJob(PRACTICE_JOB));
  return world;
}

function printLog(world: World) {
  for (const entry of world.network.store.log()) console.log(`${String(entry.id).padStart(3)}  ${entry.text}${entry.trustChange ? ` (${entry.trustChange > 0 ? "+" : ""}${entry.trustChange})` : ""}`);
}

const [command, name, ...rest] = process.argv.slice(2);
if (command === "job") {
  const world = await workingWorld(BASIC_SKILLS);
  printLog(world);
  printTrust(world);
} else if (command === "reel") {
  const world = new World(undefined, LIVE_SKILLS);
  const jobId = world.network.postJob(EXAMPLE_JOB);
  const started = Date.now();
  const finished = await world.run(jobId);
  printLog(world);
  printTrust(world);
  for (const agent of world.agents) if (agent.problem) console.log(`\n${agent.profile.name} had a problem: ${agent.problem}`);
  const reel = world.network.store.tasksOfJob(jobId).find((t) => t.role === "reel" && t.status === "passed")?.output as Reel | undefined;
  console.log(finished && reel?.video ? `\nYour reel: ${reel.video.file} (${reel.video.seconds} seconds long, made in ${Math.round((Date.now() - started) / 1000)} seconds)` : "\nThe reel was not finished.");
  if (!finished) process.exitCode = 1;
} else if (command === "attack" && (!name || name in ATTACKS)) {
  const world = await workingWorld(LIVE_SKILLS);
  for (const attack of name ? [ATTACKS[name as AttackName]] : Object.values(ATTACKS)) printReport(await attack(world, rest.join(" ") || undefined));
  printTrust(world);
} else {
  console.log('Use:\n  npm run reel\n  npm run job\n  npm run attack\n  npm run attack:impersonation\n  npm run attack:fake-reviews\n  npm run attack:bad-work -- "your own false fact"');
  process.exitCode = 1;
}
