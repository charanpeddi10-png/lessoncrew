import { useCallback, useEffect, useRef, useState } from "react";
import type { AideView, Reading, TrickReport } from "../../../src/aide/types.ts";
import type { StateView } from "../../../src/server/view.ts";
import { api } from "../api.ts";
import { DOODLE } from "../doodles.tsx";
import "./aide.css";
import { MessageSheet, type Lesson } from "./MessageSheet.tsx";
import { inOrder, Slips } from "./Slips.tsx";
import { TrickResult } from "./TrickResult.tsx";
import { useVoice } from "./useVoice.ts";
import { VoiceButton, VoiceName } from "./VoiceButton.tsx";
import { Week } from "./Week.tsx";

/** Shown while Aide works: a pencil going over a letter. */
function Working({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="working" role="status">
      <div className="working-art" aria-hidden="true">
        <svg viewBox="0 0 64 64">{DOODLE.assist}</svg>
        <svg className="working-pen" viewBox="0 0 64 64">{DOODLE.script}</svg>
      </div>
      <h3>{title}</h3>
      <p className="hint">{hint}</p>
    </div>
  );
}

function sortedNews(readings: Reading[]) {
  const urgent = readings.filter((r) => r.urgent).length;
  const warned = readings.filter((r) => r.warning).length;
  return `Aide sorted ${readings.length} messages: ${urgent} urgent, ${warned} not to trust. Choose one to open it.`;
}

interface Props {
  live: StateView["live"];
  onLesson: (lesson: Lesson) => void;
}

/** Aide reads the teacher's messages and suggests. Every action is the teacher's own. */
export function InboxScreen({ live, onLesson }: Props) {
  const [view, setView] = useState<AideView | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [report, setReport] = useState<TrickReport | null>(null);
  const [busy, setBusy] = useState<"read" | "trick" | "week" | null>(null);
  const [error, setError] = useState("");
  /** Replies the teacher has changed, by message. */
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [round, setRound] = useState(0);
  const sheet = useRef<HTMLElement>(null);
  const voice = useVoice(setError);

  const load = useCallback(() => {
    setError("");
    api<AideView>("aide").then(setView, (e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const run = async (name: typeof busy, work: () => Promise<void>) => {
    setBusy(name);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
  };
  /** On a phone the sheet is below the list, so go to it. */
  const showSheet = () => {
    if (matchMedia("(max-width: 1000px)").matches) sheet.current?.scrollIntoView();
  };

  const read = () => run("read", async () => {
    voice.stop();
    setReport(null);
    setView(await api<AideView>("aide/read", {}));
    setReplies({});
    setChosen(null);
    setRound((n) => n + 1);
  });
  const trick = () => run("trick", async () => {
    voice.stop();
    showSheet();
    setReport(await api<TrickReport>("aide/trick", {}));
  });
  const changeWeek = (path: string, body: object) => run("week", async () => setView(await api<AideView>(path, body)));
  const choose = (id: string) => {
    voice.stop();
    setReport(null);
    setChosen(id);
    showSheet();
  };

  if (!view) {
    return (
      <main className="inbox"><section className="panel"><h2>Inbox</h2>
        {error ? <><p className="error" role="alert">{error}</p><button type="button" onClick={load}>Try again</button></> : <p className="hint" role="status">Opening your messages…</p>}
      </section></main>
    );
  }

  const { readings } = view;
  const roundUp = voice.speech?.id === null && voice.speech.spoken?.text;
  const ordered = inOrder(view);
  const open = ordered.find((o) => o.message.id === chosen) ?? ordered[0];
  return (
    <main className="inbox">
      <header className="inbox-head">
        <div>
          <h2>Inbox <span className="tag">Made-up messages and students</span>{readings && view.madeWith && <span className="hint">Read with: {view.madeWith}</span>}</h2>
          <p>Aide reads your messages and suggests. Nothing is sent and nothing is planned until you say so.</p>
        </div>
        <div className="row">
          <button type="button" className="danger" disabled={!open || busy !== null} onClick={trick}>{busy === "trick" ? "Trying to trick it…" : "Try to trick Aide"}</button>
          {readings
            ? <VoiceButton voice={voice} id={null} label="Play the summary" main />
            : <button type="button" className="primary" disabled={!open || busy !== null} onClick={read}>{busy === "read" ? "Aide is sorting…" : "Sort my messages"}</button>}
          {readings && live.ai && view.madeWith?.includes("no AI") && <button type="button" disabled={busy !== null} onClick={read}>The AI was busy. Try again</button>}
        </div>
        {/* On a phone the sheet is far below the list, so the news is told here too. */}
        <p className="inbox-news" role="status">{busy === "read" ? `Aide is reading ${view.messages.length} messages. ${live.ai ? "This takes about 10 to 20 seconds." : "This will not take long."}` : readings ? sortedNews(readings) : ""}</p>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {roundUp && <p className="caption" tabIndex={0}><VoiceName voice={voice} id={null} /> {roundUp}</p>}

      {open ? <Slips view={view} chosen={report ? "" : open.message.id} round={round} onChoose={choose} /> : <p className="hint">No messages.</p>}
      <section className="panel sheet inbox-sheet" ref={sheet} aria-label="On the desk">
        {busy === "read" ? <Working title={`Aide is reading ${view.messages.length} messages`} hint={live.ai ? "This takes about 10 to 20 seconds." : "This will not take long."} />
          : busy === "trick" ? <Working title="A second assistant is obeying the hidden order" hint="The network is answering it now." />
          : report ? <TrickResult report={report} onClose={() => setReport(null)} />
          : open ? (
            <MessageSheet
              key={open.message.id} message={open.message} reading={open.reading} students={view.students}
              reply={replies[open.message.id] ?? open.reading?.reply ?? null}
              planned={view.schedule.some((p) => p.messageId === open.message.id)}
              busy={busy !== null} voice={voice} onLesson={onLesson}
              onReply={(text) => setReplies({ ...replies, [open.message.id]: text })}
              onPlan={(task) => changeWeek("aide/plan", { ...task, messageId: open.message.id })}
            />
          ) : <p className="hint">When a message arrives, it opens here.</p>}
      </section>
      <Week schedule={view.schedule} busy={busy !== null} onRemove={(id) => changeWeek("aide/unplan", { id })} />
    </main>
  );
}
