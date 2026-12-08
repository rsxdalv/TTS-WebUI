import { useEffect, useRef, useState } from "react";
import type WaveSurfer from "wavesurfer.js";
import RegionsPlugin from "wavesurfer.js/dist/plugins/regions.js";

type Part = { start: number; end: number };

/**
 * A draggable selection on the player's waveform. The regions plugin is added
 * when trimming starts, so players that never trim do not carry it.
 */
export const useTrim = (wavesurfer: WaveSurfer | null) => {
  const regions = useRef<RegionsPlugin | null>(null);
  const [selection, setSelection] = useState<Part | null>(null);

  // A new clip has a new wavesurfer, which took the old plugin with it.
  useEffect(() => {
    regions.current = null;
    setSelection(null);
  }, [wavesurfer]);

  const start = () => {
    const duration = wavesurfer?.getDuration();
    if (!wavesurfer || !duration) return;
    if (!regions.current) {
      const plugin = wavesurfer.registerPlugin(RegionsPlugin.create());
      plugin.on("region-updated", (r) =>
        setSelection({ start: r.start, end: r.end })
      );
      plugin.on("region-clicked", (r, e) => {
        e.stopPropagation(); // not a seek
        r.play();
      });
      regions.current = plugin;
    }
    regions.current.clearRegions();
    const part = { start: duration / 4, end: (duration * 3) / 4 };
    regions.current.addRegion({ ...part, color: "rgba(78, 158, 196, 0.25)" });
    setSelection(part);
  };

  const stop = () => {
    regions.current?.clearRegions();
    setSelection(null);
  };

  return { selection, start, stop };
};
