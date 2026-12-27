import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { Video } from "../network/types.ts";
import { loadVideo, saveVideo } from "./recordings.ts";
import { captionFile, RECAP_STEP, recapFile, timeWords, titleFile, type Pause } from "./captions.ts";

const run = promisify(execFile);
const ROOT = join(import.meta.dirname, "../..");
const FONT = join(ROOT, "assets/Outfit-ExtraBold.ttf");
const REELS = join(ROOT, "data/reels");

const FPS = 30;
/** Neighbouring clips overlap for this long. The voice starts after it. */
const FADE = 0.3;
const PAUSE_AFTER_VOICE = 0.35;
const READING_WORDS_PER_SECOND = 2.3;
/** A small server has little memory, so it works slower: one video, one clip and few threads at a time. */
const isSmall = () => !!process.env.PUBLIC_LIVE;
/** More at the same time would slow the computer down. */
const clipsAtOnce = () => (isSmall() ? 1 : 5);
/** Photos darker than this (0-255) are brightened a little. */
const DARK = 100;
/** Width divided by height. A picture wider than this would lose too much if it had to fill an upright screen. */
const TOO_WIDE = 0.8;

interface Shot {
  caption: string;
  photo: string;
  /** It has words that people should be able to read, so none of it may be cut off. */
  readable?: boolean;
  wav: Buffer | null;
}
interface ReelPlan {
  topic: string;
  topicWav: Buffer | null;
  facts: string[];
  shots: Shot[];
}

interface Clip {
  photo: string;
  readable?: boolean;
  wav: Buffer | null;
  /** Used only when there is no voice. */
  silentSeconds: number;
  /** Extra filters for the background. */
  look: string;
  move: Move;
  writing: (speech: Pause, pauses: Pause[], clipSeconds: number, captionTop?: number) => string;
}

/** Zoom, then the centre of the picture from top (0) to bottom (1). `p` runs from 0 to 1. */
interface Move {
  zoom: string;
  y: string;
}
const MOVES: Move[] = [
  { zoom: "1+0.14*p", y: "0.5" },
  { zoom: "1.16", y: "0.2+0.6*p" },
  { zoom: "1.18-0.14*p", y: "0.5" },
  { zoom: "1.3", y: "0.75-0.5*p" },
];

async function listen(file: string, signal: AbortSignal): Promise<{ speech: Pause; pauses: Pause[]; seconds: number }> {
  const [{ stdout }, { stderr }] = await Promise.all([
    run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { signal }),
    run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "silencedetect=n=-35dB:d=0.12", "-f", "null", "-"], { signal }),
  ]);
  const seconds = Number(stdout);
  const numbers = (name: string) => [...stderr.matchAll(new RegExp(`${name}: (-?[\\d.]+)`, "g"))].map((m) => Number(m[1]));
  const ends = numbers("silence_end");
  const quiet = numbers("silence_start").map((start, i) => ({ start: Math.max(0, start), end: ends[i] ?? seconds }));
  const speech = { start: quiet.find((q) => q.start < 0.02)?.end ?? 0, end: quiet.find((q) => q.end > seconds - 0.05)?.start ?? seconds };
  return { speech, pauses: quiet.filter((q) => q.start > speech.start && q.end < speech.end), seconds };
}

async function brighten(photo: string, signal: AbortSignal): Promise<string> {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", photo, "-vf", "scale=64:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"], { signal });
  const light = Number(/YAVG=([\d.]+)/.exec(stdout)?.[1] ?? DARK);
  return light < DARK ? `eq=gamma=${Math.min(1.45, 1 + (DARK - light) / 100).toFixed(2)}:saturation=1.12,` : "";
}

async function shapeOf(photo: string, signal: AbortSignal): Promise<number> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", photo], { signal });
  const [width, height] = stdout.trim().split(",").map(Number);
  return width! / height!;
}

/** Fills the screen with the photo. */
const FILL = "scale=2160:3840:force_original_aspect_ratio=increase,crop=2160:3840";
/** Everything below is in pixels of the finished 1080x1920 video. The clip is drawn at twice that size. */
const PICTURE = { width: 1010, height: 1160 };
/** The space between the small topic line and the bottom edge. The picture and its caption sit together in the middle of it. */
const ROOM = { top: 200, bottom: 1800 };
const GAP = 70;
const CAPTION = 230;
/** Where a whole picture goes, and its caption right under it. */
function placeWhole(shape: number): { top: number; caption: number } {
  const height = Math.min(PICTURE.height, PICTURE.width / shape);
  const top = Math.round((ROOM.top + ROOM.bottom - height - GAP - CAPTION) / 2);
  return { top, caption: Math.round(top + height + GAP) };
}
/** Shows all of it, over a dark, soft copy of itself. */
const whole = (top: number) => "split[back][front];[back]scale=216:384:force_original_aspect_ratio=increase,crop=216:384,gblur=sigma=24,scale=2160:3840,eq=brightness=-0.22:saturation=0.8[blur];"
  + `[front]scale=${PICTURE.width * 2}:${PICTURE.height * 2}:force_original_aspect_ratio=decrease[all];[blur][all]overlay=(W-w)/2:${top * 2}`;
