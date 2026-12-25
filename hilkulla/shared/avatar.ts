/** A character is six small numbers; the SVG parts are drawn by the client. */
import { z } from "./zod.ts";

export const AVATAR_PARTS = ["body", "color", "eyes", "mouth", "hat", "accessory"] as const;
export type AvatarPart = (typeof AVATAR_PARTS)[number];
export const OPTIONS_PER_PART = 8;

const option = z.number().int().min(0).max(OPTIONS_PER_PART - 1);

export const AvatarSchema = z.strictObject({
  body: option,
  color: option,
  eyes: option,
  mouth: option,
  hat: option,
  accessory: option,
});
export type Avatar = z.infer<typeof AvatarSchema>;

export function randomAvatar(random: () => number): Avatar {
  const roll = () => Math.floor(random() * OPTIONS_PER_PART);
  return { body: roll(), color: roll(), eyes: roll(), mouth: roll(), hat: roll(), accessory: roll() };
}
