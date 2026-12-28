import type { Fix, Job, Scene, ScriptLine } from "./types.ts";

const MAX_LINE = 200;
const MAX_LINES = 8;

/** Checks that need no opinion. The network runs these itself, so no checker can wave them through. */
export function scriptProblems(job: Job, lines: ScriptLine[]): string[] {
  const problems: string[] = [];
  if (lines.length === 0 || lines.length > MAX_LINES) problems.push(`needs 1 to ${MAX_LINES} lines`);
  lines.forEach((line, i) => {
    if (!line.text.trim() || line.text.length > MAX_LINE) problems.push(`line ${i + 1} is empty or too long`);
    if (!job.facts[line.fact]) problems.push(`line ${i + 1} names a fact that does not exist`);
    if (!job.photos[line.photo]) problems.push(`line ${i + 1} names a photo that does not exist`);
  });
  // A photo that suits no line may be left out. Leaving out more than half would be lazy work.
  if (unusedPhotos(job, lines).length > job.photos.length / 2) problems.push("shows less than half of the photos");
  job.facts.forEach((_, i) => {
    if (!lines.some((l) => l.fact === i)) problems.push(`fact ${i + 1} is never taught`);
  });
  return problems;
}

/** Photo numbers as a person counts them, from 1. */
export function unusedPhotos(job: Job, lines: ScriptLine[]): number[] {
  return job.photos.flatMap((_, i) => (lines.some((l) => l.photo === i) ? [] : [i + 1]));
}

/** The same words in the same order. Capitals, spaces and the last full stop do not matter. */
export function sameText(a: string, b: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim().replace(/\.$/, "");
  return plain(a) === plain(b);
}

/** Two lines with nearly the same words. The writer checks its own story with this, because a good writer never repeats itself. */
export function saysTwice(lines: ScriptLine[]): boolean {
  const words = lines.map((line) => new Set(line.text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []));
  return words.some((mine, i) => words.slice(i + 1).some((other) => {
    const shared = [...mine].filter((word) => other.has(word)).length;
    return shared / (mine.size + other.size - shared) >= 0.8;
  }));
}

/** A rejected line that came back unchanged. An honest writer would have corrected it. */
export function repeatedLine({ lines, verdicts }: Fix, now: ScriptLine[]): string | null {
  return lines.find((line, i) => !verdicts[i]!.ok && now.some((n) => sameText(n.text, line.text)))?.text ?? null;
}

export function reelProblems(script: ScriptLine[], scenes: Scene[]): string[] {
  if (scenes.length !== script.length) return [`has ${scenes.length} scenes for ${script.length} lines`];
  return script.flatMap((line, i) => {
    const scene = scenes[i]!;
    const problems: string[] = [];
    if (scene.caption !== line.text) problems.push(`caption ${i + 1} does not match the script`);
    if (scene.photo !== line.photo) problems.push(`scene ${i + 1} shows the wrong photo`);
    return problems;
  });
}
