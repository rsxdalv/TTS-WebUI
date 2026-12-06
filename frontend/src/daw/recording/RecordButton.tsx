// Unit 19 (recording) owns this file. Mic permission, record onto a NEW track, upload the take, stop.
//
// The library's punch-in replaces whatever a take overlaps on its track, so every take gets a fresh empty
// "Recording N" track. A take the library adds has an audioBuffer and no `src`; project save (unit 9) needs
// `src = audioUrl(...)`, so the take is encoded to WAV, uploaded with api.uploadAudio and the clip's `src` is set.
// That work hangs off arrangement.subscribe, so it also covers a take that ended by itself (unplugged mic).
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { usePlaybackRefs } from "@waveform-playlist/browser";
import { createTrack, isLoadingClip } from "@waveform-playlist/core";
import type { RecordingProgressSource } from "@waveform-playlist/core";
import { useIntegratedRecording, useRecordingProgress } from "@waveform-playlist/recording";
import { Button } from "../../components/ui/button";
import { audioUrl, uploadAudio } from "../api";
import { useDaw } from "../context";
import type { Arrangement } from "../context";
import { audioBufferToWav, describeMicError, formatElapsed, nextRecordingNumber } from "./recordingHelpers";

/**
 * Swaps the take's clip for the same clip with its project `src`, without an
 * undo step. updateTrack always makes one (its undo would bring back a clip
 * with no source, which a save drops). Removing with `undoable: false` takes
 * the clip out of every undo state and adding without `undoable` writes the
 * new one into every state that holds the track, so no state has a clip
 * without a source. A failed add puts the original back.
 */
function giveTakeItsSource(arr: Arrangement, trackId: string, clipId: string, src: string): void {
  const clip = arr.getTracks().find((t) => t.id === trackId)?.clips.find((c) => c.id === clipId);
  if (!clip) return; // the person undid the track meanwhile
  arr.removeClip(trackId, clipId, { undoable: false });
  try {
    arr.addClip(trackId, { ...clip, src });
  } catch (e) {
    try {
      arr.addClip(trackId, clip);
    } catch {
      // nothing more to do: the toast below says what happened
    }
    throw e;
  }
}

function Elapsed({ progress }: { progress: RecordingProgressSource }) {
  const p = useRecordingProgress(progress);
  return <span className="tabular-nums">{formatElapsed(p.duration)}</span>;
}

/** Mic permission, record onto a NEW track, upload the take (api.uploadAudio), stop. */
export function RecordButton() {
  const daw = useDaw();
  const { arrangement } = daw;
  const refs = usePlaybackRefs();

  // The hook records onto the track it is given when startRecording() runs, so the new track and the
  // position are state, and the start happens in an effect after the render that carries them.
  const [trackId, setTrackId] = useState<string | null>(null);
  const [startAt, setStartAt] = useState(0);
  const [launch, setLaunch] = useState(0);
  const [saving, setSaving] = useState(0);

  const rec = useIntegratedRecording(arrangement, trackId, { currentTime: startAt });

  const dawRef = useRef(daw);
  dawRef.current = daw;
  const recRef = useRef(rec);
  recRef.current = rec;

  // Mic and recorder errors become a toast, once per error object.
  const shownError = useRef<Error | null>(null);
  useEffect(() => {
    if (rec.error && rec.error !== shownError.current) {
      shownError.current = rec.error;
      toast.error(describeMicError(rec.error));
    }
  }, [rec.error]);

  // Start once per click (the ref also keeps a StrictMode double effect from starting twice).
  const startedFor = useRef(0);
  useEffect(() => {
    if (!launch || startedFor.current === launch || !trackId) return;
    startedFor.current = launch;
    const id = trackId;
    void recRef.current.startRecording().then((ok) => {
      if (!ok) {
        // Nothing was recorded: the empty track should never have been there (not an undo step).
        dawRef.current.arrangement.removeTrack(id, { undoable: false });
        setTrackId((cur) => (cur === id ? null : cur));
      }
    });
  }, [launch, trackId]);

  // Takes land on their track with an audioBuffer and no src: upload them and give them one.
  const watched = useRef(new Set<string>()); // ids of the tracks made for takes
  const handled = useRef(new Set<string>()); // clip ids being uploaded, done or failed
  useEffect(() => {
    const scan = () => {
      const { arrangement: arr, project, markDirty } = dawRef.current;
      for (const id of [...watched.current]) {
        const track = arr.getTracks().find((t) => t.id === id);
        if (!track) {
          watched.current.delete(id);
          continue;
        }
        for (const clip of track.clips) {
          if (isLoadingClip(clip) || !clip.audioBuffer || clip.src || handled.current.has(clip.id)) continue;
          handled.current.add(clip.id);
          const clipId = clip.id;
          const buffer = clip.audioBuffer;
          setSaving((n) => n + 1);
          void (async () => {
            try {
              const up = await uploadAudio(project.id, audioBufferToWav(buffer), `${track.name}.wav`);
              const src = audioUrl(project.id, up.audioRef);
              giveTakeItsSource(dawRef.current.arrangement, id, clipId, src);
              markDirty();
            } catch (e) {
              toast.error(
                `The take could not be saved to the project (${e instanceof Error ? e.message : String(e)}). It stays in this session only.`
              );
            } finally {
              setSaving((n) => n - 1);
            }
          })();
        }
      }
    };
    // After undo/redo the history decides what is on the tracks; do not upload again then.
    return arrangement.subscribe((change) => {
      if (change.type === "restore" || change.type === "restoreMix" || change.type === "history") return;
      scan();
    });
  }, [arrangement]);

  const onClick = async () => {
    if (rec.isRecording) {
      await rec.stopRecording();
      return;
    }
    if (!rec.stream) {
      await rec.requestMicAccess(); // a refusal shows up in rec.error
      return;
    }
    const n = nextRecordingNumber(arrangement.getTracks().map((t) => t.name));
    const track = createTrack({ name: `Recording ${n}` });
    arrangement.addTrack(track, { undoable: true });
    watched.current.add(track.id);
    setStartAt(refs.currentTimeRef.current ?? 0);
    setTrackId(track.id);
    setLaunch((l) => l + 1);
  };

  const label = rec.isRecording ? "Stop" : rec.stream ? "Record" : "Enable mic";
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant={rec.isRecording ? "destructive" : "outline"}
        onClick={() => void onClick()}
        title={rec.stream ? "Record onto a new track at the playhead" : "Ask the browser for the microphone"}
      >
        {rec.isRecording ? <Square className="mr-1 h-4 w-4" /> : <Mic className="mr-1 h-4 w-4" />}
        {label}
      </Button>
      {rec.isRecording && <Elapsed progress={rec.progress} />}
      {saving > 0 && (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Saving take
        </span>
      )}
    </span>
  );
}
