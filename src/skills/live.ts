import type { Worker } from "../agents/agent.ts";
import * as basic from "../agents/workers.ts";
import { repeatedLine, sameText, saysTwice, scriptProblems } from "../network/checks.ts";
import type { Manner, Fix, Job, LineVerdict, ScriptLine } from "../network/types.ts";
import type { Skills } from "../world.ts";
import { AiUnavailable, hasAiKey } from "./ai.ts";
import { checkStory, describePhotos, writeStory } from "./story.ts";
import { getVideo } from "./video.ts";
import { speak } from "./voice.ts";

/** The real skills: Qwen writes, Nemotron checks, Sarvam speaks and FFmpeg builds the video. Gemini sees the photos and is the backup. */

/** True if this line really says the fact: every word that matters is in it, in any form, such as "melts" for "melting". */
function saysFact(text: string, fact: string): boolean {
  const said = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const matter = (fact.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((word) => word.length > 3 || /^(no|not|all|few|\d+)$/.test(word));
  return matter.length > 1 && matter.every((word) => said.some((s) => s === word || (word.length > 4 && s.startsWith(word.slice(0, Math.max(4, word.length - 3))))));
}

/**
 * The teacher's own words are always a safe replacement. A rejected line is left out only if another line already says all of that fact.
 * That another line claims to teach the same fact is not enough, because it can be a mere teaser.
 * The last ones are left out first, so that the script keeps its beginning.
 */
export function inTeachersWords(job: Job, { lines, verdicts }: Fix): ScriptLine[] {
  const kept = lines.map((line, i) => (verdicts[i]!.ok ? line : { ...line, text: `${job.facts[line.fact]!.replace(/\.$/, "")}.` }));
  for (const line of kept.filter((_, i) => !verdicts[i]!.ok).reverse()) {
    const without = kept.filter((l) => l !== line);
    if (without.some((l) => sameText(l.text, line.text) || saysFact(l.text, job.facts[line.fact]!)) && scriptProblems(job, without).length === 0) kept.splice(kept.indexOf(line), 1);
  }
  return kept;
}

/** Takes only the rejected lines from the new version. If one is still the same, or a fact goes missing, the teacher's words are used. */
function merge(job: Job, fix: Fix, rewritten: ScriptLine[]): ScriptLine[] {
  const merged = fix.lines.map((line, i) => (fix.verdicts[i]!.ok ? line : rewritten[i] ?? line));
  return scriptProblems(job, merged).length > 0 || saysTwice(merged) || repeatedLine(fix, merged) ? inTeachersWords(job, fix) : merged;
}

export const writeWithAi = (style: string): Worker => async (work) => {
  const { job, fix, signal } = work;
  if (job.practice) return basic.writeScript(work);
  if (fix?.last) return { output: inTeachersWords(job, fix), madeWith: "rejected lines now in the teacher's own words, no AI" };
  try {
    const { value, madeWith } = await writeStory(job, style, fix, signal);
    return { output: fix ? merge(job, fix, value) : value, madeWith };
  } catch (error) {
    if (!(error instanceof AiUnavailable)) throw error;
    if (hasAiKey()) console.warn("The writer AI gave no usable script:", error.message);
    return fix ? { output: inTeachersWords(job, fix), madeWith: "teacher's own words, no AI" } : basic.writeScript(work);
  }
};

export const checkWithAi: Worker = async (work) => {
  const { job, script, passed, signal } = work;
  // Exact copies of a fact need no opinion, and a line that passed before stays passed. This also saves time and free quota.
  const known = script!.map((line): LineVerdict | null => {
    if (sameText(line.text, job.facts[line.fact]!)) return { ok: true, reason: "The teacher's own words" };
    return passed.some((p) => p.text === line.text && p.photo === line.photo) ? { ok: true, reason: "Unchanged since it passed the first check" } : null;
  });
  if (known.every(Boolean)) return { output: known, madeWith: "already checked or the teacher's own words" };
  try {
    const { value, madeWith } = await checkStory(job, script!, signal);
    return { output: known.map((verdict, i) => verdict ?? value[i]!), madeWith };
  } catch (error) {
    // With a key, a busy AI means "try again". Guessing with simple rules could punish an honest writer.
    if (!(error instanceof AiUnavailable) || hasAiKey()) throw error;
    return basic.checkLesson(work);
  }
};

/** A picture with more writing than this is there to be read. */
const READABLE_LETTERS = 20;

/** Spoken while the facts appear on the last page. It teaches nothing, so no checker needs to see it. */
const REMEMBER = "Remember these things.";
const REMEMBER_LIMIT_MS = 8_000;
/** Asked for after the other voices, so it can never cost a lesson one of those. If it fails, the last page is silent. */
const sayRemember = async (manner: Manner, signal: AbortSignal) =>
  (await speak(REMEMBER, manner, AbortSignal.any([signal, AbortSignal.timeout(REMEMBER_LIMIT_MS)])).catch(() => null))?.wav ?? null;

const buildVideo: Worker = async (work) => {
  const { job, script, signal } = work;
  if (job.practice) return basic.buildReel(work);
  const [title, ...voices] = await Promise.all([job.topic, ...script!.map((line) => line.text)].map((text) => speak(text, job.manner, signal)));
  // One missing voice would sound broken, so it is all lines or none.
  const all = [title!, ...voices];
  const silent = all.find((v) => !v.wav);
  // Without an AI key nobody can say which pictures hold writing. Wide ones are still shown whole.
  const seen = await describePhotos(job.photos, signal).catch(() => null);
  const shots = script!.map((line, i) => ({ caption: line.text, photo: job.photos[line.photo]!, readable: (seen?.[line.photo]?.words.length ?? 0) >= READABLE_LETTERS, wav: silent ? null : voices[i]!.wav }));
  const recapWav = silent ? null : await sayRemember(job.manner, signal);
  const { video, how } = await getVideo({ topic: job.topic, topicWav: silent ? null : title!.wav, facts: job.facts, shots, recapWav }, signal);
  const scenes = script!.map((line) => ({ caption: line.text, photo: line.photo }));
  // A video made earlier has the voice from that day, even if today's voices are live.
  const voice = how === "video made earlier" && !silent ? "Sarvam voice, recorded earlier" : (silent ?? all.find((v) => v.madeWith.includes("recorded")) ?? title!).madeWith;
  return { output: { scenes, video }, madeWith: video ? `${how}; ${voice}` : how };
};

export const LIVE_SKILLS: Skills = {
  quill: writeWithAi("warm and calm, with a little mystery, like a favourite teacher at story time"),
  inky: writeWithAi("playful and full of energy, like an adventure"),
  frame: buildVideo,
  lens: checkWithAi,
};
