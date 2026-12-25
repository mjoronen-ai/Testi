/** The meet goes on: morning at the start, floodlights by the end, the last round always at night. */
import type { HostView } from "../../../shared/protocol.ts";

export type Light = "morning" | "day" | "evening" | "night";

export function lightFor(view: Pick<HostView, "phase" | "question" | "topic">): Light {
  if (view.phase === "podium") return "night";
  const q = view.topic ? { ...view.topic, practice: false } : view.question;
  // The lobby, the lesson and the practice round happen in the morning.
  if (!q || q.practice) return "morning";
  if (q.number >= q.total) return "night";
  return (["morning", "day", "evening"] as const)[Math.floor(((q.number - 1) / (q.total - 1)) * 3)]!;
}
