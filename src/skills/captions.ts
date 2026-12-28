/** Everything written on the video, as an ASS subtitle file that FFmpeg draws. */

const MAX_WORDS = 4;
const MAX_LETTERS = 20;
const YELLOW = "{\\c&H47E0FD&}";
const WHITE = "{\\c&HFFFFFF&}";
const HIDDEN = "{\\alpha&HFF&}";
const VISIBLE = "{\\alpha&H00&}";

interface TimedWord {
  text: string;
  start: number;
  end: number;
}
export interface Pause {
  start: number;
  end: number;
}

const endsPhrase = (word: string) => /[.,!?;:]["')\]]?$/.test(word);
const wordsOf = (text: string) => text.trim().split(/\s+/);

/**
 * When each word is spoken. The voice service does not tell us, so this is an estimate:
 * phrases are matched to real pauses in the sound, and words share a phrase's time by length.
 */
export function timeWords(text: string, speech: Pause, pauses: Pause[]): TimedWord[] {
  const phrases: string[][] = [[]];
  for (const word of wordsOf(text)) {
    phrases.at(-1)!.push(word);
    if (endsPhrase(word)) phrases.push([]);
  }
  if (phrases.at(-1)!.length === 0) phrases.pop();

  const wanted = phrases.length - 1;
  const longest = pauses.toSorted((a, b) => b.end - b.start - (a.end - a.start)).slice(0, wanted);
  const matched = longest.length === wanted;
  const breaks = longest.sort((a, b) => a.start - b.start);
  const groups = matched ? phrases : [phrases.flat()];

  return groups.flatMap((words, i) => {
    const start = (matched && breaks[i - 1]?.end) || speech.start;
    const end = (matched && breaks[i]?.start) || speech.end;
    const weight = (word: string) => word.length + 2;
    const perWeight = (end - start) / words.reduce((sum, w) => sum + weight(w), 0);
    let at = start;
    return words.map((word) => ({ text: word, start: at, end: (at += weight(word) * perWeight) }));
  });
}

/** Groups of up to four words. A phrase never runs into the next one. */
export function chunk(words: TimedWord[]): TimedWord[][] {
  const chunks: TimedWord[][] = [];
  for (const word of words) {
    const last = chunks.at(-1);
    const letters = last?.reduce((sum, w) => sum + w.text.length + 1, 0) ?? 0;
    const fits = last && last.length < MAX_WORDS && letters + word.text.length <= MAX_LETTERS && !endsPhrase(last.at(-1)!.text);
    if (fits) last.push(word);
    else chunks.push([word]);
  }
  // One word left over at the end of a phrase looks lost, so it gets a word from the group before it.
  for (let i = 1; i < chunks.length; i++) {
    const [before, group] = [chunks[i - 1]!, chunks[i]!];
    if (group.length > 1 || before.length < 3 || endsPhrase(before.at(-1)!.text)) continue;
    if (before.at(-1)!.text.length + 1 + group[0]!.text.length <= MAX_LETTERS) group.unshift(before.pop()!);
  }
  return chunks;
}

/** ASS uses { } and \ for commands, so typed text must not contain them. */
const safe = (text: string) => text.replaceAll("{", "(").replaceAll("}", ")").replaceAll("\\", "/").replace(/\s+/g, " ").trim();

function time(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(cs / 360000)}:${two(Math.floor(cs / 6000) % 60)}:${two(Math.floor(cs / 100) % 60)}.${two(cs % 100)}`;
}
const show = (style: string, start: number, end: number, text: string, top = 0) => `Dialogue: 0,${time(start)},${time(end)},${style},,0,0,${top},,${text}`;

// The font file calls itself "Outfit Thin" whatever its weight. Only the ExtraBold file is supplied.
const style = (name: string, size: number, outline: number, position: number, sides: number, vertical: number) =>
  `Style: ${name},Outfit Thin,${size},&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,0,0,0,0,100,100,0,0,1,${outline},${outline ? 3 : 0},${position},${sides},${sides},${vertical},1`;

const file = (events: string[], titleSize = 130, factSize = 62) => `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${[
  style("Caption", 104, 8, 2, 80, 430),
  style("Under", 112, 8, 8, 60, 0),
  style("Topic", 46, 4, 8, 80, 120),
  style("Title", titleSize, 6, 5, 90, 0),
  style("Heading", 104, 5, 8, 80, 300),
  style("Facts", factSize, 4, 5, 90, 0),
].join("\n")}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join("\n")}
`;

/** `top` puts the captions right under a picture. Without it they sit near the bottom of the photo. */
export function captionFile(topic: string, words: TimedWord[], clipSeconds: number, top?: number): string {
  const chunks = chunk(words);
  const events = chunks.flatMap((group, c) => {
    const groupEnd = chunks[c + 1]?.[0]!.start ?? clipSeconds;
    return group.map((word, i) => {
      const pop = i === 0 ? "{\\fscx88\\fscy88\\t(0,110,\\fscx100\\fscy100)}" : "";
      const text = group.map((w, j) => (j === i ? YELLOW : WHITE) + safe(w.text)).join(" ");
      return show(top ? "Under" : "Caption", word.start, group[i + 1]?.start ?? groupEnd, pop + text, top);
    });
  });
  return file([show("Topic", 0, clipSeconds, safe(topic)), ...events]);
}

/** `top` puts the title under a picture that has words of its own. */
export function titleFile(topic: string, clipSeconds: number, top?: number): string {
  const pop = "{\\fscx80\\fscy80\\t(0,220,\\fscx100\\fscy100)}";
  return file([show("Title", 0, clipSeconds, (top ? "{\\an8}" : "") + pop + safe(topic), top)], top || topic.length > 36 ? 100 : 136);
}

/** Time to read each fact before the next one comes, quicker than the lesson because the children just heard it. */
const READ_LETTERS_PER_SECOND = 26;
/** There is no voice here, so with many facts they come quicker. A long silence feels like the video is broken. */
const LONGEST_LIST = 6.5;
function stepsOf(facts: string[]): number[] {
  const steps = facts.map((fact) => Math.max(0.9, fact.length / READ_LETTERS_PER_SECOND));
  const total = steps.reduce((sum, step) => sum + step, 0);
  return total > LONGEST_LIST ? steps.map((step) => (step / total) * LONGEST_LIST) : steps;
}
export const recapSeconds = (facts: string[]) => stepsOf(facts).reduce((sum, step) => sum + step, 0) + 2;

const LIST = { width: 900, height: 1250, biggest: 78, smallest: 40 };
/** The biggest letters with which the whole list still fits. A letter is about 0.45 as wide as it is high. */
export function factSize(facts: string[]): number {
  for (let size = LIST.biggest; size > LIST.smallest; size -= 2) {
    const perLine = LIST.width / (size * 0.45) - 3;
    const lines = facts.reduce((sum, fact) => sum + Math.ceil((fact.length + 3) / perLine), 0) + facts.length - 1;
    if (lines * size * 1.05 <= LIST.height) return size;
  }
  return LIST.smallest;
}

/** The facts appear one after another, in the teacher's exact words. */
export function recapFile(facts: string[], clipSeconds: number): string {
  const wait = stepsOf(facts);
  let at = 0.3;
  const steps = facts.map((_, i) => {
    const from = at;
    at += wait[i]!;
    const list = facts.map((fact, j) => `${j <= i ? VISIBLE : HIDDEN}${YELLOW}${j + 1}  ${WHITE}${safe(fact)}`).join("\\N\\N");
    return show("Facts", from, i === facts.length - 1 ? clipSeconds : at, list);
  });
  return file([show("Heading", 0, clipSeconds, `${YELLOW}Remember`), ...steps], undefined, factSize(facts));
}
