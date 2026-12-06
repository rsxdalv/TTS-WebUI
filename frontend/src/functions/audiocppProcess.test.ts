import { afterEach, describe, expect, it, vi } from "vitest";
import { audioCppModelHref } from "./audioCppModels";
import {
  buildProcessBody,
  cancelProcess,
  changedOptions,
  downloadName,
  fileUrl,
  inputNote,
  missingRequired,
  shownOptions,
  normalizeResult,
  processModels,
  resultSummary,
  runProcess,
  stemLabel,
  type ProcessModel,
} from "./audiocppProcess";

const vc: ProcessModel = {
  id: "seed_vc_q8_0",
  name: "Seed-VC",
  installed: true,
  task: "vc",
  needs_reference: true,
  reference_text: "optional",
  options: [
    { name: "diffusion_steps", type: "int", default: 30, min: 1, max: 100 },
    { name: "f0_condition", type: "bool", default: false },
    { name: "style", type: "enum", values: ["a", "b"], required: true },
  ],
};
const sep: ProcessModel = { id: "htdemucs_q8_0", name: "HTDemucs", installed: true, task: "sep", options: null };

afterEach(() => vi.unstubAllGlobals());

const stubFetch = (status: number, body: unknown) => {
  const fn = vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    statusText: "x",
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    json: async () => body,
  }));
  vi.stubGlobal("fetch", fn);
  return fn;
};

describe("processModels", () => {
  it("lists installed vc and sep models only, vc first then by name", () => {
    const tts: ProcessModel = { id: "k", name: "Kokoro", installed: true };
    const off: ProcessModel = { ...sep, id: "bs", name: "BS", installed: false };
    const sep2: ProcessModel = { ...sep, id: "mel", name: "Mel-Band" };
    expect(processModels([sep2, tts, off, sep, vc]).map((m) => m.id)).toEqual([vc.id, sep.id, "mel"]);
  });
  it("is empty when status has no models (Go sends null)", () => {
    expect(processModels(null)).toEqual([]);
    expect(processModels(undefined)).toEqual([]);
  });
});

describe("options", () => {
  it("sends only what the user changed, numbers as numbers", () => {
    expect(changedOptions(vc, {})).toEqual({});
    expect(changedOptions(vc, { diffusion_steps: "25", f0_condition: true, style: "" })).toEqual({
      diffusion_steps: 25,
      f0_condition: true,
    });
    expect(changedOptions(vc, { diffusion_steps: "abc" })).toEqual({});
  });
  it("names required options that have no value and no default", () => {
    expect(missingRequired(vc, {})).toEqual(["style"]);
    expect(missingRequired(vc, { style: "a" })).toEqual([]);
    expect(missingRequired(sep, {})).toEqual([]);
    const withDefault: ProcessModel = { ...vc, options: [{ name: "style", type: "enum", values: ["a"], required: true, default: "a" }] };
    expect(missingRequired(withDefault, {})).toEqual([]);
  });
  it("hides options a browser cannot fill (a path on the server's disk)", () => {
    const m = { ...vc, options: [{ name: "voice_model_path", type: "path" }, { name: "abc_file", type: "string" }, { name: "seed", type: "int" }] } as unknown as ProcessModel;
    expect(shownOptions(m).map((o) => o.name)).toEqual(["seed"]);
  });
});

describe("buildProcessBody", () => {
  it("sends the model and the input for a separation, nothing else", () => {
    expect(buildProcessBody({ model: sep, audio: "AAAA", reference: "RRRR", referenceText: "hi" })).toEqual({
      model: "htdemucs_q8_0",
      audio: "AAAA",
    });
  });
  it("sends the reference and its transcript to a vc model that takes them", () => {
    expect(
      buildProcessBody({ model: vc, audio: "AAAA", reference: "RRRR", referenceText: " hello ", options: { style: "b", diffusion_steps: "12" } })
    ).toEqual({
      model: "seed_vc_q8_0",
      audio: "AAAA",
      reference: "RRRR",
      reference_text: "hello",
      options: { style: "b", diffusion_steps: 12 },
    });
  });
  it("leaves the transcript out for a model that does not take it, and the reference out when it needs none", () => {
    const noText: ProcessModel = { ...vc, reference_text: undefined };
    expect(buildProcessBody({ model: noText, audio: "A", reference: "R", referenceText: "x" })).toEqual({
      model: vc.id,
      audio: "A",
      reference: "R",
    });
    const noRef: ProcessModel = { ...vc, needs_reference: false };
    expect(buildProcessBody({ model: noRef, audio: "A", reference: "R" })).toEqual({ model: vc.id, audio: "A" });
  });
});

