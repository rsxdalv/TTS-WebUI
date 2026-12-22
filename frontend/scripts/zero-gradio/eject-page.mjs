// EJECT to a Bundled page: turn the UI an engine serves (the /config Mirror and Lite draw) into the files of an extension's
// page, which you then own and edit:
//
//   node scripts/zero-gradio/eject-page.mjs <config.json> --pkg tts_webui_extension.kokoro --id kokoro-tts --name Kokoro \
//        --out examples/ext-page-kokoro [--group "Text-to-Speech"]
//
//   page.tsx         the page, in the page format (@tts-webui/ui-json): the layout, the inputs, the buttons
//   logic.js         sandboxed code, one function per button: it calls the engine and puts the answers in the page's fields
//   extension.json   the record: which of the engine's functions the page may call (its own one-call routes) and nothing else
//   views.json       which views of the engine's page the extension supports and prefers
//
// The engine is called through Gradio's own one-call route, POST /<pkg>/gradio_api/run/<api_name> with {data: [...]}, which sits
// under the extension's own mount, so the host's rules for pages already allow it (EXT-PAGES.md). The page needs the Gradio engine
// running, as every Bundled page does.
//
// What it does not eject (it says so, and leaves a note in page.tsx): events other than a button's click, streaming and progress
// (the answer is the final one), file inputs and a component the page format has no tag for. Dropdown choices are the ones in the
// /config; a button that only changes its own label while it works (a "lambda" step) is dropped.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const J = JSON.stringify;
const CONTAINERS = new Set(["row", "column", "group", "form", "accordion", "tabs", "tabitem"]);

const slug = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

