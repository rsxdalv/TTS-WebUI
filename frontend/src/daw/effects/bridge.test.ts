import { describe, expect, it, vi } from "vitest";
import { readEffects, writeEffectsAsync, type EffectsLike } from "./bridge";
import type { EffectDescriptor } from "../types";

type Entry = { instanceId: string; effectId: string; kind: "tone" | "wam" | "custom"; params: Record<string, number | string | boolean>; bypassed: boolean };

/** A fake master chain with the handle's calls. */
function fakeHandle(unknown: string[] = [], initial: Entry[] = []) {
  let chain: Entry[] = initial;
  let n = 0;
  const log: string[] = [];
  const handle = {
    effects: { getSnapshot: () => chain as never, subscribe: () => () => {} },
    clearAllEffects: () => {
      log.push("clear");
      chain = [];
    },
    addEffect: async (id: string) => {
      if (unknown.includes(id)) throw new Error(`unknown effect ${id}`);
      const instanceId = `i${++n}`;
      chain = [...chain, { instanceId, effectId: id, kind: "tone", params: {}, bypassed: false }];
      log.push(`add ${id}`);
      return instanceId;
    },
    removeEffect: (instanceId: string) => {
      log.push(`remove ${instanceId}`);
      chain = chain.filter((e) => e.instanceId !== instanceId);
    },
    updateParameter: (instanceId: string, name: string, value: number | string | boolean) => {
      log.push(`set ${instanceId} ${name}=${value}`);
      chain = chain.map((e) => (e.instanceId === instanceId ? { ...e, params: { ...e.params, [name]: value } } : e));
    },
    toggleBypass: (instanceId: string) => {
      log.push(`bypass ${instanceId}`);
      chain = chain.map((e) => (e.instanceId === instanceId ? { ...e, bypassed: !e.bypassed } : e));
    },
  };
  return { handle: handle as unknown as EffectsLike, log, chain: () => chain };
}

describe("readEffects", () => {
  it("maps tone and custom entries, keeps numbers only, skips WAM plugins", () => {
    const { handle } = fakeHandle([], [
      { instanceId: "a", effectId: "reverb", kind: "tone", params: { decay: 2, wet: 0.3, mode: "x", on: true }, bypassed: false },
      { instanceId: "b", effectId: "wamthing", kind: "wam", params: {}, bypassed: false },
      { instanceId: "c", effectId: "eq3", kind: "custom", params: { low: -3 }, bypassed: true },
    ]);
    expect(readEffects(handle)).toEqual([
      { id: "a", type: "reverb", enabled: true, params: { decay: 2, wet: 0.3 } },
      { id: "c", type: "eq3", enabled: false, params: { low: -3 } },
    ]);
  });
});

describe("writeEffectsAsync", () => {
  const list: EffectDescriptor[] = [
    { id: "x1", type: "reverb", enabled: true, params: { decay: 3, wet: 0.4 } },
    { id: "x2", type: "nosuch", enabled: true, params: {} },
    { id: "x3", type: "feedbackDelay", enabled: false, params: { delayTime: 0.5, bad: Number.NaN } },
  ];

  it("clears, then adds in order, sets parameters, bypasses disabled, skips unknown types with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { handle, log } = fakeHandle(["nosuch"]);
    await writeEffectsAsync(handle, list);
    expect(log).toEqual(["clear", "add reverb", "set i1 decay=3", "set i1 wet=0.4", "add feedbackDelay", "set i2 delayTime=0.5", "bypass i2"]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("round-trips through readEffects (ids aside)", async () => {
    const { handle } = fakeHandle();
    await writeEffectsAsync(handle, [list[0], list[2]]);
    expect(readEffects(handle).map(({ type, enabled, params }) => ({ type, enabled, params }))).toEqual([
      { type: "reverb", enabled: true, params: { decay: 3, wet: 0.4 } },
      { type: "feedbackDelay", enabled: false, params: { delayTime: 0.5 } },
    ]);
  });

  it("an empty list just clears", async () => {
    const { handle, log } = fakeHandle();
    await writeEffectsAsync(handle, []);
    expect(log).toEqual(["clear"]);
  });

  it("a newer write cancels the older one and removes its late arrival", async () => {
    const { handle, log, chain } = fakeHandle();
    const first = writeEffectsAsync(handle, [list[0]]);
    const second = writeEffectsAsync(handle, [list[2]]);
    await Promise.all([first, second]);
    expect(log.filter((l) => l.startsWith("remove"))).toEqual(["remove i1"]);
    expect(chain().map((e) => e.effectId)).toEqual(["feedbackDelay"]);
  });
});
