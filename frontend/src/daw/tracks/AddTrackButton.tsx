// Unit 17 (track panel). Adds an empty track, as one undo step, and selects it
// (recording and import go to the selected track).
import { Plus } from "lucide-react";
import { useEditorControls } from "@waveform-playlist/browser";
import { createTrack } from "@waveform-playlist/core";
import { Button } from "@/components/ui/button";
import { useDaw } from "../context";

/** "Track N": N is the number of tracks plus one, raised until no track has the name. */
export function nextTrackName(existing: readonly string[]): string {
  const taken = new Set(existing);
  let n = existing.length + 1;
  while (taken.has(`Track ${n}`)) n++;
  return `Track ${n}`;
}

/** Adds an empty track. */
export function AddTrackButton() {
  const { arrangement, markDirty } = useDaw();
  const { setSelectedTrackId } = useEditorControls();

  function add() {
    const names = arrangement.getTracks().map((t) => t.name);
    const track = createTrack({ name: nextTrackName(names) });
    arrangement.addTrack(track, { undoable: true });
    setSelectedTrackId(track.id);
    markDirty();
  }

  return (
    <Button type="button" size="sm" variant="outline" onClick={add}>
      <Plus className="mr-1 h-4 w-4" />
      Add track
    </Button>
  );
}
