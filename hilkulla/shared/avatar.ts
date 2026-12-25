/**
 * A character is six small numbers for the looks and one for the celebration; the SVG parts
 * are drawn by the client.
 */
import { z } from "./zod.ts";

export const AVATAR_PARTS = ["body", "color", "eyes", "mouth", "hat", "accessory", "cheer"] as const;
export type AvatarPart = (typeof AVATAR_PARTS)[number];
export const OPTIONS_PER_PART = 8;
export const CHEERS = 6;
export const optionsOf = (part: AvatarPart) => (part === "cheer" ? CHEERS : OPTIONS_PER_PART);

const option = z.number().int().min(0).max(OPTIONS_PER_PART - 1);

export const AvatarSchema = z.strictObject({
  body: option,
  color: option,
  eyes: option,
  mouth: option,
  hat: option,
  accessory: option,
  /** How they celebrate. Characters saved before this existed jump, like everyone did. */
  cheer: z.number().int().min(0).max(CHEERS - 1).default(0),
});
export type Avatar = z.infer<typeof AvatarSchema>;

export function randomAvatar(random: () => number): Avatar {
  const roll = () => Math.floor(random() * OPTIONS_PER_PART);
  return {
    body: roll(), color: roll(), eyes: roll(), mouth: roll(), hat: roll(), accessory: roll(),
    cheer: Math.floor(random() * CHEERS),
  };
}
