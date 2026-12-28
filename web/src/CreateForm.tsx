import { useEffect, useRef, useState, type FormEvent } from "react";
import type { StateView } from "../../src/server/view.ts";
import type { Manner } from "../../src/network/types.ts";
import type { Suggestions } from "../../src/skills/facts.ts";
import { api, ApiError } from "./api.ts";
import { ArticleLink, FactRow, SuggestButtons, type Source, type SuggestProblem, type Way } from "./CreateFacts.tsx";
import { CreatePhotos } from "./CreatePhotos.tsx";
import { InView } from "./InView.tsx";
import { TinyPhone } from "./TinyPhone.tsx";
import "./create.css";

const MANNERS: { id: Manner | null; name: string; what: string }[] = [
  { id: null, name: "Decide for me", what: "The AI reads the topic and picks one." },
  { id: "story", name: "A story", what: "For how the world works." },
  { id: "steps", name: "Clear instructions", what: "For rules and how to do something." },
  { id: "serious", name: "Calm and respectful", what: "For sad or serious news." },
];
const MIN_FACTS = 3;
const MAX_FACTS = 6;
const STILL_UPLOADING = "Your photos are still uploading. Wait a moment, then press again.";
const BLANK = Array<string>(MIN_FACTS).fill("");

/** A lesson that Aide found in a message. The teacher still adds the photos. */
export interface LessonIdea { topic: string; facts: string[] }

interface Example { topic: string; photos: string[]; facts: string[] }

/** What is still missing, in the order the form asks for it. */
function missing(photos: string[], topic: string, facts: string[], approved: boolean): string | null {
  const written = facts.filter((f) => f.trim());
  if (photos.length === 0) return "Add at least one photo.";
  if (topic.trim().length < 2) return "Write a topic.";
  if (written.length < MIN_FACTS) return `Write at least ${MIN_FACTS} facts.`;
  if (written.length < photos.length) return `Write at least one fact for each photo. You have ${photos.length} photos.`;
  if (written.some((f) => f.trim().length < 5)) return "Each fact needs at least 5 letters.";
  if (!approved) return "Read the suggested facts, then tick the box.";
  return null;
}

interface Props {
  live: StateView["live"] | null;
  /** A person stopped every agent, so nobody would take the lesson. */
  allStopped: boolean;
  idea: LessonIdea | null;
  onCreated: () => Promise<void>;
}

