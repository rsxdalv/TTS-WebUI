// Unit 12 (page shell) owns this file.
import { useEffect, useRef, useState, type ComponentProps } from "react";
import {
  ClipInteractionProvider,
  WebAudioProvider,
  useArrangementSources,
  useCreateArrangement,
} from "@waveform-playlist/browser";
import { useDynamicEffects } from "@waveform-playlist/browser/tone";
import { Toaster, toast } from "sonner";
import { DawApiError, getProject } from "./api";
import { readLastProjectId } from "./autosave";
import { useDaw } from "./context";
import { DawProvider } from "./DawProvider";
import { ClipTools } from "./clips/ClipTools";
import { EffectsPanel } from "./effects/EffectsPanel";
import { ExportButton } from "./export/ExportButton";
import { FadeFields } from "./fades/FadeFields";
import { DropZone } from "./import/DropZone";
import { ImportButton } from "./import/ImportButton";
import { addAudioUrl } from "./import/addAudio";
import { ProjectBar } from "./project/ProjectBar";
import { RecordButton } from "./recording/RecordButton";
import { takePendingAudio } from "./sendTo";
import type { PendingAudio } from "./types";
import { useDawTheme } from "./theme/theme";
import { Timeline } from "./timeline/Timeline";
import { AddTrackButton } from "./tracks/AddTrackButton";
import { Transport } from "./transport/Transport";

type ProviderTheme = ComponentProps<typeof WebAudioProvider>["theme"];

const ZOOM_LEVELS = [512, 1024, 2048, 4096, 8192, 16384, 32768];
const START_ZOOM = 2048;
const NO_TRACKS = () => [] as const;

/**
 * "Send to DAW" audio taken from the queue but not added yet. takePendingAudio() empties the
 * queue, so under React StrictMode (and a remount) the second mount would find nothing: what is
 * taken stays here until it is added, and any mount carries on with what is left.
 */
const carriedAudio: PendingAudio[] = [];

function claimPendingAudio(): PendingAudio[] {
  try {
    carriedAudio.push(...takePendingAudio());
  } catch {
    /* storage unavailable */
  }
  return carriedAudio;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * The /tools/daw page body, inside <Template>: the library's providers, the DAW
 * context, the other units' components, and the opening of the last project.
 */
export function DawPage() {
  // One arrangement for the page's life; a project is loaded into it (a new object would be a new playlist).
  const arrangement = useCreateArrangement(NO_TRACKS);
  const effects = useDynamicEffects();
  const theme = useDawTheme() as ProviderTheme;
  return (
    <>
      <WebAudioProvider
        arrangement={arrangement}
        samplesPerPixel={START_ZOOM}
        zoomLevels={ZOOM_LEVELS}
        theme={theme}
        effects={effects.masterEffects}
        onError={(e) => {
          console.error("DAW audio engine:", e);
          toast.error(`Audio engine: ${errorText(e)}`);
        }}
      >
        <DawProvider effects={effects}>
          <ClipInteractionProvider>
            <DawShell />
          </ClipInteractionProvider>
        </DawProvider>
      </WebAudioProvider>
      {/* The app mounts no toaster of its own; the units report problems with sonner's toast. */}
      <Toaster richColors closeButton position="bottom-right" />
    </>
  );
}

/** Opens the last project (or leaves the new one), takes "Send to DAW" audio, runs autosave, lays the panels out. */
function DawShell() {
  const daw = useDaw();
  const { pendingCount, failedCount } = useArrangementSources(daw.arrangement);
  const [opened, setOpened] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);

  // Autosave runs in DawProvider (AutosaveHost), which also provides useDaw().saveNow.

  // Latest context for the async steps below.
  const dawRef = useRef(daw);
  dawRef.current = daw;

  // Step 1: open the project the page was on last, else keep the new empty one.
  // Cancelled on cleanup, so StrictMode's second mount is the one that counts.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let last: string | null = null;
      try {
        last = readLastProjectId();
      } catch {
        /* storage unavailable */
      }
      let openedId: string | null = null;
      if (last) {
        try {
          const doc = await getProject(last);
          if (cancelled) return;
          dawRef.current.loadDocument(doc);
          openedId = doc.id;
        } catch (e) {
          if (cancelled) return;
          // 404: it was never saved or was deleted; keep the empty project without a word.
          if (!(e instanceof DawApiError && e.status === 404)) {
            setOpenError(`Could not open the last project: ${errorText(e)}. Started a new one.`);
          }
        }
      }
      if (cancelled) return;
      setOpened(openedId ?? dawRef.current.project.id);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Step 2: once the context shows the opened project's id, add what "Send to DAW" left.
  // (loadDocument's state update has to have rendered first: the uploads go to project.id.)
  const pendingTaken = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!opened || daw.project.id !== opened || pendingTaken.current) return;
    pendingTaken.current = true;
    (async () => {
      const items = claimPendingAudio();
      while (items.length > 0) {
        if (!mounted.current) return; // the rest stays in carriedAudio for the next mount
        const item = items.shift()!;
        try {
          await addAudioUrl(dawRef.current, item.url, item.name);
        } catch (e) {
          toast.error(`Could not add ${item.name ?? item.url}: ${errorText(e)}`);
        }
      }
      if (mounted.current) setReady(true);
    })();
  }, [opened, daw.project.id]);

  const busy = !ready || pendingCount > 0;

  return (
    <DropZone>
      <div className="flex w-full min-w-0 max-w-[1600px] flex-col gap-3" aria-busy={busy}>
        <ProjectBar />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Transport />
          <ClipTools />
          <FadeFields />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ImportButton />
          <RecordButton />
          <AddTrackButton />
          <ExportButton />
        </div>
        <EffectsPanel />
        {openError && (
          <p role="alert" className="text-sm text-destructive">
            {openError}
          </p>
        )}
        <div role="status" aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
          {!ready
            ? "Opening project…"
            : pendingCount > 0
              ? `Loading audio (${pendingCount})…`
              : null}
          {failedCount > 0 && (
            <span className="text-destructive">
              {" "}
              {failedCount === 1 ? "1 audio file" : `${failedCount} audio files`} failed to load.
            </span>
          )}
        </div>
        <div className="w-full min-w-0 overflow-x-auto rounded-md border bg-card">
          <Timeline />
        </div>
      </div>
    </DropZone>
  );
}
