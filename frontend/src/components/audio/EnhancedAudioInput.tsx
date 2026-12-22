import { FileUpIcon, MicIcon, XIcon } from "lucide-react";
import React from "react";
import { useDropzone } from "react-dropzone";

import { cn } from "../../lib/utils";
import { AudioPlayer } from "../MemoizedWaveSurferPlayer";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import { AudioRecorder } from "./AudioRecorder";
import { decodePcm, lengthProblem, pcmSeconds, wavFile } from "./audioUtils";
import { usePasteFiles } from "./usePasteFiles";

export type AudioSource = "upload" | "microphone";
/** How the clip the host is given came to be. */
export type AudioChange = "upload" | "record" | "trim" | "reset" | "clear";

export const AUDIO_EXTENSIONS = [".wav", ".mp3", ".flac", ".ogg", ".m4a", ".opus", ".aac", ".webm"];
const MAX_BYTES = 50 * 1024 * 1024;

/** Gradio's `sources` (a list or one name) as the list this input offers; nothing usable means both. */
export const audioSources = (value: unknown): AudioSource[] => {
  const list = (Array.isArray(value) ? value : [value]).filter((s): s is AudioSource => s === "upload" || s === "microphone");
  return list.length ? list : ["upload", "microphone"];
};

export type EnhancedAudioInputProps = {
  /** The clip the host holds now, as an address to play; without one the input asks for a clip. */
  url?: string;
  name?: string;
  /** Hand the clip to the host (upload it); `null` is "cleared". A thrown error is shown here. */
  onFile: (file: File | null, how: AudioChange) => void | Promise<void>;
  sources?: AudioSource[];
  editable?: boolean;
  minLength?: number | null;
  maxLength?: number | null;
  /** Always hand over a 16-bit WAV, whatever was picked. */
  toWav?: boolean;
  onChunk?: (wav: Blob) => void;
  label?: string;
  loop?: boolean;
  autoplay?: boolean;
  skipPercent?: number;
  showDownload?: boolean;
  className?: string;
};

const DropArea = ({ onPick }: { onPick: (file: File) => void }) => {
  const { getRootProps, getInputProps, rootRef, isDragActive, fileRejections } = useDropzone({
    accept: { "audio/*": AUDIO_EXTENSIONS },
    maxSize: MAX_BYTES,
    multiple: false,
    onDropAccepted: (files) => onPick(files[0]),
  });
  usePasteFiles(rootRef);
  return (
    <div {...getRootProps()} data-paste-area className={cn("flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed p-4 text-muted-foreground", isDragActive && "border-primary")}>
      <input {...getInputProps()} />
      <FileUpIcon className="mb-1 h-7 w-7" />
      <p className="text-sm">
        <span className="font-semibold">Click to upload</span>, drag and drop, or paste
      </p>
      <p className="text-xs">{AUDIO_EXTENSIONS.map((e) => e.slice(1).toUpperCase()).join(", ")}, up to 50 MB</p>
      {fileRejections.length > 0 && <p className="text-xs text-destructive">That file is not audio, or it is over 50 MB.</p>}
    </div>
  );
};

/** An audio input with what Gradio's has: upload or record, preview, trim and undo, length limits. */
export const EnhancedAudioInput = ({
  url,
  name,
  onFile,
  sources = ["upload", "microphone"],
  editable = true,
  minLength,
  maxLength,
  toWav = false,
  onChunk,
  label,
  loop,
  autoplay,
  skipPercent,
  showDownload = false,
  className,
}: EnhancedAudioInputProps) => {
  const [source, setSource] = React.useState<AudioSource>(sources[0]);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState("");
  const [trimmed, setTrimmed] = React.useState(false);
  const original = React.useRef<File | null>(null);
  const active = sources.includes(source) ? source : sources[0];

  const take = async (picked: File, how: AudioChange) => {
    setBusy(true);
    setProblem("");
    try {
      let file = picked;
      const limited = minLength != null || maxLength != null;
      const convert = toWav && !/\.wav$/i.test(file.name);
      if (limited || convert) {
        const pcm = await decodePcm(file);
        const wrong = lengthProblem(pcmSeconds(pcm), minLength, maxLength);
        if (wrong) throw new Error(wrong);
        if (convert) file = wavFile(pcm, file.name.replace(/\.[^.]*$/, "") + ".wav");
      }
      await onFile(file, how);
      if (how === "upload" || how === "record") original.current = file;
      setTrimmed(how === "trim");
    } catch (e: any) {
      setProblem(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const clear = () => {
    original.current = null;
    setTrimmed(false);
    setProblem("");
    void onFile(null, "clear");
  };

  return (
    <div className={cn("cell flex w-full flex-col gap-2", className)} data-testid="enhanced-audio-input">
      {(label || url) && (
        <div className="flex items-center justify-between">
          {label ? <Label className="bg-background/70 cell px-2 py-1 text-xs">{label}</Label> : <span />}
          {url && (
            <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={busy}>
              Clear
              <XIcon className="ml-2 h-4 w-4" />
            </Button>
          )}
        </div>
      )}
      {url ? (
        <AudioPlayer
          advanced
          url={url}
          downloadName={name}
          loop={loop}
          autoplay={autoplay}
          skipPercent={skipPercent}
          showDownload={showDownload}
          onTrim={editable ? (file) => take(file, "trim") : undefined}
          onReset={trimmed && original.current ? () => take(original.current!, "reset") : undefined}
        />
      ) : (
        <>
          {active === "upload" ? <DropArea onPick={(file) => void take(file, "upload")} /> : <AudioRecorder onRecorded={(file) => take(file, "record")} onChunk={onChunk} />}
          {sources.length > 1 && (
            <div className="flex justify-center gap-1">
              {sources.map((s) => (
                <Button key={s} type="button" size="sm" variant={s === active ? "secondary" : "ghost"} aria-pressed={s === active} onClick={() => setSource(s)}>
                  {s === "upload" ? <FileUpIcon className="mr-2 h-4 w-4" /> : <MicIcon className="mr-2 h-4 w-4" />}
                  {s === "upload" ? "Upload" : "Record"}
                </Button>
              ))}
            </div>
          )}
        </>
      )}
      {busy && <p className="text-xs text-muted-foreground">Working...</p>}
      {problem && <p className="text-xs text-destructive">{problem}</p>}
    </div>
  );
};
