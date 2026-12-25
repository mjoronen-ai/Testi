import type { Avatar as AvatarData } from "../../../shared/avatar.ts";

export type Pose = "wait" | "think" | "done" | "jump" | "limbo" | "knock" | "celebrate";

/** Placeholder; the drawn character replaces this. */
export function Avatar({ avatar }: { avatar: AvatarData; pose?: Pose; title?: string }) {
  return (
    <svg className="avatar" viewBox="0 0 100 130" aria-hidden="true">
      <circle cx="50" cy="65" r="40" fill={`hsl(${avatar.color * 45} 65% 50%)`} />
    </svg>
  );
}
