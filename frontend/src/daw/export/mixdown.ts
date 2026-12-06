// Unit 11 (mixdown and export) owns this file.
import { useCallback, useRef } from "react";
import { useExportWav } from "@waveform-playlist/browser/tone";
import { useDaw } from "../context";
import {
  DEFAULT_TAIL_SECONDS, assertRenderable, trackStatesOf, withMasterVolume, withTailTrack,
} from "./mixdownCore";
import type { MixdownResult } from "./mixdownCore";

export * from "./mixdownCore";

/**
 * Inside the DAW page. Renders the project to a WAV with the library's
 * exportWav and the master effects: adds the silent stereo track so an
 * all-mono project exports stereo and effect tails (tailSeconds, default 3)
 * are kept, and applies the master volume inside the effects function.
 */
export function useMixdown(): {
  mixdown(options?: { tailSeconds?: number }): Promise<MixdownResult>;
  isExporting: boolean;
} {
  const { arrangement, effects, master } = useDaw();
  const { exportWav, isExporting } = useExportWav();
  // Read at the moment of the export, not when the callback was made.
  const live = useRef({ arrangement, effects, master, exportWav });
  live.current = { arrangement, effects, master, exportWav };

  const mixdown = useCallback(async (options?: { tailSeconds?: number }): Promise<MixdownResult> => {
    const { arrangement, effects, master, exportWav } = live.current;
    const tracks = arrangement.getTracks();
    assertRenderable(tracks);
    const base = trackStatesOf(tracks, arrangement.getMixer());
    const withTail = withTailTrack(tracks, base, options?.tailSeconds ?? DEFAULT_TAIL_SECONDS);
    const result = await exportWav(withTail.tracks, withTail.states, {
      autoDownload: false,
      effectsFunction: withMasterVolume(effects.createOfflineEffectsFunction(), master.volume),
    });
    return { blob: result.blob, duration: result.duration, sampleRate: result.audioBuffer.sampleRate };
  }, []);

  return { mixdown, isExporting };
}
