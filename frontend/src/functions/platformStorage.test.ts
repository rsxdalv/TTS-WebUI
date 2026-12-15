import { describe, expect, it } from "vitest";
import { installRequest, platformViews, removeRequest, removeRuntimeRequest, restoreNote, restoreRuntimeRequest, runtimeWarning, type DiskPlatform, type KnownModel } from "./platformStorage";

const disk: DiskPlatform[] = [
  {
    name: "audiocpp",
    path: "p/audiocpp",
    bytes: 100,
    parts: [{ name: "bin", bytes: 30 }],
    models: [
      { dir: "kokoro-82m-q8", bytes: 50 },
      { dir: "pocket-en-q8", bytes: 20 },
      { dir: "leftover", bytes: 1 },
    ],
  },
  { name: "uv", path: "p/uv", bytes: 9, parts: [{ name: "python", bytes: 9 }], models: [] },
];

const known: Record<string, KnownModel[]> = {
  audiocpp: [
    { dir: "pocket-en-q8", name: "Pocket TTS", href: "/audiocpp/pocket-tts-en", installed: true, facts: "3 voices" },
    {
      dir: "kokoro-82m-q8",
      name: "Kokoro 82M",
      href: "/audiocpp/kokoro-82m",
      installed: true,
      facts: "49 voices",
      remove: { platform: "audiocpp", id: "kokoro-82m" },
    },
    { dir: "zonos", name: "Zonos", href: "/audiocpp/zonos", installed: false, facts: "" },
  ],
};

describe("platformViews", () => {
  it("names each model folder from the platform's list and puts the largest first", () => {
    const [ac] = platformViews(disk, known);
    expect(ac.title).toBe("audio.cpp");
    expect(ac.href).toBe("/audiocpp");
    expect(ac.models.map((m) => [m.name, m.bytes, m.href])).toEqual([
      ["Kokoro 82M", 50, "/audiocpp/kokoro-82m"],
      ["Pocket TTS", 20, "/audiocpp/pocket-tts-en"],
    ]);
    expect(ac.parts).toEqual([{ name: "bin", bytes: 30 }]);
  });

  it("keeps a folder the platform does not list as installed apart, so no bytes are hidden", () => {
    const [ac] = platformViews(disk, known);
    expect(ac.unlisted).toEqual([{ dir: "leftover", bytes: 1 }]);
    expect(ac.models.reduce((n, m) => n + m.bytes, 0) + ac.unlisted.reduce((n, m) => n + m.bytes, 0)).toBe(71);
  });

  it("shows a platform it has no name for by its folder name, and with no models", () => {
    const uv = platformViews(disk, known)[1];
    expect(uv).toMatchObject({ id: "uv", title: "uv", href: undefined, models: [], unlisted: [], bytes: 9 });
  });

  it("lists nothing as installed while the platform's list is not known", () => {
    const [ac] = platformViews(disk, {});
    expect(ac.models).toEqual([]);
    expect(ac.unlisted).toHaveLength(3);
  });

  it("carries what a model needs to be deleted, or why it cannot be", () => {
    const [ac] = platformViews(disk, {
      audiocpp: [
        { dir: "kokoro-82m-q8", name: "Kokoro", href: "/a", installed: true, facts: "", remove: { platform: "audiocpp", id: "kokoro-82m" } },
        { dir: "pocket-en-q8", name: "Pocket", href: "/b", installed: true, facts: "", note: "pinned" },
      ],
    });
    expect(ac.models.map((m) => [m.name, m.remove?.id, m.note])).toEqual([
      ["Kokoro", "kokoro-82m", undefined],
      ["Pocket", undefined, "pinned"],
    ]);
  });
});

describe("removeRequest", () => {
  it("names the route and the body field of each platform", () => {
    expect(removeRequest({ platform: "audiocpp", id: "kokoro-82m" })).toEqual({
      path: "/api/go-data/audiocpp/uninstall",
      body: { id: "kokoro-82m" },
    });
    expect(removeRequest({ platform: "onnx", id: "onnx:kitten-mini-en-v0_8" })).toEqual({
      path: "/api/go-data/onnx/uninstall",
      body: { package: "onnx:kitten-mini-en-v0_8" },
    });
  });
});

