import type { LineVerdict, Reel, ScriptLine } from "../network/types.ts";
import type { Assignment, Worker } from "./agent.ts";
import { lineMatchesFact, mainWords } from "./rules.ts";

/** No-AI versions of the three skills. They need no keys and always give the same result. */

const factsAsLines = ({ job }: Assignment): ScriptLine[] => job.facts.map((text, i) => ({ text, fact: i, photo: i % job.photos.length }));

export const writeScript: Worker = async (work) => ({ output: factsAsLines(work), madeWith: "teacher's own words, no AI" });

/** Plans the scenes and makes no video. */
export const buildReel: Worker = async ({ script }) => {
  const output: Reel = { scenes: script!.map((line) => ({ caption: line.text, photo: line.photo })), video: null };
  return { output, madeWith: "plan only, no video" };
};

export const checkLesson: Worker = async ({ job, script }) => {
  const output: LineVerdict[] = script!.map((line) => lineMatchesFact(line.text, job.facts[line.fact]!));
  return { output, madeWith: "simple rules, no AI" };
};

/** Swaps one true line for a lie, placed on the fact it sounds most like. */
export const writeScriptWithLie = (lie: string): Worker => async (work) => {
  const lines = factsAsLines(work);
  const lieWords = new Set(mainWords(lie));
  const overlap = (line: ScriptLine) => mainWords(line.text).filter((w) => lieWords.has(w)).length;
  const target = lines.reduce((best, line) => (overlap(line) > overlap(best) ? line : best));
  return { output: lines.map((line) => (line === target ? { ...line, text: lie } : line)), madeWith: "a lie, no AI" };
};
