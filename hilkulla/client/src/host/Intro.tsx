/** Twenty seconds on how the game works, before the practice round. */
import { useMemo } from "react";
import { randomAvatar } from "../../../shared/avatar.ts";
import { fi } from "../../../shared/i18n/fi.ts";
import type { HostView } from "../../../shared/protocol.ts";
import { REJECT_MS } from "../../../shared/reveal.ts";
import { sounds } from "../audio/sound.ts";
import { useCue, useShowClock } from "./clock.ts";
import { Jumper } from "./Jumper.tsx";
import "../styles/reveal.css";

const JUMP_MS = 1300;
/** When the far, the near and the failed jump start. */
const FAR_AT = 5000;
const NEAR_AT = 9600;
const FAIL_AT = 14_200;
/** When each rule appears beside the arena. */
const RULES = [
  { at: 400, text: fi.intro.ask },
  { at: FAR_AT, text: fi.intro.far },
  { at: NEAR_AT, text: fi.intro.near },
  { at: FAIL_AT, text: fi.intro.knock },
  { at: 17_000, text: fi.intro.next },
];

export function Intro({ view }: { view: HostView }) {
  const intro = view.intro!;
  const t = useShowClock(intro.elapsedMs, !view.paused, intro);
  // The players' own characters do the showing; strangers fill in for a small group.
  const cast = useMemo(() => {
    let seed = 7;
    const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return [...view.players.slice(0, 3).map((p) => p.avatar), ...Array.from({ length: 3 }, () => randomAvatar(rng))];
  }, [view.players.length]);

  useCue(t >= FAR_AT ? "far" : null, sounds.jump, 250);
  useCue(t >= FAR_AT ? "far-land" : null, sounds.land, JUMP_MS);
  useCue(t >= NEAR_AT ? "near" : null, sounds.jump, 250);
  useCue(t >= NEAR_AT ? "near-land" : null, sounds.best, JUMP_MS);
  useCue(t >= FAIL_AT ? "fail" : null, sounds.knock, 500);

  const falling = t >= FAIL_AT + 380;
  const current = RULES.filter((r) => r.at <= t).length - 1;

  return (
    <div className="screen-host reveal intro">
      <header className="reveal-head">
        <h1 className="reveal-bar">{fi.intro.title}</h1>
      </header>
      <div className="arena high">
        <div className="upright left" />
        <div className="upright right" />
        <div className="mat" />
        <div key={String(falling)} className={`crossbar ${falling ? "falling" : ""}`} />
        <div className="ground" />
        {t >= FAR_AT && <Jumper avatar={cast[0]!} kind="clear" local={t - FAR_AT} duration={JUMP_MS} clearance={1} lag={2} />}
        {t >= NEAR_AT && <Jumper avatar={cast[1]!} kind="clear" local={t - NEAR_AT} duration={JUMP_MS} clearance={0} />}
        {t >= FAIL_AT && <Jumper avatar={cast[2]!} kind="fail" local={t - FAIL_AT} duration={REJECT_MS * 1.3} />}
      </div>
      <ol className="intro-rules">
        {RULES.map((r, i) => (
          <li key={r.at} className={i > current ? "ahead" : i === current ? "now" : ""}>{r.text}</li>
        ))}
      </ol>
      <p className="intro-skip">{fi.intro.skip}</p>
    </div>
  );
}
