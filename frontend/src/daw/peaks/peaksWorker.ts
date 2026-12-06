// Unit 6 (peak worker). The seam: vite-daw-peaks.mts swaps the library's own peaks worker for this module's createPeaksWorker.
// Output format: vendor/waveform-data-mit/format.js (DWP1). The main thread wraps the result with WaveformData.create(buffer).
import WaveformData from "waveform-data";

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

type Pending = { resolve: (d: WaveformData) => void; reject: (e: Error) => void };
type Reply = { id?: string; buffer?: ArrayBuffer; error?: string };

/**
 * A worker that turns decoded samples into peaks off the main thread. The
 * Worker is made on the first job. Answers are matched by job id. When the
 * Worker fails, or terminate() is called, every waiting job is rejected and
 * isTerminated() is true from then on (the caller makes a new one).
 */
export function createPeaksWorker(): PeaksWorker {
  const pending = new Map<string, Pending>();
  let worker: Worker | null = null;
  let terminated = false;

  const rejectAll = (error: Error) => {
    const all = [...pending.values()];
    pending.clear();
    for (const p of all) p.reject(error);
  };

  const stop = (error: Error) => {
    terminated = true;
    const w = worker;
    worker = null;
    if (w) {
      w.onmessage = null;
      w.onerror = null;
      w.onmessageerror = null;
      w.terminate();
    }
    rejectAll(error);
  };

  const start = (): Worker => {
    const w = new Worker(new URL("./peaks.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<Reply>) => {
      const { id, buffer, error } = e.data ?? {};
      const job = id === undefined ? undefined : pending.get(id);
      if (!job || id === undefined) return;
      pending.delete(id);
      if (error !== undefined || !buffer) {
        job.reject(new Error(error ?? "peaks worker answered without data"));
        return;
      }
      try {
        job.resolve(WaveformData.create(buffer));
      } catch (err) {
        job.reject(err instanceof Error ? err : new Error(String(err)));
      }
    };
    w.onerror = (e: ErrorEvent) => stop(new Error(e?.message ? `peaks worker failed: ${e.message}` : "peaks worker failed"));
    w.onmessageerror = () => stop(new Error("peaks worker sent a message that could not be read"));
    return w;
  };

  return {
    generate(job) {
      if (terminated) return Promise.reject(new Error("peaks worker was terminated"));
      if (pending.has(job.id)) return Promise.reject(new Error(`peaks job ${job.id} is already running`));
      return new Promise<WaveformData>((resolve, reject) => {
        try {
          worker ??= start();
          pending.set(job.id, { resolve, reject });
          worker.postMessage(job, job.channels);
        } catch (err) {
          pending.delete(job.id);
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    },
    isTerminated: () => terminated,
    terminate: () => stop(new Error("peaks worker was terminated")),
  };
}
