import type { Socket } from "socket.io-client";
import { fi } from "../../../shared/i18n/fi.ts";
import type { HostCommand, HostView } from "../../../shared/protocol.ts";

/** Plain list for now; the high jump replaces this. */
export function Reveal({ view }: { view: HostView; send: (c: HostCommand) => void; socket: Socket }) {
  const reveal = view.reveal!;
  const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? "";
  return (
    <div className="screen-host reveal">
      <h1 className="question">{view.question!.text}</h1>
      <ul>
        {reveal.rejected.map((r) => <li key={r.key}>✕ {r.name} {r.value} – {r.playerIds.map(name).join(", ")}</li>)}
        {reveal.jumps.map((j) => <li key={j.key}>✓ {j.name} {j.value} – {j.players.map((p) => `${name(p.id)} ${p.points}`).join(", ")}</li>)}
      </ul>
      <p>{fi.reveal.best}: {reveal.best.names.join(", ")} ({reveal.best.value})</p>
    </div>
  );
}
