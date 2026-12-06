// Unit 18 (effects) owns this file.
//
// Converts between the library's master effect chain (useDynamicEffects) and the
// project document's EffectDescriptor list.
//
// - Only built-in ("tone") and registered ("custom") effects are saved. A hosted
//   WAM plugin has no numeric parameters we could store, so it is left out.
// - Only numeric parameters are stored (EffectDescriptor.params is number-valued).
//   The curated effects of the panel have no others.
// - `type` is the library's effect id ("reverb", "feedbackDelay", "eq3" ...) and
//   a parameter name is the library's parameter name ("wet", "decay" ...).
// - Per-track effects are NOT handled here: the contract's EffectsHandle is the
//   master chain only (see the report of unit 18).
//
// The library import is type-only, so this file can be tested with a fake handle.
import type { EffectsHandle } from "../context";
import type { EffectDescriptor } from "../types";

/** What the bridge needs of the handle; the library's handle has all of it. */
export type EffectsLike = Pick<
  EffectsHandle,
  "effects" | "addEffect" | "removeEffect" | "updateParameter" | "toggleBypass" | "clearAllEffects"
>;

/** The master effects now in the library handle, as descriptors. */
export function readEffects(effects: EffectsLike): EffectDescriptor[] {
  const out: EffectDescriptor[] = [];
  for (const e of effects.effects.getSnapshot()) {
    if (e.kind === "wam") continue;
    const params: Record<string, number> = {};
    for (const [name, value] of Object.entries(e.params)) {
      if (typeof value === "number" && Number.isFinite(value)) params[name] = value;
    }
    out.push({ id: e.instanceId, type: e.effectId, enabled: !e.bypassed, params });
  }
  return out;
}

// A newer write cancels what an older one has not done yet (a project opened
// while the previous one was still being built).
const generation = new WeakMap<object, number>();

/**
 * Replace the library handle's master effects with these, and resolve when the
 * chain is built. A type the library does not know (or that fails to start) is
 * skipped with a console warning; the others still load.
 */
export async function writeEffectsAsync(effects: EffectsLike, list: EffectDescriptor[]): Promise<void> {
  const mine = (generation.get(effects) ?? 0) + 1;
  generation.set(effects, mine);
  effects.clearAllEffects();
  for (const d of list) {
    if (generation.get(effects) !== mine) return;
    let instanceId: string;
    try {
      instanceId = await effects.addEffect(d.type);
    } catch (err) {
      console.warn(`DAW: effect "${d.type}" skipped (${err instanceof Error ? err.message : String(err)})`);
      continue;
    }
    if (generation.get(effects) !== mine) {
      // Superseded while the effect was starting: the newer write already cleared the
      // chain, so this late arrival is removed.
      effects.removeEffect(instanceId);
      return;
    }
    for (const [name, value] of Object.entries(d.params ?? {})) {
      if (typeof value === "number" && Number.isFinite(value)) effects.updateParameter(instanceId, name, value);
    }
    if (!d.enabled) effects.toggleBypass(instanceId);
  }
}

/**
 * Replace the library handle's master effects with these. Returns at once; the
 * chain is built in the background, in order. Use writeEffectsAsync to wait.
 */
export function writeEffects(effects: EffectsLike, list: EffectDescriptor[]): void {
  void writeEffectsAsync(effects, list);
}
