/** Before a question: the one in turn picks the topic, and everyone may call their golden jump. */
import { useState } from "react";
import type { Socket } from "socket.io-client";
import { fi } from "../../../shared/i18n/fi.ts";
import type { PlayerView } from "../../../shared/protocol.ts";
import { Avatar } from "../avatar/Avatar.tsx";
import { request } from "../net.ts";
import { Button, TimeBar } from "../ui/common.tsx";

const CHOOSE_MS = 8000;
const SHOW_MS = 4000;

const nameOf = (category: string) => fi.categories[category] ?? category;

export function Topic({ view, socket, remainingMs }: { view: PlayerView; socket: Socket; remainingMs: number | null }) {
  const topic = view.topic!;
  const { category, golden } = topic;
  const [sent, setSent] = useState(false);

  async function choose(option: string) {
    setSent(true);
    const ack = await request(socket, "player:topic", { category: option });
    if (!ack.ok) setSent(false);
  }

  const call = (on: boolean) => {
    navigator.vibrate?.(on ? [40, 40, 90] : 20);
    void request(socket, "player:golden", { on });
  };

  return (
    <div className="screen topic">
      {remainingMs !== null && <TimeBar remainingMs={remainingMs} totalMs={category === null ? CHOOSE_MS : SHOW_MS} />}
      {category === null ? (
        topic.options ? (
          <>
            <h2>{fi.topic.pick}</h2>
            {topic.options.map((option) => (
              <Button key={option} className="primary big" disabled={sent} onClick={() => choose(option)}>{nameOf(option)}</Button>
            ))}
          </>
        ) : (
          <>
            <div className="hero"><Avatar avatar={view.me.avatar} /></div>
            <h2>{fi.topic.waiting(topic.chooser!)}</h2>
          </>
        )
      ) : (
        <>
          <p className="topic-label">{fi.topic.title}</p>
          <h2 className="topic-name">{nameOf(category)}</h2>
          <div className="hero">
            <Avatar avatar={view.me.avatar} golden={golden === "armed"} pose={golden === "armed" ? "celebrate" : "wait"} />
          </div>
          {golden === "open" && (
            <>
              {topic.lastChance && <p className="notice warn">{fi.topic.lastChance}</p>}
              <button type="button" className="golden-button" onClick={() => call(true)}>★ {fi.topic.use}</button>
              <p className="hint">{fi.topic.useHint}</p>
            </>
          )}
          {golden === "armed" && (
            <>
              <p className="golden-badge" role="status">★ {fi.topic.armed}</p>
              <Button className="quiet" onClick={() => call(false)}>{fi.topic.undo}</Button>
            </>
          )}
          {golden === "used" && <p className="hint">{fi.topic.used}</p>}
          {topic.double && <p className="badge">{fi.common.double}</p>}
        </>
      )}
    </div>
  );
}
