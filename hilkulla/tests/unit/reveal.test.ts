import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { REVEAL_MAX_MS, revealTimeline } from "../../shared/reveal.ts";

describe("reveal timeline", () => {
  it("never lasts over fifteen seconds, however many players there are", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 150 }), fc.integer({ min: 0, max: 50 }), (rejected, groups) => {
        const t = revealTimeline(rejected, groups);
        expect(t.outroAt).toBeLessThanOrEqual(REVEAL_MAX_MS);
        const starts = [...t.rejectAt, ...t.jumpAt];
        expect(starts).toEqual([...starts].sort((a, b) => a - b));
        if (groups > 0) expect(t.jumpAt.at(-1)! + t.jumpMs).toBeLessThanOrEqual(t.outroAt);
      }),
    );
  });
});
