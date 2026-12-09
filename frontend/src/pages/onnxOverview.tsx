import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../components/Template";
import { LauncherExtensionsLink } from "../components/LauncherExtensionsLink";
import { errorText, goGetJson } from "../functions/goData";
import { onnxHref, type OnnxEngine } from "../functions/onnxEngines";
import { onnxShapeGroups, type OnnxFamilyGroup } from "../functions/onnxOverview";

const facts = (e: OnnxEngine) =>
  [
    e.size || e.voice || "",
    e.precision,
    e.voices > 0 ? `${e.voices} voices` : "",
    e.engine && `sherpa-onnx ${e.engine}`,
    e.license && `license ${e.license}`,
  ]
    .filter(Boolean)
    .join(" · ");

/** One model: its name (a link to its page when it is installed), and what is known about it. */
const Row = ({ e }: { e: OnnxEngine }) => (
  <li className="flex flex-col gap-0.5 py-1.5">
    <div className="flex flex-wrap items-baseline gap-x-3">
      {e.installed ? (
        <Link className="font-medium underline-offset-2 hover:underline" to={onnxHref(e)}>
          {e.name}
        </Link>
      ) : (
        <span className="font-medium">{e.name}</span>
      )}
      <span className={`text-xs ${e.installed ? "text-green-600" : "text-gray-500"}`}>
        {e.installed ? "installed" : "not installed"}
        {e.user ? "" : " · pinned"}
      </span>
    </div>
    <div className="text-xs text-gray-500">{facts(e)}</div>
    {!e.installed && e.detail && <div className="text-xs text-gray-500">{e.detail}</div>}
  </li>
);

/** One family: a flat list, or a folder per language. */
const Family = ({ g }: { g: OnnxFamilyGroup }) => (
    <section className="flex flex-col gap-1 rounded-sm border p-3">
      <h3 className="font-semibold">
        {g.title}{" "}
        <span className="text-xs font-normal text-gray-500">
          {g.installed} of {g.total} installed
        </span>
      </h3>
      {g.languages.map((l) =>
        // one language (Kitten): a flat list; several (Piper): a folder each, so hundreds of voices stay short
        g.languages.length === 1 ? (
          <ul key={l.language} className="divide-y">
            {l.engines.map((e) => (
              <Row key={e.package} e={e} />
            ))}
          </ul>
        ) : (
          <details key={l.language} className="border-t first:border-t-0">
            <summary className="cursor-pointer py-1.5 text-sm">
              {l.language} <span className="text-xs text-gray-500">({l.engines.length})</span>
            </summary>
            <ul className="divide-y pl-3">
              {l.engines.map((e) => (
                <Row key={e.package} e={e} />
              ))}
            </ul>
          </details>
        )
      )}
    </section>
);

/**
 * /onnx: what the ONNX platform has, as a listing. The models by family and language, each with what is known
 * about it and a link to its page (/onnx/<package>), where it is run. Models are installed on the launcher's
 * Extensions page (the pinned one) or the Onnx searcher (any other of the sherpa-onnx catalog).
 */
const OnnxOverview = () => {
  const [engines, setEngines] = React.useState<OnnxEngine[] | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    goGetJson<OnnxEngine[]>("/api/go-data/onnx/engines")
      .then(setEngines)
      .catch((e) => setError(errorText(e)));
  }, []);
  const shapes = engines ? onnxShapeGroups(engines) : [];
  const ready = engines?.some((e) => e.platform_ready);

  return (
    <Template title="ONNX">
      <div className="flex w-full max-w-3xl flex-col gap-5 p-4">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">ONNX</h1>
          <p className="text-sm text-gray-600">
            Speech and audio models run by a native ONNX runtime (sherpa-onnx) on the CPU, with no Python. The pinned model is
            installed on the <LauncherExtensionsLink text="launcher's Extensions page" />; any other from the sherpa-onnx
            catalog on the{" "}
            <Link className="underline" to="/onnx-search">
              Onnx searcher
            </Link>
            . Open a model to run it.
          </p>
          {engines && engines.length > 0 && (
            <p className="text-xs text-gray-500">
              Runtime: {ready ? "installed" : `not installed${engines[0].detail ? ` (${engines[0].detail})` : ""}`} ·{" "}
              {engines.filter((e) => e.installed).length} of {engines.length} models installed
            </p>
          )}
        </header>
        {error && <div className="text-red-600">{error}</div>}
        {engines && engines.length === 0 && <p>No ONNX model is known.</p>}
        {shapes.map((s) => (
          <div key={s.shape} className="flex flex-col gap-2">
            <h2 className="flex flex-wrap items-baseline gap-x-3 text-lg font-bold">
              {s.title}
              {s.shape !== "speech" && (
                <Link className="text-xs font-normal underline" to={`/onnx-${s.shape}`}>
                  open the page
                </Link>
              )}
            </h2>
            {s.groups.map((g) => (
              <Family key={g.family} g={g} />
            ))}
          </div>
        ))}
      </div>
    </Template>
  );
};

export default OnnxOverview;
