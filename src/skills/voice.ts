import type { Manner } from "../network/types.ts";
import { loadRecording, saveRecording } from "./recordings.ts";

const SETTINGS = { language_code: "en-IN", model: "bulbul:v4-flash" };
/** The same person, in the tone that suits the lesson. */
const SPEAKER: Record<Manner, string> = { story: "ishita_en_stories", steps: "ishita_en_customer", serious: "ishita_en_medical" };
const TIMEOUT_MS = 20_000;

export interface Voice {
  wav: Buffer | null;
  madeWith: string;
}

async function askSarvam(request: object, signal: AbortSignal): Promise<Buffer> {
  const response = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    headers: { "content-type": "application/json", "api-subscription-key": process.env.SARVAM_API_KEY! },
    body: JSON.stringify(request),
  });
  if (!response.ok) throw new Error(`Sarvam answered with status ${response.status}`);
  const audio = ((await response.json()) as { audios?: string[] }).audios?.[0];
  if (!audio) throw new Error("Sarvam sent no audio");
  return Buffer.from(audio, "base64");
}

/** Live voice, then a saved one. With neither, the line is shown as a caption without sound. */
export async function speak(text: string, manner: Manner, signal: AbortSignal): Promise<Voice> {
  const request = { ...SETTINGS, speaker: SPEAKER[manner], text };
  if (process.env.SARVAM_API_KEY) {
    try {
      const wav = await askSarvam(request, signal);
      saveRecording(request, "wav", wav);
      return { wav, madeWith: "Sarvam voice, live" };
    } catch (error) {
      signal.throwIfAborted();
      console.error(`Voice problem: ${error instanceof Error ? error.message : error}`);
    }
  }
  const saved = loadRecording(request, "wav");
  return saved ? { wav: saved, madeWith: "Sarvam voice, recorded earlier" } : { wav: null, madeWith: "captions only, no voice" };
}
