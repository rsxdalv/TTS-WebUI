// Unit 20 (file import) owns this file.
import { useRef } from "react";
import { usePlaybackRefs } from "@waveform-playlist/browser";
import { FileAudioIcon, Loader2Icon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { useDaw } from "../context";
import { IMPORT_EXTENSIONS, addAudioFiles, useImportBusy } from "./addAudio";

/** File picker that calls addAudioFiles; the new tracks start at the playhead. */
export function ImportButton() {
  const daw = useDaw();
  const { currentTimeRef } = usePlaybackRefs();
  const busy = useImportBusy();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={["audio/*", ...IMPORT_EXTENSIONS.map((e) => "." + e)].join(",")}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = ""; // the same file can be picked again
          if (files.length > 0) void addAudioFiles(daw, files, { at: currentTimeRef.current ?? 0 });
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        title="Add audio files as new tracks"
        onClick={() => input.current?.click()}
      >
        {busy ? <Loader2Icon className="mr-1 h-4 w-4 animate-spin" /> : <FileAudioIcon className="mr-1 h-4 w-4" />}
        {busy ? "Importing…" : "Import audio"}
      </Button>
    </>
  );
}
