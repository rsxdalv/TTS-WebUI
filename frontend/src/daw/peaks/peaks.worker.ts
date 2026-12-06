// Unit 6 (peak worker). Worker entry: receives a PeaksJob, answers
// { id, buffer } (the buffer transferred) or { id, error }.
import { generatePeaks } from "./generate";
import type { PeaksJob } from "./peaksWorker";

type WorkerScope = {
  onmessage: ((e: MessageEvent<PeaksJob>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};
const scope = self as unknown as WorkerScope;

scope.onmessage = (e) => {
  const id = e.data?.id;
  try {
    const buffer = generatePeaks(e.data);
    scope.postMessage({ id, buffer }, [buffer]);
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};

export {};