export function CreateForm({ live, allStopped, idea, onCreated }: Props) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [topic, setTopic] = useState("");
  const [facts, setFacts] = useState(BLANK);
  /** Facts the AI wrote and nobody has changed. A person must approve them. */
  const [suggested, setSuggested] = useState<string[]>([]);
  /** What each suggested fact is about, and any advice on the photos. */
  const [about, setAbout] = useState<(Omit<Suggestions, "facts"> & { facts: Source[] }) | null>(null);
  const [manner, setManner] = useState<Manner | null>(null);
  const [photoNote, setPhotoNote] = useState("");
  const [approved, setApproved] = useState(false);
  const [asking, setAsking] = useState<Way | null>(null);
  /** Shown beside the two suggest buttons. */
  const [suggestProblem, setSuggestProblem] = useState<SuggestProblem | null>(null);
  const [suggestDone, setSuggestDone] = useState("");
  const [uploading, setUploading] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  /** Offered when the title does not match the facts. */
  const [betterTitle, setBetterTitle] = useState("");
  /** The plant example, once somebody has asked for it. */
  const [plant, setPlant] = useState<Example | null>(null);
  const topicBox = useRef<HTMLInputElement>(null);
  /** Goes up when the topic or the photos change. A late answer for the old ones is dropped, and the buttons work again at once. */
  const lesson = useRef(0);
  /** Goes up with every press of the main button, so the same message is noticed again. */
  const [presses, setPresses] = useState(0);

  const demo = live?.demo ?? false;
  const canAsk = !demo && (live?.ai ?? false);
  const isPlant = plant !== null && topic.trim() === plant.topic && photos.join() === plant.photos.join();

  const photosNow = useRef<string[]>([]);
  /** Always the newest, because an upload can end long after it began. */
  const askingNow = useRef(false);
  function changeAsking(way: Way | null) {
    askingNow.current = way !== null;
    setAsking(way);
  }
  function changePhotos(next: string[]) {
    const dropped = askingNow.current;
    lesson.current++;
    changeAsking(null);
    photosNow.current = next;
    setPhotos(next);
    setSuggestProblem(dropped ? { text: "The photos changed while the AI was working. Press the button again.", betterTopic: "" } : null);
  }
  function changeTopic(next: string) {
    lesson.current++;
    changeAsking(null);
    setTopic(next);
    setSuggestProblem(null);
  }

  /** An empty form, or one started from Aide's idea. AI wrote those facts, so a person must approve them. */
  function startWith(next: LessonIdea | null) {
    changePhotos([]);
    setSuggestProblem(null);
    setTopic(next?.topic ?? "");
    setFacts(next?.facts ?? BLANK);
    setSuggested(next?.facts ?? []);
    setAbout(null);
    setSuggestDone("");
    setManner(null);
    setApproved(false);
    setPhotoNote(!next ? "" : demo ? "Aide filled in the title and the facts. This public copy cannot take photos, so this lesson cannot become a reel here." : "Aide filled in the title and the facts. Add at least one photo.");
    setError("");
    setBetterTitle("");
  }
  useEffect(() => { if (idea) startWith(idea); }, [idea]);

  /** Facts the AI wrote about this photo go with it, unless the teacher changed them. */
  function removePhoto(file: string) {
    changePhotos(photosNow.current.filter((p) => p !== file));
    setPhotoNote("");
    const gone = new Set(about?.facts.filter((f) => f.file === file).map((f) => f.fact));
    setFacts((now) => { const kept = now.filter((f) => !gone.has(f)); return [...kept, ...BLANK.slice(Math.min(kept.length, MIN_FACTS))]; });
  }

  async function useExample() {
    try {
      const example = await api<Example>("example");
      setPlant(example);
      startWith(null);
      changePhotos(example.photos);
      setTopic(example.topic);
      setFacts(example.facts);
      setManner("story");
    } catch (e) {
      setPhotoNote((e as Error).message); // beside the button that was pressed
    }
  }

  async function suggest(way: Way) {
    const refuse = (text: string, betterTopic = "") => setSuggestProblem({ text, betterTopic });
    const ownFacts = (list: string[]) => list.filter((f) => f.trim() && !suggested.includes(f));
    if (asking) return refuse("The AI is still working on your last request. Its answer will appear here.");
    setSuggestProblem(null);
    setSuggestDone("");
    if (uploading > 0) return refuse(STILL_UPLOADING);
    if (photos.length === 0) return refuse("Add a photo first.");
    if (topic.trim().length < 2) return refuse("Write a topic first.");
    if (ownFacts(facts).length >= MAX_FACTS) return refuse(`You already have ${MAX_FACTS} facts of your own. Remove one to make room.`);
    const asked = lesson.current;
    changeAsking(way);
    try {
      const suggestions = await api<Suggestions>(way, { photos, topic });
      if (asked !== lesson.current) return;
      if (!suggestions.photosSuitTopic) return refuse(`These photos do not suit the topic, so no facts were added. ${suggestions.advice}`, suggestions.betterTopic);
      const fresh = suggestions.facts.map((f) => f.fact);
      setAbout({ ...suggestions, facts: suggestions.facts.map(({ photo, ...f }) => ({ ...f, file: photos[photo]! })) });
      setManner(suggestions.manner);
      // Keep what the teacher wrote, and fill the rest.
      setFacts((now) => {
        const own = ownFacts(now);
        return [...own, ...fresh.slice(0, Math.max(0, MAX_FACTS - own.length))];
      });
      setSuggested(fresh);
      setApproved(false);
      setSuggestProblem(null); // such as "still working"
      setSuggestDone("The suggested facts are in the list. Read them, then tick the box below them.");
    } catch (e) {
      if (asked === lesson.current) refuse((e as Error).message);
    } finally {
      if (asked === lesson.current) changeAsking(null);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = demo && !isPlant ? "This public copy makes only the plant lesson. Press “Fill in the plant example” first." : uploading > 0 ? STILL_UPLOADING
      : missing(photos, topic, facts, approved || !needsApproval) ?? (allStopped ? "All agents are stopped. Press “Let them work” first." : null);
    setError(problem ?? "");
    setBetterTitle("");
    setPresses((n) => n + 1);
    if (problem) return;
    setSending(true);
    try {
      await api("jobs", { photos, topic, facts: facts.filter((f) => f.trim()), ...(manner && { manner }) });
      startWith(null); // ready for the next lesson
      await onCreated();
    } catch (e) {
      setError((e as Error).message);
      setBetterTitle((e instanceof ApiError && e.title) || "");
    } finally {
      setSending(false);
    }
  }

  const sourceOf = (fact: string) => about?.facts.find((f) => f.fact === fact);
  const needsApproval = facts.some((f) => suggested.includes(f));
  const researched = facts.some((f) => sourceOf(f)?.from === "article");
  const whoWrote = researched
    ? about?.checked ? "One AI took them from Wikipedia and another checked them, but both can be wrong." : "AI took some of them from Wikipedia, and it can be wrong."
    : about?.checked ? "One AI suggested them and another checked them, but both can be wrong." : "AI suggested some of them, and it can be wrong.";
  return (
    <>
      <form className="panel sheet" onSubmit={submit} noValidate>
        <svg className="clip" viewBox="0 0 24 60" width="24" aria-hidden="true"><path d="M7 20L7 46C7 56 19 56 19 46L19 12C19 2 4 2 4 12L4 40M13 18L13 44" /></svg>
        <div className="panel-head">
          <h2>New lesson</h2>
          {!demo && <button type="button" className="quiet" onClick={useExample}>Fill in the plant example</button>}
        </div>

        <CreatePhotos photos={photos} photosNow={photosNow} onChange={changePhotos} onRemove={removePhoto} note={photoNote} onNote={setPhotoNote}
          uploading={uploading} onUploading={(change) => setUploading((n) => n + change)} canResearch={canAsk} demo={demo} isPlant={isPlant} onExample={useExample} />

        <label className="field">
          <span>Topic</span>
          <input ref={topicBox} value={topic} maxLength={80} placeholder="Why does ice melt?" onChange={(e) => changeTopic(e.target.value)} />
          <small className="hint">This is the opening title. A question works well.</small>
        </label>

        <fieldset>
          <legend>What should children learn?</legend>
          <p className="hint">{MIN_FACTS} to {MAX_FACTS} true facts. These are not the script yet. One agent writes the script from them, another checks every line, and then it becomes a video with a voice.</p>
          <SuggestButtons shown={canAsk} busy={asking} uploading={uploading > 0} again={needsApproval && about !== null && !researched}
            done={needsApproval && !approved ? suggestDone : ""} problem={suggestProblem} onAsk={suggest} onTopic={(better) => { changeTopic(better); topicBox.current?.focus(); }} />
          {needsApproval && about?.message && <p className="note">What the AI understood: {about.message}</p>}
          {researched && about?.source && <ArticleLink source={about.source} />}
          {facts.map((fact, i) => {
            const source = sourceOf(fact);
            return (
              <FactRow key={i} number={i + 1} fact={fact} source={source} photo={source ? photos.indexOf(source.file) + 1 : 0}
                onChange={(next) => { setFacts(facts.map((f, j) => (j === i ? next : f))); setApproved(false); }}
                onRemove={facts.length > MIN_FACTS ? () => setFacts(facts.filter((_, j) => j !== i)) : undefined} />
            );
          })}
          {facts.length < MAX_FACTS && <button type="button" className="quiet" onClick={() => setFacts([...facts, ""])}>+ Add a fact</button>}
          {needsApproval && about?.advice && <p className="note">Photo tip: {about.advice}</p>}
          {needsApproval && (
            <label className="approve"><input type="checkbox" checked={approved} onChange={(e) => { setApproved(e.target.checked); setSuggestDone(""); }} /><span>I have read these facts. They are true and they suit my photos. {whoWrote}</span></label>
          )}
        </fieldset>

        <fieldset className="manners">
          <legend>How should it sound?</legend>
          {MANNERS.map(({ id, name, what }) => (
            <label key={name}><input type="radio" name="manner" checked={manner === id} onChange={() => setManner(id)} /><span>{name}<small className="hint">{what}</small></span></label>
          ))}
        </fieldset>

        {live && !live.ai && !demo && <p className="note">No AI key is set. The plant example uses replies recorded earlier. For any other lesson, type the facts yourself. They become the script.</p>}
        {error && <InView press={presses}><p className="error" role="alert">{error}</p></InView>}
        {betterTitle && <button type="button" onClick={() => { changeTopic(betterTitle); setBetterTitle(""); setError(""); }}>Use “{betterTitle}” as the title</button>}
        <button className="primary" disabled={sending}>{sending ? "Checking the title…" : "Make the reel"}</button>
      </form>
      <TinyPhone photos={photos} topic={topic} facts={facts} />
    </>
  );
}