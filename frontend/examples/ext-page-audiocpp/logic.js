// The logic of the audio.cpp page. It runs in the sandbox: no network, no DOM. It reaches audio.cpp only through
// ctx.cap("ext.call", ...), which goes to the endpoints extension.json maps `status`, `speech` and `cancel` to.
let byId = {}; // the installed models by id, as the host answered

function offer(status) {
  const installed = (status.models || []).filter((m) => m.installed);
  byId = {};
  const voicesByModel = {};
  for (const m of installed) {
    byId[m.id] = m;
    voicesByModel[m.id] = (m.voices || []).map((v) => ({ value: v, label: v }));
  }
  return {
    models: installed.map((m) => ({ value: m.id, label: m.name })),
    voicesByModel,
    detail: !status.supported
      ? String(status.detail || "audio.cpp is not available on this computer.")
      : installed.length
        ? ""
        : "No audio.cpp model is installed. Install one in the Extension Installer.",
  };
}

async function load(ctx) {
  try {
    ctx.setState(offer(await ctx.cap("ext.call", { fn: "status" })));
  } catch (e) {
    ctx.setState({ detail: "Could not read audio.cpp: " + e.message });
  }
}

tts.define({
  // $logic.<name> in the page
  state: { models: [], voicesByModel: {}, detail: "Looking for audio.cpp models…", working: false },
  // runs once, when the page is open: the page's menus come from the host, not from this file
  init: load,
  fns: {
    // a model was picked: its default voice
    pick({ model }) {
      const m = byId[model];
      const voices = (m && m.voices) || [];
      return { state: { voice: (m && m.default_voice) || voices[0] || "" } };
    },

    async generate({ model, voice, text }, ctx) {
      ctx.setState({ working: true });
      try {
        const res = await ctx.cap("ext.call", { fn: "speech", body: { model, input: text, voice } });
        const url = "/api/webui-generations/" + res.wav;
        const seconds = Math.round(res.seconds * 10) / 10;
        return {
          state: { audio: url, info: seconds + " s, " + res.model + ", voice " + res.voice },
          // the page adds this to its history (host:history.add)
          history: { audio: { url }, metadata: { text, model: res.model, voice: res.voice, seconds } },
        };
      } catch (e) {
        // history: null on purpose: the page's host:history.add takes the whole answer as the item when there is no
        // history key, and a cancelled clip must not become one
        if (/cancelled/i.test(e.message)) return { state: { info: "Cancelled. Nothing was saved." }, history: null };
        throw e;
      } finally {
        ctx.setState({ working: false });
      }
    },

    async cancel(args, ctx) {
      await ctx.cap("ext.call", { fn: "cancel", body: {} });
      return null;
    },
  },
});
