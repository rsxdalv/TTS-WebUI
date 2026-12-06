// Unit 6 (peak worker) owns this file. STUB from wave 0: the exported names and signatures are the contract.
// The seam: vite-daw-peaks.mts swaps the library's own peaks worker for this module's createPeaksWorker.
// Output format: vendor/waveform-data-mit/format.js (DWP1). The main thread wraps the result with WaveformData.create(buffer).
import type WaveformData from "waveform-data";

export interface PeaksJob {
  id: string;
  /** One transferred ArrayBuffer of Float32 samples per channel. */
  channels: ArrayBuffer[];
  length: number;
  sampleRate: number;
  /** Source samples per point. */
  scale: number;
  bits: 8 | 16;
  splitChannels: boolean;
}
export interface PeaksWorker {
  generate(job: PeaksJob): Promise<WaveformData>;
  isTerminated(): boolean;
  terminate(): void;
}
export function createPeaksWorker(): PeaksWorker { throw new Error("DAW unit 6: not implemented"); }
