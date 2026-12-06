// Unit 16 (fades). Drag handles for the fade-in and fade-out of every clip.
//
// The library draws the fade curves but has no handle, and `<WaveformTracks>`
// renders only its marker children, so this component draws nothing in place.
// It finds each clip's element in the page (ui-components marks it
// `data-clip-container`, with the clip's drag header `data-clip-id` inside) and
// portals one handle per side into it, so the handle follows the clip's own
// position, width and row without any layout arithmetic of ours. The pixel
// width of a fade is its seconds over the zoom: `samplesPerPixel / sampleRate`.
//
// Mount it anywhere inside the library's providers (Timeline puts it beside
// the tracks, inside WaveformRoot; NOT as a child of WaveformTracks, which does
// not render it). It needs `<ClipInteractionProvider>` above: without it a clip
// has no drag header, so no clip id in the page, and no handles are drawn.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useArrangementTracks, useAudioSettings, useZoom } from "@waveform-playlist/browser";
import { useDaw } from "../context";
import type { Arrangement } from "../context";
import { fadeFromDrag, fadeWidthPx, maxFade, nextFade, type FadeSide } from "./fadeMath";

const CLIP_SELECTOR = "[data-clip-container]:not([data-clip-placeholder])";
/** Under the clip header (22 px in the library), above the trim edge and the header. */
const TOP_PX = 24;
const HANDLE_PX = 12;
/** A press that moves less than this is a click, not an edit. */
const DRAG_THRESHOLD_PX = 2;
const HANDLE_CLASS = "daw-fade-handle";

/** The clip elements in the page by clip id. Exported for the tests. */
export function scanClipElements(root: ParentNode = document): Map<string, HTMLElement> {
  const out = new Map<string, HTMLElement>();
  root.querySelectorAll<HTMLElement>(CLIP_SELECTOR).forEach((el) => {
    // The trim edges carry data-clip-id too (with data-boundary-edge); the header does not.
    const id = el.querySelector<HTMLElement>("[data-clip-id]:not([data-boundary-edge])")?.getAttribute("data-clip-id");
    if (id) out.set(id, el);
  });
  return out;
}

function sameElements(a: Map<string, HTMLElement>, b: Map<string, HTMLElement>): boolean {
  if (a.size !== b.size) return false;
  for (const [id, el] of a) if (b.get(id) !== el) return false;
  return true;
}