const GENTLE: Move = { zoom: "1+0.03*p", y: "0.5" };

/** One moving photo with writing and sound. All text goes in through files, so it can never become a command. */
async function makeClip(folder: string, clip: Clip, i: number, signal: AbortSignal): Promise<number> {
  const inFolder = (name: string) => join(folder, name);
  const photo = resolve(ROOT, clip.photo);
  if (clip.wav) await writeFile(inFolder(`voice${i}.wav`), clip.wav);
  const [sound, light, shape] = await Promise.all([
    clip.wav ? listen(inFolder(`voice${i}.wav`), signal) : { speech: { start: 0, end: clip.silentSeconds }, pauses: [], seconds: clip.silentSeconds },
    brighten(photo, signal),
    shapeOf(photo, signal),
  ]);
  const place = clip.readable || shape > TOO_WIDE ? placeWhole(shape) : null;
  const move = place ? GENTLE : clip.move;
  const frames = Math.ceil((FADE + sound.seconds + PAUSE_AFTER_VOICE + FADE) * FPS);
  const seconds = frames / FPS;
  const later = ({ start, end }: Pause): Pause => ({ start: start + FADE, end: end + FADE });
  await writeFile(inFolder(`writing${i}.ass`), clip.writing(later(sound.speech), sound.pauses.map(later), seconds, place?.caption));

  const withProgress = (formula: string) => formula.replaceAll("p", `(on/${frames})`);
  const picture = [
    // Twice the final size, because zooming at the final size looks shaky.
    `${light}${place ? whole(place.top) : FILL}${clip.look}`,
    `zoompan=z='${withProgress(move.zoom)}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)*(${withProgress(move.y)})':d=${frames}:s=1080x1920:fps=${FPS}`,
    `ass=writing${i}.ass:fontsdir=.`,
    "scale=in_range=full:out_range=tv,format=yuv420p", // normal video colours, for every player
  ].join(",");
  const input = clip.wav ? ["-i", `voice${i}.wav`] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono"];

  await run(
    "ffmpeg",
    ["-y", "-v", "error", "-i", photo, ...input,
      "-filter_complex", `[0:v]${picture}[v];[1:a]aresample=48000,aformat=channel_layouts=mono,adelay=${FADE * 1000},volume=0.85,apad[a]`,
      "-map", "[v]", "-map", "[a]", "-t", String(seconds),
      "-c:v", "libx264", "-preset", "ultrafast", "-crf", "14", "-threads", "3", "-c:a", "pcm_s16le", `clip${i}.mkv`],
    { cwd: folder, signal },
  );
  return seconds;
}

/**
 * Joins the clips so that each one fades into the next.
 * Picture and sound are joined separately: together, FFmpeg keeps so many frames waiting that a small server runs out of memory.
 */
