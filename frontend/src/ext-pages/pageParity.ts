// L4, page parity: is an ejected Bundled page (scripts/zero-gradio/eject-page.mjs) the Gradio tab it was made from?
//
// For one tab's /config this converts it (ejectPage), builds the result as an untrusted page and checks it the way the app does
// (buildPage, prepareExtPage), then presses every button two ways with the same field values and the same answers from the engine:
//   - the page: its logic.js, with ctx.cap("ext.call") answering
//   - the reference: the Mirror stage's Engine (zero-gradio/engine.ts), which runs a button's click and what follows it as Gradio does
// and compares the calls (the engine function and the data list, position by position) and the fields that change.
// A handler is never run: the "engine" is a function that answers with a value of the right kind for each output.
//
// What a pass means: for the events the converter did convert, the page makes the calls the Gradio page makes, in order, with the
// same values, and puts the answers in the same fields. How many events it did not convert is counted next to it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { ejectPage } from "../../scripts/zero-gradio/eject-page.mjs";
import { Engine, type Config, type Dep } from "../zero-gradio/engine";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

export type Call = { api: string; data: unknown[] };
export type ButtonResult = { button: string; steps: string[]; status: "same" | "diff" | "error"; diffs: string[] };
export type PageParity = {
  package: string;
  /** the converter's own notes: what it left out */
  diagnostics: string[];
  /** events the Gradio tab has that a user can trigger, and how many the page can */
  events: { total: number; ejected: number };
  build: { ok: boolean; reasons: string[] };
  buttons: ButtonResult[];
  verdict: "pass" | "diff" | "no-page" | "build-failed" | "nothing-to-eject";
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ------------------------------------------------------------------------------------------------ answers of the "engine"

/** A wire value an engine could answer with for output component `c` (a /config entry), the `n`-th time. */
export function answerFor(c: { type: string; props: Record<string, any> } | undefined, api: string): unknown {
  if (!c) return null;
  const p = c.props ?? {};
  const choices: unknown[] = (p.choices ?? []).map((x: unknown) => (Array.isArray(x) ? x[1] : x));
  switch (c.type) {
    case "textbox":
    case "code":
    case "markdown":
      return `answer of ${api}`;
    case "number":
      return 3;
    case "slider":
      return p.minimum ?? 0;
    case "checkbox":
      return true;
    case "dropdown":
    case "radio":
      return choices.length ? choices[choices.length - 1] : null;
    case "json":
      return { answer: api };
    case "audio":
    case "image":
    case "video":
    case "file":
      return { path: `/tmp/answer-${api}.wav`, url: `http://127.0.0.1:7860/gradio_api/file/ab/answer-${api}.wav`, orig_name: `answer-${api}.wav`, meta: { _type: "gradio.FileData" } };
    default:
      return null;
  }
}

// ------------------------------------------------------------------------------------------------ the reference: the Engine

/** What the Gradio page does when `buttonId` is clicked with `values` in its components: every call, in order. */
async function reference(config: Config, buttonId: number, values: Map<number, unknown>): Promise<{ calls: Call[]; engine: Engine }> {
  const calls: Call[] = [];
  const byApi = new Map<string, Dep>(config.dependencies.map((d) => [String(d.api_name), d]));
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    const u = String(url);
    if (u.endsWith("/config")) return { ok: true, json: async () => config } as Response;
    const api = /\/gradio_api\/call\/([^/]+)/.exec(u)?.[1] ?? "";
    if (init?.body) {
      calls.push({ api, data: JSON.parse(init.body).data });
      return { ok: true, json: async () => ({ event_id: "e" }) } as Response;
    }
    const dep = byApi.get(api)!;
    const comps = new Map(config.components.map((c) => [c.id, c]));
    // one value per output, null for a state (the engine ignores that slot)
    const out = dep.outputs.map((o) => (comps.get(o)?.type === "state" ? null : answerFor(comps.get(o), api)));
    const bytes = new TextEncoder().encode(`event: complete\ndata: ${JSON.stringify(out)}\n\n`);
    let done = false;
    return { ok: true, body: { getReader: () => ({ read: async () => (done ? { done: true } : ((done = true), { done: false, value: bytes })) }) } } as unknown as Response;
  }) as typeof fetch;
  try {
    const engine = new Engine("/ref");
    await engine.load();
    for (const [id, v] of values) engine.values.set(id, v);
    // everything the click triggers, one after the other (Gradio's page runs them together; the order of calls is what is compared)
    for (const d of config.dependencies) if (d.targets.some(([t, e]) => t === buttonId && e === "click")) await engine.run(d);
    return { calls, engine };
  } finally {
    globalThis.fetch = real;
  }
}

// ------------------------------------------------------------------------------------------------ the page: logic.js

function loadLogic(source: string): any {
  let spec: any;
  new Function("tts", source)({ define: (s: unknown) => (spec = s) });
  return spec;
}

