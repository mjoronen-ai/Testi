import { useEffect, useState } from "react";
import { fi } from "../../../shared/i18n/fi.ts";
import type { HostCommand, HostView, Settings } from "../../../shared/protocol.ts";
import { Avatar } from "../avatar/Avatar.tsx";
import { Button, QrCode } from "../ui/common.tsx";

/** After a minute without anyone, say what usually goes wrong. */
export const LOBBY_HELP_MS = 60_000;

function Choice<T extends string | number | boolean>({ label, value, options, onPick }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onPick: (value: T) => void;
}) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map((o) => (
          <Button key={String(o.value)} aria-pressed={o.value === value} onClick={() => onPick(o.value)}>
            {o.value === value && <span aria-hidden="true">✓ </span>}
            {o.label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

function Toggle({ on, label, onPick }: { on: boolean; label: string; onPick: (on: boolean) => void }) {
  return (
    <Button aria-pressed={on} onClick={() => onPick(!on)}>
      <span aria-hidden="true">{on ? "✓ " : "○ "}</span>{label}
    </Button>
  );
}

export function Lobby({ view, send }: { view: HostView; send: (c: HostCommand) => void }) {
  const { settings, join, players } = view;
  const [lonely, setLonely] = useState(false);
  const empty = players.length === 0;
  useEffect(() => {
    if (!empty) return setLonely(false);
    const id = window.setTimeout(() => setLonely(true), LOBBY_HELP_MS);
    return () => window.clearTimeout(id);
  }, [empty, view.code]);

  const change = (patch: Partial<Settings>) => send({ type: "settings", settings: { ...settings, ...patch } });
  const allCategories = view.categories.map((c) => c.id);
  const chosen = settings.categories.length ? settings.categories : allCategories;
  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id];
    if (next.length === 0) return;
    change({ categories: next.length === allCategories.length ? [] : next });
  };
  const url = join.url.replace(/^https?:\/\//, "");

  return (
    <div className="lobby">
      <section className="join-panel">
        <h2>{fi.lobby.scan}</h2>
        <QrCode text={join.url} label={join.url} />
        <p className="or">{fi.lobby.orGo}</p>
        <p className="url">{url}</p>
        <p className="code-label">{fi.lobby.code}</p>
        <p className="code" data-testid="room-code">{view.code}</p>
        {join.addresses.length > 1 && (
          <label className="address">
            {fi.lobby.address}
            <select value={join.address ?? ""} onChange={(e) => send({ type: "address", address: e.target.value })}>
              {join.addresses.map((a) => (
                <option key={a.address} value={a.address}>{a.address} ({a.label})</option>
              ))}
            </select>
          </label>
        )}
      </section>

      <section className="field-panel">
        <header>
          <h1 className="logo">{fi.appName}</h1>
          <p className="tagline">{fi.tagline}</p>
          <p className="count">{empty ? fi.lobby.waiting : fi.lobby.players(players.length)}</p>
        </header>
        <ul className={`bibs ${players.length > 24 ? "crowded" : ""}`}>
          {players.map((p, i) => (
            <li key={p.id} className={`bib ${p.connected ? "" : "away"}`}>
              <div className="bib-avatar"><Avatar avatar={p.avatar} /></div>
              <span className="bib-number" aria-hidden="true">{i + 1}</span>
              <span className="bib-name">{p.name}</span>
              <button type="button" className="bib-remove" aria-label={fi.host.kick(p.name)} title={fi.lobby.removeHint}
                onClick={() => send({ type: "kick", playerId: p.id })}>✕</button>
            </li>
          ))}
        </ul>
        {lonely && (
          <aside className="help" role="status">
            <h3>{fi.lobby.helpTitle}</h3>
            <ul>{fi.lobby.help.map((line) => <li key={line}>{line}</li>)}</ul>
          </aside>
        )}
      </section>

      <section className="settings-panel">
        <h2>{fi.lobby.settings}</h2>
        <Choice label={fi.lobby.rounds} value={settings.rounds}
          options={[5, 10, 15].map((v) => ({ value: v as Settings["rounds"], label: String(v) }))}
          onPick={(rounds) => change({ rounds })} />
        <Choice label={fi.lobby.answerTime} value={settings.answerSeconds}
          options={[20, 40, 60].map((v) => ({ value: v as Settings["answerSeconds"], label: `${v} s` }))}
          onPick={(answerSeconds) => change({ answerSeconds })} />
        <Choice label={fi.lobby.difficulty} value={settings.difficulty}
          options={(["easy", "mixed", "hard"] as const).map((v) => ({ value: v, label: fi.lobby.difficulties[v] }))}
          onPick={(difficulty) => change({ difficulty })} />
        <fieldset className="choice categories">
          <legend>{fi.lobby.categories}</legend>
          <div>
            {view.categories.map((c) => (
              <Button key={c.id} aria-pressed={chosen.includes(c.id)} onClick={() => toggle(c.id)}>
                <span aria-hidden="true">{chosen.includes(c.id) ? "✓ " : "○ "}</span>
                {fi.categories[c.id] ?? c.id}
              </Button>
            ))}
          </div>
        </fieldset>
        <fieldset className="choice">
          <legend>{fi.lobby.extras}</legend>
          <div>
            <Toggle on={settings.practice} label={fi.lobby.practice} onPick={(practice) => change({ practice })} />
            <Toggle on={settings.doubleLast} label={fi.lobby.doubleLast} onPick={(doubleLast) => change({ doubleLast })} />
          </div>
        </fieldset>
        <Button className="primary start" disabled={empty} onClick={() => send({ type: "start" })}>
          {fi.lobby.start}
        </Button>
        <p className="settings-hint">{empty ? fi.lobby.needPlayers : fi.lobby.hostPlays}</p>
      </section>
    </div>
  );
}
