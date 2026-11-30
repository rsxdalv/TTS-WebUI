import React from "react";
import { Link, useParams } from "react-router-dom";
import { Template } from "../components/Template";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Label } from "../components/ui/label";
import { Textarea } from "../components/ui/textarea";
import { errorText, goGetJson, goSendJson } from "../functions/goData";
import { getLauncherInfo, launcherUrl } from "../functions/launcher";
import { referenceClip } from "../functions/referenceWav";

type Model = {
  id: string;
  package: string;
  name: string;
  installed: boolean;
  voices: string[];
  default_voice: string;
  size_mb: number;
  license: string;
  /** The model clones a voice from a reference clip; with no voices it needs one. */
  clone?: boolean;
  /** "optional" or "required" when the model takes the reference clip's transcript; absent when it does not. */
  reference_text?: string;
};

type Status = {
  supported: boolean;
  ready: boolean;
  detail: string;
  version: string;
  row?: string;
  models: Model[];
  server: { running: boolean; busy: boolean; models: string[] };
};

type Clip = {
  folder: string;
  wav: string;
  png: string;
  seconds: number;
  model: string;
  voice: string;
};

const STATUS = "/api/go-data/audiocpp/status";

const select =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
const notice = "rounded-md border p-3 text-sm";

/** What the first letter of a voice id like "af_heart" says about its language. */
const VOICE_LANGUAGE: Record<string, string> = {
  a: "American English",
  b: "British English",
  e: "Spanish",
  f: "French",
  h: "Hindi",
  i: "Italian",
  j: "Japanese",
  p: "Brazilian Portuguese",
  z: "Mandarin Chinese",
};

/**
 * Voices of a model as groups for the select: Kokoro's ids start with a language
 * letter, so its 49 voices are grouped by language; any other model is one flat list.
 */
const voiceGroups = (voices: string[]): { label: string; voices: string[] }[] => {
  const grouped = voices.every((v) => /^[a-z][fm]_/.test(v) && VOICE_LANGUAGE[v[0]]);
  if (!grouped) return [{ label: "", voices }];
  const out: { label: string; voices: string[] }[] = [];
  for (const v of voices) {
    const label = VOICE_LANGUAGE[v[0]];
    const g = out.find((x) => x.label === label);
    if (g) g.voices.push(v);
    else out.push({ label, voices: [v] });
  }
  return out;
};

/**
 * The audiocpp platform (P7): the audio.cpp server and its models, installed
 * from the launcher's Extensions page. This page generates with an installed
 * model and can cancel the generation; the clip is saved in outputs/ by Go and
 * appears in History. The sidebar lists the models: /audiocpp/<id> opens with
 * that one selected.
 */
const AudioCppPage = () => {
  const [status, setStatus] = React.useState<Status | null>(null);
  const [error, setError] = React.useState("");
  const [launcher, setLauncher] = React.useState("");
  const load = React.useCallback(
    () =>
      goGetJson<Status>(STATUS)
        .then((s) => {
          // Go sends null for a model with no named voices (voice-clone models, most of the generated list).
          setStatus({ ...s, models: (s.models ?? []).map((m) => ({ ...m, voices: m.voices ?? [] })) });
          setError("");
        })
        .catch((e) => setError(errorText(e))),
    []
  );
  React.useEffect(() => {
    load();
    getLauncherInfo()
      .then((h) => setLauncher(launcherUrl(h)))
      .catch(() => undefined);
  }, [load]);

  const installed = status?.models.filter((m) => m.installed) ?? [];
  const { model: wantedId } = useParams();
  const wanted = wantedId ? status?.models.find((m) => m.id === wantedId) : undefined;
  const extensions = (text: string) =>
    launcher ? (
      <a className="underline" href={launcher}>
        {text}
      </a>
    ) : null;

  return (
    <Template title={wanted ? wanted.name : "audio.cpp"}>
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">{wanted ? wanted.name : "audio.cpp"}</h1>
          <p className="text-sm text-muted-foreground">
            Speech models run from GGUF files, with no Python.
          </p>
        </header>
        {error && <div className={`${notice} border-red-300 text-red-600`}>{error}</div>}
        {status && !status.supported && (
          <div className={`${notice} border-amber-300 text-amber-700`}>{status.detail}</div>
        )}
        {status && status.supported && !status.ready && (
          <div className={notice}>
            The audio.cpp platform is not installed ({status.detail}).{" "}
            {extensions("Install it on the Extensions page") ??
              "Install it on the launcher's Extensions page."}
          </div>
        )}
        {status && status.ready && installed.length === 0 && (
          <div className={notice}>
            No audio.cpp model is installed. {extensions("Install one on the Extensions page")}
          </div>
        )}
        {status && wantedId && !wanted && (
          <div className={`${notice} border-amber-300 text-amber-700`}>
            This version of the app has no audio.cpp model named {wantedId}.
          </div>
        )}
        {status && wanted && !wanted.installed && status.ready && (
          <div className={notice}>
            {wanted.name} is not installed ({wanted.size_mb} MB, license {wanted.license}).{" "}
            {extensions("Install it on the Extensions page")}
          </div>
        )}
        {status && installed.length > 0 && (
          <Generate
            key={wanted?.installed ? wanted.id : ""}
            models={installed}
            initialId={wanted?.installed ? wanted.id : undefined}
            status={status}
            reload={load}
          />
        )}
        {status && <Details status={status} />}
      </div>
    </Template>
  );
};

