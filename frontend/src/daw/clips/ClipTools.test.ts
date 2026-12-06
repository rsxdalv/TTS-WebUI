import { describe, expect, it, vi } from "vitest";

vi.mock("@waveform-playlist/browser", () => ({}));
vi.mock("../context", () => ({ useDaw: () => ({}) }));

import { canSplitAt, duplicateStart, findTargetClip } from "./ClipTools";

const clip = (id: string, start: number, duration: number) =>
  ({ id, start, duration, offset: 0, sourceDuration: 10, gain: 1 }) as never;
const track = (id: string, clips: unknown[]) => ({ id, name: id, clips }) as never;

describe("findTargetClip", () => {
  const tracks = [track("a", [clip("a1", 0, 2)]), track("b", [clip("b1", 1, 3)])];
  it("finds the clip under the playhead on the selected track", () => {
    expect(findTargetClip(tracks, "b", 2)?.clip.id).toBe("b1");
    expect(findTargetClip(tracks, "a", 3)).toBeNull();
  });
  it("takes the first track with a clip there when none is selected", () => {
    expect(findTargetClip(tracks, null, 1.5)?.trackId).toBe("a");
  });
  it("skips clips that are still loading", () => {
    const loading = [track("c", [{ id: "c1", src: "x", start: 0, duration: 5 }])];
    expect(findTargetClip(loading, "c", 1)).toBeNull();
  });
});

describe("canSplitAt", () => {
  it("needs the playhead inside the clip, not on an edge", () => {
    const c = clip("x", 1, 2) as { start: number; duration: number };
    expect(canSplitAt(c as never, 2)).toBe(true);
    expect(canSplitAt(c as never, 1)).toBe(false);
    expect(canSplitAt(c as never, 3)).toBe(false);
  });
});

describe("duplicateStart", () => {
  it("puts the copy right after the clip", () => {
    const c = clip("x", 1, 2);
    expect(duplicateStart(track("t", [c]), c)).toBe(3);
  });
  it("moves the copy past a clip in the way", () => {
    const c = clip("x", 0, 2);
    expect(duplicateStart(track("t", [c, clip("y", 2.5, 2)]), c)).toBe(4.5);
  });
});
