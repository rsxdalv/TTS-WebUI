import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AudioOutput } from "../components/AudioComponents";
import { FilePreview } from "../components/audio/FilePreview";
import { Template } from "../components/Template";
import { DownloadNotice } from "../components/DownloadNotice";
import { Button } from "../components/ui/button";
import { Label } from "../components/ui/label";
import { Textarea } from "../components/ui/textarea";
import { inputAudio, MAX_INPUT_WAV_BYTES, type InputAudio } from "../functions/audioInput";
import {
  buildProcessBody,
  cancelProcess,
  downloadName,
  fileUrl,
  inputNote,
  missingRequired,
  shownOptions,
  processModels,
  resultSummary,
  runProcess,
  STATUS_URL,
  stemLabel,
  taskLabel,
  type ProcessModel,
  type ProcessOption,
  type ProcessResult,
  type ProcessStatus,
} from "../functions/audiocppProcess";
import { errorText, goGetJson } from "../functions/goData";
import { getLauncherInfo, launcherUrl } from "../functions/launcher";
import { referenceClip } from "../functions/referenceWav";
import { SEND_TO_WITHOUT_AUDIO } from "../functions/sendTo";

const select =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
const notice = "rounded-md border p-3 text-sm";
const minutes = Math.round(MAX_INPUT_WAV_BYTES / (44100 * 4 * 60));

/**
 * /audiocpp-process: the audio.cpp models that take audio and give audio back. Voice conversion (vc) says the
 * speech of one file in the voice of another clip; stem separation (sep) splits a mix into vocals, drums, bass
 * and the rest. The files are saved in outputs/ by Go (History); this page plays and downloads them.
 */
