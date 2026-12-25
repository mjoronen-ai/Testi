import type { Avatar as AvatarData } from "../../../shared/avatar.ts";
import { ACCESSORIES, BODIES, COLORS, EYES, HATS, INK, MOUTHS } from "./parts.tsx";
import "./avatar.css";

export type Pose = "wait" | "think" | "nervous" | "done" | "jump" | "limbo" | "knock" | "rub" | "celebrate";

const SHOULDER = 72;

/** The six celebrations: hop, spin, dab, wave, flex and dance. */
function cheerArms(cheer: number, l: number, r: number): [string, string] {
  const y = SHOULDER;
  const left = l + 4;
  const right = r - 4;
  switch (cheer) {
    case 1: return [`M${left} ${y - 2}q-12 2 -24 -4`, `M${right} ${y - 2}q12 2 24 -4`];
    case 2: return [`M${left} ${y - 4}q-14 -10 -22 -30`, `M${right} ${y - 2}q-6 -16 -34 -14`];
    case 3: return [`M${left - 1} ${y}q-10 8 -6 22`, `M${right} ${y - 4}q18 -6 14 -34`];
    case 4: return [`M${left} ${y}q-20 6 -16 -20`, `M${right} ${y}q20 6 16 -20`];
    case 5: return [`M${left} ${y - 4}q-14 -10 -8 -32`, `M${right} ${y}q18 6 14 20`];
    default: return [`M${left} ${y - 4}q-16 -8 -12 -32`, `M${right} ${y - 4}q16 -8 12 -32`];
  }
}

/** Arms as [left, right] paths, relative to the body's edges at shoulder height. */
function arms(pose: Pose, l: number, r: number, cheer: number, head: number): [string, string] {
  const y = SHOULDER;
  switch (pose) {
    case "celebrate":
      return cheerArms(cheer, l, r);
    case "rub":
      // One hand up on the sore spot.
      return [`M${l + 3} ${y}q-10 8 -6 22`, `M${r - 4} ${y - 6}Q${r + 20} ${head - 4} 58 ${head}`];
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
  rub: { d: "M40 101v19M60 101v19", feet: [[40, 120], [60, 120]] },
  done: { d: "M40 101v19M60 101v19", feet: [[40, 120], [60, 120]] },
  celebrate: { d: "M40 101l-7 19M60 101l7 19", feet: [[33, 120], [67, 120]] },
  jump: { d: "M40 100q-4 14 -18 12M60 100q14 6 8 20", feet: [[22, 112], [68, 120]] },
  limbo: { d: "M38 100l-10 20M58 100q12 4 10 20", feet: [[28, 120], [68, 120]] },
  knock: { d: "M40 101l-12 16M60 101l14 10", feet: [[28, 117], [74, 111]] },
};

/** A four-pointed sparkle centred on x,y. */
const sparkle = (x: number, y: number, r: number) =>
  `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z`;

export function Avatar({ avatar, pose = "wait", title, golden = false }: {
  avatar: AvatarData;
  pose?: Pose;
  title?: string;
  /** Painted gold: a golden jump. */
  golden?: boolean;
}) {
  const body = BODIES[avatar.body]!;
  const color = golden ? "#ffc61a" : COLORS[avatar.color]!;
  const cheer = avatar.cheer ?? 0;
  const [left, right] = arms(pose, body.left, body.right, cheer, body.eyes - 18);
  const look: [number, number] = pose === "think" ? [2.5, -3] : pose === "nervous" ? [-3, 0] : [0, 0];
  const mouthY = body.eyes + 15;
  const limb = { fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const legs = LEGS[pose];

  return (
    <svg className={`avatar pose-${pose}${pose === "celebrate" ? ` cheer-${cheer}` : ""}${golden ? " golden" : ""}`} viewBox="0 0 100 130" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <g className="figure">
        <path d={legs.d} {...limb} stroke={INK} strokeWidth={9} />
        <path d={legs.d} {...limb} stroke={color} strokeWidth={4} />
        {legs.feet.map(([x, y], i) => (
          <ellipse key={i} cx={x + (i === 0 ? -3 : 3)} cy={y + 1.5} rx={9} ry={5} fill="#fff" stroke={INK} strokeWidth={3} />
        ))}
        {[left, right].map((d, i) => (
          <g key={i} className={`arm arm-${i}`} style={{ transformOrigin: `${i === 0 ? body.left + 4 : body.right - 4}px ${SHOULDER}px` }}>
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
        {pose === "knock" || pose === "rub" ? MOUTHS[4]!(mouthY) : pose === "celebrate" ? MOUTHS[1]!(mouthY) : MOUTHS[avatar.mouth]!(mouthY)}
        {ACCESSORIES[avatar.accessory]!(body)}
        {HATS[avatar.hat]!(body)}
      </g>
      {golden && (
        <path
          className="sparkles" d={sparkle(10, 30, 9) + sparkle(90, 58, 7) + sparkle(14, 92, 6) + sparkle(84, 14, 6)}
          fill="#fff6c2" stroke={INK} strokeWidth={1.5}
        />
      )}
      {pose === "think" && (
        <g className="thought" fill="#fff" stroke={INK} strokeWidth={2}>
          <circle cx={84} cy={38} r={3} /><circle cx={91} cy={28} r={4.5} /><circle cx={94} cy={12} r={7} />
        </g>
      )}
    </svg>
  );
}
