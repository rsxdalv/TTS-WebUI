// Unit 17 (track panel). Per-track strip rendered by Timeline inside the library's
// <WaveformTrackControls>, which renders its children once per track: useTrack()
// then gives this track's state and bound actions. Every mixer change is an undo
// step of the arrangement (a drag is one step: the changes share a gesture id).
// Pan law stays on 'auto': never 'stereo' (hard pan would double the level).
import { useRef, useState } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { Trash2 } from "lucide-react";
import { useTrack } from "@waveform-playlist/browser";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useDaw } from "../context";

/** Highest track volume on the slider (linear gain; above 1 boosts). */
export const VOLUME_MAX = 1.5;
const NAME_MAX = 80;

/** "75%". */
export function formatVolume(volume: number): string {
  return `${Math.round(volume * 100)}%`;
}

/** "C", "L40" or "R20". */
export function formatPan(pan: number): string {
  const n = Math.round(Math.abs(pan) * 100);
  if (n === 0) return "C";
  return `${pan < 0 ? "L" : "R"}${n}`;
}

/** A name from the rename field: trimmed and cut; null when nothing is left. */
export function cleanTrackName(raw: string): string | null {
  const name = raw.trim().slice(0, NAME_MAX).trim();
  return name === "" ? null : name;
}

let gestureCounter = 0;
const newGesture = () => `daw-track-${++gestureCounter}`;

interface MixSliderProps {
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  showRange: boolean;
  onChange(value: number): void;
  onCommit(): void;
  onReset(): void;
}

/** The slider of the app's kit (radix), but with the label on its thumb, which the kit's Slider cannot give. */
function MixSlider(p: MixSliderProps) {
  return (
    <SliderPrimitive.Root
      className="relative flex h-5 w-full touch-none select-none items-center"
      min={p.min}
      max={p.max}
      step={p.step}
      value={[p.value]}
      onValueChange={([v]) => p.onChange(v)}
      onValueCommit={p.onCommit}
      onDoubleClick={p.onReset}
      title="Double-click to reset"
    >
      <SliderPrimitive.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-secondary">
        <SliderPrimitive.Range className={cn("absolute h-full bg-primary", !p.showRange && "bg-transparent")} />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={p.label}
        aria-valuetext={p.valueText}
        className="block h-4 w-2 cursor-pointer rounded-sm border-2 border-primary bg-background ring-offset-background transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      />
    </SliderPrimitive.Root>
  );
}

