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
  photos: [GEMINI_LITE, GEMINI_LITE, GEMINI],
  facts: [QWEN, GEMINI, GEMINI_LITE],
  write: [QWEN, QWEN, GEMINI_LITE],
  check: [NEMOTRON, GEMINI_LITE, NEMOTRON],
} as const;
const TIME_LIMIT_MS: Record<keyof typeof TEAM, number> = { photos: 30_000, facts: 20_000, write: 20_000, check: 15_000 };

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

/** Live answer first, then a saved one, and otherwise `AiUnavailable`. The answer always says which it was. */
export async function askAi<T>(question: Question, schema: z.ZodType<T>, signal: AbortSignal): Promise<Answer<T>> {
  const request = { ...question, jpegs: question.jpegs?.map((j) => j.toString("base64")) };
  const failures: string[] = [];
  for (const model of TEAM[question.work].filter(keyFor)) {
    try {
      const limit = AbortSignal.any([signal, AbortSignal.timeout(TIME_LIMIT_MS[question.work])]);
      const text = await (isNvidia(model) ? askNvidia : askGemini)(model, question, z.toJSONSchema(schema), limit);
      const value = schema.parse(JSON.parse(text));
      saveRecording(request, "json", text);
      return { value, madeWith: `${model.split("/").at(-1)}, live` };
    } catch (error) {
      signal.throwIfAborted();
      failures.push(`${model}: ${error instanceof Error ? error.message.slice(0, 100) : error}`);
    }
  }
  const saved = loadRecording(request, "json");
  if (saved) return { value: schema.parse(JSON.parse(saved.toString())), madeWith: "AI, recorded earlier" };
  throw new AiUnavailable(failures.join("; ") || "no AI key");
}
