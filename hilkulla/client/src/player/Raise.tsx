/** The raise contest on a phone, outside the moments of writing an answer. */
import type { Socket } from "socket.io-client";
import type { ReactNode } from "react";
import { formatNumber } from "../../../shared/format.ts";
import { fi } from "../../../shared/i18n/fi.ts";
import type { PlayerView } from "../../../shared/protocol.ts";
import { Avatar, type Pose } from "../avatar/Avatar.tsx";
import { ClapButton } from "./Audience.tsx";

export function Raise({ view, socket, header }: { view: PlayerView; socket: Socket; header: ReactNode }) {
  const raise = view.raise!;
  const { phase, me, question } = view;

  if (phase === "question") {
    return (
      <div className="screen">
        {header}
        <h2 className="raise-title">{fi.raise.title}!</h2>
        <p className="question-text large">{question!.text}</p>
        {question!.definition && <p className="definition">{question!.definition}</p>}
        <ul className="raise-rules">
          <li>{fi.raise.intro}</li>
          {fi.raise.rules.map((rule) => <li key={rule}>{rule}</li>)}
        </ul>
        <p className="hint">{fi.player.readFirst}</p>
      </div>
    );
  }

  const hero = (pose: Pose) => <div className="hero"><Avatar avatar={me.avatar} pose={pose} /></div>;
  const clap = <ClapButton socket={socket} buildInMs={null} small={false} />;

  // Out of the contest, or too late for it, while the others answer.
  if (phase === "answering") {
    const out = raise.state === "out";
    return (
      <div className="screen raise-watch">
        {header}
        {hero(out ? "rub" : "wait")}
        <p className={`outcome-line ${out ? "bad" : ""}`} role="status">{out ? fi.raise.out : fi.raise.watching}</p>
        {clap}
      </div>
    );
  }

  if (phase === "reveal") {
    const cleared = raise.cleared > raise.level;
    const fell = !cleared && raise.cleared === raise.level && raise.state === "out";
    const [pose, text, tone]: [Pose, string, string] = !raise.seen ? ["wait", fi.player.watchScreen, ""]
      : raise.state === "watching" ? ["wait", fi.raise.watching, ""]
      : cleared ? ["celebrate", `✓ ${fi.raise.cleared} ${fi.player.gained(formatNumber(raise.worth))}`, "good"]
      : fell ? ["rub", `✕ ${fi.raise.youFell}`, "bad"]
      : ["wait", fi.raise.out, ""];
    return (
      <div className="screen raise-watch">
        {header}
        {hero(pose)}
        <p className={`outcome-line ${tone}`} role="status">{text}</p>
        {clap}
      </div>
    );
  }

  return (
    <div className="screen center">
      {hero(raise.cleared > 0 ? "celebrate" : "wait")}
      {raise.state === "watching" ? <p>{fi.raise.watching}</p> : (
        <>
          <h2>{fi.raise.summary(raise.cleared, raise.levels)}</h2>
          <p className="gained">{fi.player.gained(formatNumber(raise.points))}</p>
        </>
      )}
      <p className="standing">{fi.player.rank(me.rank, me.players)}</p>
      <p className="standing-gap">
        {me.ahead ? fi.player.ahead(formatNumber(me.ahead.points), me.ahead.name) : me.rank === 1 && me.score > 0 ? fi.player.leading : ""}
      </p>
    </div>
  );
}
