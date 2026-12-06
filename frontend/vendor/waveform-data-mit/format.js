// The peaks format of the DAW (our own; "DWP1"). Shared by the peak worker
// (src/daw/peaks, writes it) and the reader (index.js, reads it). Contract
// file: nobody edits it in wave 1.
//
// Binary, little-endian. Header, 24 bytes:
//    0  u32  magic 0x31505744 ("DWP1" as bytes 44 57 50 31)
//    4  u32  sample_rate     Hz of the source audio
//    8  u32  scale           source samples per point (samples_per_pixel)
//   12  u32  length          points per channel
//   16  u32  channels        1 or 2 (more is allowed)
//   20  u32  bits            8 or 16: the width of each min and max
// Then length * channels pairs, point-major: for point i, for channel c:
// min, max, each an int8 or int16 (little-endian), full scale = +/-(2^(bits-1)-1)
// of the source's -1..1.
//
// JSON form (what create() also accepts as an object):
//   { version: 1, sample_rate, scale, length, channels, bits, data: number[] }
// with data in the same order as the binary body.

export const PEAKS_MAGIC = 0x31505744;
export const PEAKS_HEADER_BYTES = 24;

/** Write the header into the first 24 bytes of `view`. */
export function writePeaksHeader(view, h) {
  view.setUint32(0, PEAKS_MAGIC, true);
  view.setUint32(4, h.sample_rate, true);
  view.setUint32(8, h.scale, true);
  view.setUint32(12, h.length, true);
  view.setUint32(16, h.channels, true);
  view.setUint32(20, h.bits, true);
}

/** Read the header; throws on a wrong magic or a width other than 8 or 16. */
export function readPeaksHeader(view) {
  if (view.byteLength < PEAKS_HEADER_BYTES || view.getUint32(0, true) !== PEAKS_MAGIC) {
    throw new Error("not a DWP1 peaks buffer");
  }
  const h = {
    sample_rate: view.getUint32(4, true),
    scale: view.getUint32(8, true),
    length: view.getUint32(12, true),
    channels: view.getUint32(16, true),
    bits: view.getUint32(20, true),
  };
  if (h.bits !== 8 && h.bits !== 16) throw new Error("DWP1: bits must be 8 or 16");
  return h;
}