describe("a pinned model that was deleted", () => {
  const onnxDisk: DiskPlatform[] = [
    { name: "onnx", path: "p/onnx", bytes: 60, parts: [{ name: "runtime", bytes: 60 }], models: [{ dir: "kitten-mini", bytes: 5 }] },
  ];
  const onnxKnown: Record<string, KnownModel[]> = {
    onnx: [
      // on disk: a catalog model, a pinned one that is not (its folder is gone)
      { dir: "kitten-mini", name: "Kitten mini", href: "/onnx/m", installed: true, facts: "8 voices", remove: { platform: "onnx", id: "onnx:kitten-mini" } },
      {
        dir: "kitten-nano",
        name: "Kitten TTS nano 0.8 (ONNX)",
        href: "/onnx/n",
        installed: false,
        facts: "8 voices",
        remove: { platform: "onnx", id: "tts_webui_onnx.kitten_nano" },
        install: { platform: "onnx", id: "tts_webui_onnx.kitten_nano" },
      },
    ],
  };

  it("lists it under Not installed, with its install route, and no bytes", () => {
    const [onnx] = platformViews(onnxDisk, onnxKnown);
    expect(onnx.missing).toEqual([
      { dir: "kitten-nano", name: "Kitten TTS nano 0.8 (ONNX)", href: "/onnx/n", facts: "8 voices", install: { platform: "onnx", id: "tts_webui_onnx.kitten_nano" } },
    ]);
    expect(onnx.models.map((m) => m.name)).toEqual(["Kitten mini"]);
  });

  it("does not list a model that has no install route here as missing", () => {
    const [ac] = platformViews(disk, known);
    expect(ac.missing).toEqual([]);
  });

  it("asks for the install with the package it is listed by", () => {
    expect(installRequest({ platform: "onnx", id: "tts_webui_onnx.kitten_nano" })).toEqual({
      path: "/api/go-data/onnx/install-pinned",
      body: { package: "tts_webui_onnx.kitten_nano" },
    });
  });
});

describe("the runtime of a platform", () => {
  const platforms: DiskPlatform[] = [
    {
      name: "audiocpp",
      path: "p/audiocpp",
      bytes: 300,
      parts: [
        { name: "bin", bytes: 250 },
        { name: "server", bytes: 1 },
        { name: "platform.json", bytes: 2 },
      ],
      models: [],
      exes: [
        { path: "bin/audiocpp_server.exe", bytes: 100 },
        { path: "bin/audiocpp_cli.exe", bytes: 90 },
        { path: "bin/audiocpp_gguf.exe", bytes: 60 },
      ],
      meta: { version: "v0.9.6", row: "vulkan", name: "audiocpp" },
    },
    {
      name: "onnx",
      path: "p/onnx",
      bytes: 80,
      parts: [
        { name: "runtime", bytes: 65 },
        { name: "catalog", bytes: 2 },
      ],
      models: [],
      exes: [
        { path: "runtime/bin/sherpa-onnx.exe", bytes: 4 },
        { path: "runtime/bin/sherpa-onnx-offline-tts.exe", bytes: 3 },
      ],
      meta: { runtime: "sherpa-onnx v1.13.8" },
    },
    { name: "uv", path: "p/uv", bytes: 9, parts: [{ name: "bin", bytes: 9 }], models: [], exes: [{ path: "bin/uv.exe", bytes: 9 }] },
    { name: "audiocpp", path: "p/x", bytes: 0, parts: [{ name: "platform.json", bytes: 1 }], models: [] },
  ];

  it("names the audio.cpp runtime by its version and build, and adds up its parts", () => {
    const [ac] = platformViews(platforms, {});
    expect(ac.runtime?.name).toBe("audio.cpp v0.9.6 · vulkan");
    expect(ac.runtime?.bytes).toBe(251);
    expect(ac.others).toEqual([{ name: "platform.json", bytes: 2 }]);
  });

  it("lists the program the platform generates with first, then the largest", () => {
    const [ac, ox] = platformViews(platforms, {});
    expect(ac.runtime?.programs.map((p) => [p.path, p.main])).toEqual([
      ["bin/audiocpp_server.exe", true],
      ["bin/audiocpp_cli.exe", false],
      ["bin/audiocpp_gguf.exe", false],
    ]);
    expect(ox.runtime?.name).toBe("sherpa-onnx v1.13.8");
    expect(ox.runtime?.programs.map((p) => p.path)).toEqual(["runtime/bin/sherpa-onnx-offline-tts.exe", "runtime/bin/sherpa-onnx.exe"]);
    expect(ox.others).toEqual([{ name: "catalog", bytes: 2 }]);
  });

  it("has no runtime block for a platform it does not know, nor for one with no runtime parts installed", () => {
    const views = platformViews(platforms, {});
    expect(views[2].runtime).toBeUndefined();
    expect(views[2].others).toEqual([{ name: "bin", bytes: 9 }]);
    expect(views[3].runtime).toBeUndefined();
  });
});

