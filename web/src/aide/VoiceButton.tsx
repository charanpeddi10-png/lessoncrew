import type { Voice } from "./useVoice.ts";

/** Starts the voice, and stops it when pressed again. A null id means the round-up. */
export function VoiceButton({ voice, id, label, main }: { voice: Voice; id: string | null; label: string; main?: boolean }) {
  const mine = voice.speech?.id === id ? voice.speech : null;
  return (
    <button type="button" className={main ? "primary" : undefined} onClick={() => (mine ? voice.stop() : void voice.start(id))}>
      {mine ? (mine.spoken ? "Stop the voice" : "Getting the voice… Stop") : label}
    </button>
  );
}

/** Whose voice it is, while it speaks. */
export function VoiceName({ voice, id }: { voice: Voice; id: string | null }) {
  const spoken = voice.speech?.id === id ? voice.speech?.spoken : null;
  return <span className="voice-name" role="status">{spoken && (spoken.wav ? spoken.madeWith : "Your browser's voice")}</span>;
}
