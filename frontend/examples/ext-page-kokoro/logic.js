// Ejected from the tts_webui_extension.kokoro engine's /config by frontend/scripts/zero-gradio/eject-page.mjs. It runs in the sandbox (no network, no
// DOM) and reaches the engine only through ctx.cap("ext.call", ...), which goes to the routes extension.json lists. Edit freely.
// Each call is Gradio's own one-call route: POST /tts_webui_extension.kokoro/gradio_api/run/<api_name> with { data: [inputs in order] } -> { data: [outputs] }.

// Choices whose values are not text (the page holds the text, the engine wants the value).
const CONV = {"hardware":{"true":true,"false":false}};

const conv = (field, v) => (CONV[field] && Object.prototype.hasOwnProperty.call(CONV[field], v) ? CONV[field][v] : v);
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
// A file answer as an address on this origin, whatever address the page was opened on.
const local = (u) => String(u).replace(/^https?:\/\/[^/]+/, "");

function answer(kind, v) {
  if (v && typeof v === "object" && v.__type__ === "update") v = v.value;
  if (v === null || v === undefined) return kind === "number" ? 0 : kind === "bool" ? false : kind === "audio" ? null : "";
  if (kind === "audio") return v.url ? local(v.url) : null;
  if (kind === "number") return Number(v);
  if (kind === "bool") return !!v;
  return typeof v === "string" ? v : JSON.stringify(v);
}

// One call of the engine: the inputs from the fields (and what earlier steps of the button put there), the outputs into fields.
async function step(ctx, fn, inputs, outputs, cur, changed) {
  const res = await ctx.cap("ext.call", { fn, body: { data: inputs.map((f) => conv(f, cur[f])) } });
  const data = (res && res.data) || [];
  outputs.forEach((o, i) => {
    if (o && i < data.length) {
      cur[o[0]] = answer(o[1], data[i]);
      changed[o[0]] = cur[o[0]];
    }
  });
}

tts.define({
  // $logic.working in the page: a button is disabled while a call runs
  state: { working: false },
  fns: {
    // "Unload Model": kokoro_unload_model
    async unload_model(args, ctx) {
      const cur = { ...args };
      const changed = {};
      ctx.setState({ working: true });
      try {
        await step(ctx, "kokoro_unload_model", [], [], cur, changed);
        return { state: changed };
      } finally {
        ctx.setState({ working: false });
      }
    },

    // "Download UniDic Dictionary (Required)": download_unidic
    async download_unidic_dictionary(args, ctx) {
      const cur = { ...args };
      const changed = {};
      ctx.setState({ working: true });
      try {
        await step(ctx, "download_unidic", [], [["unidic_download_status","text"]], cur, changed);
        return { state: changed };
      } finally {
        ctx.setState({ working: false });
      }
    },

    // "Tokenize": tokenize_first
    async tokenize(args, ctx) {
      const cur = { ...args };
      const changed = {};
      ctx.setState({ working: true });
      try {
        await step(ctx, "tokenize_first", ["text_to_generate","voice"], [["output_tokens","text"]], cur, changed);
        return { state: changed };
      } finally {
        ctx.setState({ working: false });
      }
    },

    // "Generate": randomize_seed then kokoro
    async generate(args, ctx) {
      const cur = { ...args };
      const changed = {};
      ctx.setState({ working: true });
      try {
        await step(ctx, "randomize_seed", ["seed","randomize_seed"], [["seed","text"]], cur, changed);
        await step(ctx, "kokoro", ["text_to_generate","voice","speed","hardware","model","seed"], [["generated_audio","audio"],["output_tokens","text"],null,null], cur, changed);
        return { state: changed, history: { audio: { url: changed["generated_audio"] }, metadata: pick(cur, ["seed","randomize_seed","text_to_generate","voice","speed","hardware","model"]) } };
      } finally {
        ctx.setState({ working: false });
      }
    },
  },
});
