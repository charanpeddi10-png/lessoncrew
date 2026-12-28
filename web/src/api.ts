import { useCallback, useEffect, useRef, useState } from "react";
import type { LogEntry } from "../../src/network/store.ts";
import type { StateView } from "../../src/server/view.ts";

const REFRESH_MS = 700;
/** Practice work takes milliseconds, so the page shows each step for a moment. */
const STEP_MS = 900;
/** Steps with something to watch: lines being written and checked, and the sheet changing hands. */
const LONGER_MS: Record<string, number> = { submitted: 2600, checked: 2600, assigned: 1400, hired: 1400, returned: 1400, impersonation: 2600 };
const FASTEST_STEP_MS = 180;
const CATCH_UP_MS = 20_000;
/** How long to wait for an answer. Without a limit, a weak connection leaves the page waiting forever. The AI gets longer than its own limit on the server. */
const PATIENCE_MS = 12_000;
const AI_PATIENCE_MS = 130_000;
/** Six big photos over slow mobile data. */
const PHOTO_PATIENCE_MS = 300_000;
const USES_AI = new Set(["facts", "research", "jobs", "aide/read", "aide/speak", "aide/trick"]);
const patienceFor = (path: string) => (path === "photos" ? PHOTO_PATIENCE_MS : USES_AI.has(path) ? AI_PATIENCE_MS : PATIENCE_MS);
const timeFor = (entry?: LogEntry) => LONGER_MS[entry?.type ?? ""] ?? STEP_MS;

/** The server's message, and sometimes a better title. */
export class ApiError extends Error {
  readonly title?: string;

  constructor(message: string, title?: string) {
    super(message);
    this.title = title;
  }
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  let data: any;
  // Not AbortSignal.timeout, which older phones do not have.
  const giveUp = new AbortController();
  const limit = giveUp.signal;
  const timer = setTimeout(() => giveUp.abort(), patienceFor(path));
  try {
    response = await fetch(`/api/${path}`, body === undefined ? { signal: limit } : {
      signal: limit,
      method: "POST",
      headers: body instanceof Blob ? {} : { "content-type": "application/json" },
      body: body instanceof Blob ? body : JSON.stringify(body),
    });
    data = await response.json().catch((error) => { if (limit.aborted) throw error; return {}; });
  } catch {
    throw new Error(limit.aborted ? "No answer came. Your connection may be slow. Try again." : "Can't reach LessonCrew. Check your connection, then try again.");
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new ApiError(data.error ?? "Something went wrong. Try again.", data.title);
  return data;
}

/** Keeps the page up to date with what the agents are really doing. */
export function useNetwork() {
  const [state, setState] = useState<StateView | null>(null);
  /** Why there is no news from the server. Empty when all is well. */
  const [offline, setOffline] = useState("");
  const known = useRef<{ session: string; log: LogEntry[] }>({ session: "", log: [] });

  const refresh = useCallback(async () => {
    try {
      let next = await api<StateView>(`state?after=${known.current.log.at(-1)?.id ?? 0}`);
      if (next.session !== known.current.session) {
        next = await api<StateView>("state");
        known.current = { session: next.session, log: [] };
      }
      // Two answers can overlap, so lines we already have are skipped.
      const lastId = known.current.log.at(-1)?.id ?? 0;
      const added = next.log.filter((entry) => entry.id > lastId);
      if (added.length) known.current.log = [...known.current.log, ...added];
      setState({ ...next, log: known.current.log });
      setOffline("");
    } catch (e) {
      setOffline((e as Error).message);
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let closed = false;
    const loop = async () => {
      await refresh();
      if (!closed) timer = setTimeout(loop, REFRESH_MS);
    };
    void loop();
    return () => { closed = true; clearTimeout(timer); };
  }, [refresh]);
  return { state, offline, refresh };
}

/** Plays new log lines one at a time. Lines from before the page opened are not replayed. */
export function usePlayback(state: StateView | null) {
  const [shown, setShown] = useState<{ session: string; count: number } | null>(null);
  const session = state?.session;
  const total = state?.log.length ?? 0;
  const count = shown && shown.session === session ? Math.min(shown.count, total) : total;
  const behind = total - count;

  useEffect(() => {
    if (!session) return;
    if (shown?.session !== session) return setShown({ session, count: total });
    if (behind === 0) return;
    // The step on show gets its full time, unless there is so much waiting that all of it must go faster.
    const waiting = state!.log.slice(Math.max(0, count - 1), -1).reduce((sum, entry) => sum + timeFor(entry), 0);
    const wait = Math.max(FASTEST_STEP_MS, timeFor(state!.log[count - 1]) * Math.min(1, CATCH_UP_MS / waiting));
    const timer = setTimeout(() => setShown({ session, count: count + 1 }), wait);
    return () => clearTimeout(timer);
  }, [session, shown, total, behind, count]);

  const skip = useCallback(() => setShown((now) => now && { ...now, count: Number.MAX_SAFE_INTEGER }), []);
  return { log: state?.log.slice(0, count) ?? [], behind, skip };
}