const Generate = ({
  models,
  initialId,
  status,
  reload,
}: {
  models: Model[];
  initialId?: string;
  status: Status;
  reload: () => void;
}) => {
  const [id, setId] = React.useState(initialId ?? models[0].id);
  const model = models.find((m) => m.id === id) ?? models[0];
  const [voice, setVoice] = React.useState("");
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [cancelling, setCancelling] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState("");
  const [clip, setClip] = React.useState<Clip | null>(null);
  const [refFile, setRefFile] = React.useState<File | null>(null);
  const [refText, setRefText] = React.useState("");
  // A cloning model with no built-in voices usually cannot speak without a reference clip.
  const needsRef = !!model.clone && model.voices.length === 0;

  const generate = async () => {
    setBusy(true);
    setError("");
    setNote(
      status.server.running
        ? "Generating..."
        : "Starting the audio.cpp server and loading the model, then generating..."
    );
    setClip(null);
    try {
      const ref = model.clone && refFile ? await referenceClip(refFile) : null;
      setClip(
        await goSendJson<Clip>("POST", "/api/go-data/audiocpp/speech", {
          model: model.id,
          input: text,
          voice: ref ? "" : voice || model.default_voice,
          ...(ref
            ? { reference: ref.base64, reference_text: model.reference_text ? refText.trim() : "" }
            : {}),
        })
      );
      setNote("");
    } catch (e) {
      const msg = errorText(e);
      if (/cancelled/i.test(msg)) {
        setNote("Cancelled. Nothing was saved.");
      } else {
        setNote("");
        setError(msg);
      }
    } finally {
      setBusy(false);
      setCancelling(false);
      reload();
    }
  };

  const cancel = async () => {
    setCancelling(true);
    try {
      await goSendJson<{ cancelled: boolean; server_stopped: boolean }>(
        "POST",
        "/api/go-data/audiocpp/cancel",
        {}
      );
    } catch (e) {
      setError(errorText(e));
    }
  };

  const groups = voiceGroups(model.voices);
  const picked = voice || model.default_voice;

  return (
    <section className="flex flex-col gap-4 rounded-lg border p-4">
      <div className={`grid gap-3 ${models.length > 1 && !initialId ? "sm:grid-cols-2" : ""}`}>
        {/* Reached from the sidebar the model is already chosen; /audiocpp offers the choice. */}
        {models.length > 1 && !initialId && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="audiocpp-model">Model</Label>
            <select
              id="audiocpp-model"
              className={select}
              value={model.id}
              onChange={(e) => {
                setId(e.target.value);
                setVoice(""); // each model has its own voices
                setRefFile(null);
              }}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {model.voices.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audiocpp-voice">Voice</Label>
          <select
            id="audiocpp-voice"
            className={select}
            value={picked}
            onChange={(e) => setVoice(e.target.value)}
          >
            {groups.map((g) =>
              g.label ? (
                <optgroup key={g.label} label={g.label}>
                  {g.voices.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </optgroup>
              ) : (
                g.voices.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))
              )
            )}
          </select>
        </div>
        )}
      </div>
      {model.clone && (
        <div className="flex flex-col gap-1.5 rounded-md border p-3">
          <Label htmlFor="audiocpp-ref">
            {needsRef
              ? "Reference voice (this model has no built-in voices, so it usually needs a clip)"
              : "Reference voice (optional: replaces the voice above)"}
          </Label>
          <input
            id="audiocpp-ref"
            type="file"
            accept="audio/*"
            className="text-sm"
            onChange={(e) => setRefFile(e.target.files?.[0] ?? null)}
          />
          <span className="text-xs text-muted-foreground">
            6 to 30 seconds of clean speech: wav, mp3, flac or ogg. Longer clips are cut to 30 s. The clip is
            sent to the audio.cpp server on this machine and is not saved.
          </span>
          {refFile && model.reference_text && (
            <>
              <Label htmlFor="audiocpp-ref-text">
                What the clip says ({model.reference_text === "required" ? "this model needs it" : "optional"})
              </Label>
              <Textarea
                id="audiocpp-ref-text"
                rows={2}
                value={refText}
                onChange={(e) => setRefText(e.target.value)}
              />
            </>
          )}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="audiocpp-text">Text</Label>
        <Textarea
          id="audiocpp-text"
          rows={5}
          placeholder="What should it say?"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || text.trim() === ""} onClick={generate}>
          {busy ? "Generating..." : "Generate"}
        </Button>
        {busy && (
          <Button variant="outline" disabled={cancelling} onClick={cancel}>
            {cancelling ? "Cancelling..." : "Cancel"}
          </Button>
        )}
        {note && <span className="text-sm text-muted-foreground">{note}</span>}
      </div>
      {error && <div className="wrap-break-word text-sm text-red-600">{error}</div>}
      {clip && (
        <div className="flex flex-col gap-2 border-t pt-4">
          <audio controls src={`/api/webui-generations/${clip.wav}`} className="w-full" />
          <img
            src={`/api/webui-generations/${clip.png}`}
            alt="waveform"
            className="w-full rounded-md"
          />
          <div className="text-sm text-muted-foreground">
            {clip.seconds.toFixed(1)} s, saved as <code className="break-all">{clip.folder}</code>.{" "}
            <Link className="underline" to="/outputs/outputs">
              Open History
            </Link>
          </div>
        </div>
      )}
    </section>
  );
};

