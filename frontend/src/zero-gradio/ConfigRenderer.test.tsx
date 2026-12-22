import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Engine, type Config } from "./engine";
import { Page, StatusBar, fileAccept, galleryItems, htmlFrameHeight, isAudioInput, unsupportedTypes } from "./ConfigRenderer";

// A cut of what Tortoise's tab sends: a dropdown with its two icon buttons in a row, a file input, a normal button.
const config: Config = {
  version: "5",
  layout: {
    id: 0,
    children: [
      { id: 1, children: [{ id: 2 }, { id: 3 }, { id: 4 }] },
      { id: 5 },
      { id: 6 },
    ],
  },
  components: [
    { id: 1, type: "row", props: {} },
    { id: 2, type: "dropdown", props: { label: "Model", choices: [["Default", "Default"]], value: "Default" } },
    { id: 3, type: "iconbutton", props: { value: "folder_open" } },
    { id: 4, type: "iconbutton", props: { value: "refresh" } },
    { id: 5, type: "file", props: { label: "Tokenizer", file_types: [".json"], file_count: "single", value: null } },
    { id: 6, type: "iconbutton", props: { value: "mystery_icon" } },
  ],
  dependencies: [{ id: 0, api_name: "tortoise_refresh_models", targets: [[4, "click"]], inputs: [], outputs: [2], trigger_after: null, backend_fn: true }],
};

const loaded = async (c: Config = config) => {
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => c }));
  const e = new Engine("/pkg");
  await e.load();
  return e;
};
afterEach(() => vi.unstubAllGlobals());

describe("iconbutton and file", () => {
  it("the renderer lists both as supported", () => {
    expect(unsupportedTypes(config)).toEqual([]);
  });

  it("an iconbutton is an icon for its value's name, titled, and the text for a name it does not know", async () => {
    const html = renderToStaticMarkup(<Page engine={await loaded()} />);
    expect(html).toContain("lucide-folder-open");
    expect(html).toContain("lucide-refresh-cw");
    expect(html).toContain('aria-label="Refresh"');
    expect(html).toContain('title="Open folder"');
    expect(html).toContain("mystery_icon");
  });

  it("a file is a file input that takes the types the tab names", async () => {
    const html = renderToStaticMarkup(<Page engine={await loaded()} />);
    expect(html).toMatch(/<input[^>]*type="file"[^>]*accept="\.json"/);
    expect(html).toContain("Tokenizer");
    expect(fileAccept([".json", "audio", "weird type"])).toBe(".json,audio/*");
    expect(fileAccept(undefined)).toBeUndefined();
  });

  it("clicking an iconbutton runs the dependency it triggers", async () => {
    const e = await loaded();
    const run = vi.spyOn(e, "run").mockResolvedValue(true);
    e.fire(4, "click");
    expect(run).toHaveBeenCalledWith(config.dependencies[0]);
  });

  it("an upload goes to the backend's own upload route and becomes the FileData the call API takes", async () => {
    const e = await loaded();
    const calls: Array<{ url: string; body: FormData }> = [];
    vi.stubGlobal("fetch", async (url: string, init: { body: FormData }) => {
      calls.push({ url, body: init.body });
      return { ok: true, json: async () => ["C:/tmp/gradio/abc/tokenizer.json"] };
    });
    const fd = await e.upload(new File(['{"a":1}'], "tokenizer.json", { type: "application/json" }));
    expect(calls[0].url).toBe("/pkg/gradio_api/upload");
    expect((calls[0].body.get("files") as File).name).toBe("tokenizer.json");
    expect(fd).toEqual({ path: "C:/tmp/gradio/abc/tokenizer.json", orig_name: "tokenizer.json", size: 7, mime_type: "application/json", meta: { _type: "gradio.FileData" } });
    e.setValue(5, fd);
    expect(renderToStaticMarkup(<Page engine={e} />)).toContain("tokenizer.json");
  });

  it("an upload the backend refuses is an error, not a value", async () => {
    const e = await loaded();
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 404 }));
    await expect(e.upload(new File(["x"], "t.json"))).rejects.toThrow("upload: 404");
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => [] }));
    await expect(e.upload(new File(["x"], "t.json"))).rejects.toThrow("did not name the file");
  });
});

