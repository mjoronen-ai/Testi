/** The stand behind the bar: the players' own characters, watching each other jump. */
import { memo, type CSSProperties, type Ref } from "react";
import type { Avatar as AvatarData } from "../../../shared/avatar.ts";
import { Avatar } from "../avatar/Avatar.tsx";

const MIN_SEATS = 18;

export type Mood = "cheer" | "wince" | "";

export interface Seated {
  id: string;
  avatar: AvatarData;
}

const Seat = memo(function Seat({ avatar }: { avatar: AvatarData | null }) {
  return avatar ? <Avatar avatar={avatar} /> : (
    <svg className="seat-empty" viewBox="0 0 100 130">
      <path d="M50 22c20 0 30 18 32 46l3 44c0 6-5 8-10 8H25c-5 0-10-2-10-8l3-44c2-28 12-46 32-46z" />
    </svg>
  );
});

/** `away` holds the ids (space separated) of those who are down on the field. */
export const Stand = memo(function Stand({ players, away, mood, ref }: {
  players: Seated[];
  away: string;
  mood: Mood;
  ref?: Ref<HTMLDivElement>;
}) {
  const gone = new Set(away.split(" "));
  const seats = Math.max(MIN_SEATS, players.length);
  return (
    <div ref={ref} className={`stand ${seats > 24 ? "full" : ""} ${mood}`} aria-hidden="true">
      {Array.from({ length: seats }, (_, i) => {
        const player = players[i];
        return (
          <span key={player?.id ?? i} className="seat" style={{ "--i": i % 7 } as CSSProperties}>
            <Seat avatar={player && !gone.has(player.id) ? player.avatar : null} />
          </span>
        );
      })}
    </div>
  );
});
