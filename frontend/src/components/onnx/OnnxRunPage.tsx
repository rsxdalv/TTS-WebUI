import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { UploadIcon } from "lucide-react";
import { Template } from "../Template";
import { cn } from "../../lib/utils";
import { errorText, goGetJson } from "../../functions/goData";
import { formatBytes } from "../../functions/formatBytes";
import type { OnnxEngine } from "../../functions/onnxEngines";
import { audioForOnnx, onnxOptionFields, onnxOptions, runOnnx, type OnnxResults, type OnnxRunShape } from "../../functions/onnxRun";
import { Badge, Button, buttonClass, Card, kit, Notice, Page, Section } from "../kit";
import { OnnxOptions } from "./OnnxOptions";
import { usePasteFiles } from "../audio/usePasteFiles";
import { RunStatus } from "../RunStatus";

/** The task to pick in the ONNX searcher to find a model for each page. */
const SEARCH_FOR: Record<OnnxRunShape, string> = {
  transcribe: "speech to text",
  process: "noise removal or stem separation",
  analyze: "voice activity, speaker or sound classification",
  punctuate: "punctuation",
};

const heading = cn("text-sm font-semibold", kit.ink);

/** A file picker that is also a drop target. The input stays reachable by keyboard: the label around it shows its focus. */
const FileDrop = ({ file, onFile }: { file: File | null; onFile: (file: File | null) => void }) => {
  const [over, setOver] = React.useState(false);
  const area = React.useRef<HTMLLabelElement>(null);
  usePasteFiles(area);
  return (
    <label
      ref={area}
      data-paste-area
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const dropped = e.dataTransfer.files?.[0];
        if (dropped) onFile(dropped);
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center focus-within:outline-2 focus-within:outline-sky-600",
        over || file
          ? "border-sky-600 bg-sky-50 dark:border-sky-500 dark:bg-sky-950"
          : "border-gray-400 bg-gray-50 hover:border-sky-600 dark:border-gray-600 dark:bg-gray-900",
      )}
    >
      <input type="file" accept="audio/*" className="sr-only" aria-label="Audio file" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
      <UploadIcon className={cn("h-6 w-6", kit.muted)} aria-hidden="true" />
      {file ? (
        <>
          <span className={cn("break-all text-sm font-semibold", kit.ink)}>{file.name}</span>
          <span className={cn("text-xs", kit.muted)}>{formatBytes(file.size)} · click, drop or paste another file to replace it</span>
        </>
      ) : (
        <>
          <span className={cn("text-sm font-semibold", kit.ink)}>Drop or paste an audio file here</span>
          <span className={buttonClass("secondary")}>Choose a file</span>
        </>
      )}
    </label>
  );
};

/** Nothing to run: say what to get and where. */
const NoModel = ({ shape, others }: { shape: OnnxRunShape; others: OnnxEngine[] }) => (
  <Card stripe="warning" className="flex flex-col items-start gap-3 p-5">
    <h2 className={cn("text-base font-semibold", kit.ink)}>No model for this is installed yet.</h2>
    <p className={kit.prose}>
      Find one in the ONNX searcher (task: {SEARCH_FOR[shape]}), install it, and come back to this page.
    </p>
    <div className="flex flex-wrap gap-2">
      <Link className={buttonClass("primary", "md")} to="/extensions/onnx-search">
        Find a model in the ONNX searcher
      </Link>
      {others.length > 0 && (
        <Link className={buttonClass("secondary", "md")} to="/extensions/catalog?installed=1">
          Install {others.length === 1 ? others[0].name : `one of ${others.length} listed models`}
        </Link>
      )}
    </div>
  </Card>
);

/**
 * The page of one shape of ONNX model: pick an installed model, give it a file or
 * a text, see what comes back. `children` draws the result.
 */
