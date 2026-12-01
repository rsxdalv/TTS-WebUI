// @vitest-environment node
// Ejecting an engine's UI to a Bundled page (scripts/zero-gradio/eject-page.mjs), from Kokoro's real /config and a real answer of
// its engine (both saved in scripts/zero-gradio/fixtures): the files must pass the app's own checks for an untrusted page, and the
// generated logic must call the engine the way the Gradio page does and put the answers where the page reads them.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { ejectPage } from "../../scripts/zero-gradio/eject-page.mjs";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

const fixtures = path.join(__dirname, "..", "..", "scripts", "zero-gradio", "fixtures");
const config = JSON.parse(fs.readFileSync(path.join(fixtures, "kokoro.config.json"), "utf8"));
const generated = JSON.parse(fs.readFileSync(path.join(fixtures, "kokoro.run.generate.json"), "utf8"));
const PKG = "tts_webui_extension.kokoro";

const ejected = ejectPage(config, { pkg: PKG, id: "kokoro-tts", name: "Kokoro" });
const record = JSON.parse(ejected.files["extension.json"]);

/** The generated logic, run the way the sandbox runs it, with the engine answering from `answers`. */
function runLogic(fn: string, args: Record<string, unknown>, answers: Record<string, unknown>) {
  let spec: any;
  new Function("tts", ejected.files["logic.js"])({ define: (s: unknown) => (spec = s) });
  const calls: Array<{ fn: string; body: any }> = [];
  const states: any[] = [];
  const ctx = {
    cap: async (name: string, p: { fn: string; body: any }) => {
      expect(name).toBe("ext.call");
      calls.push(p);
      return answers[p.fn];
    },
    setState: (s: unknown) => states.push(s),
  };
  return spec.fns[fn](args, ctx).then((result: any) => ({ result, calls, states }));
}

