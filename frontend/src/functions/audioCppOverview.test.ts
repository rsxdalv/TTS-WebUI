import { describe, expect, it } from "vitest";
import { listedModels } from "./audioCppOverview";

const m = (id: string, name: string, installed: boolean) => ({ id, name, installed });

describe("listedModels", () => {
  it("lists the installed models by name and leaves out the ones not installed", () => {
    const all = [m("kokoro", "Kokoro 82M (audio.cpp)", true), m("zonos", "Zonos 3", false), m("chatterbox", "Chatterbox", true)];
    expect(listedModels(all).map((x) => x.id)).toEqual(["chatterbox", "kokoro"]);
  });

  it("is empty when none is installed, and does not change what it was given", () => {
    const all = [m("a", "A", false)];
    expect(listedModels(all)).toEqual([]);
    expect(all).toHaveLength(1);
    const two = [m("b", "B", true), m("a", "A", true)];
    listedModels(two);
    expect(two.map((x) => x.id)).toEqual(["b", "a"]);
  });
});
