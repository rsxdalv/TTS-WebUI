// Owned by unit 5 (peak reader). Stub signatures: the members of waveform-data
// that @waveform-playlist/browser calls, from its call sites. Unit 5 checks
// them against those call sites (not against the LGPL package) and may add
// members the call sites need; it keeps the names.
import type { PeaksHeader } from "./format";

export interface PeaksJson extends PeaksHeader {
  version: 1;
  data: number[];
}
export interface WaveformDataChannel {
  min_array(): number[];
  max_array(): number[];
}
export interface ResampleOptions { width?: number; scale?: number }
export interface SliceOptions {
  startTime?: number; endTime?: number; startIndex?: number; endIndex?: number;
}
export default class WaveformData {
  static create(source: ArrayBuffer | PeaksJson): WaveformData;
  readonly sample_rate: number;
  readonly scale: number;
  readonly length: number;
  readonly bits: 8 | 16;
  readonly channels: number;
  /** Seconds. */
  readonly duration: number;
  channel(index: number): WaveformDataChannel;
  resample(options: ResampleOptions): WaveformData;
  slice(options: SliceOptions): WaveformData;
}
