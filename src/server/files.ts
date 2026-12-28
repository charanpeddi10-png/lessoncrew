import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { madeEarlier } from "../skills/recordings.ts";
import { BadRequest } from "./bad-request.ts";

const ROOT = join(import.meta.dirname, "../..");
const WEB = join(ROOT, "web/dist");
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".woff2": "font/woff2", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".mp4": "video/mp4",
};
/** The only photos a job may use. This also stops tricks like "../.env". */
export const PHOTO_PATH = /^(data\/uploads\/[0-9a-f]{16}|example\/photos\/[a-z]+)\.jpg$/;
const REEL_PATH = /^data\/reels\/[0-9a-f]{16}\.mp4$/;
const WEB_PATH = /^(index\.html|assets\/[\w.-]+)$/;

/** Looks at the first bytes, because a file name can lie. */
function photoFormat(bytes: Buffer): string | null {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg_pipe";
  if (bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "png_pipe";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "webp_pipe";
  return null;
}

/** Saves a smaller JPEG without hidden details such as the place it was taken. Null if it is not a photo. */
export async function savePhoto(bytes: Buffer): Promise<string | null> {
  const format = photoFormat(bytes);
  if (!format) return null;
  try {
    const work = promisify(execFile)(
      "ffmpeg",
      ["-v", "error", "-f", format, "-i", "pipe:0", "-vf", "scale='min(1920,iw)':-2", "-frames:v", "1", "-map_metadata", "-1", "-q:v", "4", "-f", "mjpeg", "pipe:1"],
      { encoding: "buffer", maxBuffer: MAX_PHOTO_BYTES, timeout: 20_000 },
    );
    work.child.stdin!.on("error", () => {}); // FFmpeg may close early on a broken photo
    work.child.stdin!.end(bytes);
    const { stdout } = await work;
    if (stdout.length === 0) return null;
    const file = `data/uploads/${createHash("sha256").update(stdout).digest("hex").slice(0, 16)}.jpg`;
    await mkdir(join(ROOT, "data/uploads"), { recursive: true });
    await writeFile(join(ROOT, file), stdout);
    return file;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new BadRequest("Adding photos needs FFmpeg, which is not installed on this computer. Install it, or use the plant example.");
    return null;
  }
}

/** Serves the page, photos and reels. Anything else does not exist. */
export async function sendFile(path: string, request: IncomingMessage, response: ServerResponse): Promise<boolean> {
  const name = path === "/" ? "index.html" : path.slice(1);
  let file = PHOTO_PATH.test(name) || REEL_PATH.test(name) ? join(ROOT, name) : WEB_PATH.test(name) ? join(WEB, name) : null;
  const sizeOf = async (path: string) => (await stat(path).catch(() => null))?.size;
  let size = file && (await sizeOf(file));
  // Only the reel pattern reaches the saved videos, so the other recordings stay private.
  if (!size && REEL_PATH.test(name)) size = await sizeOf((file = madeEarlier(name)));
  if (!file || !size) return false;

  response.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
  response.setHeader("cache-control", name === "index.html" ? "no-cache" : "max-age=31536000, immutable");
  response.setHeader("accept-ranges", "bytes");
  // Browsers ask for parts of a video so that people can jump around in it.
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end) {
    response.writeHead(416, { "content-range": `bytes */${size}` }).end();
    return true;
  }
  if (range) response.setHeader("content-range", `bytes ${start}-${end}/${size}`);
  response.writeHead(range ? 206 : 200, { "content-length": end - start + 1 });
  createReadStream(file, { start, end }).on("error", () => response.destroy()).pipe(response);
  return true;
}
