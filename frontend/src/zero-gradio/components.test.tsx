import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Engine, type Config } from "./engine";
import { Page, labelOf, tableOf, unsupportedTypes } from "./ConfigRenderer";

// What the shim sends for the components the catalog's tabs use: a counter in a gr.State, examples that fill two inputs, and the
// output types that were missing (label, dataframe, image, video, download), a checkbox group, code and a color.
const config: Config = {
  version: "5",
  layout: {
    id: 0,
    children: [
      { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }, { id: 6 }, { id: 7 }, { id: 8 }, { id: 9 }, { id: 10 }, { id: 11 }, { id: 12 }, { id: 13 },
      { id: 14, children: [{ id: 15 }] }, // a row whose only child is a state
    ],
  },
  components: [
    { id: 1, type: "state", props: {} },
    { id: 2, type: "textbox", props: { label: "Shown", value: "" } },
    { id: 3, type: "button", props: { value: "Count" } },
    { id: 4, type: "dataset", props: { label: null, samples: [["hello", "clip.wav"], ["bye", "other.wav"]], headers: ["Text", "Clip"], components: ["textbox", "audio"], samples_per_page: 10 } },
    { id: 5, type: "label", props: { label: "Class", show_heading: true, value: { label: "dog", confidences: [{ label: "dog", confidence: 0.75 }, { label: "cat", confidence: 0.25 }] } } },
    { id: 6, type: "dataframe", props: { label: "Frame", value: { headers: ["n", "s"], data: [[1, "x"], [2, "y"]], metadata: null } } },
    { id: 7, type: "checkboxgroup", props: { label: "Group", choices: [["A", "a"], ["Bee", "b"]], value: ["a"] } },
    { id: 8, type: "code", props: { label: "Code", language: "python", value: "print(1)" } },
    { id: 9, type: "colorpicker", props: { label: "Color", value: "#ff0000" } },
    { id: 10, type: "image", props: { label: "Picture", interactive: false } },
    { id: 11, type: "video", props: { label: "Clip", interactive: false } },
    { id: 12, type: "downloadbutton", props: { label: "Get it", value: null } },
    { id: 13, type: "audio", props: { label: "Clip in" } },
    { id: 14, type: "row", props: {} },
    { id: 15, type: "state", props: {} },
  ],
  dependencies: [
    { id: 0, api_name: "count", targets: [[3, "click"]], inputs: [1, 2], outputs: [1, 2], trigger_after: null, backend_fn: true },
    { id: 1, api_name: "load_example", targets: [[4, "click"]], inputs: [4], outputs: [2, 13], trigger_after: null, backend_fn: true },
  ],
};

const loaded = async () => {
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => config }));
  const e = new Engine("/pkg");
  await e.load();
  return e;
};
afterEach(() => vi.unstubAllGlobals());

// a call API that answers one value per output, null for a state, as Gradio's and the shim's do
const callApi = (answer: unknown[]) => {
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
    if (init?.body) {
      sent.push(JSON.parse(init.body).data);
      return { ok: true, json: async () => ({ event_id: "e1" }) };
    }
    const sse = new TextEncoder().encode(`event: complete\ndata: ${JSON.stringify(answer)}\n\n`);
    let done = false;
    return { ok: true, body: { getReader: () => ({ read: async () => (done ? { done: true } : ((done = true), { done: false, value: sse })) }) } };
  });
  return sent;
};

describe("the components the shim gained", () => {
  it("are all drawn by the renderer", () => {
    expect(unsupportedTypes(config)).toEqual([]);
  });

  it("draw their values", async () => {
    const html = renderToStaticMarkup(<Page engine={await loaded()} />);
    expect(html).toContain("dog"); // the label's heading and bars
    expect(html).toContain("75%");
    expect(html).toContain('data-testid="dataframe"');
    expect(html).toMatch(/<th[^>]*>n<\/th>/);
    expect(html).toContain("Bee"); // a checkbox group choice
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
    expect(html).toContain("print(1)");
    expect(html).toMatch(/<input[^>]*type="color"[^>]*value="#ff0000"/);
    expect(html).toContain("no image yet");
    expect(html).toContain("no video yet");
    expect(html).toContain("Get it");
    expect(html).toContain('data-testid="dataset"');
    expect(html).toContain("clip.wav");
  });

  it("a gr.State draws nothing, not even an empty slot in a row", async () => {
    const e = await loaded();
    const html = renderToStaticMarkup(<Page engine={e} />);
    expect(html).not.toContain("unsupported component");
    // the row that only held a state is not drawn
    expect(html.match(/flex flex-row/g) ?? []).toHaveLength(0);
  });

  it("a video is held as {video, subtitles} as Gradio 5 sends it, an image as the file", async () => {
    const e = await loaded();
    e.values.set(11, { video: { path: "/tmp/v.mp4", url: "/gradio_api/file/ab/v.mp4", orig_name: "v.mp4", meta: { _type: "gradio.FileData" } }, subtitles: null });
    e.values.set(10, { path: "/tmp/i.webp", url: "/gradio_api/file/cd/i.webp", orig_name: "i.webp", meta: { _type: "gradio.FileData" } });
    const html = renderToStaticMarkup(<Page engine={e} />);
    expect(html).toMatch(/<video[^>]*src="[^"]*v\.mp4"/);
    expect(html).toMatch(/<img[^>]*src="[^"]*i\.webp"/);
  });

  it("a download button is a link to the file once there is one", async () => {
    const e = await loaded();
    e.values.set(12, { path: "/tmp/out.zip", url: "/gradio_api/file/ab/out.zip", orig_name: "out.zip", meta: { _type: "gradio.FileData" } });
    const html = renderToStaticMarkup(<Page engine={e} />);
    expect(html).toMatch(/<a[^>]*href="[^"]*out\.zip"[^>]*download="out\.zip"/);
  });

  it("read their value shapes", () => {
    expect(labelOf("hello")).toEqual({ label: "hello", confidences: [] });
    expect(labelOf({ label: "a", confidences: [{ label: "a", confidence: 2 }] }).confidences[0].confidence).toBe(1);
    expect(labelOf(null)).toEqual({ label: "", confidences: [] });
    expect(tableOf({ headers: ["a"], data: [[1]] })).toEqual({ headers: ["a"], data: [[1]] });
    expect(tableOf([[1, 2], 3])).toEqual({ headers: [], data: [[1, 2], [3]] });
    expect(tableOf(undefined)).toEqual({ headers: [], data: [] });
  });
});