/** The clip elements, kept up to date as the library adds, moves and removes them. */
function useClipElements(rescanKey: unknown): Map<string, HTMLElement> {
  const [elements, setElements] = useState<Map<string, HTMLElement>>(() => new Map());
  const frame = useRef(0);

  useEffect(() => {
    const scan = () => {
      frame.current = 0;
      const next = scanClipElements();
      setElements((prev) => (sameElements(prev, next) ? prev : next));
    };
    const schedule = () => {
      if (!frame.current) frame.current = requestAnimationFrame(scan);
    };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, []);

  // A change of tracks or zoom can replace the elements before the observer
  // has run; look again after it.
  useEffect(() => {
    const next = scanClipElements();
    setElements((prev) => (sameElements(prev, next) ? prev : next));
  }, [rescanKey]);

  return elements;
}

interface HandleProps {
  side: FadeSide;
  arrangement: Arrangement;
  trackId: string;
  clipId: string;
  seconds: number;
  samplesPerPixel: number;
  sampleRate: number;
  markDirty(): void;
}

function FadeHandle(props: HandleProps) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;

  // The drag is wired with native listeners: a native stopPropagation keeps
  // the press away from the library's own pointer handlers on the ancestors
  // (selection drag, playhead click), which a synthetic one would not.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    interface Drag {
      pointerId: number;
      x0: number;
      start: number;
      max: number;
      began: boolean;
      owns: boolean;
    }
    let drag: Drag | null = null;

    const finish = (commit: boolean) => {
      const d = drag;
      if (!d) return;
      drag = null;
      window.removeEventListener("keydown", onKey, true);
      try {
        el.releasePointerCapture(d.pointerId);
      } catch {
        /* already released */
      }
      const { arrangement, markDirty } = live.current;
      if (d.began) {
        if (commit) {
          if (d.owns) arrangement.commitTransaction();
          markDirty();
        } else if (d.owns) {
          arrangement.abortTransaction();
        }
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      }
    };

    const onDown = (e: PointerEvent) => {
      e.stopPropagation();
      if (e.button !== 0 || drag) return;
      e.preventDefault();
      const p = live.current;
      const clip = p.arrangement.getTracks().find((t) => t.id === p.trackId)?.clips.find((c) => c.id === p.clipId);
      if (!clip) return;
      const own = p.side === "in" ? clip.fadeIn : clip.fadeOut;
      const other = p.side === "in" ? clip.fadeOut : clip.fadeIn;
      drag = {
        pointerId: e.pointerId,
        x0: e.clientX,
        start: own?.duration ?? 0,
        max: maxFade(clip.duration ?? 0, other?.duration ?? 0),
        began: false,
        owns: false,
      };
      el.setPointerCapture(e.pointerId);
      window.addEventListener("keydown", onKey, true);
    };

    const onMove = (e: PointerEvent) => {
      const d = drag;
      if (!d || e.pointerId !== d.pointerId) return;
      e.stopPropagation();
      const dx = e.clientX - d.x0;
      if (!d.began && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
      const p = live.current;
      const seconds = fadeFromDrag(p.side, d.start, dx, p.samplesPerPixel, p.sampleRate, d.max);
      if (!d.began) {
        d.began = true;
        // One undo step for the whole drag; join a transaction someone else has open.
        d.owns = !p.arrangement.inTransaction;
        if (d.owns) p.arrangement.beginTransaction();
      }
      const key = p.side === "in" ? "fadeIn" : "fadeOut";
      p.arrangement.updateTrack(p.trackId, (track) => ({
        ...track,
        clips: track.clips.map((c) => (c.id === p.clipId ? { ...c, [key]: nextFade(seconds, c[key]) } : c)),
      }));
    };

    const stop = (e: Event) => e.stopPropagation();
    const onUp = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.pointerId) {
        e.stopPropagation();
        finish(true);
      }
    };
    const onCancel = () => finish(true);

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    el.addEventListener("lostpointercapture", onCancel);
    el.addEventListener("mousedown", stop);
    el.addEventListener("click", stop);
    el.addEventListener("dblclick", stop);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("lostpointercapture", onCancel);
      el.removeEventListener("mousedown", stop);
      el.removeEventListener("click", stop);
      el.removeEventListener("dblclick", stop);
      finish(false);
    };
  }, []);

  const px = Math.max(HANDLE_PX / 2, fadeWidthPx(props.seconds, props.samplesPerPixel, props.sampleRate));
  const label = `Fade ${props.side === "in" ? "in" : "out"}: ${props.seconds.toFixed(2)} s`;
  return (
    <div
      ref={ref}
      className={HANDLE_CLASS}
      data-daw-fade-handle={props.side}
      title={`${label} (drag to change, Esc cancels)`}
      aria-label={label}
      role="slider"
      aria-valuenow={Math.round(props.seconds * 1000) / 1000}
      aria-valuemin={0}
      style={{
        position: "absolute",
        top: TOP_PX,
        [props.side === "in" ? "left" : "right"]: px,
        transform: `translateX(${props.side === "in" ? "-50%" : "50%"})`,
        width: HANDLE_PX,
        height: HANDLE_PX,
        borderRadius: "50%",
        background: "#fff",
        boxShadow: "0 0 0 1px rgba(0,0,0,0.65)",
        opacity: props.seconds > 0 ? 0.95 : 0.6,
        cursor: "ew-resize",
        zIndex: 130,
        // The clip container ignores the pointer so clicks reach the playhead; the handle must not.
        pointerEvents: "auto",
        touchAction: "none",
      }}
    />
  );
}

/** Drag handles for fade in and out; Timeline mounts it beside the tracks, inside WaveformRoot. */
export function FadeHandles() {
  const { arrangement, markDirty } = useDaw();
  const tracks = useArrangementTracks(arrangement);
  const { samplesPerPixel } = useZoom();
  const { sampleRate } = useAudioSettings();
  const elements = useClipElements(tracks);

  const portals: ReactNode[] = [];
  for (const track of tracks) {
    for (const clip of track.clips) {
      const el = elements.get(clip.id);
      if (!el || !el.isConnected) continue;
      for (const side of ["in", "out"] as const) {
        portals.push(
          createPortal(
            <FadeHandle
              side={side}
              arrangement={arrangement}
              trackId={track.id}
              clipId={clip.id}
              seconds={(side === "in" ? clip.fadeIn : clip.fadeOut)?.duration ?? 0}
              samplesPerPixel={samplesPerPixel}
              sampleRate={sampleRate}
              markDirty={markDirty}
            />,
            el,
            `${clip.id}:${side}`,
          ),
        );
      }
    }
  }
  return <>{portals}</>;
}