const AudioCppProcessPage = () => {
  const [status, setStatus] = React.useState<ProcessStatus | null>(null);
  const [error, setError] = React.useState("");
  const [launcher, setLauncher] = React.useState("");
  const load = React.useCallback(
    () =>
      goGetJson<ProcessStatus>(STATUS_URL)
        .then((s) => {
          setStatus({ ...s, models: s.models ?? [] });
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

  const models = processModels(status?.models);
  const extensions = (text: string) =>
    launcher ? (
      <a className="underline" href={launcher}>
        {text}
      </a>
    ) : (
      "the launcher's Extensions page"
    );

  return (
    <Template title="audio.cpp convert and separate">
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <header className="flex flex-col gap-1">
          <Link className="text-xs text-gray-500 underline" to="/audiocpp">
            audio.cpp models
          </Link>
          <h1 className="text-2xl font-bold">Convert a voice, separate stems</h1>
          <p className="text-sm text-muted-foreground">
            Models that take audio in and give audio back, run from GGUF files by the audio.cpp server with no
            Python: voice conversion (say a recording in another voice) and stem separation (split a mix into vocals,
            drums, bass and the rest). Files are saved in History.
          </p>
        </header>
        {error && <div className={`${notice} border-red-300 text-red-600`}>{error}</div>}
        {status && !status.supported && (
          <div className={`${notice} border-amber-300 text-amber-700`}>{status.detail}</div>
        )}
        {status && status.supported && !status.ready && (
          <div className={notice}>
            The audio.cpp platform is not installed ({status.detail}). Install it on {extensions("the Extensions page")}.
          </div>
        )}
        {status?.ready && models.length === 0 && (
          <div className={notice}>
            No voice conversion or separation model is installed. Find one with the{" "}
            <Link className="underline" to="/extensions/audiocpp-search">
              audio.cpp searcher
            </Link>{" "}
            (filter by the tasks vc or sep) and install it on {extensions("the Extensions page")}.
          </div>
        )}
        {status?.ready && models.length > 0 && <Process models={models} status={status} reload={load} />}
      </div>
    </Template>
  );
};

const Process = ({
  models,
  status,
  reload,
}: {
  models: ProcessModel[];
  status: ProcessStatus;
  reload: () => void;
}) => {
  const [params, setParams] = useSearchParams();
  const wanted = params.get("model");
  const model = models.find((m) => m.id === wanted) ?? models[0];
  const [inFile, setInFile] = React.useState<File | null>(null);
  const [refFile, setRefFile] = React.useState<File | null>(null);
  const [refText, setRefText] = React.useState("");
  const [opts, setOpts] = React.useState<Record<string, string | boolean>>({});
  const [busy, setBusy] = React.useState(false);
  const [cancelling, setCancelling] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [inNote, setInNote] = React.useState("");
  const [error, setError] = React.useState("");
  const [result, setResult] = React.useState<ProcessResult | null>(null);

  const sep = model.task === "sep";
  const needsRef = model.task === "vc" && !!model.needs_reference;
  const absent = missingRequired(model, opts);
  const ready = !!inFile && (!needsRef || !!refFile) && absent.length === 0;

  // Another model starts with its own options, and a result of the last one no longer matches.
  React.useEffect(() => {
    setOpts({});
    setResult(null);
    setError("");
    setNote("");
  }, [model.id]);

  const run = async () => {
    if (!inFile) return;
    setBusy(true);
    setError("");
    setResult(null);
    setNote("Reading the files...");
    try {
      const audio: InputAudio = await inputAudio(inFile);
      setInNote(inputNote(audio));
      const ref = needsRef && refFile ? await referenceClip(refFile) : null;
      setNote(
        status.server.running
          ? "Working..."
          : "Starting the audio.cpp server and loading the model, then working..."
      );
      setResult(
        await runProcess(
          buildProcessBody({
            model,
            audio: audio.base64,
            reference: ref?.base64,
            referenceText: refText,
            options: opts,
          })
        )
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
      await cancelProcess();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="process-model">Model</Label>
        <select
          id="process-model"
          className={select}
          value={model.id}
          disabled={busy}
          onChange={(e) => setParams({ model: e.target.value }, { replace: true })}
        >
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({taskLabel(m.task)})
            </option>
          ))}
        </select>
        <span className="text-xs text-muted-foreground">
          {model.size_mb ? `about ${model.size_mb} MB` : ""}
          {model.license ? `${model.size_mb ? " · " : ""}license ${model.license}` : ""}
        </span>
      </div>

      <div className="flex flex-col gap-1.5 rounded-md border p-3">
        <Label htmlFor="process-input">
          {sep ? "The mix to separate" : "The recording to convert"}
        </Label>
        <input
          id="process-input"
          type="file"
          accept="audio/*"
          className="text-sm"
          disabled={busy}
          onChange={(e) => {
            setInFile(e.target.files?.[0] ?? null);
            setInNote("");
          }}
        />
        <FilePreview file={inFile} />
        <span className="text-xs text-muted-foreground">
          wav, mp3, flac, ogg or m4a. The sample rate and both channels are kept; a file over about {minutes} minutes of
          44.1 kHz stereo is cut at that length. It is sent to the audio.cpp server on this machine and is not saved.
        </span>
        {inNote && <span className="text-xs text-muted-foreground">{inNote}</span>}
      </div>

      {needsRef && (
        <div className="flex flex-col gap-1.5 rounded-md border p-3">
          <Label htmlFor="process-ref">The voice to convert to (a clip of it)</Label>
          <input
            id="process-ref"
            type="file"
            accept="audio/*"
            className="text-sm"
            disabled={busy}
            onChange={(e) => setRefFile(e.target.files?.[0] ?? null)}
          />
          <FilePreview file={refFile} />
          <span className="text-xs text-muted-foreground">
            6 to 30 seconds of clean speech by one person. Longer clips are cut to 30 s.
          </span>
          {refFile && model.reference_text && (
            <>
              <Label htmlFor="process-ref-text">
                What the clip says ({model.reference_text === "required" ? "this model needs it" : "optional"})
              </Label>
              <Textarea id="process-ref-text" rows={2} value={refText} onChange={(e) => setRefText(e.target.value)} />
            </>
          )}
        </div>
      )}

      {shownOptions(model).length > 0 && (
        <details className="rounded-md border p-3 text-sm" open={absent.length > 0}>
          <summary className="cursor-pointer font-medium">Options</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {shownOptions(model).map((o) => (
              <OptionField
                key={o.name}
                option={o}
                value={opts[o.name]}
                disabled={busy}
                onChange={(v) => setOpts((p) => ({ ...p, [o.name]: v }))}
              />
            ))}
          </div>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || !ready} onClick={run}>
          {busy ? "Working..." : sep ? "Separate" : "Convert"}
        </Button>
        {busy && (
          <Button variant="outline" disabled={cancelling} onClick={cancel}>
            {cancelling ? "Cancelling..." : "Cancel"}
          </Button>
        )}
        {note && <span className="text-sm text-muted-foreground">{note}</span>}
        {!busy && !ready && (
          <span className="text-xs text-muted-foreground">
            {!inFile
              ? "Pick the audio file first."
              : needsRef && !refFile
                ? "This model needs a clip of the target voice."
                : absent.length > 0
                  ? `Required: ${absent.join(", ")}.`
                  : ""}
          </span>
        )}
      </div>
      <DownloadNotice busy={busy} />
      {error && <div className="wrap-break-word text-sm text-red-600">{error}</div>}

      {result && (
        <div className="flex flex-col gap-3 border-t pt-4">
          <ul className="flex flex-col gap-3">
            {result.files.map((f) => (
              <li key={f.name + f.wav}>
                <AudioOutput
                  label={stemLabel(f.name)}
                  audioOutput={{ url: new URL(fileUrl(f.wav), window.location.href).href }}
                  downloadName={downloadName(result, f)}
                  filter={SEND_TO_WITHOUT_AUDIO}
                />
              </li>
            ))}
          </ul>
          <div className="text-sm text-muted-foreground">
            {resultSummary(result)}.{" "}
            <Link className="underline" to="/outputs/outputs">
              Open History
            </Link>
          </div>
        </div>
      )}
    </section>
  );
};

/** One request option as a field: a number, a switch, a choice or text, with the spec's default and range as hints. */
const OptionField = ({
  option: o,
  value,
  disabled,
  onChange,
}: {
  option: ProcessOption;
  value: string | boolean | undefined;
  disabled?: boolean;
  onChange: (v: string | boolean) => void;
}) => {
  const id = `process-opt-${o.name}`;
  const hint = [
    o.default !== undefined && o.default !== "" ? `default ${String(o.default)}` : "",
    o.min !== undefined ? `min ${o.min}` : "",
    o.max !== undefined ? `max ${o.max}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} title={o.description}>
        {o.name}
        {o.required ? " *" : ""}
      </Label>
      {o.type === "bool" ? (
        <input
          id={id}
          type="checkbox"
          className="h-5 w-5"
          disabled={disabled}
          checked={typeof value === "boolean" ? value : o.default === true}
          onChange={(e) => onChange(e.target.checked)}
        />
      ) : o.type === "enum" && o.values ? (
        <select
          id={id}
          className={select}
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{typeof o.default === "string" && o.default ? `default (${o.default})` : "default"}</option>
          {o.values.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          type={o.type === "int" || o.type === "float" ? "number" : "text"}
          step={o.type === "int" ? 1 : "any"}
          min={o.min}
          max={o.max}
          disabled={disabled}
          placeholder={o.default !== undefined && o.default !== "" ? String(o.default) : ""}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {o.description && <span className="text-xs text-muted-foreground">{o.description}</span>}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
};

export default AudioCppProcessPage;
