import { describe, expect, it } from "vitest";

import { GenerationRaw } from "../../types/Generation";
import { chipsOf, clock, dateOf, dayLabel, detailsOf, groupByDay, modelOf, titleOf } from "./generationView";

const gen = (o: Record<string, unknown>) => o as unknown as GenerationRaw;

describe("generationView", () => {
  it("takes the model from the file, else from the folder name", () => {
    expect(modelOf(gen({ _type: "bark" }))).toBe("bark");
    expect(modelOf(gen({ folder_root: "outputs\\2026-04-07_20-08-20__chatterbox__For_better" }))).toBe("chatterbox");
    expect(modelOf(gen({ folder_root: "collections/a/2026-04-07_20-08-20__kokoro__Hi" }))).toBe("kokoro");
    expect(modelOf(gen({}))).toBe("unknown");
  });

  it("reads both date formats, with microseconds", () => {
    const a = dateOf(gen({ date: "2026-04-07 20:08:20.375578" }))!;
    expect([a.getFullYear(), a.getMonth(), a.getDate(), a.getHours(), a.getMinutes()]).toEqual([2026, 3, 7, 20, 8]);
    const b = dateOf(gen({ date: "2023-05-27_13-06-13" }))!;
    expect([b.getMonth(), b.getDate(), b.getHours()]).toEqual([4, 27, 13]);
    expect(dateOf(gen({ date: "garbage" }))).toBeNull();
    expect(dateOf(gen({}))).toBeNull();
  });

  it("keeps only what is worth showing", () => {
    const g = gen({
      text: "hello",
      _version: "0.0.1",
      seed: "42",
      language_id: "en",
      history_prompt: "None",
      outputs: null,
      cpu_offload: false,
      folder_root: "outputs\\x",
    });
    expect(chipsOf(g)).toEqual([
      { label: "Language", value: "en" },
      { label: "Seed", value: "42" },
    ]);
    expect(detailsOf(g).map((d) => d.key)).toEqual(["seed", "language id", "history prompt", "cpu offload"]);
    expect(detailsOf(g).find((d) => d.key === "cpu offload")?.value).toBe("no");
    expect(titleOf(gen({ text: "  " }))).toBe("(No text)");
  });

  it("groups a newest-first list by day", () => {
    const now = new Date(2026, 3, 8, 12);
    expect(dayLabel(new Date(2026, 3, 8, 1), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 3, 7, 23), now)).toBe("Yesterday");
    const groups = groupByDay(
      [
        gen({ date: "2026-04-08 09:00:00" }),
        gen({ date: "2026-04-08 08:00:00" }),
        gen({ date: "2026-04-07 08:00:00" }),
        gen({}),
      ],
      now
    );
    expect(groups.map((x) => [x.label, x.items.length])).toEqual([
      ["Today", 2],
      ["Yesterday", 1],
      ["Undated", 1],
    ]);
  });

  it("formats a clip position", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(65.9)).toBe("1:05");
    expect(clock(NaN)).toBe("0:00");
  });
});
