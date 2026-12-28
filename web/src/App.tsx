import { useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { api, useNetwork, usePlayback } from "./api.ts";
import { InboxScreen } from "./aide/InboxScreen.tsx";
import { Backdrop } from "./Backdrop.tsx";
import { CreateForm, type LessonIdea } from "./CreateForm.tsx";
import { Crew } from "./Crew.tsx";
import { NetworkScreen } from "./NetworkScreen.tsx";
import { Opening, shouldOpen } from "./Opening.tsx";
import { PublicNote } from "./PublicNote.tsx";
import "./public.css";
import { ReelScreen } from "./ReelScreen.tsx";
import { StatusBar } from "./StatusBar.tsx";

const SCREENS = { create: "Create", network: "Network", reel: "Reel", inbox: "Inbox" };
const NOTICE_MS = 5000;
/** Longer than a notice, because it says what to do. */
const ERROR_MS = 10_000;
type Screen = keyof typeof SCREENS;
const screenFromAddress = (): Screen => {
  const name = location.hash.slice(1);
  return name in SCREENS ? (name as Screen) : "create";
};

export function App() {
  const { state, offline, refresh } = useNetwork();
  const { log, behind, skip } = usePlayback(state);
  const [screen, setScreen] = useState(screenFromAddress);
  const [opening, setOpening] = useState(shouldOpen);
  const closeOpening = useCallback(() => setOpening(false), []);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [starting, setStarting] = useState(false);
  /** Goes up with each new network, so the form does not keep the old lesson. */
  const [round, setRound] = useState(0);
  const [idea, setIdea] = useState<LessonIdea | null>(null);
  const [example, setExample] = useState<string[]>([]);

  useEffect(() => {
    let before = screenFromAddress();
    const change = () => {
      const next = screenFromAddress();
      const show = () => { flushSync(() => setScreen(next)); scrollTo(0, 0); };
      // The page turns like a notebook, backwards when going back. Browsers that cannot do it just change the page.
      const order = Object.keys(SCREENS);
      document.documentElement.dataset.turn = order.indexOf(next) < order.indexOf(before) ? "back" : "on";
      const still = next === before || matchMedia("(prefers-reduced-motion: reduce)").matches;
      before = next;
      if (still || !document.startViewTransition) show();
      else document.startViewTransition(show);
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  useEffect(() => { api<{ facts: string[] }>("example").then((e) => setExample(e.facts), () => {}); }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(""), ERROR_MS);
    return () => clearTimeout(timer);
  }, [error]);

  /** Only on the public site: this visitor gets a new network. */
  const startFresh = async () => {
    setError("");
    setNotice("");
    setStarting(true);
    try {
      await api("fresh", {});
      setIdea(null);
      setRound((n) => n + 1);
      await refresh();
      setNotice("You have a new network. Everything is back to the start.");
    } catch (e) {
      setError((e as Error).message);
    }
    setStarting(false);
  };

  const act = async (action: "stop" | "resume", agentId?: string) => {
    setError("");
    setNotice(action === "stop" ? "Stopping…" : "Starting…"); // a slow connection must not look like a dead button
    try {
      await api(action, { agentId });
      await refresh();
      skip(); // a person's order must show at once
    } catch (e) {
      setError((e as Error).message);
    }
    setNotice("");
  };

  return (
    <>
      <Backdrop />
      {opening && <Opening onDone={closeOpening} />}
      <header className="top">
        <a className="brand" href="#create">LessonCrew</a>
        {(state?.live.demo || state?.live.shared) && <PublicNote live={state.live.shared} />}
        <nav aria-label="Screens">
          {Object.entries(SCREENS).map(([id, name]) => <a key={id} href={`#${id}`} aria-current={screen === id ? "page" : undefined}>{name}</a>)}
        </nav>
      </header>
      {/* The form stays in place while hidden, so nothing typed is lost. */}
      <main className="create" hidden={screen !== "create"}>
        <div className="intro">
          <h1>Three AI agents make your lesson. You can check every step.</h1>
          <p>They find each other, sign their work and earn trust. Start with photos and a topic.</p>
        </div>
        <Crew />
        <CreateForm key={round} live={state?.live ?? null} allStopped={!!state?.agents.length && state.agents.every((a) => a.attacker || a.status !== "active")} idea={idea} onCreated={async () => { await refresh(); location.hash = "network"; }} />
      </main>
      {screen !== "create" && !state && <main className="narrow"><p className="hint">{offline || "Connecting to the agents…"}</p></main>}
      {/* A new session is a new network, so these screens begin again too. */}
      {screen === "network" && state && <NetworkScreen key={state.session} state={state} facts={example} log={log} behind={behind} onSkip={skip} onAction={act} onChanged={refresh} />}
      {screen === "reel" && state && <ReelScreen key={state.session} state={state} />}
      {screen === "inbox" && state && <InboxScreen key={state.session} live={state.live} onLesson={(lesson) => { setIdea(lesson); location.hash = "create"; }} />}
      <StatusBar state={state} offline={offline} error={error} notice={notice} starting={starting} onStop={() => act("stop")} onResume={() => act("resume")} onFresh={startFresh} />
    </>
  );
}