describe("a gr.State is in the wiring and a placeholder on the wire", () => {
  it("is a null placeholder in what is sent and what is applied", async () => {
    const e = await loaded();
    const sent = callApi([null, "one:1"]); // Gradio: a null where the state is
    e.values.set(2, "one");
    await e.run(config.dependencies[0]);
    expect(sent).toEqual([[null, "one"]]);
    expect(e.values.get(2)).toBe("one:1"); // the answer went to the textbox; the state's null was not stored
    expect(e.values.has(1)).toBe(false);
  });
});

describe("examples", () => {
  it("clicking a sample sends its index to load_example and fills the inputs", async () => {
    const e = await loaded();
    const sent = callApi(["bye", { path: "/tmp/other.wav", url: "/gradio_api/file/ab/other.wav", meta: { _type: "gradio.FileData" } }]);
    e.setValue(4, 1);
    e.fire(4, "click");
    await vi.waitFor(() => expect(e.values.get(2)).toBe("bye"));
    expect(sent).toEqual([[1]]);
    expect((e.values.get(13) as { path: string }).path).toBe("/tmp/other.wav");
  });

  it("are paged by samples_per_page", async () => {
    const many = { ...config, components: config.components.map((c) => (c.id === 4 ? { ...c, props: { ...c.props, samples: Array.from({ length: 25 }, (_, i) => [`s${i}`, "x.wav"]), samples_per_page: 10 } } : c)) };
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => many }));
    const e = new Engine("/pkg");
    await e.load();
    const html = renderToStaticMarkup(<Page engine={e} />);
    expect(html).toContain("s9");
    expect(html).not.toContain("s10");
    expect(html).toContain("1 / 3");
  });
});

describe("a page opening and a timer ticking, as in Gradio", () => {
  const withLoad: Config = {
    ...config,
    components: [...config.components, { id: 20, type: "textbox", props: { label: "host", value: "0.0.0.0" } }, { id: 21, type: "textbox", props: { label: "logs", value: "" } }, { id: 22, type: "timer", props: { value: 2, active: true } }],
    dependencies: [
      ...config.dependencies,
      { id: 2, api_name: "host", targets: [[null, "load"]], inputs: [], outputs: [20], trigger_after: null, backend_fn: true },
      { id: 3, api_name: "logs", targets: [[22, "tick"], [0, "load"]], inputs: [], outputs: [21], trigger_after: null, backend_fn: true },
    ],
  };
  const open = async () => {
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => withLoad }));
    const e = new Engine("/pkg");
    await e.load();
    return e;
  };

  it("start runs the load events and ticks the timer's events every `value` seconds until stop", async () => {
    vi.useFakeTimers();
    try {
      const e = await open();
      const run = vi.spyOn(e, "run").mockResolvedValue(true);
      e.start();
      expect(run.mock.calls.map(([d]) => d.api_name)).toEqual(["host", "logs"]); // both fire on load
      run.mockClear();
      vi.advanceTimersByTime(2000);
      expect(run.mock.calls.map(([d]) => d.api_name)).toEqual(["logs"]);
      vi.advanceTimersByTime(4000);
      expect(run).toHaveBeenCalledTimes(3);
      e.stop();
      vi.advanceTimersByTime(10000);
      expect(run).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a tick is skipped while the last one is still running, and an inactive timer does not tick", async () => {
    vi.useFakeTimers();
    try {
      const e = await open();
      const run = vi.spyOn(e, "run").mockResolvedValue(true);
      e.start();
      run.mockClear();
      e.busy.add(3);
      vi.advanceTimersByTime(2000);
      expect(run).not.toHaveBeenCalled();
      e.stop();
      e.overrides.set(22, { active: false });
      e.start();
      run.mockClear();
      vi.advanceTimersByTime(6000);
      expect(run).not.toHaveBeenCalled();
      e.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a generator's partial answers", () => {
  it("are applied as they arrive, and the last one stays", async () => {
    const e = await loaded();
    const parts = [[null, "first"], [null, "second"]];
    vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
      if (init?.body) return { ok: true, json: async () => ({ event_id: "e1" }) };
      const text = [...parts.map((p) => `event: generating\ndata: ${JSON.stringify(p)}\n\n`), `event: complete\ndata: ${JSON.stringify(parts[1])}\n\n`].join("");
      const sse = new TextEncoder().encode(text);
      let done = false;
      return { ok: true, body: { getReader: () => ({ read: async () => (done ? { done: true } : ((done = true), { done: false, value: sse })) }) } };
    });
    const seen: unknown[] = [];
    e.subscribe(() => seen.push(e.values.get(2)));
    await e.run(config.dependencies[0]);
    expect(seen).toContain("first"); // the partial answer was on the page before the final one
    expect(e.values.get(2)).toBe("second");
  });
});