async function joinClips(folder: string, lengths: number[], output: string, signal: AbortSignal): Promise<number> {
  const pictureSteps: string[] = [];
  const soundSteps: string[] = [];
  let total = lengths[0]!;
  for (let i = 1; i < lengths.length; i++) {
    const [v, a] = i === 1 ? ["0:v", "0:a"] : [`v${i - 1}`, `a${i - 1}`];
    pictureSteps.push(`[${v}][${i}:v]xfade=transition=fade:duration=${FADE}:offset=${(total - FADE).toFixed(3)}[v${i}]`);
    soundSteps.push(`[${a}][${i}:a]acrossfade=d=${FADE}[a${i}]`);
    total += lengths[i]! - FADE;
  }
  const last = lengths.length - 1;
  const clips = lengths.flatMap((_, i) => [...(isSmall() ? ["-threads", "1"] : []), "-i", `clip${i}.mkv`]);
  const ffmpeg = (...args: string[]) => run("ffmpeg", ["-y", "-v", "error", ...args], { cwd: folder, signal });
  await ffmpeg(...clips, "-filter_complex", pictureSteps.join(";"), "-map", `[v${last}]`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", ...(isSmall() ? ["-threads", "2"] : []), "picture.mp4");
  await ffmpeg(...clips, "-filter_complex", soundSteps.join(";"), "-map", `[a${last}]`, "-c:a", "aac", "-b:a", "128k", "sound.m4a");
  await ffmpeg("-i", "picture.mp4", "-i", "sound.m4a", "-map", "0:v", "-map", "1:a", "-c", "copy", "-movflags", "+faststart", output);
  return total;
}

const silentSecondsFor = (text: string) => Math.max(1.5, text.split(/\s+/).length / READING_WORDS_PER_SECOND);

/** A title, one clip per script line, then the teacher's facts as a reminder. */
function planClips({ topic, topicWav, facts, shots }: ReelPlan): Clip[] {
  return [
    {
      photo: shots[0]!.photo, readable: shots[0]!.readable, wav: topicWav, silentSeconds: silentSecondsFor(topic), move: MOVES[0]!,
      look: ",eq=brightness=-0.14",
      writing: (_speech, _pauses, seconds, top) => titleFile(topic, seconds, top),
    },
    ...shots.map((shot, i): Clip => ({
      photo: shot.photo, readable: shot.readable, wav: shot.wav, silentSeconds: silentSecondsFor(shot.caption), move: MOVES[(i + 1) % MOVES.length]!,
      look: "",
      writing: (speech, pauses, seconds, top) => captionFile(topic, timeWords(shot.caption, speech, pauses), seconds, top),
    })),
    {
      photo: shots.at(-1)!.photo, wav: null, silentSeconds: facts.length * RECAP_STEP + 1.6, move: MOVES[0]!,
      look: ",gblur=sigma=110,eq=brightness=-0.3",
      writing: (_speech, _pauses, seconds) => recapFile(facts, seconds),
    },
  ];
}

/** Everything the video is made from. The sound itself differs a little each time, so only whether there is a voice counts. */
async function ingredients({ topic, topicWav, facts, shots }: ReelPlan) {
  const seen = await Promise.all(shots.map(async ({ caption, photo, readable, wav }) => ({
    caption, photo: createHash("sha256").update(await readFile(resolve(ROOT, photo))).digest("hex"), readable: !!readable, voice: !!wav,
  })));
  return { work: "video", topic, voice: !!topicWav, facts, shots: seen };
}

const isMissingFfmpeg = (error: unknown) => {
  const { code, syscall } = error as NodeJS.ErrnoException;
  return code === "ENOENT" && !!syscall?.startsWith("spawn");
};

/** A new video if this computer can make one, then the one made earlier. With neither, the lesson ends without a video and says why. */
export async function getVideo(plan: ReelPlan, signal: AbortSignal): Promise<{ video: Video | null; how: string }> {
  let why = "no video, because this public page cannot make new ones";
  if (!process.env.PUBLIC_DEMO) {
    try {
      const video = await (isSmall() ? inTurn(() => makeVideo(plan, signal), signal) : makeVideo(plan, signal));
      if (process.env.RECORD) saveVideo(await ingredients(plan), video);
      return { video, how: "FFmpeg" };
    } catch (error) {
      if (!isMissingFfmpeg(error)) throw error;
      why = "no video, because FFmpeg is not installed";
    }
  }
  const video = loadVideo(await ingredients(plan));
  return { video, how: video ? "video made earlier" : why };
}

let lastTurn: Promise<unknown> = Promise.resolve();
/** Waits until the videos asked for earlier are finished. */
function inTurn<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  const mine = lastTurn.then(() => {
    signal.throwIfAborted();
    return work();
  });
  lastTurn = mine.catch(() => {});
  return mine;
}

const tenths = (seconds: number) => Math.round(seconds * 10) / 10;

/** Makes an upright 1080x1920 MP4. The file is named after its own hash, which the agent then signs. */
export async function makeVideo(plan: ReelPlan, signal: AbortSignal): Promise<Video> {
  await mkdir(REELS, { recursive: true });
  const folder = await mkdtemp(join(tmpdir(), "lessoncrew-"));
  try {
    await copyFile(FONT, join(folder, "font.ttf"));
    // allSettled, so no FFmpeg is still using the folder when it is removed.
    const plans = planClips(plan);
    const clips: PromiseSettledResult<number>[] = [];
    for (let i = 0; i < plans.length; i += clipsAtOnce()) {
      clips.push(...(await Promise.allSettled(plans.slice(i, i + clipsAtOnce()).map((clip, j) => makeClip(folder, clip, i + j, signal)))));
    }
    const failed = clips.find((c) => c.status === "rejected");
    if (failed) throw failed.reason;
    const temporary = join(folder, "reel.mp4");
    const lengths = clips.map((c) => (c as PromiseFulfilledResult<number>).value);
    const seconds = await joinClips(folder, lengths, temporary, signal);
    // Each clip begins while the one before it is still fading. The first is the title, which is not a script line.
    let at = 0;
    const starts = lengths.slice(0, -1).map((length) => (at += length - FADE));

    const sha256 = createHash("sha256").update(await readFile(temporary)).digest("hex");
    const file = `data/reels/${sha256.slice(0, 16)}.mp4`;
    await copyFile(temporary, join(ROOT, `${file}.part`));
    await rename(join(ROOT, `${file}.part`), join(ROOT, file));
    return { file, sha256, seconds: tenths(seconds), starts: starts.map(tenths) };
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
