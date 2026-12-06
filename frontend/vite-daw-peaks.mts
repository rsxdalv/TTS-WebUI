import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

/**
 * The build-time seam that keeps the LGPL-derived peak code out of the app
 * (documentation: DAW build, LAB-169).
 *
 * In `@waveform-playlist/browser` (dist/index.mjs, version pinned in
 * package.json) the text from the line `// src/workers/peaksWorker.ts`
 * (inclusive) up to the SECOND `// src/hooks/useWaveformDataCache.ts` marker
 * (exclusive) is replaced with an import of our own `createPeaksWorker`
 * (src/daw/peaks/peaksWorker.ts, MIT, written separately). That region holds
 * `import WaveformData from "waveform-data"` and the library's own peaks worker;
 * the hook after it only needs `createPeaksWorker()` returning
 * `{ generate(job): Promise<WaveformData>, isTerminated(): boolean, terminate(): void }`
 * (job: { id, channels: ArrayBuffer[], length, sampleRate, scale, bits, splitChannels }).
 *
 * The region is cut by marker position only: its text is never read, printed or
 * copied here. When the pinned library changes and the markers are missing, not
 * unique or out of order, the transform throws, in the build and in dev.
 *
 * Dev: the package is excluded from `optimizeDeps` (vite.config.mts), so Vite
 * serves it from node_modules as ESM and this `transform` sees it.
 *
 * `waveform-data` itself (still imported once outside the region, for the
 * optional `.dat` loader) is resolved by the npm override to
 * `vendor/waveform-data-mit`, so the LGPL package is never installed.
 */
export const PEAKS_REGION_START = "// src/workers/peaksWorker.ts";
export const PEAKS_REGION_END = "// src/hooks/useWaveformDataCache.ts";
export const PEAKS_REPLACEMENT_MODULE = "src/daw/peaks/peaksWorker";

/** The module whose text is rewritten, with or without a `?query` after it. */
const LIBRARY_ENTRY = /[\\/]@waveform-playlist[\\/]browser[\\/]dist[\\/]index\.mjs$/;

/** Positions (character indexes) of a marker line, which must stand alone on its line. */
function markerPositions(code: string, marker: string): number[] {
  const escaped = marker.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const re = new RegExp(`^${escaped}[ \\t]*\\r?$`, "gm");
  const found: number[] = [];
  for (let m = re.exec(code); m; m = re.exec(code)) found.push(m.index);
  return found;
}

const WHAT_TO_DO =
  "The pinned @waveform-playlist/browser changed. Check the markers in vite-daw-peaks.mts against the new " +
  "dist/index.mjs, and keep the LGPL-derived peaks code out of the app (LAB-169).";

/**
 * Replaces the region between the markers with an import of `replacementPath`.
 * Throws when the markers are not exactly as expected:
 * - the start marker appears exactly once;
 * - the end marker appears exactly twice, the first before the start marker
 *   (the section header of the hook) and the second after it.
 */
export function swapPeaksRegion(code: string, replacementPath: string): string {
  const starts = markerPositions(code, PEAKS_REGION_START);
  if (starts.length !== 1) {
    throw new Error(
      `DAW peaks swap: expected the line "${PEAKS_REGION_START}" exactly once, found ${starts.length}. ${WHAT_TO_DO}`,
    );
  }
  const ends = markerPositions(code, PEAKS_REGION_END);
  if (ends.length !== 2 || !(ends[0] < starts[0] && starts[0] < ends[1])) {
    throw new Error(
      `DAW peaks swap: expected the line "${PEAKS_REGION_END}" twice, once before and once after ` +
        `"${PEAKS_REGION_START}", found ${ends.length} (at ${ends.join(", ") || "none"}). ${WHAT_TO_DO}`,
    );
  }
  const spec = JSON.stringify(replacementPath.replace(/\\/g, "/"));
  const replacement =
    `// src/workers/peaksWorker.ts (replaced by the app: vite-daw-peaks.mts)\n` +
    `import { createPeaksWorker } from ${spec};\n\n`;
  return code.slice(0, starts[0]) + replacement + code.slice(ends[1]);
}

/** Absolute path of our replacement module, as an import specifier. */
function replacementPath(): string {
  return fileURLToPath(new URL(`./${PEAKS_REPLACEMENT_MODULE}.ts`, import.meta.url));
}

export function dawPeaksSwap(): Plugin {
  return {
    name: "tts-daw-peaks-swap",
    enforce: "pre",
    transform(code, id) {
      if (!LIBRARY_ENTRY.test(id.split("?")[0])) return null;
      return { code: swapPeaksRegion(code, replacementPath()), map: null };
    },
  };
}

/**
 * Text that must not be in what the app ships. Names of the library's own
 * worker functions, the LGPL package's file name and the licence's words.
 */
export const LGPL_FINGERPRINTS: readonly string[] = [
  "waveform-data.js",
  "calculateWaveformDataLength",
  "generateWaveformData",
  "GNU Lesser General Public License",
  "LGPL",
];

/** The fingerprints found in `text` (empty when it is clean). */
export function findLgplCode(text: string): string[] {
  return LGPL_FINGERPRINTS.filter((f) => text.includes(f));
}

/** Throws when a built bundle (its text) holds any of the fingerprints. */
export function assertNoLgplCode(text: string, name = "the bundle"): void {
  const found = findLgplCode(text);
  if (found.length > 0) {
    throw new Error(`${name} still holds LGPL-derived code: ${found.map((f) => JSON.stringify(f)).join(", ")}.`);
  }
}
