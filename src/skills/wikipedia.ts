import { setTimeout } from "node:timers/promises";

/** Reads English Wikipedia through its open API. No key is needed. */

const API = "https://en.wikipedia.org/w/api.php";
const TIME_LIMIT_MS = 8_000;
/** "Too many requests". One more try, a moment later. */
const BUSY = 429;
const WAIT_MS = 1_500;
/** Enough for a school lesson, and small enough for a quick answer from the AI. */
const MOST_LETTERS = 9_000;
const FEWEST_LETTERS = 200;
const SEARCH_HITS = 3;
/** Everything from the first of these headings on is lists of links and books. */
const TAIL = /^=+ *(See also|Notes|References|Citations|Sources|Bibliography|Further reading|External links) *=+$/im;

export interface Article {
  title: string;
  url: string;
  /** Plain text, one paragraph on each line. */
  text: string;
}
/** Wikipedia did not answer. */
export class WikipediaUnavailable extends Error {}

interface Page {
  title: string;
  missing?: boolean;
  fullurl?: string;
  extract?: string;
  pageprops?: { disambiguation?: string };
}
interface Reply {
  query?: { pages?: Page[]; search?: { title: string }[] };
}

async function ask(query: Record<string, string>, signal: AbortSignal): Promise<Reply> {
  const get = () => fetch(`${API}?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...query })}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIME_LIMIT_MS)]),
    headers: { "user-agent": "lesson-demo/1.0" },
  });
  let response = await get();
  if (response.status === BUSY) {
    await setTimeout(WAIT_MS, undefined, { signal });
    response = await get();
  }
  if (!response.ok) throw new Error(`status ${response.status}`);
  return (await response.json()) as Reply;
}

/** Whole paragraphs from the start of the article, without headings and formulas. */
function shorten(extract: string): string {
  const kept: string[] = [];
  let letters = 0;
  for (const line of extract.split(TAIL)[0]!.split("\n")) {
    const paragraph = line.replace(/\s+/g, " ").trim();
    if (paragraph.length < 40 || paragraph.startsWith("==") || paragraph.includes("\\displaystyle")) continue;
    if (letters + paragraph.length > MOST_LETTERS) break;
    kept.push(paragraph);
    letters += paragraph.length;
  }
  return kept.join("\n");
}

/** Null if there is no such article, or if the page only lists meanings of a word. */
async function read(title: string, signal: AbortSignal): Promise<Article | null> {
  const reply = await ask({ titles: title, redirects: "1", prop: "extracts|info|pageprops", explaintext: "1", inprop: "url", ppprop: "disambiguation" }, signal);
  const page = reply.query?.pages?.[0];
  if (!page?.extract || !page.fullurl || page.missing || page.pageprops?.disambiguation !== undefined) return null;
  const text = shorten(page.extract);
  return text.length < FEWEST_LETTERS ? null : { title: page.title, url: page.fullurl, text };
}

async function look(name: string, signal: AbortSignal): Promise<Article | null> {
  const exact = await read(name, signal);
  if (exact) return exact;
  const found = await ask({ list: "search", srsearch: name, srlimit: String(SEARCH_HITS) }, signal);
  for (const { title } of found.query?.search ?? []) {
    const article = await read(title, signal);
    if (article) return article;
  }
  return null;
}

/**
 * The article with this name, or else the closest one that a search finds.
 * The caller must check that it is about the right thing.
 */
export async function findArticle(name: string, signal: AbortSignal): Promise<Article | null> {
  try {
    return await look(name, signal);
  } catch {
    signal.throwIfAborted();
    throw new WikipediaUnavailable("Wikipedia cannot be reached");
  }
}