const Details = ({ status }: { status: Status }) => (
  <details className="rounded-lg border text-sm">
    <summary className="flex cursor-pointer flex-wrap items-center gap-2 p-3">
      <span className="font-medium">Platform and models</span>
      <Badge variant="secondary">
        {status.ready ? `audio.cpp ${status.version} · ${status.row}` : "not installed"}
      </Badge>
      <Badge variant={status.server.running ? "default" : "outline"}>
        {status.server.running
          ? `server running${status.server.busy ? ", generating" : ""}`
          : "server stopped"}
      </Badge>
    </summary>
    <div className="flex flex-col gap-3 border-t p-3">
      <p className="text-muted-foreground">
        The server starts with the first generation and stops with the app. Models and the
        platform are installed from the launcher&apos;s Extensions page, which checks every
        download against its sha256.
      </p>
      <ul className="flex flex-col gap-2">
        {status.models.map((m) => (
          <li key={m.id} className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Link className="font-medium underline" to={`/audiocpp/${encodeURIComponent(m.id)}`}>
                {m.name}
              </Link>
              <Badge variant={m.installed ? "default" : "outline"}>
                {m.installed ? "installed" : "not installed"}
              </Badge>
            </div>
            <div className="text-muted-foreground">
              about {m.size_mb} MB · {m.voices.length} voice{m.voices.length === 1 ? "" : "s"} ·
              license {m.license}
            </div>
          </li>
        ))}
      </ul>
    </div>
  </details>
);

export default AudioCppPage;
