import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSaver, isSavableChange, readLastProjectId, unsavedClipsMessage, writeLastProjectId, type SaverOptions } from "./autosave";

function setup(over: Partial<SaverOptions> = {}) {
  const events: string[] = [];
  const save = vi.fn(async () => {});
  const saver = createSaver({
    delayMs: 1000,
    retryMs: 5000,
    maxRetryMs: 20000,
    save,
    onStart: () => events.push("start"),
    onSaved: (again) => events.push(again ? "saved+again" : "saved"),
    onError: (m) => events.push(`error:${m}`),
    ...over,
  });
  return { saver, save, events };
}

describe("createSaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("saves once after the quiet time, however many changes come", async () => {
    const { saver, save, events } = setup();
    saver.change();
    await vi.advanceTimersByTimeAsync(600);
    saver.change(); // restarts the quiet time
    await vi.advanceTimersByTimeAsync(600);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);
    expect(events).toEqual(["start", "saved"]);
    expect(saver.pending).toBe(false);
  });

  it("never runs two saves at once and saves again for a change made meanwhile", async () => {
    let release!: () => void;
    let active = 0;
    let peak = 0;
    const save = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          active += 1;
          peak = Math.max(peak, active);
          release = () => {
            active -= 1;
            resolve();
          };
        }),
    );
    const { saver, events } = setup({ save });
    saver.change();
    await vi.advanceTimersByTimeAsync(1000);
    expect(saver.running).toBe(true);
    saver.change(); // during the save
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual(["start", "saved+again"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(2);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(peak).toBe(1);
    expect(events).toEqual(["start", "saved+again", "start", "saved"]);
  });

  it("retries a failed save with a longer wait each time, up to the maximum", async () => {
    const save = vi.fn(async (): Promise<void> => {
      throw new Error("offline");
    });
    const { saver, events } = setup({ save });
    saver.change();
    await vi.advanceTimersByTimeAsync(1000);
    expect(events).toEqual(["start", "error:offline"]);
    expect(saver.pending).toBe(true);
    await vi.advanceTimersByTimeAsync(4999);
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1); // 5 s after the first failure
    expect(save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(9999); // second wait is 10 s
    expect(save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(20000); // third wait would be 20 s: the maximum
    expect(save).toHaveBeenCalledTimes(4);
    save.mockImplementation(async () => {});
    await vi.advanceTimersByTimeAsync(20000);
    expect(events.at(-1)).toBe("saved");
    expect(saver.pending).toBe(false);
  });

  it("flush saves at once and waits for a running save first", async () => {
    const { saver, save } = setup();
    saver.change();
    await saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    await saver.flush(); // nothing changed
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does nothing after dispose, and a save in flight ends unreported", async () => {
    let release!: () => void;
    const save = vi.fn(() => new Promise<void>((r) => (release = r)));
    const { saver, events } = setup({ save });
    saver.change();
    await vi.advanceTimersByTimeAsync(1000);
    saver.dispose();
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual(["start"]);
    saver.change();
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe("last project id", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubStorage() {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    });
    return data;
  }

  it("round-trips under a tts-webui.daw. key", () => {
    const data = stubStorage();
    expect(readLastProjectId()).toBeNull();
    writeLastProjectId("song-1");
    expect([...data.keys()][0]).toMatch(/^tts-webui\.daw\./);
    expect(readLastProjectId()).toBe("song-1");
  });

  it("ignores a stored value that is not a valid project id", () => {
    const data = stubStorage();
    data.set("tts-webui.daw.last", "../etc");
    expect(readLastProjectId()).toBeNull();
  });

  it("is safe when storage is missing or throws", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readLastProjectId()).toBeNull();
    expect(() => writeLastProjectId("a")).not.toThrow();
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("full");
      },
    });
    expect(readLastProjectId()).toBeNull();
    expect(() => writeLastProjectId("a")).not.toThrow();
  });
});

describe("isSavableChange", () => {
  it("skips loads, whole-set replacements and history-only changes, keeps edits and undo", () => {
    for (const t of ["set", "load", "recompute", "recording", "history"]) expect(isSavableChange(t)).toBe(false);
    for (const t of ["add", "remove", "update", "reorder", "restore", "restoreMix", "mixer"]) {
      expect(isSavableChange(t)).toBe(true);
    }
    expect(isSavableChange(undefined)).toBe(true);
  });
});

describe("unsavedClipsMessage", () => {
  it("says how many clips the save left out", () => {
    expect(unsavedClipsMessage(1)).toContain("1 clip is");
    expect(unsavedClipsMessage(3)).toContain("3 clips are");
  });
});
