import { useEffect, useRef, useState, type DragEvent, type RefObject } from "react";
import { api } from "./api.ts";

const MAX_PHOTOS = 6;
/** Somebody may pick a whole folder. Only this many are looked at. */
const MAX_PICKED = 20;
const READY = ["image/jpeg", "image/png", "image/webp"];

/** The browser can open more kinds of pictures than the server, so other kinds are turned into JPEG first. */
async function asPhoto(file: File): Promise<Blob> {
  if (READY.includes(file.type)) return file;
  const picture = await createImageBitmap(file).catch(() => { throw new Error("This kind of picture cannot be opened. Save it as a JPG or PNG."); });
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, picture.width, picture.height);
  pen.drawImage(picture, 0, 0);
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
}

interface Props {
  photos: string[];
  /** Always the newest list, even while uploads are running. */
  photosNow: RefObject<string[]>;
  onChange: (photos: string[]) => void;
  onRemove: (file: string) => void;
  /** Shown beside the photos, where the person is looking. */
  note: string;
  onNote: (note: string) => void;
  uploading: number;
  onUploading: (change: number) => void;
  canResearch: boolean;
  /** The public site takes no photos. It offers the plant example instead. */
  demo: boolean;
  isPlant: boolean;
  onExample: () => void;
}

export function CreatePhotos({ photos, photosNow, onChange, onRemove, note, onNote, uploading, onUploading, canResearch, demo, isPlant, onExample }: Props) {
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLFieldSetElement>(null);

  async function addPhotos(files: File[]) {
    const chosen = files.slice(0, MAX_PICKED);
    const problems: string[] = [];
    onNote("");
    onUploading(chosen.length);
    const saved = await Promise.all(chosen.map(async (file) => {
      try {
        return (await api<{ file: string }>("photos", await asPhoto(file))).file;
      } catch (e) {
        problems.push(`${file.name}: ${(e as Error).message}`);
        return null;
      }
    }));
    onUploading(-chosen.length);
    // Added together, so they stay in the order they were chosen. Photos that are already here do not use up a place.
    const now = photosNow.current;
    const fresh = [...new Set(saved.filter((s) => s !== null))].filter((s) => !now.includes(s));
    const room = MAX_PHOTOS - now.length;
    if (fresh.length > room) problems.push(`Only ${MAX_PHOTOS} photos fit, so ${fresh.length - room} ${fresh.length - room === 1 ? "was" : "were"} left out.`);
    else if (fresh.length === 0 && problems.length === 0) problems.push(chosen.length === 1 ? "That photo is already here. Choose a different one." : "Those photos are already here. Choose different ones.");
    if (fresh.length > 0) onChange([...now, ...fresh].slice(0, MAX_PHOTOS));
    onNote(problems.join(" "));
  }

  /** A copied screenshot can be pasted anywhere on this screen, but not while another screen hides it. Pasted text stays text. */
  useEffect(() => {
    if (demo) return;
    function paste(event: ClipboardEvent) {
      const pictures = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (box.current?.closest("main")?.hidden || pictures.length === 0 || event.clipboardData?.getData("text/plain")) return;
      event.preventDefault();
      void addPhotos(pictures);
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [demo]);

  // The public site also catches a dropped file. Otherwise the browser would leave the page to open it.
  function drag(event: DragEvent) {
    event.preventDefault();
    if (demo) event.dataTransfer.dropEffect = "none";
    else setDragging(true);
  }
  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (!demo) void addPhotos([...event.dataTransfer.files]);
  }

  const full = photos.length + uploading >= MAX_PHOTOS;
  return (
    <fieldset ref={box}>
      <legend>Photos</legend>
      {demo ? (
        <div className="note plant-only">
          <p>This public copy makes only the plant lesson, with AI replies recorded earlier. For your own photos and topics, run LessonCrew on your own computer. The README shows how.</p>
          <button type="button" className={isPlant ? "" : "primary"} onClick={onExample}>Fill in the plant example</button>
        </div>
      ) : (
        <p className="hint" id="photo-hint">1 to {MAX_PHOTOS} photos, signs, posters or pages. The AI also reads the words in them. Avoid faces, because the photos are sent to Google's AI. Your facts, and a description of each photo, also go to AI models at NVIDIA.{canResearch && " If you press “Research this topic for me”, your topic is looked up on Wikipedia."}</p>
      )}
      {(!demo || photos.length > 0) && (
        <div className={dragging ? "photos dragging" : "photos"} onDragOver={drag} onDragLeave={() => setDragging(false)} onDrop={drop}>
          {photos.map((file, i) => (
            <div className="photo" key={file}>
              <img src={`/${file}`} alt={`Photo ${i + 1}`} />
              <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onRemove(file)}>×</button>
            </div>
          ))}
          {Array.from({ length: uploading }, (_, i) => <div className="photo loading" key={i} role="status">Uploading…</div>)}
          {!full && !demo && (
            <button type="button" className="add-photo" onClick={() => picker.current?.click()} aria-describedby="photo-hint">
              <span aria-hidden="true">+</span>{photos.length ? "Add another" : "Choose, drop or paste photos"}
            </button>
          )}
        </div>
      )}
      {!demo && !note && photos.length === 1 && uploading === 0 && <p className="hint">One photo works. With 2 or more, the video has more to show.</p>}
      {note && <p className="note" role="status">{note}</p>}
      {!demo && <input ref={picker} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos([...(e.target.files ?? [])]); e.target.value = ""; }} />}
    </fieldset>
  );
}