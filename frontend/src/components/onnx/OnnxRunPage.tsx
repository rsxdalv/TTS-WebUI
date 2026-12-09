import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Template } from "../Template";
import { errorText, goGetJson } from "../../functions/goData";
import type { OnnxEngine } from "../../functions/onnxEngines";
import { audioForOnnx, onnxOptionFields, onnxOptions, runOnnx, type OnnxResults, type OnnxRunShape } from "../../functions/onnxRun";
import { OnnxOptions } from "./OnnxOptions";

const field = "border rounded-sm px-2 py-1 w-full bg-transparent";
const primary = "rounded-sm px-3 py-1 bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50";
const button = "border rounded-sm px-3 py-1 bg-gray-100 hover:bg-gray-200";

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

  const mine = (engines ?? []).filter((e) => e.shape === shape && e.installed);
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
        const audio = await audioForOnnx(file!, shape);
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
      <div className="flex flex-col gap-4 p-4 w-full max-w-3xl">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-sm text-gray-600">
            {blurb} Models are installed from the{" "}
            <Link className="underline" to="/onnx-search">
              Onnx searcher
            </Link>
            .
          </p>
        </header>
        {engines && !engine && <p className="border rounded-sm p-3">No model for this is installed yet.</p>}
        {engine && (
          <section className="flex flex-col gap-4 border rounded-sm p-4">
            <label className="flex flex-col gap-1">
              Model
              <select className={field} value={engine.package} onChange={(e) => setParams({ model: e.target.value }, { replace: true })}>
                {mine.map((e) => (
                  <option key={e.package} value={e.package}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            {takesText ? (
              <label className="flex flex-col gap-1">
                Text
                <textarea className={field} rows={6} value={text} onChange={(e) => setText(e.target.value)} />
              </label>
            ) : (
              <label className="flex flex-col gap-1">
                Audio file
                <input type="file" accept="audio/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
            )}
            <OnnxOptions
              fields={fields}
              values={mineValues}
              onChange={(name, value) => setValues((all) => ({ ...all, [engine.package]: { ...all[engine.package], [name]: value } }))}
            />
            <div className="flex items-center gap-2">
              <button className={primary} disabled={!ready} onClick={run}>
                {busy ? "Running..." : "Run"}
              </button>
              {busy && (
                <button className={button} onClick={() => abort.current?.abort()}>
                  Cancel
                </button>
              )}
              {note && <span className="text-sm text-amber-700">{note}</span>}
            </div>
          </section>
        )}
        {error && <div className="text-red-600 wrap-break-word">{error}</div>}
        {result && <section className="flex flex-col gap-2 border rounded-sm p-4">{children(result)}</section>}
      </div>
    </Template>
  );
};
