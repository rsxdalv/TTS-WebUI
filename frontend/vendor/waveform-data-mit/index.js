// Unit 5 of the DAW build: the peak reader. MIT, written from the call sites of
// @waveform-playlist/browser and from our own peaks format (format.js, "DWP1").
// It replaces the LGPL `waveform-data` package through the npm override in
// frontend/package.json.
//
// What the library calls: WaveformData.create(buffer | json), .channel(i) with
// .min_array() / .max_array(), .slice({ startIndex, endIndex }),
// .resample({ scale }), and the properties bits, channels, length, duration,
// sample_rate, scale. Also supported: slice by time and resample by width.
//
// An instance never changes: slice and resample return new instances, so the
// results of channel() can be cached.

import { readPeaksHeader, PEAKS_HEADER_BYTES } from "./format.js";

function fail(message) {
  return new Error("waveform-data-mit: " + message);
}

function checkHeader(h) {
  const whole = (n) => Number.isInteger(n) && n >= 0;
  if (!whole(h.sample_rate)) throw fail("sample_rate must be a whole number");
  if (!whole(h.scale) || h.scale < 1) throw fail("scale must be a whole number of at least 1");
  if (!whole(h.length)) throw fail("length must be a whole number");
  if (!whole(h.channels) || h.channels < 1) throw fail("channels must be a whole number of at least 1");
  if (h.bits !== 8 && h.bits !== 16) throw fail("bits must be 8 or 16");
}

function newArray(bits, length) {
  return bits === 8 ? new Int8Array(length) : new Int16Array(length);
}

export default class WaveformData {
  /**
   * Read peaks: an ArrayBuffer (or a view on one) in the DWP1 binary format,
   * the JSON object of the same data, or that JSON as a string.
   */
  static create(source) {
    if (typeof source === "string") {
      try {
        source = JSON.parse(source);
      } catch {
        throw fail("the string is not JSON");
      }
    }
    if (source instanceof ArrayBuffer) {
      return fromBinary(new DataView(source));
    }
    if (ArrayBuffer.isView(source)) {
      return fromBinary(new DataView(source.buffer, source.byteOffset, source.byteLength));
    }
    if (source && typeof source === "object") {
      return fromJson(source);
    }
    throw fail("create() takes an ArrayBuffer, a JSON object or a JSON string");
  }

  /**
   * @param header {sample_rate, scale, length, channels, bits}
   * @param mins, maxs one Int8Array or Int16Array per channel, `length` long
   */
  constructor(header, mins, maxs) {
    this._sample_rate = header.sample_rate;
    this._scale = header.scale;
    this._length = header.length;
    this._channels = header.channels;
    this._bits = header.bits;
    this._mins = mins;
    this._maxs = maxs;
    this._views = new Array(header.channels);
  }

  get sample_rate() {
    return this._sample_rate;
  }
  get scale() {
    return this._scale;
  }
  get length() {
    return this._length;
  }
  get bits() {
    return this._bits;
  }
  get channels() {
    return this._channels;
  }
  /** Seconds. */
  get duration() {
    return this._sample_rate > 0 ? (this._length * this._scale) / this._sample_rate : 0;
  }

