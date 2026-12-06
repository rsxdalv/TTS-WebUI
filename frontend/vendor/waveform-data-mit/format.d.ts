export interface PeaksHeader {
  sample_rate: number;
  /** Source samples per point. */
  scale: number;
  /** Points per channel. */
  length: number;
  channels: number;
  bits: 8 | 16;
}
export const PEAKS_MAGIC: number;
export const PEAKS_HEADER_BYTES: number;
export function writePeaksHeader(view: DataView, h: PeaksHeader): void;
export function readPeaksHeader(view: DataView): PeaksHeader;
