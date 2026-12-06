import type { Plugin } from "vite";

/**
 * Unit 7 owns this file. It is the build-time seam that keeps the LGPL-derived
 * peak code out of the app (documentation: DAW build, LAB-169).
 *
 * What it must do (STUB: does nothing yet):
 * - In `@waveform-playlist/browser` (dist/index.mjs, version pinned in
 *   package.json) replace the text from the line `// src/workers/peaksWorker.ts`
 *   (inclusive) up to the SECOND `// src/hooks/useWaveformDataCache.ts` marker
 *   (exclusive) with `import { createPeaksWorker } from "<abs path>/src/daw/peaks/peaksWorker";`.
 *   That region holds `import WaveformData from "waveform-data"` and the
 *   library's own peaks worker; the hook after it only needs
 *   `createPeaksWorker()` returning `{ generate(job): Promise<WaveformData>,
 *   isTerminated(): boolean, terminate(): void }` (job: { id, channels:
 *   ArrayBuffer[], length, sampleRate, scale, bits, splitChannels }).
 * - Fail loudly (throw at build and at dev start) when the markers are missing
 *   or not in the expected order, i.e. when the pinned library changed.
 * - Work in dev and in the build. In dev the package is not pre-bundled
 *   (`optimizeDeps.exclude` in vite.config.mts) so this `transform` sees it.
 * - Never read or copy the replaced text into the repository.
 *
 * `waveform-data` itself is resolved by the npm override to
 * `vendor/waveform-data-mit`, so the LGPL package is never installed.
 */
export const PEAKS_REGION_START = "// src/workers/peaksWorker.ts";
export const PEAKS_REGION_END = "// src/hooks/useWaveformDataCache.ts";
export const PEAKS_REPLACEMENT_MODULE = "src/daw/peaks/peaksWorker";

export function dawPeaksSwap(): Plugin {
  return {
    name: "tts-daw-peaks-swap",
    enforce: "pre",
    transform() {
      return null; // unit 7
    },
  };
}
