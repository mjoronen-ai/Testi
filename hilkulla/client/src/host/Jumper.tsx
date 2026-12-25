import type { CSSProperties } from "react";
import type { Avatar as AvatarData } from "../../../shared/avatar.ts";
import { Avatar, type Pose } from "../avatar/Avatar.tsx";

interface Props {
  avatar: AvatarData;
  /** Whether the bar stays up. */
  kind: "clear" | "fail";
  limbo?: boolean;
  /** Milliseconds since the run started, and how long the run takes. */
  local: number;
  duration: number;
  /** 0 = skims the bar, 1 = clears it by the most. */
  clearance?: number;
  /** Athletes with the same answer start a step behind one another. */
  lag?: number;
  golden?: boolean;
}

/** One athlete on the way at the bar. The movement is CSS; the pose follows the clock. */
export function Jumper({ avatar, kind, limbo = false, local, duration, clearance = 0, lag = 0, golden = false }: Props) {
  const p = local / duration;
  const pose: Pose =
    kind === "fail" ? (p < 0.45 ? (limbo ? "limbo" : "jump") : "knock")
    : limbo ? (p < 0.85 ? "limbo" : "celebrate")
    : p < 0.3 ? "wait" : p < 0.9 ? "jump" : "celebrate";
  const style = { "--lag": lag, "--clearance": clearance, animationDuration: `${duration}ms` } as CSSProperties;
  return (
    <div className={`jumper ${limbo ? "limbo" : "high"} ${kind}`} style={style}>
      <div className="jumper-body" style={{ animationDuration: `${duration}ms` }}>
        <Avatar avatar={avatar} pose={pose} golden={golden} />
      </div>
    </div>
  );
}
