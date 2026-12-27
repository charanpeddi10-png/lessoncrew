/**
 * The no-AI fact check. It is strict on purpose: a line passes only if it has
 * the words of the fact, all of them and in the same order. A good line written
 * in different words will fail, which is why live jobs use an AI model instead.
 */
const SMALL_WORDS = new Set(["a", "an", "the"]);

export function mainWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !SMALL_WORDS.has(w));
}

const NEGATIVE = /\b(no|not|never|none|without|cannot)\b|n't\b/i;

export function lineMatchesFact(line: string, fact: string): { ok: boolean; reason: string } {
  const words = mainWords(line);
  if (words.length === 0) return { ok: false, reason: "says nothing" };
  if (NEGATIVE.test(line) !== NEGATIVE.test(fact)) return { ok: false, reason: `says the opposite of "${fact}"` };

  const factWords = mainWords(fact);
  const extra = words.find((w) => !factWords.includes(w));
  if (extra) return { ok: false, reason: `"${extra}" is not in the teacher's fact "${fact}"` };

  const missing = factWords.find((w) => !words.includes(w));
  if (missing) return { ok: false, reason: `leaves out "${missing}" from the teacher's fact "${fact}"` };
  if (words.join(" ") !== factWords.join(" ")) return { ok: false, reason: `changes the meaning of "${fact}"` };
  return { ok: true, reason: `matches "${fact}"` };
}
