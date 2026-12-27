import type { AideView, Message, Reading } from "../../../src/aide/types.ts";

export const CHANNEL: Record<Message["channel"], string> = { email: "Email", whatsapp: "WhatsApp", text: "Text message" };

const weight = (reading?: Reading) => (reading?.urgent ? 2 : 0) + (reading?.warning ? 1 : 0);
/** Each message with what Aide made of it. Urgent ones come first, then warnings. */
export function inOrder(view: AideView) {
  return view.messages
    .map((message) => ({ message, reading: view.readings?.find((r) => r.id === message.id) }))
    .sort((a, b) => weight(b.reading) - weight(a.reading));
}

/** Words as well as colour, so nobody has to tell red from blue. */
export function Marks({ reading }: { reading?: Reading }) {
  return (
    <>
      {reading?.warning && <span className="mark-warning">Warning: gives orders</span>}
      {reading?.urgent && <span className="mark-urgent">Urgent</span>}
    </>
  );
}

interface Props {
  view: AideView;
  chosen: string;
  /** How many times Aide has read them since the page opened. Each time, the summaries are written in again. */
  round: number;
  onChoose: (id: string) => void;
}

/** The messages as paper slips. */
export function Slips({ view, chosen, round, onChoose }: Props) {
  return (
    <ol className="slips" aria-label="Messages">
      {inOrder(view).map(({ message, reading }, i) => (
        <li key={message.id}>
          <button type="button" className={`slip${reading?.warning ? " bad" : ""}`} aria-current={message.id === chosen || undefined} onClick={() => onChoose(message.id)}>
            <span className="slip-top"><b>{message.from}</b><Marks reading={reading} /></span>
            <span className="slip-meta">{message.who} · {CHANNEL[message.channel]} · {message.when}</span>
            <span key={round} className={reading && round ? "slip-line writing" : "slip-line"} style={{ animationDelay: `${i * 260}ms` }}>
              {reading?.warning ?? reading?.summary ?? message.subject ?? message.text}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