export const OnnxRunPage = <S extends OnnxRunShape>({
  shape,
  title,
  blurb,
  children,
}: {
  shape: S;
  title: string;
  blurb: string;
  children: (result: OnnxResults[S]) => React.ReactNode;
}) => {
  const [params, setParams] = useSearchParams();
  const [engines, setEngines] = React.useState<OnnxEngine[] | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [note, setNote] = React.useState("");
  const [result, setResult] = React.useState<OnnxResults[S] | null>(null);
  const abort = React.useRef<AbortController | null>(null);
  // kept per model, so a value typed for one is never sent to another
  const [values, setValues] = React.useState<Record<string, Record<string, string>>>({});

  React.useEffect(() => {
    goGetJson<OnnxEngine[]>("/api/go-data/onnx/engines")
      .then(setEngines)
      .catch((e) => setError(errorText(e)));
  }, []);

  const ofShape = (engines ?? []).filter((e) => e.shape === shape);
  const mine = ofShape.filter((e) => e.installed);
  const engine = mine.find((e) => e.package === params.get("model")) ?? mine[0];
  const takesText = shape === "punctuate";
  const fields = engine ? onnxOptionFields(engine) : [];
  const mineValues = (engine && values[engine.package]) || {};
  const ready = !!engine && !busy && (takesText ? text.trim() !== "" : !!file);

  const run = async () => {
    if (!ready) return;
    const ctl = new AbortController();
    abort.current = ctl;
    setBusy(true);
    setError("");
    setNote("");
    setResult(null);
    try {
      const options = onnxOptions(fields, mineValues);
      let body: Parameters<typeof runOnnx>[1] = { package: engine.package, input: text, options };
      if (!takesText) {
        const audio = await audioForOnnx(file!, shape, engine.input_rate);
        if (audio.cut) setNote("The clip is long: only its beginning was sent.");
        body = { package: engine.package, audio: audio.base64, options };
      }
      setResult(await runOnnx(shape, body, ctl.signal));
    } catch (e) {
      setError(ctl.signal.aborted ? "Cancelled: nothing was saved." : errorText(e));
    } finally {
      abort.current = null;
      setBusy(false);
    }
  };

  return (
    <Template title={title}>
      <Page
        title={title}
        description={blurb}
        actions={
          <Link className={buttonClass("secondary")} to="/extensions/onnx-search">
            Get more models
          </Link>
        }
      >
        {!engines && !error && <p className={kit.prose}>Looking for installed models…</p>}
        {engines && !engine && <NoModel shape={shape} others={ofShape} />}
        {engine && (
          <Section title="Input" count={`${mine.length} ${mine.length === 1 ? "model" : "models"} installed`} bodyClassName="gap-3">
            <Card>
              <label className={cn("flex flex-col gap-1", heading)}>
                Model
                <select
                  className={cn(kit.field, "w-full font-normal")}
                  value={engine.package}
                  onChange={(e) => setParams({ model: e.target.value }, { replace: true })}
                >
                  {mine.map((e) => (
                    <option key={e.package} value={e.package}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
            </Card>
            <Card className="flex flex-col gap-1">
              {takesText ? (
                <label className={cn("flex flex-col gap-1", heading)}>
                  Text
                  <textarea
                    className={cn(kit.field, "w-full font-normal")}
                    rows={6}
                    placeholder="Type or paste text that has no punctuation"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                </label>
              ) : (
                <>
                  <span className={heading}>Audio file</span>
                  <FileDrop file={file} onFile={setFile} />
                </>
              )}
            </Card>
            {fields.length > 0 && (
              <Card className="flex flex-col gap-3">
                <OnnxOptions
                  fields={fields}
                  values={mineValues}
                  onChange={(name, value) => setValues((all) => ({ ...all, [engine.package]: { ...all[engine.package], [name]: value } }))}
                />
              </Card>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="md" className="min-w-32" disabled={!ready} onClick={run}>
                {busy ? "Running…" : "Run"}
              </Button>
              {busy && (
                <Button size="md" onClick={() => abort.current?.abort()}>
                  Cancel
                </Button>
              )}
              {!ready && !busy && <span className={cn("text-sm", kit.muted)}>{takesText ? "Enter some text to run." : "Choose an audio file to run."}</span>}
              {note && <Badge tone="warning" className="whitespace-normal">{note}</Badge>}
            </div>
            <RunStatus busy={busy} />
          </Section>
        )}
        {error && (
          <Notice tone="danger" className="wrap-break-word" role="alert">
            {error}
          </Notice>
        )}
        {result && (
          <Section title="Result">
            <Card stripe="success" className="flex flex-col gap-3">
              {children(result)}
            </Card>
          </Section>
        )}
      </Page>
    </Template>
  );
};
