import { useState } from "react";
import type { AideView, Message, Reading } from "../../../src/aide/types.ts";
import { CHANNEL, Marks } from "./Slips.tsx";
import type { Voice } from "./useVoice.ts";
import { VoiceButton, VoiceName } from "./VoiceButton.tsx";

export type Lesson = NonNullable<Reading["lesson"]>;
type Task = NonNullable<Reading["task"]>;

/** Notes about the students this message names, by full name or first name. */
function notesFor(message: Message, students: AideView["students"]) {
  const words = [message.from, message.who, message.subject, message.text].join(" ").split(/[^\p{L}]+/u);
  return students.filter((s) => words.includes(s.name.split(" ")[0]!));
}

function Reply({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const copy = () => navigator.clipboard.writeText(text).then(() => setCopied("yes"), () => setCopied("failed"));
  return (
    <div className="suggestion">
      <label className="field"><span>Draft reply</span>
        <textarea rows={4} value={text} onChange={(e) => { onChange(e.target.value); setCopied(null); }} />
      </label>
      <div className="row">
        <button type="button" disabled={!text.trim()} onClick={copy}>{copied === "yes" ? "Copied" : "Copy the reply"}</button>
        <p className="hint" role="status">{copied === "failed" ? "The browser did not allow copying. Select the text and copy it." : "This app cannot send it. You paste it and send it yourself."}</p>
      </div>
    </div>
  );
}

interface Props {
  message: Message;
  reading?: Reading;
  students: AideView["students"];
  /** The reply with the teacher's own changes. */
  reply: string | null;
  planned: boolean;
  busy: boolean;
  voice: Voice;
  onReply: (text: string) => void;
  onPlan: (task: Task) => void;
  onLesson: (lesson: Lesson) => void;
}

/** One message on the desk, with Aide's suggestions beside it. */
export function MessageSheet({ message, reading, students, reply, planned, busy, voice, onReply, onPlan, onLesson }: Props) {
  const { task, lesson, warning } = reading ?? {};
  return (
    <div className={reading ? "opened read" : "opened"}>
      <article className="letter">
        <header>
          <h3>{message.subject ?? `Message from ${message.from}`}</h3>
          <p className="hint">{message.from}, {message.who} · {CHANNEL[message.channel]} · {message.when}</p>
        </header>
        <div className="row"><VoiceButton voice={voice} id={message.id} label="Read it out" /><VoiceName voice={voice} id={message.id} /></div>
        <p className="letter-text">{message.text}</p>
        {notesFor(message, students).map((s) => (
          <p key={s.name} className="private"><b>{s.name}.</b> Your note, kept on this computer: {s.note}</p>
        ))}
        {lesson && (
          <div className="suggestion">
            <p><b>Aide's lesson idea: {lesson.topic}</b></p>
            <ul>{lesson.facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
            <button type="button" onClick={() => onLesson(lesson)}>Make a lesson from this</button>
          </div>
        )}
        {!reading && <p className="hint">Aide has not read this yet.</p>}
      </article>
      {reading && (
        <section className="suggestions" aria-label="Aide's suggestions">
          <div className="row"><h3>Aide suggests</h3><Marks reading={reading} /></div>
          {warning && <div className="red-pencil"><b>Do not trust this message</b><p>{warning}</p></div>}
          {!warning && <p>{reading.summary}</p>}
          {task && (
            <div className="suggestion row">
              <p><b>{task.title}</b><br /><span className="hint">{task.day}{task.time && `, ${task.time}`}</span></p>
              <button type="button" disabled={busy || planned} onClick={() => onPlan(task)}>{planned ? "In your week" : "Add to my week"}</button>
            </div>
          )}
          {reply !== null && <Reply text={reply} onChange={onReply} />}
          {!warning && !task && !lesson && reply === null && <p className="hint">Aide has no suggestion for this one.</p>}
        </section>
      )}
    </div>
  );
}