describe("the status bar floats over the page, so it takes no room while idle", () => {
  it("draws nothing with nothing running, no errors and no notices, and the pending work when there is some", async () => {
    const e = await loaded();
    expect(renderToStaticMarkup(<StatusBar engine={e} className="floating" />)).toBe("");
    e.busy.add(0);
    const busy = renderToStaticMarkup(<StatusBar engine={e} className="floating" />);
    expect(busy).toContain("tortoise_refresh_models");
    expect(busy).toContain("floating");
    e.busy.delete(0);
    e.errors.push("boom");
    expect(renderToStaticMarkup(<StatusBar engine={e} />)).toContain("boom");
  });
});

describe("rows share their width as Gradio does", () => {
  // Tortoise's top row: two columns, and a form that holds one hidden textbox (which Gradio draws as nothing)
  const layout: Config = {
    version: "5",
    layout: {
      id: 0,
      children: [
        {
          id: 1,
          children: [
            { id: 2, children: [{ id: 3 }, { id: 4, children: [{ id: 5 }, { id: 6 }, { id: 7 }] }] },
            { id: 8, children: [{ id: 9, children: [{ id: 10 }, { id: 11, children: [{ id: 12 }] }] }] },
            { id: 13, children: [{ id: 14 }] },
          ],
        },
      ],
    },
    components: [
      { id: 1, type: "row", props: { visible: true } },
      { id: 2, type: "column", props: { scale: 1, min_width: 320, visible: true } },
      { id: 3, type: "textbox", props: { label: "Prompt", lines: 3, visible: true } },
      { id: 4, type: "row", props: { visible: true } },
      { id: 5, type: "dropdown", props: { choices: [["a", "a"]], value: "a", min_width: 160, visible: true } },
      { id: 6, type: "iconbutton", props: { value: "refresh", visible: true } },
      { id: 7, type: "iconbutton", props: { value: "folder_open", visible: true } },
      { id: 8, type: "column", props: { scale: 1, min_width: 320, visible: true } },
      { id: 9, type: "row", props: { visible: true } },
      { id: 10, type: "textbox", props: { scale: 9, min_width: 160, value: "-1", lines: 1, visible: true } },
      { id: 11, type: "form", props: { scale: 1, min_width: 160 } },
      { id: 12, type: "checkbox", props: { label: "Randomize seed", value: true, visible: true } },
      { id: 13, type: "form", props: { scale: 1, min_width: 160 } },
      { id: 14, type: "textbox", props: { lines: 1, visible: false } },
    ],
    dependencies: [],
  };

  it("a form of only hidden children draws nothing, so the two columns have the row to themselves", async () => {
    const html = renderToStaticMarkup(<Page engine={await loaded(layout)} />);
    expect(html.match(/min-width:min\(320px, 100%\)/g)).toHaveLength(2);
  });

  it("each child takes its scale (9 to 1) and icon buttons keep the width of their icon", async () => {
    const html = renderToStaticMarkup(<Page engine={await loaded(layout)} />);
    expect(html).toContain("flex:9 1 0%");
    expect(html.match(/flex:none/g)).toHaveLength(2);
  });

  it("a container shows again when a handler makes one of its children visible", async () => {
    const e = await loaded(layout);
    e.overrides.set(14, { visible: true });
    const html = renderToStaticMarkup(<Page engine={e} />);
    expect(html.match(/min-width:min\(320px, 100%\)/g)).toHaveLength(2);
    expect(html.match(/min-width:min\(160px, 100%\)/g)!.length).toBeGreaterThanOrEqual(3);
  });
});

describe("html", () => {
  const withHtml: Config = {
    version: "5",
    layout: { id: 0, children: [{ id: 1 }] },
    components: [{ id: 1, type: "html", props: { value: '<h2>Chatterbox TTS</h2><script>alert(1)</script><p>3.2 GB</p>' } }],
    dependencies: [],
  };

  it("is supported, and drawn in a frame with no sandbox permissions that loads nothing from outside", async () => {
    expect(unsupportedTypes(withHtml)).toEqual([]);
    const html = renderToStaticMarkup(<Page engine={await loaded(withHtml)} />);
    expect(html).toMatch(/<iframe[^>]*sandbox=""/);
    expect(html).toContain("Content-Security-Policy");
    expect(html).toContain("default-src &#x27;none&#x27;");
    expect(html).not.toMatch(/<h2>Chatterbox/); // the markup is in the frame's srcdoc (escaped), never in the page
  });

  it("the frame’s height follows the number of blocks", () => {
    expect(htmlFrameHeight("text")).toBe(48);
    expect(htmlFrameHeight("<h2>a</h2><p>b</p>")).toBe(64);
    expect(htmlFrameHeight("<p>x</p>".repeat(100))).toBe(480);
  });
});

