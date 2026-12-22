import { describe, expect, it } from "vitest";

import { GenerationRaw } from "../../types/Generation";
import { chipsOf, clock, dateOf, dayLabel, detailsOf, groupByDay, modelOf, sourceOf, titleOf } from "./generationView";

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

  it("names an audio.cpp model in full, not as the folder cuts it", () => {
    const speech = gen({ folder_root: "outputs/2026-12-09_02-21-51__audiocpp_stable__x", model: "stable-audio-3-small-sfx-q8-0" });
    expect(modelOf(speech)).toBe("audiocpp_stable-audio-3-small-sfx-q8-0");
    expect(sourceOf(speech)?.href).toBe("/audiocpp");
    const stems = gen({ folder_root: "outputs/2026-12-09_02-21-51__audiocpp_proc_h__x", model: "htdemucs-q8-0" });
    expect(modelOf(stems)).toBe("audiocpp_proc_htdemucs-q8-0");
    expect(sourceOf(stems)?.href).toBe("/audiocpp-process");
    expect(sourceOf(gen({ _source: { page: "/audiocpp-ui/stable_audio?model=stable-audio-3-small-sfx-q8-0" } }))).toEqual({
      href: "/audiocpp-ui/stable_audio?model=stable-audio-3-small-sfx-q8-0",
      label: "stable audio",
    });
  });

  describe("sourceOf", () => {
    it("follows the page a new generation names", () => {
      expect(sourceOf(gen({ _source: { page: "/assistant" } }))).toEqual({ href: "/assistant", label: "Assistant" });
      // The model pages ship with their extensions now: a generation saved with the old address (with or without /react)
      // opens the engine page's Bundled view, under the model's name.
      const kokoro = { href: "/python/kokoro?stage=bundled", label: "Kokoro" };
      expect(sourceOf(gen({ _source: { page: "/text-to-speech/kokoro" } }))).toEqual(kokoro);
      expect(sourceOf(gen({ _source: { page: "/react/text-to-speech/kokoro" } }))).toEqual(kokoro);
      expect(sourceOf(gen({ _source: { page: "/react/text-to-speech/bark/voices" } }))).toEqual({ href: "/python/bark?stage=bundled", label: "Bark" });
      expect(sourceOf(gen({ _source: { page: "/react/text-to-speech/minimax-tts" } }))?.label).toBe("MiniMax TTS");
      expect(sourceOf(gen({ _source: { page: "/text-to-speech/minimax-tts" } }))?.label).toBe("MiniMax TTS");
    });

    it("only follows a plain path inside the app", () => {
      for (const page of ["//evil.example/x", "https://evil.example", "javascript:alert(1)", "/a b", "/x\\y"]) {
        expect(sourceOf(gen({ _source: { page }, _type: "nothing_known" }))).toBeNull();
      }
    });

    it("uses the extension package, and the model name to pick among its pages", () => {
      expect(sourceOf(gen({ _source: { package: "tts_webui_extension.kokoro" }, _type: "kokoro" }))?.href).toBe(
        "/python/kokoro"
      );
      // Musicgen and MAGNeT are packages of their own; older generations name audiocraft, which they were split from.
      expect(sourceOf(gen({ _source: { package: "tts_webui_extension.magnet" }, _type: "magnet" }))?.href).toBe(
        "/python/magnet"
      );
      expect(sourceOf(gen({ _source: { package: "tts_webui_extension.audiocraft" }, _type: "magnet" }))?.href).toBe(
        "/python/magnet"
      );
      expect(sourceOf(gen({ _source: { package: "tts_webui_extension.audiocraft" }, _type: "musicgen" }))?.href).toBe(
        "/python/musicgen"
      );
      // An engine with no page of its own gets its engine page.
      expect(sourceOf(gen({ _source: { package: "tts_webui_extension.some_new_engine" } }))).toEqual({
        href: "/python/some_new_engine",
        label: "some new engine",
      });
      expect(sourceOf(gen({ _source: { package: "bad package!" }, _type: "zzz" }))).toBeNull();
    });

    it("works out older generations from the model name or the folder", () => {
      expect(sourceOf(gen({ folder_root: "outputs\\2026-04-07_20-08-20__chatterbox__For_better" }))).toEqual({
        href: "/python/chatterbox",
        label: "Chatterbox",
      });
      expect(sourceOf(gen({ _type: "maha_tts" }))?.href).toBe("/python/maha_tts");
      expect(sourceOf(gen({ _type: "tortoise.v3" }))?.href).toBe("/python/tortoise_tts");
      expect(sourceOf(gen({ _type: "minimax_cloud_tts" }))?.href).toBe("/react/text-to-speech/minimax-tts");
      expect(sourceOf(gen({ _type: "onnx_kokoro" }))?.href).toBe("/onnx");
      expect(sourceOf(gen({ _type: "onnx_transcribe_whisper" }))).toEqual({ href: "/onnx-transcribe", label: "ONNX transcribe" });
      expect(sourceOf(gen({ _type: "onnx_process_uvr" }))?.href).toBe("/onnx-process");
      expect(sourceOf(gen({ _source: { page: "/onnx-analyze" } }))).toEqual({ href: "/onnx-analyze", label: "ONNX analyze" });
      expect(sourceOf(gen({ _type: "mystery" }))).toBeNull();
      expect(sourceOf(gen({}))).toBeNull();
    });
  });
});