/** Per-track strip rendered by Timeline inside the library's WaveformTrackControls: name, volume, pan, mute, solo, remove. */
export function TrackControls() {
  const track = useTrack();
  const { arrangement, markDirty } = useDaw();

  // While a slider is dragged the value shown is kept here, so it does not lag behind the mixer.
  const [dragVolume, setDragVolume] = useState<number | null>(null);
  const [dragPan, setDragPan] = useState<number | null>(null);
  const volumeGesture = useRef(newGesture());
  const panGesture = useRef(newGesture());

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const cancelled = useRef(false);
  const [confirming, setConfirming] = useState(false);

  const volume = dragVolume ?? track.volume;
  const pan = dragPan ?? track.pan;

  function startEdit() {
    cancelled.current = false;
    setDraft(track.name);
    setEditing(true);
  }

  function commitName() {
    if (cancelled.current) return;
    cancelled.current = true; // Enter, then the blur that follows it, must not rename twice
    setEditing(false);
    const name = cleanTrackName(draft);
    if (name && name !== track.name) {
      arrangement.updateTrack(track.id, (t) => ({ ...t, name }));
      markDirty();
    }
  }

  function remove() {
    setConfirming(false);
    arrangement.removeTrack(track.id); // an undo step
    markDirty();
  }

  function askRemove() {
    const clips = arrangement.getTracks().find((t) => t.id === track.id)?.clips.length ?? 0;
    if (clips === 0) remove();
    else setConfirming(true);
  }

  return (
    <div
      role="group"
      aria-label={`Track ${track.name}`}
      data-selected={track.isSelected}
      onClick={() => track.select()}
      className={cn(
        "flex w-full min-w-0 flex-col gap-1 overflow-hidden border-l-4 bg-card p-2 text-xs text-card-foreground",
        track.isSelected ? "border-primary" : "border-transparent"
      )}
    >
      <div className="flex min-w-0 items-center gap-1">
        {editing ? (
          <input
            autoFocus
            aria-label="Track name"
            maxLength={NAME_MAX}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={commitName}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation(); // keys typed here are not shortcuts (space, S ...)
              if (e.key === "Enter") commitName();
              else if (e.key === "Escape") {
                cancelled.current = true;
                setEditing(false);
              }
            }}
            className="h-6 min-w-0 flex-1 rounded border border-input bg-background px-1 text-xs"
          />
        ) : (
          <button
            type="button"
            title="Double-click to rename"
            onDoubleClick={startEdit}
            onKeyDown={(e) => {
              if (e.key === "F2") startEdit();
            }}
            className="min-w-0 flex-1 truncate text-left font-medium"
          >
            {track.name}
          </button>
        )}
        <Button
          type="button"
          size="sm"
          variant={track.muted ? "default" : "outline"}
          className="h-6 w-6 px-0 text-xs"
          aria-pressed={track.muted}
          aria-label={`Mute ${track.name}`}
          title={track.isRecording ? "Muted while recording" : "Mute"}
          disabled={track.isRecording}
          onClick={() => {
            track.setMuted(!track.muted);
            markDirty();
          }}
        >
          M
        </Button>
        <Button
          type="button"
          size="sm"
          variant={track.soloed ? "default" : "outline"}
          className="h-6 w-6 px-0 text-xs"
          aria-pressed={track.soloed}
          aria-label={`Solo ${track.name}`}
          title="Solo"
          onClick={() => {
            track.setSoloed(!track.soloed);
            markDirty();
          }}
        >
          S
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 w-6 px-0"
          aria-label={`Remove ${track.name}`}
          title="Remove track"
          onClick={(e) => {
            e.stopPropagation();
            askRemove();
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <span className="w-7 shrink-0 text-muted-foreground">Vol</span>
        <MixSlider
          label={`Volume of ${track.name}`}
          valueText={formatVolume(volume)}
          value={volume}
          min={0}
          max={VOLUME_MAX}
          step={0.01}
          showRange
          onChange={(v) => {
            setDragVolume(v);
            track.setVolume(v, { gesture: volumeGesture.current });
            markDirty();
          }}
          onCommit={() => {
            setDragVolume(null);
            volumeGesture.current = newGesture(); // the next change is a new undo step
          }}
          onReset={() => {
            track.setVolume(1);
            markDirty();
          }}
        />
        <span className="w-9 shrink-0 text-right tabular-nums">{formatVolume(volume)}</span>
      </div>

      <div className="flex items-center gap-2">
        <span className="w-7 shrink-0 text-muted-foreground">Pan</span>
        <MixSlider
          label={`Pan of ${track.name}`}
          valueText={formatPan(pan)}
          value={pan}
          min={-1}
          max={1}
          step={0.01}
          showRange={false}
          onChange={(v) => {
            setDragPan(v);
            track.setPan(v, { gesture: panGesture.current });
            markDirty();
          }}
          onCommit={() => {
            setDragPan(null);
            panGesture.current = newGesture();
          }}
          onReset={() => {
            track.setPan(0);
            markDirty();
          }}
        />
        <span className="w-9 shrink-0 text-right tabular-nums">{formatPan(pan)}</span>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>Remove "{track.name}"?</DialogTitle>
            <DialogDescription>
              The track and its clips leave the project. Undo (Ctrl+Z) brings them back.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={remove}>
              Remove track
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
