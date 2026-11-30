import React from "react";
import { Link, useParams } from "react-router-dom";
import { Template } from "../components/Template";
import { errorText, goGetJson } from "../functions/goData";
import { LauncherExtensionsLink } from "../components/LauncherExtensionsLink";
import type { OnnxEngine as Engine } from "../functions/onnxEngines";

type Clip = {
  folder: string;
  wav: string;
  png: string;
  seconds: number;
};

/** What the Go side accepts (core/internal/platform/onnx/generate.go); checked here so the page says it before a 400 does. */
const MAX_TEXT = 4000;
const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

const field = "border rounded-sm px-2 py-1 w-full bg-transparent";
const button =
  "border rounded-sm px-3 py-1 bg-gray-100 hover:bg-gray-200 disabled:opacity-50";
const primary =
  "rounded-sm px-3 py-1 bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50";

/**
 * The onnx platform: engines run by a native ONNX runtime that TTS WebUI
 * downloads on demand (no Python). Installing one is done on the launcher's
 * Extensions page; generating is here. The clip is saved by Go in
 * outputs/ and appears in History. Cancel stops the program.
 */
const OnnxPage = () => {
  const [engines, setEngines] = React.useState<Engine[] | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    goGetJson<Engine[]>("/api/go-data/onnx/engines")
      .then(setEngines)
      .catch((e) => setError(errorText(e)));
  }, []);
  const ready = (engines ?? []).filter((e) => e.installed);
  // /onnx/<package> opens one engine; /onnx is the overview with every installed one to pick from.
  const { pkg } = useParams();
  const chosen = pkg ? (engines ?? []).find((e) => e.package === pkg) : undefined;
  const launcher = <LauncherExtensionsLink text="launcher's Extensions page" />;

  return (
    <Template title={chosen?.name ?? "ONNX"}>
      <div className="flex flex-col gap-5 p-4 w-full max-w-3xl">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">{chosen?.name ?? "ONNX"}</h1>
          <p className="text-sm text-gray-600">
            Speech models run by a native ONNX runtime on the CPU, with no
            Python. The pinned model is installed on the {launcher}; any other from the sherpa-onnx
            catalog on the <Link className="underline" to="/onnx-search">Onnx searcher</Link>.
          </p>
        </header>
        {error && <div className="text-red-600">{error}</div>}
        {engines && engines.length === 0 && <p>No ONNX engine is known.</p>}
        {engines && pkg && !chosen && (
          <p>
            No ONNX engine is called <code>{pkg}</code>.{" "}
            <Link className="underline" to="/onnx">
              Show all
            </Link>
            .
          </p>
        )}
        {chosen && !chosen.installed && (
          <p className="border rounded-sm p-3">
            <b>{chosen.name}</b> is not installed
            {chosen.detail ? ` (${chosen.detail})` : ""}. Install it on the{" "}
            {launcher}.
          </p>
        )}
        {engines && !pkg && ready.length === 0 && engines.length > 0 && (
          <p className="border rounded-sm p-3">
            No ONNX engine is installed
            {engines[0].detail ? ` (${engines[0].detail})` : ""}. Install{" "}
            <b>{engines[0].name}</b> on the {launcher}.
          </p>
        )}
        {ready.length > 0 && (!pkg || chosen?.installed) && (
          <Generate key={pkg ?? ""} engines={ready} initial={chosen?.package} />
        )}
        {engines && engines.length > 0 && <Details engines={engines} />}
      </div>
    </Template>
  );
};