async function runPage(spec: any, fn: string, args: Record<string, unknown>, answers: Record<string, unknown>) {
  const calls: Call[] = [];
  const ctx = {
    cap: async (name: string, p: { fn: string; body: { data: unknown[] } }) => {
      if (name !== "ext.call") throw new Error(`the page asked for ${name}`);
      calls.push({ api: p.fn, data: p.body.data });
      return answers[p.fn];
    },
    setState: () => undefined,
  };
  const result = await spec.fns[fn](args, ctx);
  return { calls, changed: (result?.state ?? {}) as Record<string, unknown> };
}

// ------------------------------------------------------------------------------------------------ the field a component's value is held in

/** How the page holds a component's value (eject-page.mjs `initial`): the text of a choice, a number, a boolean, text. */
function toField(type: string, raw: unknown): unknown {
  if (type === "dropdown" || type === "radio") return String(raw ?? "");
  if (type === "slider" || type === "number") return Number(raw ?? 0);
  if (type === "checkbox") return !!raw;
  if (type === "audio" || type === "json") return raw ?? null;
  return raw == null ? "" : String(raw);
}

/** What the page's logic puts in a field for an answer (eject-page.mjs `answer`), written down once more from the Gradio side. */
function fromAnswer(type: string, v: unknown): unknown {
  if (v && typeof v === "object" && (v as any).__type__ === "update") v = (v as any).value;
  const kind = type === "audio" ? "audio" : type === "json" ? "json" : type === "slider" || type === "number" ? "number" : type === "checkbox" ? "bool" : "text";
  if (v === null || v === undefined) return kind === "number" ? null : kind === "bool" ? false : kind === "audio" ? null : "";
  if (kind === "audio") return (v as any).url ? String((v as any).url).replace(/^https?:\/\/[^/]+/, "") : null;
  if (kind === "number") return Number(v);
  if (kind === "bool") return !!v;
  return typeof v === "string" ? v : JSON.stringify(v);
}

/** A second set of values for the components, different from the defaults and valid for the component. */
function edited(c: { type: string; props: Record<string, any> }): unknown {
  const p = c.props;
  const choices: unknown[] = (p.choices ?? []).map((x: unknown) => (Array.isArray(x) ? x[1] : x));
  switch (c.type) {
    case "textbox":
      return "edited text";
    case "number":
      return (p.minimum ?? 0) + 2;
    case "slider":
      return Math.min(p.maximum ?? 100, (p.minimum ?? 0) + (p.step ?? 1) * 2);
    case "checkbox":
      return !p.value;
    case "dropdown":
    case "radio":
      return choices.length > 1 ? choices[1] : choices[0] ?? null;
    default:
      return p.value ?? null;
  }
}

// ------------------------------------------------------------------------------------------------ one tab

const feedbackStep = (d: Dep, types: Map<number, string>) => !d.inputs.length && d.outputs.length > 0 && d.outputs.every((o) => types.get(o) === "button");

