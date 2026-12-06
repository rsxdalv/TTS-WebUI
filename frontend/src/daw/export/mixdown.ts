// Unit 11 (mixdown and export) owns this file. STUB from wave 0: the exported names and signatures are the contract.
export interface MixdownResult {
  blob: Blob;
  duration: number;
  sampleRate: number;
}

/**
 * Inside the DAW page. Renders the project to a WAV with the library's
 * exportWav and the master effects: adds the silent stereo track so an
 * all-mono project exports stereo and effect tails (tailSeconds, default 3)
 * are kept, and applies the master volume inside the effects function.
 */
export function useMixdown(): {
  mixdown(options?: { tailSeconds?: number }): Promise<MixdownResult>;
  isExporting: boolean;
} { throw new Error("DAW unit 11: not implemented"); }
