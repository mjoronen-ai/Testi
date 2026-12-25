/** "Riman tuntumassa": what stands just above and just below the bar, with the players' answers. */
import { fi } from "../../../shared/i18n/fi.ts";
import type { BarLine, HostView, LineItem } from "../../../shared/protocol.ts";
import { Avatar } from "../avatar/Avatar.tsx";

export function BarLinePanel({ line, bar, limbo, players }: {
  line: BarLine;
  bar: string;
  limbo: boolean;
  players: HostView["players"];
}) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const side = (items: LineItem[], label: string, passes: boolean) => (
    <div className={`line-side ${passes ? "passes" : "fails"}`}>
      <p className="line-label"><span aria-hidden="true">{passes ? "✓ " : "✕ "}</span>{label}</p>
      <ol>
        {items.map((item) => (
          <li key={item.key} className={item.playerIds.length > 0 ? "line-item chosen" : "line-item"}>
            <span className="line-name">{item.name}</span>
            <span className="line-who">
              {item.playerIds.slice(0, 3).map((id) => {
                const player = byId.get(id);
                return player && <span key={id} className="line-player"><Avatar avatar={player.avatar} />{player.name}</span>;
              })}
              {item.playerIds.length > 3 && ` +${item.playerIds.length - 3}`}
            </span>
            <span className="line-value">{item.value}</span>
          </li>
        ))}
      </ol>
    </div>
  );
  return (
    <section className={line.over.length + line.under.length <= 7 ? "line-panel roomy" : "line-panel"}>
      <h2>{fi.reveal.lineTitle}</h2>
      {side(line.over, fi.reveal.lineOver, !limbo)}
      <p className="line-bar"><strong>{bar}</strong></p>
      {side(line.under, fi.reveal.lineUnder, limbo)}
    </section>
  );
}
