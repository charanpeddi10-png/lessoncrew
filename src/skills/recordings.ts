import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Video } from "../network/types.ts";

/**
 * Real replies saved earlier, so the example lesson works without any keys.
 * The name is a hash of the whole request, so a saved reply is only ever used
 * for exactly the same question.
 */
const FOLDER = join(import.meta.dirname, "../../recorded");

const fileFor = (request: unknown, ending: string) =>
  join(FOLDER, `${createHash("sha256").update(JSON.stringify(request)).digest("hex").slice(0, 24)}.${ending}`);

export function loadRecording(request: unknown, ending: string): Buffer | null {
  const file = fileFor(request, ending);
  return existsSync(file) ? readFileSync(file) : null;
}

/** Only `npm run record` saves. Normal use never writes here. */
export function saveRecording(request: unknown, ending: string, reply: Buffer | string) {
  if (!process.env.RECORD) return;
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(fileFor(request, ending), reply);
}

const ROOT = join(import.meta.dirname, "../..");
/** A video made earlier lies here under the same name, so it can be shown where data/reels has no copy. */
export const madeEarlier = (file: string) => join(FOLDER, basename(file));

/** The video made earlier from exactly the same things. The hash is checked, because the agent signs it. */
export function loadVideo(request: unknown): Video | null {
  const saved = loadRecording(request, "json");
  if (!saved) return null;
  const video = JSON.parse(saved.toString()) as Video;
  const file = madeEarlier(video.file);
  return existsSync(file) && createHash("sha256").update(readFileSync(file)).digest("hex") === video.sha256 ? video : null;
}

export function saveVideo(request: unknown, video: Video) {
  if (!process.env.RECORD) return;
  saveRecording(request, "json", JSON.stringify(video));
  copyFileSync(join(ROOT, video.file), madeEarlier(video.file));
}