describe("gallery (Stable Audio's spectrogram output)", () => {
  const fd = (name: string, mime = "image/png") => ({ path: `/tmp/${name}`, url: `/pkg/file=/tmp/${name}`, orig_name: name, mime_type: mime, meta: { _type: "gradio.FileData" as const } });
  const withGallery: Config = {
    version: "5",
    layout: { id: 0, children: [{ id: 1 }] },
    components: [{ id: 1, type: "gallery", props: { label: "Spectrogram", columns: 3, value: [{ image: fd("a.png"), caption: "first" }, { image: fd("b.png"), caption: null }] } }],
    dependencies: [],
  };

  it("is supported, so the Mirror stage is no longer refused for it", () => {
    expect(unsupportedTypes(withGallery)).toEqual([]);
  });

  it("draws each picture from the backend, with its caption and a link to the full size", async () => {
    const html = renderToStaticMarkup(<Page engine={await loaded(withGallery)} />);
    expect(html).toContain("Spectrogram");
    expect(html).toMatch(/<a href="\/pkg\/file=\/tmp\/a\.png" target="_blank" rel="noreferrer noopener"><img src="\/pkg\/file=\/tmp\/a\.png"/);
    expect(html).toContain("<figcaption");
    expect(html).toContain("first");
    expect(html).toContain("repeat(3, minmax(0, 1fr))");
    expect(html).toContain("/tmp/b.png");
  });

  it("says so when it holds nothing yet", async () => {
    const empty: Config = { ...withGallery, components: [{ id: 1, type: "gallery", props: { label: "Spectrogram", value: null } }] };
    expect(renderToStaticMarkup(<Page engine={await loaded(empty)} />)).toContain("no images yet");
  });

  it("reads the shapes Gradio sends and leaves out what is not a backend file", () => {
    const a = fd("a.png");
    const v = fd("v.mp4", "video/mp4");
    expect(galleryItems([{ image: a, caption: "x" }, { video: v, caption: "y" }, [a, "pair"], v, "http://evil/x.png", null, { image: "http://evil/y.png" }])).toEqual([
      { file: a, kind: "image", caption: "x" },
      { file: v, kind: "video", caption: "y" },
      { file: a, kind: "image", caption: "pair" },
      { file: v, kind: "video", caption: "" },
    ]);
    expect(galleryItems(undefined)).toEqual([]);
  });
});

describe("audio components", () => {
  const deps = { dependencies: [{ id: 0, api_name: "go", targets: [], inputs: [1], outputs: [2, 1], trigger_after: null, backend_fn: true }] };

  it("is an input by Gradio's rule", () => {
    expect(isAudioInput(deps, 1, undefined, null)).toBe(true); // read by an event, even if also written
    expect(isAudioInput(deps, 2, undefined, null)).toBe(false); // only written
    expect(isAudioInput(deps, 3, undefined, null)).toBe(true); // unused and empty
    expect(isAudioInput(deps, 3, null, { url: "/x.wav" })).toBe(false);
    expect(isAudioInput(deps, 1, false, null)).toBe(false);
    expect(isAudioInput(deps, 2, true, null)).toBe(true);
  });

  it("draws an upload for an input and a placeholder for an output", async () => {
    const e = await loaded({
      version: "5",
      layout: { id: 0, children: [{ id: 1 }, { id: 2 }] },
      components: [
        { id: 1, type: "audio", props: { label: "Reference", sources: "upload" } },
        { id: 2, type: "audio", props: { label: "Result" } },
      ],
      dependencies: deps.dependencies as Config["dependencies"],
    });
    const html = renderToStaticMarkup(<Page engine={e} />);
    expect(html).toContain("Click to upload");
    expect(html).toContain("no audio yet");
    expect(html).not.toContain("autoplay");
  });
});