/** A JSX attribute value: plain text as it is, anything with a quote, brace or newline as an expression. */
const str = (v) => (/^[^"\\{}<>&\n]*$/.test(v) ? `"${v}"` : `{${J(v)}}`);

// what an icon button's name says, as the Mirror stage's icon table titles it (zero-gradio/ConfigRenderer.tsx)
const ICON_LABEL = { refresh: "Refresh", folder_open: "Open folder", delete: "Delete" };

export function ejectPage(cfg, { pkg, id, name, group = "Text-to-Speech" }) {
  const diagnostics = [];
  const comp = new Map(cfg.components.map((c) => [c.id, c]));
  const parent = new Map();
  const walk = (n, p) => {
    parent.set(n.id, p);
    for (const k of n.children ?? []) walk(k, n.id);
  };
  walk(cfg.layout, null);
  const hidden = (c) => c.props.visible === false;
  const deps = cfg.dependencies.filter((d) => d.backend_fn !== false);

  // ---- chains: a button's click, then what runs after it (Gradio's .then)
  const followers = (depId) => deps.filter((d) => d.trigger_after === depId);
  const chainOf = (trigger) => {
    const out = [trigger];
    for (let i = 0; i < out.length; i++) out.push(...followers(out[i].id));
    return out;
  };
  // a step with no inputs that only changes buttons (a label while it works) is feedback for the Gradio page
  const feedback = (d) => !d.inputs.length && d.outputs.length > 0 && d.outputs.every((o) => comp.get(o)?.type === "button");
  const chains = [];
  for (const d of deps) {
    for (const [target, event] of d.targets) {
      if (target == null) continue;
      const c = comp.get(target);
      if ((c?.type === "button" || c?.type === "iconbutton") && event === "click") {
        const steps = chainOf(d).filter((s) => !feedback(s) && s.api_name);
        if (steps.length) chains.push({ button: c, steps });
        else diagnostics.push(`button ${target} has nothing to call once its feedback steps are dropped`);
      } else {
        diagnostics.push(`dependency ${d.id} (${d.api_name}): the event "${event}" on a ${c?.type ?? "page"} is not ejected`);
      }
    }
  }
  const covered = new Set(chains.flatMap((c) => c.steps.map((s) => s.id)));
  for (const d of deps) {
    if (!covered.has(d.id) && !feedback(d) && d.api_name && !d.targets.some(([t]) => t != null) && d.trigger_after == null)
      diagnostics.push(`dependency ${d.id} (${d.api_name}) has no trigger the page can use (a load event?)`);
  }

  // ---- fields: the components the page keeps state for
  const inputIds = new Set(chains.flatMap((c) => c.steps.flatMap((s) => s.inputs)));
  const outputIds = new Set(chains.flatMap((c) => c.steps.flatMap((s) => s.outputs)));
  const stateful = (c) => !CONTAINERS.has(c.type) && c.type !== "button" && c.type !== "iconbutton" && c.type !== "markdown";
  const kept = (c) => stateful(c) && (!hidden(c) || inputIds.has(c.id));
  const fieldOf = new Map();
  const used = new Set(["working"]);
  const labelNear = (cid) => {
    for (let p = cid; p != null; p = parent.get(p)) {
      const l = comp.get(p)?.props.label;
      if (l && String(l).trim()) return String(l);
    }
    return "";
  };
  for (const c of cfg.components) {
    if (!kept(c) || (!inputIds.has(c.id) && !outputIds.has(c.id) && hidden(c))) continue;
    let n = slug(c.props.label) || slug(labelNear(c.id)) || `${c.type}_${c.id}`;
    if (/^[0-9]/.test(n)) n = `f_${n}`;
    if (used.has(n)) n = `${n}_${c.id}`;
    used.add(n);
    fieldOf.set(c.id, n);
  }
  // inputs of a type the page has no editable tag for (a file, an image, a checkbox group, ...) send the component's own value, as
  // the Gradio page does until the user changes it; an answer a step gave such a field (an audio clip) is passed on as it came
  const PAGEABLE = new Set(["textbox", "number", "slider", "checkbox", "dropdown", "radio"]);
  const kindOf = (c) => (c.type === "audio" ? "audio" : c.type === "json" ? "json" : c.type === "slider" || c.type === "number" ? "number" : c.type === "checkbox" ? "bool" : "text");

  const choicesOf = (c) => (c.props.choices ?? []).map((ch) => (Array.isArray(ch) ? { label: String(ch[0]), value: ch[1] } : { label: String(ch), value: ch }));
  const conv = {}; // fields whose choice values are not text: the page holds text, the engine wants the real value
  const initial = {};
  for (const [cid, n] of fieldOf) {
    const c = comp.get(cid);
    const v = c.props.value;
    if (c.type === "dropdown" || c.type === "radio") {
      const ch = choicesOf(c);
      // Gradio's page starts on the component's own value, which may be none: the engine then gets null, not "" and not a choice.
      // The page holds "" for it, or a zero-width space when "" is a choice of its own; a value of "" is a value and stays "".
      const emptyIsChoice = ch.some((x) => x.value === "");
      const NONE = v == null ? (emptyIsChoice ? "\u200b" : "") : null;
      initial[n] = v == null ? NONE : String(v);
      const map = ch.some((x) => typeof x.value !== "string") ? Object.fromEntries(ch.map((x) => [String(x.value), x.value])) : {};
      if (v == null) map[NONE] = null;
      if (Object.keys(map).length) conv[n] = map;
    } else if (c.type === "slider") initial[n] = Number(v ?? c.props.minimum ?? 0);
    else if (c.type === "number") initial[n] = v == null ? null : Number(v); // an empty number is null, as Gradio sends it
    else if (c.type === "checkbox") initial[n] = !!v;
    else if (c.type === "audio" || c.type === "json") initial[n] = null;
    else initial[n] = v == null ? "" : String(v);
  }

  const fixed = {}; // field -> what the engine gets for it when no earlier step answered it
  for (const [cid, n] of fieldOf) {
    const c = comp.get(cid);
    if (!PAGEABLE.has(c.type) && inputIds.has(cid)) fixed[n] = c.props.value === undefined ? (c.type === "checkboxgroup" ? [] : null) : c.props.value;
  }

  // ---- the page
  const buttonFn = new Map();
  const fnNames = new Set();
  for (const ch of chains) {
    let n = slug(ch.button.props.value).replace(/_(required|optional)$/, "") || "run";
    if (/^[0-9]/.test(n)) n = `run_${n}`;
    if (fnNames.has(n)) n = `${n}_${ch.button.id}`;
    fnNames.add(n);
    buttonFn.set(ch.button.id, n);
  }
  const argsOf = (chain) => [...new Set(chain.steps.flatMap((s) => s.inputs))].map((i) => fieldOf.get(i)).filter(Boolean);
  const hasAudioOut = (chain) => chain.steps.some((s) => s.outputs.some((o) => comp.get(o)?.type === "audio" && fieldOf.has(o)));
  const needsHistory = chains.some(hasAudioOut);

  const out = [];
  const w = (d, s) => out.push("  ".repeat(d) + s);
  const attrs = (pairs) => pairs.filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => ` ${k}=${v}`).join("");
  const label = (c) => (c.props.show_label === false ? undefined : c.props.label ? str(String(c.props.label)) : undefined);
  const info = (c) => (c.props.info ? str(String(c.props.info)) : undefined);

  const emit = (n, d) => {
    const c = comp.get(n.id);
    if (!c) return n.children?.forEach((k) => emit(k, d));
    if (hidden(c)) return;
    const kids = () => (n.children ?? []).forEach((k) => emit(k, d + 1));
    const bind = fieldOf.get(c.id);
    switch (c.type) {
      case "row":
        w(d, `<div className="flex flex-row flex-wrap items-start gap-3 [&>*]:min-w-[8rem] [&>*]:flex-1">`);
        kids();
        return w(d, "</div>");
      case "column":
        w(d, `<div className="flex min-w-[16rem] flex-1 flex-col gap-3">`);
        kids();
        return w(d, "</div>");
      case "group":
        w(d, `<div className="flex flex-col gap-3 rounded-md border p-3">`);
        kids();
        return w(d, "</div>");
      case "form":
        return (n.children ?? []).forEach((k) => emit(k, d));
      case "accordion":
        w(d, `<Accordion${attrs([["title", str(String(c.props.label ?? ""))], ["open", c.props.open ? "{true}" : undefined]])}>`);
        kids();
        return w(d, "</Accordion>");
      case "tabs": {
        // a <Tabs> holds <Tab>s only; anything else Gradio put in a Tabs (a markdown, a button) goes beside them, in order
        let run = [];
        const flush = () => {
          if (!run.length) return;
          w(d, "<Tabs>");
          run.forEach((k) => emit(k, d + 1));
          w(d, "</Tabs>");
          run = [];
        };
        for (const k of n.children ?? []) {
          const kc = comp.get(k.id);
          if (kc?.type === "tabitem") {
            if (!hidden(kc)) run.push(k);
          } else {
            flush();
            emit(k, d);
          }
        }
        return flush();
      }
      case "tabitem":
        w(d, `<Tab${attrs([["id", str(String(c.id))], ["label", str(String(c.props.label ?? `Tab ${c.id}`))]])}>`);
        kids();
        return w(d, "</Tab>");
      case "markdown":
        return w(d, `<Markdown value={${J(String(c.props.value ?? "").replace(/\{\{/g, "{ {"))}} />`);
      case "textbox": {
        if (!bind) return;
        const multi = (c.props.lines ?? 1) > 1 || (c.props.max_lines ?? 1) > 1;
        const ro = c.props.interactive === false;
        if (multi && !ro) return w(d, `<TextArea${attrs([["bind", str(bind)], ["label", label(c)], ["info", info(c)], ["rows", `{${c.props.lines}}`]])} />`);
        return w(d, `<TextInput${attrs([["bind", str(bind)], ["label", label(c)], ["info", info(c)], ["disabled", ro ? '"true"' : undefined]])} />`);
      }
      case "number":
        return bind && w(d, `<NumberInput${attrs([["bind", str(bind)], ["label", label(c)], ["info", info(c)], ["min", c.props.minimum != null ? `{${c.props.minimum}}` : undefined], ["max", c.props.maximum != null ? `{${c.props.maximum}}` : undefined]])} />`);
      case "slider": {
        if (!bind) return;
        const step = c.props.step ?? 1;
        const dec = (String(step).split(".")[1] ?? "").length;
        return w(d, `<Slider${attrs([["bind", str(bind)], ["label", label(c)], ["info", info(c)], ["min", `{${c.props.minimum ?? 0}}`], ["max", `{${c.props.maximum ?? 100}}`], ["step", `{${step}}`], ["decimals", dec ? `{${dec}}` : undefined]])} />`);
      }
      case "checkbox":
        return bind && w(d, `<Toggle${attrs([["bind", str(bind)], ["label", label(c)], ["info", info(c)]])} />`);
      case "dropdown":
      case "radio": {
        if (!bind) return;
        const opts = choicesOf(c).map((x) => ({ value: String(x.value), label: x.label }));
        return w(d, `<${c.type === "radio" ? "Radio" : "Select"}${attrs([["bind", str(bind)], ["label", label(c)], ["info", info(c)], ["options", `{${J(opts)}}`]])} />`);
      }
      case "iconbutton": // Gradio's icon button holds an icon name where a button holds its label
      case "button": {
        const fn = buttonFn.get(c.id);
        if (!fn) return w(d, `{/* button ${c.id} "${c.props.value}": nothing to call (see the eject notes) */}`);
        const chain = chains.find((x) => x.button.id === c.id);
        const args = Object.fromEntries(argsOf(chain).map((f) => [f, f]));
        const action = `{call: ${J("logic:" + fn)}, args: ${J(args)}${hasAudioOut(chain) ? `, then: [{ call: "host:history.add" }]` : ""}}`;
        const variant = { primary: undefined, secondary: "secondary", stop: "destructive" }[c.props.variant];
        const text = c.type === "iconbutton" ? ICON_LABEL[c.props.value] ?? String(c.props.value ?? "Run") : String(c.props.value ?? "Run");
        return w(d, `<Button${attrs([["variant", variant ? `"${variant}"` : c.type === "iconbutton" ? '"secondary"' : undefined], ["onClick", `{${action}}`], ["disabled", '"$logic.working == true"']])}>${text}</Button>`);
      }
      case "audio": {
        if (!bind) return;
        if (c.props.interactive === true && !outputIds.has(c.id)) {
          diagnostics.push(`component ${c.id} (audio input "${c.props.label}") is not ejected: a file the engine can read needs the host's upload`);
          return w(d, `{/* audio input ${c.id}: not ejected */}`);
        }
        return w(d, `<AudioOutput${attrs([["label", label(c)], ["value", str(bind)]])} />`);
      }
      case "json":
        return;
      default:
        diagnostics.push(`component ${c.id} (${c.type}) has no tag in the page format`);
        return w(d, `{/* ${c.type} ${c.id}: not ejected */}`);
    }
  };
  for (const k of cfg.layout.children ?? []) emit(k, 3);
  const body = out.join("\n");

  const tags = new Set(["EnginePage"]);
  for (const t of ["Accordion", "AudioOutput", "Button", "History", "Markdown", "NumberInput", "Radio", "Select", "Slider", "Tab", "Tabs", "TextArea", "TextInput", "Toggle"]) if (body.includes(`<${t}`)) tags.add(t);
  if (needsHistory) tags.add("History");
  const audioField = [...fieldOf].find(([cid]) => comp.get(cid).type === "audio")?.[1];

  const page = `/** @jsxImportSource @tts-webui/ui-json */
// Ejected from the ${pkg} engine's /config (Gradio ${cfg.version ?? "?"}) by frontend/scripts/zero-gradio/eject-page.mjs. It is yours now: edit
// the layout, the labels and the classes freely, then build it with the app's compiler
// (node packages/ui-json/bin/ui-json.mjs page.tsx --trust untrusted) and ship it as the extension's Bundled page.
// The buttons call functions of logic.js; logic.js calls the engine (extension.json lists what it may call).
import { ${[...tags].sort().join(", ")} } from "@tts-webui/ui-json/components";

export default (
  <EnginePage
    id=${str(id)}
    title=${str(name)}
    history=${str(id)}${audioField ? `\n    output=${str(audioField)}` : ""}
    state={${J(initial)}}
  >
    <div className="flex w-full max-w-5xl flex-col gap-4 p-4">
${body}
${needsHistory ? "      <History />\n" : ""}    </div>
  </EnginePage>
);
`;

  // ---- the logic
  const fnSrc = chains
    .filter((ch) => buttonFn.has(ch.button.id))
    .map((ch) => {
      const fn = buttonFn.get(ch.button.id);
      const steps = ch.steps
        .map((s) => {
          const ins = s.inputs.map((i) => fieldOf.get(i)).filter(Boolean);
          const outs = s.outputs.map((o) => (fieldOf.has(o) && (!hidden(comp.get(o)) || inputIds.has(o)) ? [fieldOf.get(o), kindOf(comp.get(o))] : null));
          return `      await step(ctx, ${J(s.api_name)}, ${J(ins)}, ${J(outs)}, cur, changed);`;
        })
        .join("\n");
      const audioOut = ch.steps.flatMap((s) => s.outputs).map((o) => fieldOf.get(o)).find((f, i, a) => f && comp.get(ch.steps.flatMap((s) => s.outputs)[i])?.type === "audio");
      const hist = hasAudioOut(ch) && audioOut ? `\n      return { state: changed, history: { audio: { url: changed[${J(audioOut)}] }, metadata: pick(cur, ${J(argsOf(ch))}) } };` : "\n      return { state: changed };";
      return `    // ${J(String(ch.button.props.value ?? ""))}: ${ch.steps.map((s) => s.api_name).join(" then ")}
    async ${fn}(args, ctx) {
      const cur = { ...args };
      const changed = {};
      ctx.setState({ working: true });
      try {
${steps.replace(/^ {6}/gm, "        ")}${hist.replace(/^ {6}/gm, "        ")}
      } finally {
        ctx.setState({ working: false });
      }
    },`;
    })
    .join("\n\n");

  const logic = `// Ejected from the ${pkg} engine's /config by frontend/scripts/zero-gradio/eject-page.mjs. It runs in the sandbox (no network, no
// DOM) and reaches the engine only through ctx.cap("ext.call", ...), which goes to the routes extension.json lists. Edit freely.
// Each call is Gradio's own one-call route: POST /${pkg}/gradio_api/run/<api_name> with { data: [inputs in order] } -> { data: [outputs] }.

// Choices whose values are not text (the page holds the text, the engine wants the value).
const CONV = ${J(conv)};
// Inputs the page cannot edit send the component's own value; an answer given to one in this run (a clip) goes on as it came.
const FIXED = ${J(fixed)};

const conv = (field, v) => (CONV[field] && Object.prototype.hasOwnProperty.call(CONV[field], v) ? CONV[field][v] : v);
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
// A file answer as an address on this origin, whatever address the page was opened on.
const local = (u) => String(u).replace(/^https?:\\/\\/[^/]+/, "");

function answer(kind, v) {
  if (v && typeof v === "object" && v.__type__ === "update") v = v.value;
  if (v === null || v === undefined) return kind === "number" ? null : kind === "bool" ? false : kind === "audio" ? null : "";
  if (kind === "audio") return v.url ? local(v.url) : null;
  if (kind === "number") return Number(v);
  if (kind === "bool") return !!v;
  return typeof v === "string" ? v : JSON.stringify(v);
}

const raw = {}; // the answers given to fields the page cannot edit, as the engine gave them

// One call of the engine: the inputs from the fields (and what earlier steps of the button put there), the outputs into fields.
async function step(ctx, fn, inputs, outputs, cur, changed) {
  const value = (f) => (Object.prototype.hasOwnProperty.call(FIXED, f) ? (f in raw ? raw[f] : FIXED[f]) : conv(f, cur[f]));
  const res = await ctx.cap("ext.call", { fn, body: { data: inputs.map(value) } });
  const data = (res && res.data) || [];
  outputs.forEach((o, i) => {
    if (o && i < data.length) {
      if (Object.prototype.hasOwnProperty.call(FIXED, o[0])) raw[o[0]] = data[i];
      cur[o[0]] = answer(o[1], data[i]);
      changed[o[0]] = cur[o[0]];
    }
  });
}

tts.define({
  // $logic.working in the page: a button is disabled while a call runs
  state: { working: false },
  fns: {
${fnSrc}
  },
});
`;

  // ---- the record
  const ext = {};
  for (const ch of chains) for (const s of ch.steps) ext[s.api_name] = { url: `/${pkg}/gradio_api/run/${s.api_name}`, method: "POST" };
  const record = { id, name, pkg, nav: { group }, ext, permissions: { host: needsHistory ? ["history.add"] : [], logic: ["ext.call"] } };
  const views = { supported: ["classic", "mirror", "lite", "bundled"], preferred: ["classic", "bundled"] };

  return {
    files: { "page.tsx": page, "logic.js": logic, "extension.json": J(record, null, 2) + "\n", "views.json": J(views, null, 2) + "\n" },
    diagnostics,
    fields: Object.fromEntries([...fieldOf].map(([cid, n]) => [n, cid])),
    buttons: Object.fromEntries([...buttonFn]), // button component id -> the name of its function in logic.js
    initial, // the page's state when it opens
  };
}

// ---- command line
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const val = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const file = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
  const [pkg, id, name, outDir] = [val("--pkg"), val("--id"), val("--name"), val("--out")];
  if (!file || !pkg || !id || !name || !outDir) {
    console.error('usage: node scripts/zero-gradio/eject-page.mjs <config.json> --pkg <package> --id <page id> --name <title> --out <dir> [--group "Text-to-Speech"]');
    process.exit(2);
  }
  const r = ejectPage(JSON.parse(readFileSync(file, "utf8")), { pkg, id, name, group: val("--group") });
  mkdirSync(outDir, { recursive: true });
  for (const [f, text] of Object.entries(r.files)) writeFileSync(path.join(outDir, f), text);
  console.log(`ejected ${pkg} into ${outDir}: ${Object.keys(r.files).join(", ")}`);
  for (const d of r.diagnostics) console.log(`  not ejected: ${d}`);
}
