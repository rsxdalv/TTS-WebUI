import { describe, expect, it, vi } from "vitest";

// The pure helpers only: the library and the DAW context are not needed for them.
vi.mock("@waveform-playlist/browser", () => ({ useTrack: vi.fn(), useEditorControls: vi.fn() }));
vi.mock("@waveform-playlist/core", () => ({ createTrack: vi.fn() }));
vi.mock("../context", () => ({ useDaw: vi.fn() }));

import { cleanTrackName, formatPan, formatVolume } from "./TrackControls";
import { nextTrackName } from "./AddTrackButton";

describe("formatVolume", () => {
  it("shows a percentage of unity gain", () => {
    expect(formatVolume(1)).toBe("100%");
    expect(formatVolume(0.755)).toBe("76%");
    expect(formatVolume(1.5)).toBe("150%");
    expect(formatVolume(0)).toBe("0%");
  });
});

describe("formatPan", () => {
  it("shows centre, left and right", () => {
    expect(formatPan(0)).toBe("C");
    expect(formatPan(0.004)).toBe("C");
    expect(formatPan(-0.4)).toBe("L40");
    expect(formatPan(1)).toBe("R100");
  });
});

describe("cleanTrackName", () => {
  it("trims, cuts to 80 characters and refuses an empty name", () => {
    expect(cleanTrackName("  Vocals ")).toBe("Vocals");
    expect(cleanTrackName("   ")).toBeNull();
    expect(cleanTrackName("x".repeat(100))).toBe("x".repeat(80));
  });
});

describe("nextTrackName", () => {
  it("counts the tracks and skips names already taken", () => {
    expect(nextTrackName([])).toBe("Track 1");
    expect(nextTrackName(["Track 1", "Drums"])).toBe("Track 3");
    expect(nextTrackName(["Track 2", "Drums"])).toBe("Track 3");
    expect(nextTrackName(["Track 2", "Track 3", "Drums"])).toBe("Track 4");
  });
});
