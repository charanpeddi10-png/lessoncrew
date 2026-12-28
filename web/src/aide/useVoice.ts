import { useCallback, useEffect, useRef, useState } from "react";
import type { Spoken } from "../../../src/aide/types.ts";
import { api } from "../api.ts";

/** What is being read out: one message, or the round-up of all of them. */
interface Speech {
  id: string | null;
  /** Null while the voice is being made. */
  spoken: Spoken | null;
}

/** A moment of silence. Phones only allow sound that starts with a tap, and the real voice comes seconds later. */
const SILENCE = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

function browserVoice(text: string) {
  const words = new SpeechSynthesisUtterance(text);
  words.lang = "en-IN";
  words.voice = speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-") === "en-IN") ?? null;
  return words;
}

/** Reads things out, one at a time. Leaving the screen stops the sound. */
export function useVoice(onError: (message: string) => void) {
  const [speech, setSpeech] = useState<Speech | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  /** Goes up at each start and stop, so a late answer is never played. */
  const turn = useRef(0);

  const stop = useCallback(() => {
    turn.current++;
    if (audio.current) {
      audio.current.onended = null;
      audio.current.pause();
    }
    window.speechSynthesis?.cancel();
    setSpeech(null);
  }, []);
  useEffect(() => stop, [stop]);

  const start = async (id: string | null) => {
    stop();
    onError("");
    const mine = turn.current;
    const finish = (problem?: string) => {
      if (mine !== turn.current) return;
      stop();
      if (problem) onError(problem);
    };
    setSpeech({ id, spoken: null });
    // Both voices are started here, inside the tap. The same player is used again when the words arrive.
    const player = (audio.current ??= new Audio());
    player.src = SILENCE;
    player.play().catch(() => {});
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
    try {
      const spoken = await api<Spoken>("aide/speak", { id });
      if (mine !== turn.current) return;
      setSpeech({ id, spoken });
      if (spoken.wav) {
        player.src = `data:audio/wav;base64,${spoken.wav}`;
        player.onended = () => finish();
        await player.play();
      } else if (window.speechSynthesis) {
        const words = browserVoice(spoken.text);
        words.onend = () => finish();
        words.onerror = () => finish("The browser could not read this out.");
        speechSynthesis.speak(words);
      } else {
        finish("This browser has no voice.");
      }
    } catch (e) {
      finish((e as Error).message);
    }
  };
  return { speech, start, stop };
}
export type Voice = ReturnType<typeof useVoice>;
