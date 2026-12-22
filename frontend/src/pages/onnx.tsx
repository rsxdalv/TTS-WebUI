import React from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Template } from "../components/Template";
import { DownloadNotice } from "../components/DownloadNotice";
import { buttonClass, kit } from "../components/kit";
import { cn } from "../lib/utils";
import { AudioOutput } from "../components/AudioComponents";
import { getWebuiURLWithHost } from "../data/getWebuiURL";
import { errorText, goGetJson } from "../functions/goData";
import { LauncherExtensionsLink } from "../components/LauncherExtensionsLink";
import { familyTitle, isSpeech, onnxShapeHref, type OnnxEngine as Engine } from "../functions/onnxEngines";
import { onnxOptionFields, onnxOptions } from "../functions/onnxRun";
import { OnnxOptions } from "../components/onnx/OnnxOptions";
import { referenceClip } from "../functions/referenceWav";
import { familyEngines, folderOf, pickers } from "../functions/mergedOnnx";
import OnnxOverview from "./onnxOverview";
import { SEND_TO_WITHOUT_AUDIO } from "../functions/sendTo";

type Clip = {
  folder: string;
  wav: string;
  png: string;
  seconds: number;
};

/** What the Go side accepts (core/internal/platform/onnx/run.go); checked here so the page says it before a 400 does. */
const MAX_TEXT = 4000;
const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

const field = cn(kit.field, "w-full");
const button = buttonClass("secondary", "md");
const primary = buttonClass("primary", "md");
/** A raised block on the page's pale background, like the cards of /onnx. */
const panel = cn("rounded-xl p-4 shadow-sm", kit.edge, kit.surface);

/**
 * The onnx platform: engines run by a native ONNX runtime that TTS WebUI
 * downloads on demand (no Python). Installing one is done on the launcher's
 * Extensions page; generating is here, on the page of one model (/onnx/<package>).
 * /onnx itself is the listing (onnxOverview.tsx). The clip is saved by Go in
 * outputs/ and appears in History. Cancel stops the program.
 */
const OnnxEnginePage = ({ pkg }: { pkg: string }) => {
  const [engines, setEngines] = React.useState<Engine[] | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    goGetJson<Engine[]>("/api/go-data/onnx/engines")
      .then(setEngines)
      .catch((e) => setError(errorText(e)));
  }, []);
  const ready = (engines ?? []).filter((e) => e.installed && isSpeech(e));
  const chosen = (engines ?? []).find((e) => e.package === pkg);
  const launcher = <LauncherExtensionsLink text="launcher's Extensions page" />;
  // links to a model go to /onnx/<package>; one that is not speech has its own page
  if (chosen && !isSpeech(chosen)) return <Navigate replace to={onnxShapeHref(chosen.shape!, chosen.package)} />;

  return (
    <Template title={chosen?.name ?? "ONNX"}>
      <div className="flex flex-col gap-5 p-4 w-full max-w-3xl">
        <header className="flex flex-col gap-1">
          <Link className={cn("self-start text-xs", kit.link)} to="/onnx">
            ← ONNX models
          </Link>
          <h1 className={cn("text-2xl font-bold", kit.ink)}>{chosen?.name ?? "ONNX"}</h1>
          <p className={kit.prose}>
            Speech models run by a native ONNX runtime on the CPU, with no
            Python. The pinned model is installed on the {launcher}; any other from the sherpa-onnx
            catalog on the <Link className={kit.link} to="/extensions/onnx-search">Onnx searcher</Link>.
          </p>
        </header>
        {error && <div className="text-red-600">{error}</div>}
        {engines && !chosen && (
          <p>
            No ONNX engine is called <code>{pkg}</code>.{" "}
            <Link className="underline" to="/onnx">
              List the models
            </Link>
            .
          </p>
        )}
        {chosen && !chosen.installed && (
          <p className={panel}>
            <b>{chosen.name}</b> is not installed
            {chosen.detail ? ` (${chosen.detail})` : ""}. Install it on the{" "}
            {launcher}.
          </p>
        )}
        {chosen?.installed && <Generate key={pkg} engines={ready} initial={chosen.package} locked />}
      </div>
    </Template>
  );
};

