import { describe, expect, it } from "vitest";
import { pickTarget } from "./fadeMath";

// Only what pickTarget reads of a track and a clip.
const clip = (id: string, start: number, duration: number) => ({ id, start, duration }) as never;
const track = (id: string, clips: unknown[]) => ({ id, clips }) as never;

describe("pickTarget", () => {
  const tracks = [
    track("t1", [clip("a", 0, 2), clip("b", 2, 3)]),
    track("t2", [clip("c", 1, 4)]),
  ] as never;

  it("prefers the clip last pressed, whatever the selected track", () => {
    expect(pickTarget(tracks, "c", "t1", 0)).toMatchObject({ trackId: "t2", clip: { id: "c" } });
  });

  it("falls back to the clip under the cursor on the selected track", () => {
    expect(pickTarget(tracks, null, "t1", 2.5)).toMatchObject({ trackId: "t1", clip: { id: "b" } });
    expect(pickTarget(tracks, "gone", "t1", 0.5)).toMatchObject({ clip: { id: "a" } });
  });

  it("then to the first clip, and to nothing without a clip", () => {
    expect(pickTarget(tracks, null, "t1", 99)).toMatchObject({ clip: { id: "a" } });
    expect(pickTarget(tracks, null, null, 0)).toBeNull();
    expect(pickTarget([track("e", [])] as never, null, "e", 0)).toBeNull();
  });
});