describe("normalizeResult", () => {
  it("fills the holes of a Go answer", () => {
    expect(normalizeResult({ folder: "f", files: null as never })).toEqual({ folder: "f", model: "", task: "", seconds: 0, files: [] });
    expect(normalizeResult(null).files).toEqual([]);
  });
  it("takes the longest file when the answer has no total", () => {
    const r = normalizeResult({
      files: [
        { name: "vocals", wav: "f/v.wav", seconds: 12.5 },
        { name: "drums", wav: "f/d.wav", seconds: 12.5 },
      ],
    });
    expect(r.seconds).toBe(12.5);
  });
});

describe("runProcess and cancelProcess (mocked fetch)", () => {
  it("posts JSON to the process route and returns the stems", async () => {
    const answer = {
      folder: "2026-12-07/x",
      model: "htdemucs_q8_0",
      task: "sep",
      seconds: 9.5,
      files: [
        { name: "vocals", wav: "2026-12-07/x/vocals.wav", seconds: 9.5 },
        { name: "drums", wav: "2026-12-07/x/drums.wav", seconds: 9.5 },
      ],
    };
    const fn = stubFetch(200, answer);
    const body = buildProcessBody({ model: sep, audio: "AAAA" });
    const r = await runProcess(body);
    expect(r).toEqual(answer);
    const calls = fn.mock.calls as unknown as [string, RequestInit][];
    const [url, init] = calls[0];
    expect(url).toBe("/api/go-data/audiocpp/process");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual({ model: "htdemucs_q8_0", audio: "AAAA" });
  });
  it("turns a 400 into an Error with the server's message", async () => {
    stubFetch(400, { error: 'option "style" is one of a, b' });
    await expect(runProcess({ model: "x", audio: "A" })).rejects.toThrow('option "style" is one of a, b');
  });
  it("turns a busy 409 into an Error the page can show", async () => {
    stubFetch(409, { error: "audio.cpp is busy" });
    await expect(runProcess({ model: "x", audio: "A" })).rejects.toThrow(/busy/);
  });
  it("posts the cancel", async () => {
    const fn = stubFetch(200, { cancelled: true, server_stopped: true });
    await expect(cancelProcess()).resolves.toEqual({ cancelled: true, server_stopped: true });
    expect((fn.mock.calls as unknown as [string][])[0][0]).toBe("/api/go-data/audiocpp/cancel");
  });
});

describe("result text", () => {
  const r = normalizeResult({
    folder: "2026-12-07/x",
    model: "htdemucs_q8_0",
    seconds: 9.54,
    files: [{ name: "vocals", wav: "2026-12-07/x/vocals.wav", seconds: 9.54 }],
  });
  it("labels the usual stems and passes the unknown ones on", () => {
    expect(stemLabel("vocals")).toBe("Vocals");
    expect(stemLabel("Other")).toBe("Other (the rest)");
    expect(stemLabel("converted")).toBe("Converted voice");
    expect(stemLabel("lead_vocals")).toBe("Lead vocals");
    expect(stemLabel("")).toBe("Result");
  });
  it("names downloads after the model and the stem, safe for a file system", () => {
    expect(downloadName(r, r.files[0])).toBe("htdemucs_q8_0_vocals.wav");
    expect(downloadName({ ...r, model: "a/b c" }, { name: "x:y", wav: "", seconds: 0 })).toBe("a_b_c_x_y.wav");
  });
  it("plays from the generations route", () => {
    expect(fileUrl("2026-12-07/x/vocals.wav")).toBe("/api/webui-generations/2026-12-07/x/vocals.wav");
  });
  it("sums up a run", () => {
    expect(resultSummary(r)).toBe("1 file, 9.5 s, saved in 2026-12-07/x");
    expect(resultSummary({ ...r, files: [r.files[0], r.files[0]] })).toContain("2 files");
  });
  it("tells what was done to the input", () => {
    expect(inputNote({ seconds: 12.34, channels: 2, rate: 44100, cut: false, passthrough: true })).toBe("12.3 s, stereo, 44100 Hz.");
    expect(inputNote({ seconds: 12, channels: 1, rate: 24000, cut: false, passthrough: false })).toContain("decoded in the browser");
    expect(inputNote({ seconds: 190, channels: 2, rate: 44100, cut: true, passthrough: false })).toMatch(/^The end was cut/);
  });
});

describe("audioCppModelHref", () => {
  it("opens a model that takes audio in on the convert and separate page", () => {
    expect(audioCppModelHref("seed_vc_q8_0", "vc")).toBe("/audiocpp-process?model=seed_vc_q8_0");
    expect(audioCppModelHref("htdemucs_q8_0", "sep")).toBe("/audiocpp-process?model=htdemucs_q8_0");
  });
  it("keeps the model page for speech, sound and music", () => {
    expect(audioCppModelHref("kokoro-82m")).toBe("/audiocpp/kokoro-82m");
    expect(audioCppModelHref("kokoro-82m", "tts")).toBe("/audiocpp/kokoro-82m");
    expect(audioCppModelHref("stable_audio_3_small_sfx_q8_0", "sfx")).toBe("/audiocpp/stable_audio_3_small_sfx_q8_0");
  });
});