describe("ejecting Kokoro to a Bundled page", () => {
  it("ejects everything the Gradio page does that the page format can, and says what it leaves", () => {
    expect(ejected.diagnostics).toEqual([]);
    expect(Object.keys(ejected.files).sort()).toEqual(["extension.json", "logic.js", "page.tsx", "views.json"]);
    // the four buttons with something to call (the 'Unload Model' feedback lambdas are dropped)
    expect(Object.keys(ejected.fields)).toEqual(expect.arrayContaining(["text_to_generate", "voice", "hardware", "speed", "model", "seed", "randomize_seed", "generated_audio", "output_tokens", "unidic_download_status"]));
    expect(ejected.files["logic.js"]).not.toContain("lambda");
  });

  it("writes a record that names only the engine's own one-call routes", () => {
    expect(record.pkg).toBe(PKG);
    expect(Object.keys(record.ext).sort()).toEqual(["download_unidic", "kokoro", "kokoro_unload_model", "randomize_seed", "tokenize_first"]);
    for (const ep of Object.values<any>(record.ext)) {
      expect(ep.method).toBe("POST");
      expect(ep.url).toMatch(new RegExp(`^/${PKG.replace(/\./g, "\\.")}/gradio_api/run/[a-z_]+$`));
    }
    expect(record.permissions).toEqual({ host: ["history.add"], logic: ["ext.call"] });
    expect(JSON.parse(ejected.files["views.json"])).toEqual({ supported: ["classic", "mirror", "lite", "bundled"], preferred: ["classic", "bundled"] });
  });

  it("builds into a page the app accepts as an untrusted page for that record", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eject-"));
    try {
      fs.writeFileSync(path.join(dir, "page.tsx"), ejected.files["page.tsx"]);
      const built = await buildPage(path.join(dir, "page.tsx"), { trust: "untrusted" });
      expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
      expect(built.page.calls.logic.sort()).toEqual(["download_unidic_dictionary", "generate", "tokenize", "unload_model"].sort());
      expect(built.page.calls.ext).toEqual([]); // the page calls nothing itself: its logic does
      const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/kokoro-tts/page.json", logic: "/ext-page/files/kokoro-tts/logic.js", pkg: PKG, nav: record.nav, ext: record.ext, permissions: record.permissions };
      const prepared = prepareExtPage(entry, built.page, ejected.files["logic.js"]);
      expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("Generate calls what the Gradio page calls, in order, and puts the answers in the page's fields", async () => {
    const args = { seed: "-1", randomize_seed: true, text_to_generate: "Hi.", voice: "af_heart", speed: 1, hardware: "true", model: "hexgrad/Kokoro-82M" };
    const { result, calls, states } = await runLogic("generate", args, { randomize_seed: { data: ["2804063920"] }, kokoro: generated });
    // randomize the seed, then generate with it; the Hardware choice goes back as the boolean the engine wants
    expect(calls.map((c) => c.fn)).toEqual(["randomize_seed", "kokoro"]);
    expect(calls[0].body).toEqual({ data: ["-1", true] });
    expect(calls[1].body).toEqual({ data: ["Hi.", "af_heart", 1, true, "hexgrad/Kokoro-82M", "2804063920"] });
    // the file answer is an address on this origin, the tokens text, and the hidden outputs are not kept
    expect(result.state.seed).toBe("2804063920");
    expect(result.state.generated_audio).toMatch(/^\/tts_webui_extension\.kokoro\/gradio_api\/file=/);
    expect(result.state.output_tokens).toBe(generated.data[1]);
    expect(Object.keys(result.state).sort()).toEqual(["generated_audio", "output_tokens", "seed"]);
    expect(result.history.audio.url).toBe(result.state.generated_audio);
    expect(result.history.metadata).toMatchObject({ text_to_generate: "Hi.", voice: "af_heart", seed: "2804063920" });
    // the buttons are off while it works, and on again after
    expect(states).toEqual([{ working: true }, { working: false }]);
  });

  it("a failing call still turns the buttons back on, and the error reaches the page", async () => {
    let spec: any;
    new Function("tts", ejected.files["logic.js"])({ define: (s: unknown) => (spec = s) });
    const states: any[] = [];
    const ctx = { cap: async () => { throw new Error("ext:randomize_seed: 500"); }, setState: (s: unknown) => states.push(s) };
    await expect(spec.fns.generate({ seed: "-1", randomize_seed: true }, ctx)).rejects.toThrow("500");
    expect(states).toEqual([{ working: true }, { working: false }]);
  });

  it("Tokenize and Unload are one call each", async () => {
    const t = await runLogic("tokenize", { text_to_generate: "Hi.", voice: "af_heart" }, { tokenize_first: { data: ["h-I"] } });
    expect(t.calls).toEqual([{ fn: "tokenize_first", body: { data: ["Hi.", "af_heart"] } }]);
    expect(t.result.state).toEqual({ output_tokens: "h-I" });
    const u = await runLogic("unload_model", {}, { kokoro_unload_model: { data: [] } });
    expect(u.calls).toEqual([{ fn: "kokoro_unload_model", body: { data: [] } }]);
    expect(u.result).toEqual({ state: {} });
  });

  it("reports what it cannot eject instead of dropping it silently", () => {
    const cfg = JSON.parse(JSON.stringify(config));
    cfg.components.push({ id: 900, type: "gallery", props: { label: "Pictures", visible: true } });
    cfg.layout.children.push({ id: 900 });
    cfg.dependencies.push({ id: 90, api_name: "later", targets: [[4, "change"]], inputs: [4], outputs: [], backend_fn: true, trigger_after: null });
    const r = ejectPage(cfg, { pkg: PKG, id: "k", name: "K" });
    expect(r.diagnostics.join("\n")).toMatch(/gallery\) has no tag/);
    expect(r.diagnostics.join("\n")).toMatch(/event "change"/);
    expect(r.files["page.tsx"]).toContain("not ejected");
  });
});
