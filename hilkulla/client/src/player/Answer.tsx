import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Socket } from "socket.io-client";
import { fi } from "../../../shared/i18n/fi.ts";
import { ANSWER_MAX, type PlayerView, type SubmitReply } from "../../../shared/protocol.ts";
import { Avatar } from "../avatar/Avatar.tsx";
import { request } from "../net.ts";
import { Button, TimeBar } from "../ui/common.tsx";

interface Message {
  tone: "bad" | "warn";
  text: string;
  sub?: string;
}

function messageFor(reply: SubmitReply, contest: boolean): Message | null {
  switch (reply.kind) {
    case "rejected": {
      // In the raise contest a miss costs no points, but the third one costs the place.
      const left = contest ? fi.raise.missesLeft : fi.player.attemptsLeft;
      return {
        tone: "bad",
        text: fi.player.rejected[reply.direction](reply.name),
        sub: reply.attemptsLeft > 0 ? left(reply.attemptsLeft) : undefined,
      };
    }
    case "used": return { tone: "warn", text: fi.raise.alreadyUsed(reply.name) };
    case "repeat": return { tone: "warn", text: fi.player.repeat(reply.name) };
    case "notFound": return { tone: "warn", text: fi.player.notFound };
    case "otherDataset": return { tone: "warn", text: fi.player.otherDataset(reply.name, reply.as, reply.wanted) };
    case "excluded": return { tone: "warn", text: fi.player.excluded(reply.name, reply.reason) };
    case "noData": return { tone: "warn", text: fi.player.noData(reply.name) };
    case "closed": return { tone: "warn", text: fi.player.timeUp };
    default: return null;
  }
}

function confirmTitle(series: boolean, options: number): string {
  if (series) return fi.player.whichPart;
  if (options > 2) return fi.player.whichOfThese;
  return options > 1 ? fi.player.whichOne : fi.player.didYouMean;
}

/** The answer field. Question, clock and send button must fit above the phone keyboard. */
export function Answer({ view, socket, remainingMs }: { view: PlayerView; socket: Socket; remainingMs: number | null }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const question = view.question!;
  const answer = view.answer!;
  const raise = view.raise;

  useEffect(() => {
    input.current?.focus();
  }, [question.id]);

  function handle(ack: Awaited<ReturnType<typeof request<{ reply: SubmitReply }>>>) {
    setBusy(false);
    if (!ack.ok) return setMessage({ tone: "warn", text: fi.player.tooFast });
    const { reply } = ack;
    setMessage(messageFor(reply, raise !== null));
    if (reply.kind === "rejected" || reply.kind === "accepted") {
      setText("");
      navigator.vibrate?.(reply.kind === "rejected" ? [80, 60, 80] : 40);
    } else if (reply.kind === "notFound") {
      input.current?.select();
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    handle(await request(socket, "player:submit", { round: question.id, text: text.trim() }));
  }

  async function choose(entityId: string | null) {
    setBusy(true);
    handle(await request(socket, "player:confirm", { round: question.id, entityId }));
    if (entityId === null) window.setTimeout(() => input.current?.focus(), 0);
  }

  return (
    <div className="screen answer">
      {remainingMs !== null && <Countdown remainingMs={remainingMs} />}
      {raise && (
        <p className="raise-level">
          {fi.raise.level(raise.level + 1, raise.levels)} · {fi.raise.worth(raise.worth)}
          {raise.misses > 0 && <span className="raise-misses"> · {fi.raise.misses(raise.misses)}</span>}
        </p>
      )}
      <p className="question-text">{question.text}</p>
      {question.definition && <p className="definition">{question.definition}</p>}
      {question.double && <p className="badge">{fi.common.double}</p>}
      {question.practice && <p className="badge">{fi.common.practice}</p>}
      {view.golden && <p className="golden-badge">★ {fi.topic.badge}</p>}

      {answer.lastCall && answer.state === "confirm" && <p className="notice warn" role="alert">{fi.player.lastCall}</p>}
      {answer.lastCall && answer.state === "open" && <p className="notice warn" role="status">{fi.player.timeUp}</p>}

      {answer.state === "open" && !answer.lastCall && (
        <form className="answer-form" onSubmit={send}>
          <label className="visually-hidden" htmlFor="answer">{fi.player.inputLabel}</label>
          <input
            id="answer" ref={input} value={text} maxLength={ANSWER_MAX}
            onChange={(e) => setText(e.target.value)}
            placeholder={fi.player.inputPlaceholder}
            autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="send"
          />
          {/* Keeping focus on the field keeps the keyboard up. */}
          <Button type="submit" className="primary" disabled={busy || !text.trim()} onPointerDown={(e) => e.preventDefault()}>
            {fi.player.send}
          </Button>
        </form>
      )}

      {answer.state === "confirm" && (
        <div className={answer.options.length > 3 ? "confirm many" : "confirm"}>
          <p className="confirm-title">{confirmTitle(answer.series, answer.options.length)}</p>
          {answer.options.map((o) => (
            <Button key={o.id} className="primary big" disabled={busy} onClick={() => choose(o.id)}>
              {o.name}
            </Button>
          ))}
          <Button className="quiet" disabled={busy} onClick={() => choose(null)}>{fi.player.no}</Button>
        </div>
      )}

      {answer.state === "accepted" && (
        <div className="outcome good" role="status">
          <span className="outcome-mark" aria-hidden="true">✓</span>
          <p>{fi.player.accepted(answer.accepted!)}</p>
          <p className="small">{fi.player.acceptedSub}</p>
        </div>
      )}

      {answer.state === "out" && (
        <div className="outcome bad" role="status">
          <span className="outcome-mark" aria-hidden="true">✕</span>
          <p>{fi.player.outOfTries}</p>
        </div>
      )}

      {message && answer.state !== "accepted" && (
        <div className={`notice ${message.tone}`} role="alert">
          <p>{message.tone === "bad" && <span aria-hidden="true">✕ </span>}{message.text}</p>
          {message.sub && <p className="small">{message.sub}</p>}
        </div>
      )}

      {!raise && answer.rejected.length > 0 && answer.state !== "accepted" && (
        <p className="tried">{fi.player.tried} {answer.rejected.join(", ")}</p>
      )}
      {raise && raise.used.length > 0 && answer.state !== "accepted" && (
        <p className="tried">{fi.raise.used} {raise.used.join(", ")}</p>
      )}

      {(answer.state === "accepted" || answer.state === "out") && (
        <div className={answer.state === "accepted" ? "runway ready" : "runway"}>
          <Avatar avatar={view.me.avatar} pose={answer.state === "accepted" ? "wait" : "rub"} />
        </div>
      )}
    </div>
  );
}

/** The full bar is what was left when the field first appeared, so +15 s simply refills it. */
function Countdown({ remainingMs }: { remainingMs: number }) {
  const [max, setMax] = useState(remainingMs);
  if (remainingMs > max) setMax(remainingMs);
  return <TimeBar remainingMs={remainingMs} totalMs={Math.max(max, 1)} />;
}
