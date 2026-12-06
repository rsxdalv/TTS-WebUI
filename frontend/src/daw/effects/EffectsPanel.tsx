// Unit 18 (effects) owns this file.
import { useState } from "react";
import { useActiveEffects, type ActiveEffect } from "@waveform-playlist/browser/tone";
import { useDaw } from "../context";

/** The effects offered in the "Add" list, in this order (those the library has). */
export const CURATED_EFFECTS = [
  "reverb",
  "feedbackDelay",
  "pingPongDelay",
  "chorus",
  "phaser",
  "tremolo",
  "eq3",
  "compressor",
  "distortion",
  "bitCrusher",
] as const;

function formatValue(value: number, step: number | undefined, unit: string | undefined): string {
  const decimals = step && step < 1 ? Math.min(3, Math.ceil(-Math.log10(step))) : 0;
  return `${value.toFixed(decimals)}${unit ? ` ${unit}` : ""}`;
}

/** Master effects: add, enable/bypass, remove, reorder, set parameters. Per-track effects are not offered. */
export function EffectsPanel() {
  const { effects, markDirty } = useDaw();
  const active = useActiveEffects(effects.effects);
  const [error, setError] = useState<string | null>(null);

  const available = CURATED_EFFECTS.map((id) => effects.availableEffects.find((d) => d.id === id)).filter(
    (d): d is NonNullable<typeof d> => d !== undefined
  );

  const add = (id: string) => {
    setError(null);
    effects.addEffect(id).then(
      () => markDirty(),
      (err: unknown) => setError(err instanceof Error ? err.message : String(err))
    );
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= active.length) return;
    effects.reorderEffects(from, to);
    markDirty();
  };

  return (
    <section aria-label="Master effects" className="flex flex-col gap-2 text-sm">
      <div className="flex items-center gap-2">
        <h2 className="font-semibold">Master effects</h2>
        <select
          aria-label="Add effect"
          className="rounded-md border bg-background px-2 py-1 text-sm"
          value=""
          onChange={(e) => {
            if (e.target.value) add(e.target.value);
          }}
        >
          <option value="">Add effect…</option>
          {available.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        {active.length > 0 && (
          <button
            type="button"
            className="rounded-md border px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
            onClick={() => {
              effects.clearAllEffects();
              markDirty();
            }}
          >
            Remove all
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {active.length === 0 && <p className="text-xs text-muted-foreground">No effects. They apply to the whole mix, and to the export.</p>}
      <ul className="flex flex-wrap gap-2">
        {active.map((fx: ActiveEffect, index: number) => (
          <li key={fx.instanceId} className="flex w-64 flex-col gap-1 rounded-md border bg-card p-2">
            <div className="flex items-center gap-1">
              <label className="flex flex-1 items-center gap-1 font-medium">
                <input
                  type="checkbox"
                  aria-label={`${fx.definition.name} on`}
                  checked={!fx.bypassed}
                  onChange={() => {
                    effects.toggleBypass(fx.instanceId);
                    markDirty();
                  }}
                />
                {fx.definition.name}
              </label>
              <button type="button" aria-label="Move earlier" disabled={index === 0} className="px-1 disabled:opacity-30" onClick={() => move(index, index - 1)}>
                ↑
              </button>
              <button
                type="button"
                aria-label="Move later"
                disabled={index === active.length - 1}
                className="px-1 disabled:opacity-30"
                onClick={() => move(index, index + 1)}
              >
                ↓
              </button>
              <button
                type="button"
                aria-label={`Remove ${fx.definition.name}`}
                className="px-1 text-muted-foreground hover:text-foreground"
                onClick={() => {
                  effects.removeEffect(fx.instanceId);
                  markDirty();
                }}
              >
                ✕
              </button>
            </div>
            {fx.definition.parameters
              .filter((p) => p.type === "number")
              .map((p) => {
                const raw = fx.params[p.name];
                const value = typeof raw === "number" ? raw : typeof p.default === "number" ? p.default : 0;
                return (
                  <label key={p.name} className="grid grid-cols-[5rem_1fr_4.5rem] items-center gap-2 text-xs">
                    <span className="truncate text-muted-foreground">{p.label}</span>
                    <input
                      type="range"
                      aria-label={`${fx.definition.name} ${p.label}`}
                      min={p.min ?? 0}
                      max={p.max ?? 1}
                      step={p.step ?? 0.01}
                      value={value}
                      disabled={fx.bypassed}
                      onChange={(e) => {
                        effects.updateParameter(fx.instanceId, p.name, Number(e.target.value));
                        markDirty();
                      }}
                    />
                    <span className="text-right tabular-nums">{formatValue(value, p.step, p.unit)}</span>
                  </label>
                );
              })}
          </li>
        ))}
      </ul>
    </section>
  );
}
