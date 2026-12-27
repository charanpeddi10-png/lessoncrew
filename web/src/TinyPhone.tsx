import { useEffect, useState } from "react";

const PHOTO_MS = 2600;

/** A pencil sketch of the reel. It plays through the photos and fills in with what the teacher has added so far. */
export function TinyPhone({ photos, topic, facts }: { photos: string[]; topic: string; facts: string[] }) {
  const written = facts.filter((f) => f.trim());
  const title = topic.trim();
  const [turn, setTurn] = useState(0);
  const several = photos.length > 1;
  useEffect(() => {
    if (!several || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setTurn((t) => t + 1), PHOTO_MS);
    return () => clearInterval(timer);
  }, [several]);
  const shown = photos.length ? turn % photos.length : 0;
  return (
    <aside className="phone-side" aria-label="Sketch of your reel">
      <div className="tiny-phone" aria-hidden="true">
        <div className={photos.length ? "tiny-screen filled" : "tiny-screen"}>
          {photos.length ? photos.map((p, i) => <img key={p} className={i === shown ? "shown" : ""} src={`/${p}`} alt="" />) : <p className="tiny-empty">Your first photo</p>}
          <div className="tiny-bars">{photos.map((p, i) => <i key={p} className={i < shown ? "seen" : i === shown ? "playing" : ""} />)}</div>
          <div className="tiny-words">
            <b className={title ? "" : "waiting"}>{title || "Your topic"}</b>
            {written.map((f, i) => <i key={i} style={{ width: `${Math.min(100, 40 + f.length)}%` }} />)}
          </div>
        </div>
      </div>
      <p className="hint">A sketch, not the video. It fills in as you add photos, a topic and facts.</p>
      <div className="desk-bit coffee" aria-hidden="true" />
      <svg className="desk-bit" viewBox="0 0 84 48" width="76" aria-hidden="true">
        <path className="rubber" d="M8 20L52 6L60 24L16 39Z" /><path className="sleeve" d="M30 13L52 6C66 2 74 18 60 24L38 31.5Z" />
        <path className="edge" d="M4 44L9 43M18 45L22 44M30 43L33 42" />
      </svg>
    </aside>
  );
}
