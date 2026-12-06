import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("waveform-data", () => ({ default: { create: (b: unknown) => ({ made: b }) } }));

import { createPeaksWorker, type PeaksJob } from "./peaksWorker";

class FakeWorker {
  static last: FakeWorker | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message?: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  posted: PeaksJob[] = [];
  terminated = false;
  constructor() { FakeWorker.last = this; }
  postMessage(job: PeaksJob) { this.posted.push(job); }
  terminate() { this.terminated = true; }
  answer(data: unknown) { this.onmessage?.({ data }); }
}

const job = (id: string): PeaksJob => ({ id, channels: [new ArrayBuffer(8)], length: 2, sampleRate: 48000, scale: 1, bits: 16, splitChannels: false });

beforeEach(() => { FakeWorker.last = null; vi.stubGlobal("Worker", FakeWorker); });
afterEach(() => vi.unstubAllGlobals());

describe("createPeaksWorker", () => {
  it("makes the Worker on the first job and matches answers by id", async () => {
    const w = createPeaksWorker();
    expect(FakeWorker.last).toBeNull();
    const a = w.generate(job("a"));
    const b = w.generate(job("b"));
    const buf = new ArrayBuffer(24);
    FakeWorker.last!.answer({ id: "b", buffer: buf });
    FakeWorker.last!.answer({ id: "a", buffer: buf });
    expect(await b).toEqual({ made: buf });
    expect(await a).toEqual({ made: buf });
    expect(FakeWorker.last!.posted.map((j) => j.id)).toEqual(["a", "b"]);
  });

  it("rejects a job the worker answered with an error, and leaves the others", async () => {
    const w = createPeaksWorker();
    const a = w.generate(job("a"));
    const b = w.generate(job("b"));
    FakeWorker.last!.answer({ id: "a", error: "bad" });
    await expect(a).rejects.toThrow("bad");
    FakeWorker.last!.answer({ id: "b", buffer: new ArrayBuffer(24) });
    await expect(b).resolves.toBeTruthy();
    expect(w.isTerminated()).toBe(false);
  });

  it("rejects a duplicate id", async () => {
    const w = createPeaksWorker();
    void w.generate(job("a")).catch(() => {});
    await expect(w.generate(job("a"))).rejects.toThrow(/already running/);
  });

  it("rejects every waiting job and ends when the Worker fails", async () => {
    const w = createPeaksWorker();
    const a = w.generate(job("a"));
    const b = w.generate(job("b"));
    FakeWorker.last!.onerror?.({ message: "boom" });
    await expect(a).rejects.toThrow(/boom/);
    await expect(b).rejects.toThrow(/boom/);
    expect(w.isTerminated()).toBe(true);
    expect(FakeWorker.last!.terminated).toBe(true);
    await expect(w.generate(job("c"))).rejects.toThrow(/terminated/);
  });

  it("rejects waiting jobs on terminate()", async () => {
    const w = createPeaksWorker();
    const a = w.generate(job("a"));
    w.terminate();
    await expect(a).rejects.toThrow(/terminated/);
    expect(w.isTerminated()).toBe(true);
    w.terminate();
  });

  it("rejects when the Worker cannot be made", async () => {
    vi.stubGlobal("Worker", class { constructor() { throw new Error("no workers"); } });
    const w = createPeaksWorker();
    await expect(w.generate(job("a"))).rejects.toThrow("no workers");
  });
});
