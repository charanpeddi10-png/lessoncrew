import type { Suggestions } from "../../src/skills/facts.ts";
import { InView } from "./InView.tsx";

/** The two ways to get facts. Each one is also the name of its address on the server. */
export type Way = "research" | "facts";
/** A suggested fact, tied to its photo and not to a place in the list, because photos can be removed. */
export type Source = Omit<Suggestions["facts"][number], "photo"> & { file: string };
/** Why no facts were added, and a topic that would work. */
export interface SuggestProblem { text: string; betterTopic: string }

const ARTICLES = "https://en.wikipedia.org/";

interface ButtonsProps {
  /** Both need live AI. */
  shown: boolean;
  busy: Way | null;
  uploading: boolean;
  /** Facts from the photos are already in the list. */
  again: boolean;
  /** Shown when the facts are in, until they are approved. */
  done: string;
  problem: SuggestProblem | null;
  /** Always called, so that a press never goes without an answer. */
  onAsk: (way: Way) => void;
  onTopic: (topic: string) => void;
}

export function SuggestButtons({ shown, busy, uploading, again, done, problem, onAsk, onTopic }: ButtonsProps) {
  const researching = "Reading Wikipedia, this can take a minute…";
  const suggesting = "Thinking of facts, this can take a minute…";
  const off = busy !== null || uploading;
  // aria-disabled and not disabled, so the keyboard keeps its place while the AI works, and a press can say why it must wait.
  const press = (way: Way) => () => onAsk(way);
  return (
    <>
      {shown && (
        <div className="ways">
          <div>
            <button type="button" className="suggest" aria-disabled={off} aria-describedby="research-hint" onClick={press("research")}>{busy === "research" ? researching : "Research this topic for me"}</button>
            <small className="hint" id="research-hint">Finds facts on Wikipedia, with a link to the article.</small>
          </div>
          <div>
            <button type="button" className="suggest" aria-disabled={off} aria-describedby="suggest-hint" onClick={press("facts")}>{busy === "facts" ? suggesting : again ? "Suggest different facts" : "Suggest facts for me"}</button>
            <small className="hint" id="suggest-hint">Uses the words in your photos. Best for rules and notices.</small>
          </div>
        </div>
      )}
      <p className="hidden" role="status">{busy === "research" ? researching : busy === "facts" ? suggesting : done}</p>
      {done && <InView press={done}><p className="note" aria-hidden="true">{done}</p></InView>}
      {problem && (
        <InView press={problem} className="suggest-problem">
          <p className="error" role="alert">{problem.text}</p>
          {problem.betterTopic && <button type="button" onClick={() => onTopic(problem.betterTopic)}>Use “{problem.betterTopic}” as the topic</button>}
        </InView>
      )}
    </>
  );
}

export function ArticleLink({ source }: { source: NonNullable<Suggestions["source"]> }) {
  return (
    <p className="note">Facts from Wikipedia: {source.url.startsWith(ARTICLES)
      ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}<span className="hidden"> (opens in a new tab)</span></a>
      : source.title}</p>
  );
}

interface RowProps {
  number: number;
  fact: string;
  source: Source | undefined;
  /** Where its photo is now, starting at 1. Zero if the photo is gone. */
  photo: number;
  onChange: (fact: string) => void;
  /** Left out when no more facts can go. */
  onRemove: (() => void) | undefined;
}

export function FactRow({ number, fact, source, photo, onChange, onRemove }: RowProps) {
  return (
    <div className="fact">
      <span aria-hidden="true">{number}</span>
      <div>
        <input aria-label={`Fact ${number}`} value={fact} maxLength={200} onChange={(e) => onChange(e.target.value)} />
        {source && photo > 0 && <small className="hint">{source.from === "article" ? "Goes with" : "From"} photo {photo}: {source.visible}</small>}
        {source?.doubt && <small className="doubt">⚠ Check this one: {source.doubt}</small>}
        {source?.quote && <details className="quote"><summary>What the article says</summary><blockquote>{source.quote}</blockquote></details>}
      </div>
      {onRemove && <button type="button" className="quiet" aria-label={`Remove fact ${number}`} onClick={onRemove}>×</button>}
    </div>
  );
}