/** `locked`: the page of one engine (/onnx/<package>): no other engine to pick (a family still has its pickers). */
const Generate = ({ engines, initial, locked = false }: { engines: Engine[]; initial?: string; locked?: boolean }) => {
  const [pkg, setPkg] = React.useState(initial ?? engines[0].package);
  const [text, setText] = React.useState("");
  const [voice, setVoice] = React.useState(0);
  const [speed, setSpeed] = React.useState("");
  const [language, setLanguage] = React.useState("");
  const [reference, setReference] = React.useState("");
  const [referenceText, setReferenceText] = React.useState("");
  const [optionValues, setOptionValues] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [clip, setClip] = React.useState<Clip | null>(null);
  const abort = React.useRef<AbortController | null>(null);
  const engine = engines.find((e) => e.package === pkg) ?? engines[0];
  // A family of catalog voices (Piper) is one choice in Engine and has pickers of its own, not a long list.
  const family = familyEngines(engines, engine);
  const pick = pickers(family, engine);
  const options = engines.filter((e, i) => {
    const f = folderOf(e);
    if (!f) return true;
    if (f === folderOf(engine)) return e.package === engine.package; // the chosen one stands for its family
    return engines.findIndex((x) => folderOf(x) === f) === i; // the first one does for another
  });
  const choose = (e?: Engine) => {
    if (!e) return;
    setPkg(e.package);
    setVoice(0); // each engine has its own voices
    setLanguage("");
    setOptionValues({});
  };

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
          : engine.reference && !reference
            ? "This model needs a reference clip."
            : engine.reference_text && !referenceText.trim()
              ? "This model needs the words of the reference clip."
              : "";
  const canGenerate = !busy && trimmed !== "" && !problem;
  const optionFields = onnxOptionFields(engine);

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
          ...(language ? { language } : {}),
          options: onnxOptions(optionFields, optionValues),
          ...(engine.reference ? { reference, reference_text: referenceText } : {}),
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
    <section className={cn("flex flex-col gap-4", panel)}>
      {!locked && options.length > 1 && (
        <label className="flex flex-col gap-1">
          Engine
          <select className={field} value={engine.package} onChange={(e) => choose(engines.find((x) => x.package === e.target.value))}>
            {options.map((e) => (
              <option key={e.package} value={e.package}>
                {folderOf(e) ? `${familyTitle(folderOf(e)!)} (${familyEngines(engines, e).length})` : e.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {family.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {/* a picker with one choice (Kitten has one language) says nothing: it is not shown */}
          {pick.languages.length > 1 && (
            <label className="flex min-w-[8rem] flex-1 flex-col gap-1">
              Language
              <select className={field} value={engine.language || "other"} onChange={(e) => choose(pick.pick(e.target.value))}>
                {pick.languages.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
          )}
          {pick.voices.length > 1 && (
            <label className="flex min-w-[8rem] flex-1 flex-col gap-1">
              {pick.voiceLabel}
              <select
                className={field}
                value={pick.voice}
                onChange={(e) => choose(pick.pick(engine.language || "other", e.target.value, engine.precision || "default"))}
              >
                {pick.voices.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          )}
          {pick.precisions.length > 1 && (
            <label className="flex min-w-[8rem] flex-1 flex-col gap-1">
              Precision
              <select
                className={field}
                value={engine.precision || "default"}
                onChange={(e) => choose(pick.pick(engine.language || "other", pick.voice, e.target.value))}
              >
                {pick.precisions.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
          )}
        </div>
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
      {engine.reference && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            Reference clip
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setReference("");
                if (file)
                  referenceClip(file)
                    .then((c) => setReference(c.base64))
                    .catch((err) => setError(errorText(err)));
              }}
            />
          </label>
          {engine.reference_text && (
            <label className="flex flex-col gap-1">
              Words of the reference clip
              <input className={field} value={referenceText} onChange={(e) => setReferenceText(e.target.value)} />
            </label>
          )}
        </div>
      )}
      {!!engine.languages?.length && (
        <label className="flex flex-col gap-1">
          Language
          <select className={field} value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="">default</option>
            {engine.languages.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
      )}
      <OnnxOptions fields={optionFields} values={optionValues} onChange={(name, v) => setOptionValues((o) => ({ ...o, [name]: v }))} />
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
            className={cn(field, speedBad && "border-red-500 dark:border-red-500")}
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
      <DownloadNotice busy={busy} />
      {error && <div className="text-red-600 wrap-break-word">{error}</div>}
      {clip && (
        <div className="flex flex-col gap-2 border-t pt-4">
          {/* the full address: "Send to..." targets read a bare path from disk, not from this app */}
          <AudioOutput
            label="Output"
            audioOutput={{ url: getWebuiURLWithHost(clip.wav) }}
            filter={SEND_TO_WITHOUT_AUDIO}
          />
          <div className="text-sm text-gray-600">
            {clip.seconds.toFixed(1)} s, saved as <code>{clip.folder}</code>.{" "}
            <Link className="underline" to="/outputs/outputs">
              Open History
            </Link>
          </div>
        </div>
      )}
    </section>
  );
};

/** /onnx is the listing of the models; /onnx/<package> is the page of one, where it is run. */
const OnnxPage = () => {
  const { pkg } = useParams();
  return pkg ? <OnnxEnginePage pkg={pkg} /> : <OnnxOverview />;
};

export default OnnxPage;
