// Unit 9 (project file <-> arrangement state) owns this file. STUB from wave 0: the exported names and signatures are the contract.
import type { Arrangement } from "../context";
import type { DocTrack, ProjectDoc } from "../types";

/** A new empty document (version 1, master volume 1, no tracks, sampleRate 48000 unless given). */
export function emptyProject(id: string, name?: string, sampleRate?: number): ProjectDoc { throw new Error("DAW unit 9: not implemented"); }
/** Replace the arrangement's tracks, clips (src = audioUrl(doc.id, audioRef)), fades, gains and mixer state (volume, pan, mute, solo) from doc.tracks. Not master or effects. */
export function applyTracks(arrangement: Arrangement, doc: ProjectDoc): void { throw new Error("DAW unit 9: not implemented"); }
/** The arrangement as document tracks (clip audioRef parsed back from the clip src). Effects arrays are left empty here: the bridge in effects/bridge.ts fills them. */
export function readTracks(arrangement: Arrangement): DocTrack[] { throw new Error("DAW unit 9: not implemented"); }
/** End of the last clip, seconds (0 for none). */
export function projectEnd(doc: ProjectDoc): number { throw new Error("DAW unit 9: not implemented"); }
