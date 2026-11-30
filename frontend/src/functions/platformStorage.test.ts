import { describe, expect, it } from "vitest";
import { platformViews, removeRequest, type DiskPlatform, type KnownModel } from "./platformStorage";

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
