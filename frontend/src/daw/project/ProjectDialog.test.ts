import { describe, expect, it, vi } from "vitest";
import {
  formatDuration,
  formatTracks,
  hasContent,
  leaveProject,
  sortProjects,
} from "./ProjectDialog";
import { saveStatusText } from "./ProjectBar";
import type { ProjectDoc, ProjectSummary } from "../types";

const doc = (clips: number): ProjectDoc =>
  ({
    version: 1,
    id: "p1",
    name: "n",
    sampleRate: 48000,
    master: { volume: 1, effects: [] },
    tracks: [{ id: "t", name: "t", volume: 1, pan: 0, muted: false, soloed: false, effects: [], clips: Array(clips).fill({}) }],
  }) as unknown as ProjectDoc;

function ctx(dirty: boolean, d: ProjectDoc) {
  return {
    project: { id: "p1", name: "n", dirty, savedAt: null, saving: false, saveError: null },
    getDocument: () => d,
    saveNow: vi.fn().mockResolvedValue(undefined),
  };
}

describe("formatting", () => {
  it("formats durations and counts", () => {
    expect(formatDuration(125)).toBe("2:05");
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(NaN)).toBe("0:00");
    expect(formatTracks(1)).toBe("1 track");
    expect(formatTracks(3)).toBe("3 tracks");
  });
  it("sorts newest first and puts unreadable times last", () => {
    const mk = (id: string, updatedAt: string) => ({ id, name: id, updatedAt, tracks: 0, duration: 0 }) as ProjectSummary;
    const out = sortProjects([mk("old", "2026-01-01T00:00:00Z"), mk("bad", "x"), mk("new", "2026-12-01T00:00:00Z")]);
    expect(out.map((p) => p.id)).toEqual(["new", "old", "bad"]);
  });
});

describe("saveStatusText", () => {
  const base = { dirty: false, saving: false, savedAt: null, saveError: null };
  it("picks the most urgent state", () => {
    expect(saveStatusText({ ...base, saving: true, dirty: true })).toBe("Saving...");
    expect(saveStatusText({ ...base, saveError: "boom", dirty: true })).toBe("Save failed: boom");
    expect(saveStatusText({ ...base, dirty: true })).toBe("Unsaved changes");
    expect(saveStatusText(base)).toBe("Not saved yet");
    expect(saveStatusText({ ...base, savedAt: "2026-12-06T10:00:00Z" })).toMatch(/^Saved /);
  });
});

describe("leaveProject", () => {
  it("lets a clean project go without saving", async () => {
    const c = ctx(false, doc(2));
    expect(await leaveProject(c)).toBe(true);
    expect(c.saveNow).not.toHaveBeenCalled();
  });
  it("does not save a dirty project that has no clips", async () => {
    const c = ctx(true, doc(0));
    expect(hasContent(doc(0))).toBe(false);
    expect(await leaveProject(c)).toBe(true);
    expect(c.saveNow).not.toHaveBeenCalled();
  });
  it("saves a dirty project first and allows the switch", async () => {
    const c = ctx(true, doc(1));
    expect(await leaveProject(c)).toBe(true);
    expect(c.saveNow).toHaveBeenCalledOnce();
  });
  it("refuses the switch when the save fails", async () => {
    const c = ctx(true, doc(1));
    c.saveNow.mockRejectedValue(new Error("x"));
    expect(await leaveProject(c)).toBe(false);
  });
});
