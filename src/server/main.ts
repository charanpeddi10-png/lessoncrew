import { existsSync } from "node:fs";
import { LIVE_SKILLS } from "../skills/live.ts";
import { World } from "../world.ts";
import { createApp } from "./app.ts";
import { createPublicApp } from "./visitors.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

const isPublic = !!process.env.PUBLIC_DEMO;
if (isPublic) {
  // Strangers must never use up somebody's keys, even if they were set by mistake.
  const keys = Object.keys(process.env).filter((name) => name.toUpperCase().endsWith("_API_KEY"));
  for (const name of keys) delete process.env[name];
  if (keys.length > 0) console.warn(`Public mode never uses keys. Ignored: ${keys.join(", ")}.`);
}

// Only this computer can open it, unless it is the public site or HOST says otherwise.
const host = process.env.HOST || (isPublic ? "0.0.0.0" : "127.0.0.1");
const port = Number(process.env.PORT ?? 4000);
const app = isPublic ? createPublicApp() : createApp(new World(undefined, LIVE_SKILLS));
app.listen(port, host, () => {
  console.log(`LessonCrew is ready: http://localhost:${port}`);
  if (isPublic) console.log("Public mode: recorded AI and voice, and a private network for each visitor.");
  else console.log(`AI: ${process.env.GEMINI_API_KEY ? "live" : "recorded"}. Voice: ${process.env.SARVAM_API_KEY ? "live" : "recorded"}.`);
});
