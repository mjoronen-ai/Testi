import type { Avatar as AvatarData } from "../../../shared/avatar.ts";
import { ACCESSORIES, BODIES, COLORS, EYES, HATS, INK, MOUTHS } from "./parts.tsx";
import "./avatar.css";

export type Pose = "wait" | "think" | "nervous" | "done" | "jump" | "limbo" | "knock" | "celebrate";

/** Arms as [left, right] paths, relative to the body's edges at shoulder height. */
function arms(pose: Pose, l: number, r: number): [string, string] {
  const y = 72;
  switch (pose) {
    case "celebrate":
      return [`M${l + 4} ${y - 4}q-16 -8 -12 -32`, `M${r - 4} ${y - 4}q16 -8 12 -32`];
    case "jump":
      return [`M${l + 4} ${y - 8}q-10 -16 -4 -34`, `M${r - 4} ${y - 8}q10 -16 4 -34`];
    case "limbo":
      return [`M${l + 4} ${y}q-14 -2 -20 6`, `M${r - 4} ${y}q14 -2 20 6`];
    case "knock":
      return [`M${l + 4} ${y}q-18 -18 -6 -30`, `M${r - 4} ${y}q20 2 12 22`];
    case "nervous":
      // Hands together, biting nails.
      return [`M${l + 4} ${y + 4}q6 6 ${44 - l} -8`, `M${r - 4} ${y + 4}q-6 6 ${56 - r} -8`];
    case "think":
      return [`M${l + 3} ${y}q-10 8 -6 22`, `M${r - 4} ${y + 6}q14 14 -16 6`];
    case "done":
      return [`M${l + 3} ${y}q-10 8 -6 22`, `M${r - 4} ${y}q18 2 13 -22`];
    case "wait":
      return [`M${l + 3} ${y}q-10 8 -6 22`, `M${r - 3} ${y}q10 8 6 22`];
  }
}

/** Leg strokes and where each foot ends up. */
const LEGS: Record<Pose, { d: string; feet: [number, number][] }> = {
  wait: { d: "M40 101v19M60 101v19", feet: [[40, 120], [60, 120]] },
  think: { d: "M40 101v19M60 101v19", feet: [[40, 120], [60, 120]] },
  nervous: { d: "M40 101q6 10 0 19M60 101q-6 10 0 19", feet: [[40, 120], [60, 120]] },
  done: { d: "M40 101v19M60 101v19", feet: [[40, 120], [60, 120]] },
  celebrate: { d: "M40 101l-7 19M60 101l7 19", feet: [[33, 120], [67, 120]] },
  jump: { d: "M40 100q-4 14 -18 12M60 100q14 6 8 20", feet: [[22, 112], [68, 120]] },
  limbo: { d: "M38 100l-10 20M58 100q12 4 10 20", feet: [[28, 120], [68, 120]] },
  knock: { d: "M40 101l-12 16M60 101l14 10", feet: [[28, 117], [74, 111]] },
};

export function Avatar({ avatar, pose = "wait", title }: { avatar: AvatarData; pose?: Pose; title?: string }) {
  const body = BODIES[avatar.body]!;
  const color = COLORS[avatar.color]!;
  const [left, right] = arms(pose, body.left, body.right);
  const look: [number, number] = pose === "think" ? [2.5, -3] : pose === "nervous" ? [-3, 0] : [0, 0];
  const mouthY = body.eyes + 15;
  const limb = { fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const legs = LEGS[pose];

  return (
    <svg className={`avatar pose-${pose}`} viewBox="0 0 100 130" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <g className="figure">
        <path d={legs.d} {...limb} stroke={INK} strokeWidth={9} />
        <path d={legs.d} {...limb} stroke={color} strokeWidth={4} />
        {legs.feet.map(([x, y], i) => (
          <ellipse key={i} cx={x + (i === 0 ? -3 : 3)} cy={y + 1.5} rx={9} ry={5} fill="#fff" stroke={INK} strokeWidth={3} />
        ))}
        {[left, right].map((d, i) => (
          <g key={i} className={`arm arm-${i}`}>
            <path d={d} {...limb} stroke={INK} strokeWidth={10} />
            <path d={d} {...limb} stroke={color} strokeWidth={4.5} />
          </g>
        ))}
        <path d={body.path} fill={color} stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
        {/* Race bib: every athlete wears one. */}
        <g>
          <rect x={37} y={body.eyes + 30} width={26} height={16} rx={2} fill="#fff" stroke={INK} strokeWidth={2} />
          <path d={`M41 ${body.eyes + 38}h18`} stroke={INK} strokeWidth={5} strokeDasharray="4 3" />
        </g>
        {pose === "knock" ? (
          <path
            d={`M36 ${body.eyes - 4}l8 8m0 -8l-8 8M56 ${body.eyes - 4}l8 8m0 -8l-8 8`}
            stroke={INK} strokeWidth={3.5} strokeLinecap="round"
          />
        ) : (
          EYES[avatar.eyes]!(body.eyes, look)
        )}
        {pose === "knock" ? MOUTHS[4]!(mouthY) : pose === "celebrate" ? MOUTHS[1]!(mouthY) : MOUTHS[avatar.mouth]!(mouthY)}
        {ACCESSORIES[avatar.accessory]!(body)}
        {HATS[avatar.hat]!(body)}
      </g>
      {pose === "think" && (
        <g className="thought" fill="#fff" stroke={INK} strokeWidth={2}>
          <circle cx={84} cy={38} r={3} /><circle cx={91} cy={28} r={4.5} /><circle cx={94} cy={12} r={7} />
        </g>
      )}
    </svg>
  );
}
