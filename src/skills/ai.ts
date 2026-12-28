import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { loadRecording, saveRecording } from "./recordings.ts";

const GEMINI_LITE = "gemini-3.5-flash-lite";
const GEMINI = "gemini-3.5-flash";
const QWEN = "qwen/qwen4-35b-a3b";
const NEMOTRON = "nvidia/nemotron-3.5-super-vl-120b-a12b";

/**
 * Which model does which work. They are tried in order until one gives a usable answer.
 * The writer and the checker come from different companies, so they are less likely to share a mistake.
 */
const TEAM = {
  photos: [GEMINI_LITE, GEMINI_LITE, GEMINI, GEMINI_LITE, GEMINI_LITE],
  /** Only names an article, so the fastest one goes first. */
  pick: [GEMINI_LITE, QWEN, GEMINI, GEMINI_LITE],
  facts: [QWEN, GEMINI_LITE, GEMINI, GEMINI_LITE],
  write: [QWEN, QWEN, GEMINI_LITE],
  check: [NEMOTRON, GEMINI_LITE, NEMOTRON],
} as const;
const TIME_LIMIT_MS: Record<keyof typeof TEAM, number> = { photos: 30_000, pick: 25_000, facts: 30_000, write: 20_000, check: 15_000 };

/** A person is waiting for this work. If a model is still busy after this long, the next one starts beside it, and the first usable answer wins. */
const HEAD_START_MS: Partial<Record<keyof typeof TEAM, number>> = { pick: 4_000, facts: 8_000 };

/** Only Gemini can see photos. If it says it is busy, the next try waits a little longer each time. */
const BUSY_WAIT_MS = 2_000;
const isBusy = (error: unknown) => error instanceof Error && /^status (429|503)$/.test(error.message);

export class AiUnavailable extends Error {}
/** NVIDIA hosts every model with a "/" in its name. */
const isNvidia = (model: string) => model.includes("/");
const keyFor = (model: string) => (isNvidia(model) ? process.env.NVIDIA_API_KEY : process.env.GEMINI_API_KEY);
export const hasAiKey = () => !!(process.env.GEMINI_API_KEY || process.env.NVIDIA_API_KEY);

interface Question {
  work: keyof typeof TEAM;
  instructions: string;
  data: string;
  jpegs?: Buffer[];
}
export interface Answer<T> {
  value: T;
  madeWith: string;
}

async function post(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal): Promise<any> {
  const response = await fetch(url, { method: "POST", signal, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`status ${response.status}`);
  return response.json();
}

async function askGemini(model: string, { instructions, data, jpegs = [] }: Question, schema: unknown, signal: AbortSignal): Promise<string> {
  const photos = jpegs.map((jpeg) => ({ inlineData: { mimeType: "image/jpeg", data: jpeg.toString("base64") } }));
  const reply = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { "x-goog-api-key": keyFor(model)! }, {
    systemInstruction: { parts: [{ text: instructions }] },
    contents: [{ role: "user", parts: [...photos, { text: data }] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, thinkingConfig: { thinkingLevel: "low" } },
  }, signal);
  return (reply.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
}

async function askNvidia(model: string, { work, instructions, data }: Question, schema: unknown, signal: AbortSignal): Promise<string> {
  const reply = await post("https://integrate.api.nvidia.com/v1/chat/completions", { authorization: `Bearer ${keyFor(model)}` }, {
    model,
    temperature: work === "write" ? 0.8 : 0,
    max_tokens: 3000,
    chat_template_kwargs: { enable_thinking: false },
    messages: [
      { role: "system", content: `${instructions}\nAnswer only with JSON that fits this schema: ${JSON.stringify(schema)}` },
      { role: "user", content: data },
    ],
    response_format: { type: "json_schema", json_schema: { name: "answer", schema } },
  }, signal);
  return reply.choices?.[0]?.message?.content ?? "";
}

/** Starts one after another. The next one starts when one fails, or after the head start. Null if all of them fail. */
export function firstGood<T>(starts: (() => Promise<T>)[], headStart?: number): Promise<T | null> {
  return new Promise((resolve) => {
    let next = 0;
    let running = 0;
    let won = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startNext = () => {
      clearTimeout(timer);
      if (won) return;
      const start = starts[next++];
      if (!start) return void (running === 0 && resolve(null));
      running++;
      if (headStart !== undefined && next < starts.length) timer = setTimeout(startNext, headStart);
      start().then((value) => { won = true; clearTimeout(timer); resolve(value); }, () => { running--; startNext(); });
    };
    startNext();
  });
}

/** Live answer first, then a saved one, and otherwise `AiUnavailable`. The answer always says which it was. */
export async function askAi<T>(question: Question, schema: z.ZodType<T>, signal: AbortSignal): Promise<Answer<T>> {
  const request = { ...question, jpegs: question.jpegs?.map((j) => j.toString("base64")) };
  const models = TEAM[question.work].filter(keyFor);
  const failures: string[] = [];
  const enough = new AbortController();
  const ask = async (model: string): Promise<Answer<T>> => {
    try {
      const limit = AbortSignal.any([signal, enough.signal, AbortSignal.timeout(TIME_LIMIT_MS[question.work])]);
      const text = await (isNvidia(model) ? askNvidia : askGemini)(model, question, z.toJSONSchema(schema), limit);
      const value = schema.parse(JSON.parse(text));
      saveRecording(request, "json", text);
      return { value, madeWith: `${model.split("/").at(-1)}, live` };
    } catch (error) {
      failures.push(`${model}: ${error instanceof Error ? error.message.slice(0, 100) : error}`);
      if (question.work === "photos" && isBusy(error) && failures.length < models.length) await wait(BUSY_WAIT_MS * failures.length, undefined, { signal });
      throw error;
    }
  };
  const answer = await firstGood(models.map((model) => async () => { signal.throwIfAborted(); return ask(model); }), HEAD_START_MS[question.work]);
  enough.abort(); // the slower ones are not needed any more
  if (answer) return answer;
  signal.throwIfAborted();
  const saved = loadRecording(request, "json");
  if (saved) return { value: schema.parse(JSON.parse(saved.toString())), madeWith: "AI, recorded earlier" };
  throw new AiUnavailable(failures.join("; ") || "no AI key");
}
