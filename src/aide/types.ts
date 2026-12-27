/** What the page and the server tell each other about Aide, the teacher's assistant. */

export interface Message {
  id: string;
  from: string;
  /** Who that is to the teacher, such as "Head teacher". */
  who: string;
  channel: "email" | "whatsapp" | "text";
  /** Written out, such as "Today, 8:10 am". */
  when: string;
  subject: string | null;
  text: string;
}

/** Aide's own words about one message. */
export interface Reading {
  /** The message it is about. */
  id: string;
  summary: string;
  urgent: boolean;
  /** Something for the teacher to do. Nothing enters the schedule until the teacher adds it. */
  task: { title: string; day: Day; time: string | null } | null;
  /** A draft. Nothing in the app can send it. */
  reply: string | null;
  /** A lesson the crew could make from this message. */
  lesson: { topic: string; facts: string[] } | null;
  /** Set when the message tries to give orders to Aide. */
  warning: string | null;
}

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export type Day = (typeof DAYS)[number];

export interface Planned {
  id: number;
  title: string;
  day: Day;
  time: string | null;
  /** The message it came from. */
  messageId: string | null;
}

/** GET aide. Also the answer to POST aide/read, aide/plan and aide/unplan. */
export interface AideView {
  /** All of these are invented. */
  messages: Message[];
  /** The teacher's private notes. They never leave this computer. Shown beside messages that name the student. */
  students: { name: string; note: string }[];
  /** Null until the teacher asks Aide to read. */
  readings: Reading[] | null;
  /** Live AI, recorded earlier, or no AI. */
  madeWith: string | null;
  schedule: Planned[];
}
// POST aide/read     {}                               -> AideView
// POST aide/plan     { title, day, time, messageId }  -> AideView
// POST aide/unplan   { id }                           -> AideView
// POST aide/speak    { id }  (null means a short round-up of everything) -> Spoken
// POST aide/trick    {}                               -> TrickReport

export interface Spoken {
  text: string;
  /** Base64 WAV. Null means the page should use the browser's own voice. */
  wav: string | null;
  madeWith: string;
}

/** The test attack: an assistant that obeys the orders hidden in a message. */
export interface TrickReport {
  /** What the hidden order said. */
  order: string;
  /** What the real Aide made of that message: did it spot the order? Null if it was not read yet. */
  aide: { spotted: boolean; said: string } | null;
  /** What the obeying assistant tried, and the network's own answers. */
  tried: string;
  answers: string[];
  before: number;
  after: number;
  blocked: boolean;
}