describe("deleting a runtime", () => {
  const disk: DiskPlatform[] = [
    {
      name: "audiocpp",
      path: "p/audiocpp",
      bytes: 3 * 1024 * 1024 * 1024,
      parts: [{ name: "bin", bytes: 250 * 1024 * 1024 }],
      models: [
        { dir: "a", bytes: 100 * 1024 * 1024 },
        { dir: "b", bytes: 50 * 1024 * 1024 },
      ],
      exes: [{ path: "bin/audiocpp_server.exe", bytes: 1 }],
      meta: { version: "v0.9.6", row: "vulkan" },
    },
    {
      name: "onnx",
      path: "p/onnx",
      bytes: 10,
      parts: [
        { name: "runtime", bytes: 60 * 1024 * 1024 },
        { name: "runtimes", bytes: 60 * 1024 * 1024 },
      ],
      models: [],
      exes: [{ path: "runtimes/v2.0.3/bin/x.exe", bytes: 1 }],
      meta: { runtime: "sherpa-onnx v1.13.8" },
    },
    { name: "onnx", path: "p/onnx2", bytes: 1, parts: [{ name: "catalog", bytes: 1 }], models: [] },
  ];
  const ok = (dir: string): KnownModel => ({ dir, name: dir, href: "/x", installed: true, facts: "" });

  it("warns what is freed, what stops, what stays and that it cannot be undone", () => {
    const [ac] = platformViews(disk, { audiocpp: [ok("a"), ok("b")] });
    const text = runtimeWarning(ac);
    expect(text).toContain("Delete the audio.cpp runtime (audio.cpp v0.9.6 · vulkan, 250 MB)?");
    expect(text).toContain("250 MB are freed");
    expect(text).toContain("Nothing can generate speech with audio.cpp until the runtime is installed again");
    expect(text).toContain("The 2 installed models (150 MB) stay on disk");
    expect(text).toContain("The audio.cpp server is stopped");
    expect(text).toContain("cannot be undone");
  });

  it("says when no model is installed, and when other engine versions go too", () => {
    const [, ox] = platformViews(disk, {});
    const text = runtimeWarning(ox);
    expect(text).toContain("No model is installed, so nothing else is lost.");
    expect(text).toContain("The other sherpa-onnx versions installed beside it are removed too.");
    expect(text).not.toContain("server is stopped");
  });

  it("asks nothing of a platform with no runtime installed, and shows it as missing", () => {
    const [, , none] = platformViews(disk, {});
    expect(runtimeWarning(none)).toBe("");
    expect(none.runtimeMissing).toBe(true);
    expect(none.others).toEqual([{ name: "catalog", bytes: 1 }]);
  });

  it("names the route of each platform, none for a platform without a runtime", () => {
    expect(removeRuntimeRequest("audiocpp")).toEqual({ path: "/api/go-data/audiocpp/uninstall-runtime", body: {} });
    expect(removeRuntimeRequest("onnx")?.path).toBe("/api/go-data/onnx/uninstall-runtime");
    expect(removeRuntimeRequest("uv")).toBeUndefined();
  });
});

describe("restoring a removed runtime", () => {
  const gone: DiskPlatform[] = [
    {
      name: "audiocpp",
      path: "p/audiocpp",
      bytes: 100,
      parts: [{ name: "runtime-removed.json", bytes: 200 }],
      models: [],
      removed: { label: "audio.cpp v0.9.6 · vulkan", bytes: 257 * 1024 * 1024, removed_at: "2026-11-30T12:00:00Z" },
    },
    { name: "onnx", path: "p/onnx", bytes: 1, parts: [{ name: "catalog", bytes: 1 }], models: [] },
    {
      name: "audiocpp",
      path: "p/again",
      bytes: 1,
      parts: [{ name: "bin", bytes: 5 }],
      models: [],
      removed: { label: "stale record", removed_at: "2026-11-30T12:00:00Z" },
    },
  ];

  it("offers the restore of a runtime that is missing and has a record", () => {
    const [ac] = platformViews(gone, {});
    expect(ac.runtimeMissing).toBe(true);
    expect(ac.restore).toEqual({ label: "audio.cpp v0.9.6 · vulkan", bytes: 257 * 1024 * 1024, removedAt: "2026-11-30T12:00:00Z" });
    expect(restoreNote(ac)).toBe(
      "audio.cpp v0.9.6 · vulkan, removed 2026-11-30, about 257 MB on disk. Restoring downloads it again; the models are not touched."
    );
  });

  it("offers nothing when there is no record, or the runtime is installed", () => {
    const [, ox, installed] = platformViews(gone, {});
    expect(ox.runtimeMissing).toBe(true);
    expect(ox.restore).toBeUndefined();
    expect(restoreNote(ox)).toBe("");
    expect(installed.runtime).toBeDefined();
    expect(installed.restore).toBeUndefined();
  });

  it("names the restore route of a platform with a runtime only", () => {
    expect(restoreRuntimeRequest("onnx")).toEqual({ path: "/api/go-data/onnx/restore-runtime", body: {} });
    expect(restoreRuntimeRequest("openai")).toBeUndefined();
  });
});
