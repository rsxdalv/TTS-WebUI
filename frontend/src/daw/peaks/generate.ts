// Unit 6 (peak worker). Pure peak generation: samples in, a DWP1 buffer out
// (format: vendor/waveform-data-mit/format.js). Runs inside the worker, and is
// plain enough to be tested without one.
import { PEAKS_HEADER_BYTES, writePeaksHeader } from "../../../vendor/waveform-data-mit/format.js";
import type { PeaksJob } from "./peaksWorker";

/**
 * One point per `scale` source samples, holding the lowest and the highest
 * sample of that window, as int8 or int16 (full scale = +/-(2^(bits-1)-1)).
 *
 * With `splitChannels` every source channel gets its own min/max pair per
 * point; without it the channels are averaged sample by sample first and the
 * result has one channel. The last point covers a shorter window when `length`
 * is not a multiple of `scale`. `length` is limited to what the channel
 * buffers really hold.
 */
export function generatePeaks(job: PeaksJob): ArrayBuffer {
  const { sampleRate, scale, bits, splitChannels } = job;
  if (!Number.isInteger(scale) || scale < 1) throw new Error("peaks: scale must be a whole number of samples, 1 or more");
  if (bits !== 8 && bits !== 16) throw new Error("peaks: bits must be 8 or 16");
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) throw new Error("peaks: invalid sample rate");
  if (!job.channels || job.channels.length === 0) throw new Error("peaks: no channels");

  const source = job.channels.map((b) => new Float32Array(b));
  let length = Math.max(0, Math.floor(job.length));
  for (const c of source) length = Math.min(length, c.length);

  const outChannels = splitChannels ? source.length : 1;
  const points = Math.ceil(length / scale);
  const bytes = bits / 8;
  const full = (1 << (bits - 1)) - 1;

  const out = new ArrayBuffer(PEAKS_HEADER_BYTES + points * outChannels * 2 * bytes);
  const view = new DataView(out);
  writePeaksHeader(view, { sample_rate: sampleRate, scale, length: points, channels: outChannels, bits });

  const quantize = (v: number): number => {
    const q = Math.round(v * full);
    return q > full ? full : q < -full ? -full : q;
  };
  const put = bits === 8
    ? (at: number, v: number) => view.setInt8(at, v)
    : (at: number, v: number) => view.setInt16(at, v, true);

  const mix = !splitChannels && source.length > 1;
  const inv = 1 / source.length;
  let at = PEAKS_HEADER_BYTES;

  for (let p = 0; p < points; p++) {
    const from = p * scale;
    const to = Math.min(length, from + scale);
    for (let c = 0; c < outChannels; c++) {
      let min = Infinity;
      let max = -Infinity;
      if (mix) {
        for (let i = from; i < to; i++) {
          let s = 0;
          for (let k = 0; k < source.length; k++) s += source[k][i];
          s *= inv;
          if (s < min) min = s;
          if (s > max) max = s;
        }
      } else {
        const data = source[c];
        for (let i = from; i < to; i++) {
          const s = data[i];
          if (s < min) min = s;
          if (s > max) max = s;
        }
      }
      // NaN samples never win a comparison, so a window of them stays silent.
      if (min === Infinity) min = 0;
      if (max === -Infinity) max = 0;
      put(at, quantize(min));
      put(at + bytes, quantize(max));
      at += 2 * bytes;
    }
  }
  return out;
}
