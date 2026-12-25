/** Hand-drawn SVG parts, eight of each. Everything sits in a 100 × 130 box, feet at y = 124. */
import type { ReactNode } from "react";

export const INK = "#17212b";

export const COLORS = [
  "#e4572e", "#f3a712", "#f6d743", "#7cb518", "#1fa99c", "#4a90ff", "#a77be0", "#f07ba5",
];

export interface Body {
  path: string;
  /** Top of the head, where hats sit. */
  top: number;
  eyes: number;
  /** Outer edges at arm height. */
  left: number;
  right: number;
}

export const BODIES: Body[] = [
  { path: "M50 30a37 37 0 1 1 -0.1 0Z", top: 30, eyes: 56, left: 14, right: 86 },
  { path: "M24 48a26 26 0 0 1 52 0v34a26 26 0 0 1 -52 0Z", top: 22, eyes: 49, left: 24, right: 76 },
  { path: "M34 32h32a15 15 0 0 1 15 15v43a15 15 0 0 1 -15 15H34a15 15 0 0 1 -15 -15V47a15 15 0 0 1 15 -15Z", top: 32, eyes: 56, left: 19, right: 81 },
  { path: "M50 24C67 24 70 42 71 52C82 62 86 76 84 88C82 103 68 107 50 107C32 107 18 103 16 88C14 76 18 62 29 52C30 42 33 24 50 24Z", top: 24, eyes: 48, left: 18, right: 82 },
  { path: "M50 20C71 20 81 54 81 72C81 96 67 108 50 108C33 108 19 96 19 72C19 54 29 20 50 20Z", top: 20, eyes: 52, left: 19, right: 81 },
  { path: "M50 39C76 39 91 54 91 72C91 92 74 106 50 106C26 106 9 92 9 72C9 54 24 39 50 39Z", top: 39, eyes: 62, left: 10, right: 90 },
  { path: "M34 24C58 17 78 33 75 53C73 66 83 74 81 89C78 106 57 110 40 106C22 102 15 89 21 73C25 62 18 52 20 42C22 31 26 26 34 24Z", top: 22, eyes: 49, left: 20, right: 80 },
  { path: "M50 26C61 26 67 35 72 49L83 85C87 98 77 106 67 106H33C23 106 13 98 17 85L28 49C33 35 39 26 50 26Z", top: 26, eyes: 54, left: 21, right: 79 },
];