export async function pageParity(config: Config, opts: { pkg: string; id?: string; name?: string }): Promise<PageParity> {
  const pkg = opts.pkg;
  const id = opts.id ?? pkg.replace(/^tts_webui_extension\./, "").replace(/_/g, "-");
  const result: PageParity = { package: pkg, diagnostics: [], events: { total: 0, ejected: 0 }, build: { ok: false, reasons: [] }, buttons: [], verdict: "pass" };
  const types = new Map(config.components.map((c) => [c.id, c.type]));
  const comps = new Map(config.components.map((c) => [c.id, c]));
  const userDeps = config.dependencies.filter((d) => d.backend_fn !== false && d.api_name && !feedbackStep(d, types));
  result.events.total = userDeps.length;

  let ejected: { files: Record<string, string>; diagnostics: string[]; fields: Record<string, number>; buttons: Record<string, string>; initial: Record<string, unknown> };
  try {
    ejected = ejectPage(config, { pkg, id, name: opts.name ?? id }) as unknown as typeof ejected;
  } catch (e) {
    result.verdict = "no-page";
    result.diagnostics.push(`the converter failed: ${(e as Error).message}`);
    return result;
  }
  result.diagnostics = ejected.diagnostics;
  const record = JSON.parse(ejected.files["extension.json"]);
  result.events.ejected = Object.keys(record.ext).length;

  // ---- build it as an untrusted page and check it as the app does
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zg-l4-"));
  try {
    fs.writeFileSync(path.join(dir, "page.tsx"), ejected.files["page.tsx"]);
    const built = await buildPage(path.join(dir, "page.tsx"), { trust: "untrusted" });
    if (!built.ok) {
      result.build.reasons = (built.diagnostics ?? []).map((d: any) => (typeof d === "string" ? d : d.message ?? JSON.stringify(d)));
      result.verdict = "build-failed";
      return result;
    }
    const entry: ExtPageEntry = { id: record.id, name: record.name, page: `/ext-page/files/${record.id}/page.json`, logic: `/ext-page/files/${record.id}/logic.js`, pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };
    const prepared = prepareExtPage(entry, built.page, ejected.files["logic.js"]);
    if (!prepared.ok) {
      result.build.reasons = prepared.reasons;
      result.verdict = "build-failed";
      return result;
    }
    result.build.ok = true;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // ---- press every button the page has, twice (the defaults, then edited values), both ways
  const fieldOfComp = new Map(Object.entries(ejected.fields).map(([f, cid]) => [cid, f]));
  const fnOf = new Map<number, string>(Object.entries(ejected.buttons).map(([bid, fn]) => [Number(bid), fn]));
  if (!fnOf.size) {
    result.verdict = "nothing-to-eject";
    return result;
  }

  for (const [bid, fn] of fnOf) {
    const btn = comps.get(bid)!;
    const res: ButtonResult = { button: String(btn.props.value ?? bid), steps: [], status: "same", diffs: [] };
    result.buttons.push(res);
    try {
      for (const run of ["defaults", "edited"] as const) {
        // the values every component of the tab holds (Gradio's page: its config; the second run: edited)
        const values = new Map<number, unknown>();
        for (const c of config.components) {
          if (c.type === "state") continue;
          const dflt = c.props.value ?? (c.type === "textbox" ? "" : undefined);
          const v = run === "edited" ? edited(c) ?? dflt : dflt;
          if (v !== undefined && v !== null) values.set(c.id, v);
          else if (c.type === "textbox") values.set(c.id, "");
        }
        // the page's fields: when it opens (the defaults run: what the converter wrote), or for the edited values
        const args: Record<string, unknown> = { ...ejected.initial };
        if (run === "edited") for (const [cid, f] of fieldOfComp) if (values.has(cid)) args[f] = toField(types.get(cid)!, values.get(cid));
        // answers by api, in the engine's wire shape
        const answers: Record<string, unknown> = {};
        for (const d of config.dependencies) {
          if (d.api_name) answers[d.api_name] = { data: d.outputs.map((o) => (types.get(o) === "state" ? null : answerFor(comps.get(o), d.api_name!))) };
        }
        const ref = await reference(config, bid, values);
        const page = await runPage(loadLogic(ejected.files["logic.js"]), fn, args, answers); // a fresh page: what a run answered is not kept

        // the reference without the steps the converter drops on purpose (a label that only says "working")
        const refCalls = ref.calls.filter((c) => !feedbackStep(config.dependencies.find((d) => d.api_name === c.api)!, types));
        res.steps = page.calls.map((c) => c.api);
        const label = `${run}`;
        if (!same(refCalls.map((c) => c.api), page.calls.map((c) => c.api))) {
          res.diffs.push(`${label}: the Gradio page calls ${JSON.stringify(refCalls.map((c) => c.api))}, the page ${JSON.stringify(page.calls.map((c) => c.api))}`);
          continue;
        }
        refCalls.forEach((rc, i) => {
          const dep = config.dependencies.find((d) => d.api_name === rc.api)!;
          const pc = page.calls[i];
          if (rc.data.length !== pc.data.length) res.diffs.push(`${label}: ${rc.api} gets ${pc.data.length} values, Gradio sends ${rc.data.length}`);
          for (let k = 0; k < Math.min(rc.data.length, pc.data.length); k++) {
            const t = types.get(dep.inputs[k]);
            if (t === "state") continue; // a placeholder: any value
            // a later step reads what an earlier one answered: both sides hold the answer in the component, the page as the field's text
            if (!same(rc.data[k], pc.data[k])) res.diffs.push(`${label}: ${rc.api} input ${k} (${t} "${comps.get(dep.inputs[k])?.props.label ?? ""}"): Gradio sends ${JSON.stringify(rc.data[k])?.slice(0, 80)}, the page ${JSON.stringify(pc.data[k])?.slice(0, 80)}`);
          }
        });
        // the fields that change: the ones some step writes, to the value the answer makes of them
        const written = new Set<number>();
        for (const c of refCalls) for (const o of config.dependencies.find((d) => d.api_name === c.api)!.outputs) written.add(o);
        for (const cid of written) {
          const f = fieldOfComp.get(cid);
          const t = types.get(cid)!;
          if (!f || t === "state" || t === "button") continue;
          const hidden = comps.get(cid)!.props.visible === false;
          if (hidden) continue;
          const expected = fromAnswer(t, ref.engine.values.get(cid)); // what Gradio's page now holds in that component
          if (!(f in page.changed)) res.diffs.push(`${label}: field ${f} is not written, Gradio's page writes component ${cid} (${t})`);
          else if (!same(page.changed[f], expected)) res.diffs.push(`${label}: field ${f} holds ${JSON.stringify(page.changed[f])?.slice(0, 60)}, Gradio's page shows ${JSON.stringify(expected)?.slice(0, 60)}`);
        }
      }
    } catch (e) {
      res.status = "error";
      res.diffs.push(`threw: ${(e as Error).message}`);
    }
    if (res.status !== "error") res.status = res.diffs.length ? "diff" : "same";
  }
  result.verdict = result.buttons.some((b) => b.status !== "same") ? "diff" : "pass";
  return result;
}