const Generate = ({ engines, initial }: { engines: Engine[]; initial?: string }) => {
  const [pkg, setPkg] = React.useState(initial ?? engines[0].package);
  const [text, setText] = React.useState("");
  const [voice, setVoice] = React.useState(0);
  const [speed, setSpeed] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [clip, setClip] = React.useState<Clip | null>(null);
  const abort = React.useRef<AbortController | null>(null);
  const engine = engines.find((e) => e.package === pkg) ?? engines[0];

  const trimmed = text.trim();
  const length = [...trimmed].length;
  const speedValue = speed === "" ? 0 : Number(speed);
  const speedBad = speed !== "" && !(speedValue >= MIN_SPEED && speedValue <= MAX_SPEED);
  // Why Generate is off (an empty box needs no explanation).
  const problem =
    length > MAX_TEXT
      ? `The text is ${length - MAX_TEXT} characters too long.`
      : trimmed.startsWith("-")
        ? "The text may not start with a dash."
        : speedBad
          ? `Speed is between ${MIN_SPEED} and ${MAX_SPEED}.`
          : "";
  const canGenerate = !busy && trimmed !== "" && !problem;

  const generate = async () => {
    if (!canGenerate) return;
    const ctl = new AbortController();
    abort.current = ctl;
    setBusy(true);
    setError("");
    setClip(null);
    try {
      const response = await fetch("/api/go-data/onnx/speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctl.signal,
        body: JSON.stringify({
          package: engine.package,
          input: text,
          voice,
          speed: speedValue,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? `${response.status}`);
      setClip(body as Clip);
    } catch (e) {
      if (ctl.signal.aborted) setError("Cancelled: nothing was saved.");
      else setError(errorText(e));
    } finally {
      abort.current = null;
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-4 border rounded-sm p-4">
      {engines.length > 1 && (
        <label className="flex flex-col gap-1">
          Engine
          <select
            className={field}
            value={engine.package}
            onChange={(e) => {
              setPkg(e.target.value);
              setVoice(0); // each engine has its own voices
            }}
          >
            {engines.map((e) => (
              <option key={e.package} value={e.package}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1">
        <span className="flex items-baseline justify-between">
          Text
          <span
            className={`text-xs ${length > MAX_TEXT ? "text-red-600" : "text-gray-500"}`}
          >
            {length} / {MAX_TEXT}
          </span>
        </span>
        <textarea
          className={field}
          rows={6}
          value={text}
          placeholder="Type or paste the text to speak"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void generate();
            }
          }}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          Voice
          {engine.voices > 0 ? (
            <select
              className={field}
              value={voice}
              onChange={(e) => setVoice(Number(e.target.value))}
            >
              {Array.from({ length: engine.voices }, (_, i) => (
                <option key={i} value={i}>
                  Voice {i}
                </option>
              ))}
            </select>
          ) : (
            // A model installed from the catalog does not say how many voices it has: most are one.
            <input
              className={field}
              type="number"
              min={0}
              step={1}
              value={voice}
              title="The number of voices of this model is not known: 0 is the first one"
              onChange={(e) => setVoice(Math.max(0, Math.floor(Number(e.target.value)) || 0))}
            />
          )}
        </label>
        <label className="flex flex-col gap-1">
          Speed
          <input
            className={`${field} ${speedBad ? "border-red-500" : ""}`}
            type="number"
            min={MIN_SPEED}
            max={MAX_SPEED}
            step="0.05"
            value={speed}
            placeholder="1 (normal)"
            onChange={(e) => setSpeed(e.target.value)}
          />
        </label>
      </div>
      <div className="flex items-center gap-2">
        <button className={primary} disabled={!canGenerate} onClick={generate}>
          {busy ? "Generating..." : "Generate"}
        </button>
        {busy ? (
          <button className={button} onClick={() => abort.current?.abort()}>
            Cancel
          </button>
        ) : (
          <span className="text-xs text-gray-500">Ctrl+Enter</span>
        )}
        {problem && <span className="text-sm text-amber-700">{problem}</span>}
      </div>
      {error && <div className="text-red-600 wrap-break-word">{error}</div>}
      {clip && (
        <div className="flex flex-col gap-2 border-t pt-4">
          <audio controls src={`/api/webui-generations/${clip.wav}`} className="w-full" />
          <img src={`/api/webui-generations/${clip.png}`} alt="waveform" className="w-full" />
          <div className="text-sm text-gray-600">
            {clip.seconds.toFixed(1)} s, saved as <code>{clip.folder}</code>.{" "}
            <a className="underline" href={`/api/webui-generations/${clip.wav}`} download>
              Download
            </a>
            {" · "}
            <Link className="underline" to="/outputs/outputs">
              Open History
            </Link>
          </div>
        </div>
      )}
    </section>
  );
};

/** What each engine is, below the form: the facts that do not need a place in it. */
const Details = ({ engines }: { engines: Engine[] }) => (
  <ul className="text-sm text-gray-600 list-disc pl-5">
    {engines.map((e) => (
      <li key={e.package}>
        {e.name}: {e.installed ? "installed" : "not installed"}
        {e.language ? `, ${e.language}` : ""}, {e.voices > 0 ? `${e.voices} voices` : "voices not known"}, license {e.license}.
      </li>
    ))}
  </ul>
);

export default OnnxPage;