const stroke = { stroke: INK, strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const line = { ...stroke, fill: "none" } as const;

const dot = (x: number, y: number, r = 3.6) => <circle cx={x} cy={y} r={r} fill={INK} />;
const eyeball = (x: number, y: number, dx: number, dy: number) => (
  <>
    <circle cx={x} cy={y} r={7.5} fill="#fff" {...stroke} strokeWidth={2.5} />
    {dot(x + dx, y + dy, 3.4)}
  </>
);

/** `look` nudges the pupils, e.g. upwards while thinking. */
export const EYES: ((y: number, look: [number, number]) => ReactNode)[] = [
  (y, [dx, dy]) => <>{dot(40 + dx, y + dy, 4.2)}{dot(60 + dx, y + dy, 4.2)}</>,
  (y, [dx, dy]) => <>{eyeball(40, y, dx, dy)}{eyeball(60, y, dx, dy)}</>,
  (y) => <path d={`M34 ${y + 2}q6 -8 12 0M54 ${y + 2}q6 -8 12 0`} {...line} />,
  (y) => <path d={`M33 ${y}h13M54 ${y}h13M35 ${y + 4}q4.5 3 9 0M56 ${y + 4}q4.5 3 9 0`} {...line} />,
  (y, [dx, dy]) => (
    <>
      <g fill="rgb(255 255 255 / 0.75)" {...stroke} strokeWidth={2.5}>
        <circle cx={39} cy={y} r={9.5} /><circle cx={61} cy={y} r={9.5} />
      </g>
      <path d={`M48.5 ${y - 1}q1.5 -2 3 0M29.5 ${y - 2}l-6 -3M70.5 ${y - 2}l6 -3`} {...line} strokeWidth={2.5} />
      {dot(39 + dx, y + dy)}{dot(61 + dx, y + dy)}
    </>
  ),
  (y, [dx, dy]) => <><path d={`M32 ${y - 10}l13 5M68 ${y - 10}l-13 5`} {...line} strokeWidth={3.5} />{dot(40 + dx, y + 1 + dy, 4)}{dot(60 + dx, y + 1 + dy, 4)}</>,
  (y, [dx, dy]) => (
    <>
      {dot(40 + dx, y + dy, 6.5)}{dot(60 + dx, y + dy, 6.5)}
      <circle cx={42.5 + dx} cy={y - 2.5 + dy} r={2.2} fill="#fff" /><circle cx={62.5 + dx} cy={y - 2.5 + dy} r={2.2} fill="#fff" />
    </>
  ),
  (y, [dx, dy]) => <>{dot(40 + dx, y + dy, 4.4)}<path d={`M54 ${y}q6 5 12 0`} {...line} /></>,
];

export const MOUTHS: ((y: number) => ReactNode)[] = [
  (y) => <path d={`M40 ${y}q10 9 20 0`} {...line} />,
  (y) => <><path d={`M37 ${y - 1}h26q-2 14 -13 14t-13 -14Z`} fill="#fff" {...stroke} strokeWidth={2.5} /><path d={`M38 ${y + 3}h24`} {...line} strokeWidth={1.5} /></>,
  (y) => <path d={`M42 ${y + 3}h16`} {...line} />,
  (y) => <><path d={`M46 ${y + 4}q0 10 6 10t6 -10`} fill="#ff6b81" {...stroke} strokeWidth={2.5} /><path d={`M39 ${y}q11 9 23 1`} {...line} /></>,
  (y) => <ellipse cx={50} cy={y + 4} rx={5} ry={6.5} fill={INK} />,
  (y) => <path d={`M41 ${y + 5}q12 2 19 -6`} {...line} />,
  (y) => <><path d={`M50 ${y}c-6 -5 -13 -2 -17 4c6 2 12 2 17 -2c5 4 11 4 17 2c-4 -6 -11 -9 -17 -4Z`} fill={INK} /><path d={`M45 ${y + 8}q5 3 10 0`} {...line} strokeWidth={2.5} /></>,
  (y) => <><path d={`M36 ${y}q14 16 28 0q-14 3 -28 0Z`} fill={INK} {...stroke} strokeWidth={2} /><path d={`M43 ${y + 2}v4h6v-3.5M51 ${y + 2.5}v3.5h6v-4`} fill="#fff" /></>,
];

/** `top` is the top of the head; hats are drawn around it. */
export const HATS: ((body: Body) => ReactNode)[] = [
  () => null,
  ({ top }) => <path d={`M28 ${top + 11}q22 -9 44 0l-1 8q-21 -8 -42 0Z`} fill="#fff" {...stroke} />,
  ({ top }) => <g><path d={`M28 ${top + 12}c0 -24 44 -24 44 0Z`} fill="#c8321e" {...stroke} /><path d={`M70 ${top + 12}q18 -2 20 5q-12 3 -24 -1`} fill="#c8321e" {...stroke} /></g>,
  ({ top }) => <g><path d={`M29 ${top + 13}c-1 -28 43 -28 42 0Z`} fill="#3d6fd1" {...stroke} /><path d={`M27 ${top + 9}h46v9h-46Z`} fill="#f4f1e8" {...stroke} /><circle cx={50} cy={top - 9} r={6} fill="#f4f1e8" {...stroke} /></g>,
  ({ top }) => <g><ellipse cx={50} cy={top + 9} rx={38} ry={8} fill="#e8c268" {...stroke} /><path d={`M32 ${top + 8}c0 -20 36 -20 36 0Z`} fill="#f0d084" {...stroke} /><path d={`M33 ${top + 4}h34`} stroke="#a3261b" strokeWidth={5} /></g>,
  ({ top }) => <path d={`M31 ${top + 10}l-3 -22l13 11l9 -16l9 16l13 -11l-3 22Z`} fill="#ffca3a" {...stroke} />,
  ({ top }) => <g><path d={`M50 ${top + 4}c-8 -12 -24 -12 -22 0s14 8 22 0c8 8 20 12 22 0s-14 -12 -22 0Z`} fill="#e8487a" {...stroke} /><circle cx={50} cy={top + 4} r={5} fill="#e8487a" {...stroke} /></g>,
  ({ top }) => <g><path d={`M30 ${top + 12}c0 -22 40 -22 40 0Z`} fill="#2f8f4e" {...stroke} /><path d={`M50 ${top - 5}v-9`} {...line} /><path d={`M50 ${top - 14}c-6 -6 -18 -4 -18 0s12 6 18 0c6 6 18 4 18 0s-12 -6 -18 0Z`} fill="#ffca3a" {...stroke} strokeWidth={2.5} /></g>,
];

/** Drawn over the body; `eyes` lets sunglasses follow the face. */
export const ACCESSORIES: ((body: Body) => ReactNode)[] = [
  () => null,
  ({ eyes }) => <g><path d={`M26 ${eyes + 26}q24 12 48 0l-1 9q-23 12 -46 0Z`} fill="#c8321e" {...stroke} /><path d={`M63 ${eyes + 36}l6 18l-10 1l-4 -16`} fill="#c8321e" {...stroke} /></g>,
  ({ eyes }) => <g><path d={`M38 ${eyes + 24}l12 16l12 -16`} {...line} stroke="#2b59c3" strokeWidth={5} /><circle cx={50} cy={eyes + 43} r={8} fill="#ffca3a" {...stroke} /></g>,
  ({ eyes }) => <path d={`M50 ${eyes + 28}l-14 -8v16ZM50 ${eyes + 28}l14 -8v16Z`} fill="#17212b" {...stroke} />,
  ({ eyes }) => <g><path d={`M29 ${eyes - 6}h19v6q-2 9 -9.5 9t-9.5 -9ZM52 ${eyes - 6}h19v6q-2 9 -9.5 9t-9.5 -9Z`} fill={INK} {...stroke} /><path d={`M48 ${eyes - 3}h4M29 ${eyes - 4}l-7 -3M71 ${eyes - 4}l7 -3`} {...line} /></g>,
  ({ eyes }) => <g fill="#fff" {...stroke}><circle cx={50} cy={eyes + 39} r={9.5} /><path d={`M50 ${eyes + 33}v6l4 3M45 ${eyes + 28}h10`} fill="none" /></g>,
  ({ eyes }) => <g><path d={`M31 ${eyes + 20}l38 34`} {...line} stroke="#c8321e" strokeWidth={8} /><path d={`M31 ${eyes + 20}l38 34`} {...line} stroke="#fff" strokeWidth={2.5} /></g>,
  ({ eyes }) => <g><path d={`M81 ${eyes + 18}q14 -18 7 -32`} {...line} strokeWidth={2} /><path d={`M88 ${eyes - 46}c13 0 13 32 0 32s-13 -32 0 -32Z`} fill="#e4572e" {...stroke} /></g>,
];
