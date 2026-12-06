// Unit 20 (file import) owns this file.
import type { ReactNode } from "react";
import { useDropzone } from "react-dropzone";
import { usePlaybackRefs } from "@waveform-playlist/browser";
import { Loader2Icon, UploadIcon } from "lucide-react";
import { useDaw } from "../context";
import { addAudioFiles, useImportBusy } from "./addAudio";

/** Wraps its children so dropped audio files call addAudioFiles (uses useDaw). Only file drags react; text and links are ignored. */
export function DropZone({ children }: { children: ReactNode }) {
  const daw = useDaw();
  const { currentTimeRef } = usePlaybackRefs();
  const busy = useImportBusy();
  // No `accept` filter: a refused type would vanish silently; addAudioFiles names the file and the reason.
  const { getRootProps, isDragActive } = useDropzone({
    noClick: true,
    noKeyboard: true,
    multiple: true,
    onDrop: (files) => {
      if (files.length > 0) void addAudioFiles(daw, files, { at: currentTimeRef.current ?? 0 });
    },
  });
  return (
    <div {...getRootProps({ className: "relative w-full" })}>
      {children}
      {(isDragActive || busy) && (
        <div
          className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center rounded-md border-2 border-dashed border-primary bg-background/70"
          role="status"
        >
          <span className="flex items-center gap-2 rounded-md bg-background px-3 py-2 text-sm font-medium shadow">
            {isDragActive ? <UploadIcon className="h-4 w-4" /> : <Loader2Icon className="h-4 w-4 animate-spin" />}
            {isDragActive ? "Drop audio files to add tracks" : "Importing…"}
          </span>
        </div>
      )}
    </div>
  );
}
