import { existsSync } from "node:fs";
import { LIVE_SKILLS } from "../skills/live.ts";
import { World } from "../world.ts";
import { createApp } from "./app.ts";
import { createPublicApp, Visitors } from "./visitors.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

// The judges' copy: live AI with the owner's keys, set on the host. Without keys it is the usual public copy.
const isLive = !!process.env.PUBLIC_LIVE && !!process.env.GEMINI_API_KEY;
if (isLive) delete process.env.PUBLIC_DEMO;
else delete process.env.PUBLIC_LIVE;
const isPublic = isLive || !!process.env.PUBLIC_DEMO;
if (isPublic && !isLive) {
  // Strangers must never use up somebody's keys, even if they were set by mistake.
  const keys = Object.keys(process.env).filter((name) => name.toUpperCase().endsWith("_API_KEY"));
  for (const name of keys) delete process.env[name];
  if (keys.length > 0) console.warn(`Public mode never uses keys. Ignored: ${keys.join(", ")}.`);
}

// Only this computer can open it, unless it is the public site or HOST says otherwise.
const host = process.env.HOST || (isPublic ? "0.0.0.0" : "127.0.0.1");
const port = Number(process.env.PORT ?? 4000);
const app = isPublic ? createPublicApp(new Visitors({}, undefined, isLive)) : createApp(new World(undefined, LIVE_SKILLS));
app.listen(port, host, () => {
  console.log(`LessonCrew is ready: http://localhost:${port}`);
  if (isLive) console.log("Public mode with live AI, and a private network for each visitor.");
  else if (isPublic) console.log("Public mode: recorded AI and voice, and a private network for each visitor.");
  else console.log(`AI: ${process.env.GEMINI_API_KEY ? "live" : "recorded"}. Voice: ${process.env.SARVAM_API_KEY ? "live" : "recorded"}.`);
});