  /** The minimum and maximum of one channel, as plain number arrays. */
  channel(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this._channels) {
      throw new RangeError("waveform-data-mit: channel " + index + " does not exist");
    }
    let view = this._views[index];
    if (!view) {
      const mins = this._mins[index];
      const maxs = this._maxs[index];
      let minCache = null;
      let maxCache = null;
      view = {
        min_array: () => (minCache ??= Array.from(mins)),
        max_array: () => (maxCache ??= Array.from(maxs)),
      };
      this._views[index] = view;
    }
    return view;
  }

  /**
   * A coarser copy: `scale` (source samples per point) or `width` (points).
   * The scale cannot get finer than the data's own. Every new point holds the
   * lowest and highest value of the old points it overlaps, so a peak is never
   * lost at an edge that falls inside an old point.
   */
  resample(options = {}) {
    const total = this._length * this._scale; // source samples covered
    let scale;
    if (options.scale !== undefined) {
      scale = Math.round(options.scale);
    } else if (options.width !== undefined) {
      if (!(options.width >= 1)) throw fail("resample width must be at least 1");
      scale = Math.ceil(total / Math.floor(options.width));
    } else {
      throw fail("resample needs a scale or a width");
    }
    if (!Number.isFinite(scale) || scale < 1) throw fail("resample scale must be at least 1");
    if (scale < this._scale) throw fail("cannot resample to a finer scale (" + scale + " < " + this._scale + ")");
    if (scale === this._scale) return this;

    const length = Math.ceil(total / scale);
    const mins = [];
    const maxs = [];
    for (let c = 0; c < this._channels; c++) {
      const srcMin = this._mins[c];
      const srcMax = this._maxs[c];
      const outMin = newArray(this._bits, length);
      const outMax = newArray(this._bits, length);
      for (let j = 0; j < length; j++) {
        const from = Math.floor((j * scale) / this._scale);
        const to = Math.min(this._length, Math.ceil(((j + 1) * scale) / this._scale));
        let lo = srcMin[from];
        let hi = srcMax[from];
        for (let i = from + 1; i < to; i++) {
          if (srcMin[i] < lo) lo = srcMin[i];
          if (srcMax[i] > hi) hi = srcMax[i];
        }
        outMin[j] = lo;
        outMax[j] = hi;
      }
      mins.push(outMin);
      maxs.push(outMax);
    }
    return new WaveformData({ ...this._header(), scale, length }, mins, maxs);
  }

  /**
   * A part of the data: points [startIndex, endIndex), or the points that
   * cover [startTime, endTime) seconds. Out-of-range ends are clamped, so an
   * empty part has length 0.
   */
  slice(options = {}) {
    let start;
    let end;
    if (options.startIndex !== undefined || options.endIndex !== undefined) {
      start = options.startIndex ?? 0;
      end = options.endIndex ?? this._length;
    } else if (options.startTime !== undefined || options.endTime !== undefined) {
      const perPoint = this._scale / this._sample_rate; // seconds
      start = Math.floor((options.startTime ?? 0) / perPoint);
      end = options.endTime === undefined ? this._length : Math.ceil(options.endTime / perPoint);
    } else {
      throw fail("slice needs startIndex/endIndex or startTime/endTime");
    }
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw fail("slice limits must be numbers");
    start = Math.min(this._length, Math.max(0, Math.floor(start)));
    end = Math.min(this._length, Math.max(start, Math.ceil(end)));
    return new WaveformData(
      { ...this._header(), length: end - start },
      this._mins.map((a) => a.subarray(start, end)),
      this._maxs.map((a) => a.subarray(start, end)),
    );
  }

  _header() {
    return {
      sample_rate: this._sample_rate,
      scale: this._scale,
      length: this._length,
      channels: this._channels,
      bits: this._bits,
    };
  }
}

function fromBinary(view) {
  const h = readPeaksHeader(view);
  checkHeader(h);
  const width = h.bits / 8;
  const points = h.length * h.channels;
  if (view.byteLength < PEAKS_HEADER_BYTES + points * 2 * width) {
    throw fail("the peaks buffer is shorter than its header says");
  }
  const mins = [];
  const maxs = [];
  for (let c = 0; c < h.channels; c++) {
    mins.push(newArray(h.bits, h.length));
    maxs.push(newArray(h.bits, h.length));
  }
  const read = h.bits === 8 ? (o) => view.getInt8(o) : (o) => view.getInt16(o, true);
  let offset = PEAKS_HEADER_BYTES;
  for (let i = 0; i < h.length; i++) {
    for (let c = 0; c < h.channels; c++) {
      mins[c][i] = read(offset);
      maxs[c][i] = read(offset + width);
      offset += 2 * width;
    }
  }
  return new WaveformData(h, mins, maxs);
}

function fromJson(json) {
  if (json.version !== undefined && json.version !== 1) throw fail("unknown peaks JSON version " + json.version);
  const h = {
    sample_rate: json.sample_rate,
    scale: json.scale,
    length: json.length,
    channels: json.channels,
    bits: json.bits,
  };
  checkHeader(h);
  const data = json.data;
  if (!data || typeof data.length !== "number" || data.length < h.length * h.channels * 2) {
    throw fail("the peaks JSON has less data than its header says");
  }
  const mins = [];
  const maxs = [];
  for (let c = 0; c < h.channels; c++) {
    mins.push(newArray(h.bits, h.length));
    maxs.push(newArray(h.bits, h.length));
  }
  let k = 0;
  for (let i = 0; i < h.length; i++) {
    for (let c = 0; c < h.channels; c++) {
      mins[c][i] = data[k++];
      maxs[c][i] = data[k++];
    }
  }
  return new WaveformData(h, mins, maxs);
}
