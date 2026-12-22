import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../components/Template";
import { LauncherExtensionsLink } from "../components/LauncherExtensionsLink";
import { Badge, buttonClass, Card, kit, Notice, Page, Section } from "../components/kit";
import { errorText, goGetJson } from "../functions/goData";
import { onnxHref, type OnnxEngine } from "../functions/onnxEngines";
import { familyOpenHref, onnxShapeGroups, type OnnxFamilyGroup, type OnnxShapeGroup } from "../functions/onnxOverview";
import { cn } from "../lib/utils";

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

const divider = "border-gray-200 dark:border-gray-700";

/** One model: its name, whether it is installed, what is known about it, and Open when there is a page to go to. */
const Row = ({ e }: { e: OnnxEngine }) => (
  <li className="flex items-center justify-between gap-3 px-3 py-2.5">
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {e.installed ? (
          <Link className={cn("font-medium underline-offset-2 hover:underline", kit.ink)} to={onnxHref(e)}>
            {e.name}
          </Link>
        ) : (
          <span className={cn("font-medium", kit.ink)}>{e.name}</span>
        )}
        <Badge tone={e.installed ? "success" : "neutral"}>{e.installed ? "Installed" : "Not installed"}</Badge>
        {!e.user && <Badge tone="accent">Pinned</Badge>}
      </div>
      <div className={cn("text-xs", kit.muted)}>{facts(e)}</div>
      {!e.installed && e.detail && <div className={cn("text-xs", kit.muted)}>{e.detail}</div>}
    </div>
    {e.installed && (
      <Link className={cn(buttonClass("secondary"), "shrink-0")} to={onnxHref(e)} aria-label={`Open ${e.name}`}>
        Open
      </Link>
    )}
  </li>
);

const Rows = ({ engines }: { engines: OnnxEngine[] }) => (
  <ul className="divide-y divide-gray-200 dark:divide-gray-700">
    {engines.map((e) => (
      <Row key={e.package} e={e} />
    ))}
  </ul>
);

/** One family: a header with its Open, then a flat list, or a folder per language. */
const Family = ({ g }: { g: OnnxFamilyGroup }) => {
  const href = familyOpenHref(g);
  return (
    <Card stripe={g.installed ? "success" : "neutral"} className="overflow-hidden p-0">
      <div className={cn("flex items-center justify-between gap-3 border-b px-3 py-2", divider, kit.well)}>
        <h3 className={cn("flex flex-wrap items-center gap-2 font-semibold", kit.ink)}>
          {g.title}
          <span className={cn("text-xs font-normal", kit.muted)}>
            {g.installed} of {g.total} installed
          </span>
        </h3>
        {href && (
          <Link className={cn(buttonClass("primary"), "shrink-0")} to={href} aria-label={`Open ${g.title}`}>
            Open
          </Link>
        )}
      </div>
      {g.languages.map((l) =>
        // one language (Kitten): a flat list; several (Piper): a folder each, so hundreds of voices stay short
        g.languages.length === 1 ? (
          <Rows key={l.language} engines={l.engines} />
        ) : (
          // a folder with an installed model starts open, so its Open button is in sight
          <details key={l.language} className={cn("border-t first-of-type:border-t-0", divider)} open={l.engines.some((e) => e.installed)}>
            <summary className={cn("cursor-pointer px-3 py-2 text-sm font-medium hover:bg-gray-100 dark:hover:bg-gray-700", kit.ink, kit.focus)}>
              {l.language} <span className={cn("text-xs font-normal", kit.muted)}>({l.engines.length})</span>
            </summary>
            <div className={cn("border-t pl-3", divider)}>
              <Rows engines={l.engines} />
            </div>
          </details>
        )
      )}
    </Card>
  );
};

/** What a model does (speech, transcribe, ...), with the page that runs that shape and its families. */
const Shape = ({ s }: { s: OnnxShapeGroup }) => {
  const total = s.groups.reduce((n, g) => n + g.total, 0);
  const installed = s.groups.reduce((n, g) => n + g.installed, 0);
  return (
    <Section
      title={s.title}
      count={`${installed} of ${total} installed`}
      bodyClassName="gap-3"
      actions={
        s.shape !== "speech" && (
          <Link className={buttonClass("secondary")} to={`/onnx-${s.shape}`} aria-label={`Open the ${s.title} page`}>
            Open page
          </Link>
        )
      }
    >
      {s.groups.map((g) => (
        <Family key={g.family} g={g} />
      ))}
    </Section>
  );
};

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
      <Page
        title="ONNX"
        description={
          <>
            Speech and audio models run by a native ONNX runtime (sherpa-onnx) on the CPU, with no Python. The pinned model is
            installed on the <LauncherExtensionsLink text="launcher's Extensions page" />; any other from the sherpa-onnx
            catalog on the{" "}
            <Link className={kit.link} to="/extensions/onnx-search">
              Onnx searcher
            </Link>
            . Open a model to run it.
          </>
        }
        actions={
          <Link className={buttonClass("primary", "md")} to="/extensions/onnx-search">
            Find more models
          </Link>
        }
      >
        {engines && engines.length > 0 && (
          <div className={cn("flex flex-wrap items-center gap-2 text-sm", kit.prose)}>
            <Badge tone={ready ? "success" : "warning"}>Runtime {ready ? "installed" : "not installed"}</Badge>
            <span>
              {engines.filter((e) => e.installed).length} of {engines.length} models installed
            </span>
            {!ready && engines[0].detail && <span className={kit.muted}>{engines[0].detail}</span>}
          </div>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
        {engines && engines.length === 0 && <Notice>No ONNX model is known.</Notice>}
        {shapes.map((s) => (
          <Shape key={s.shape} s={s} />
        ))}
      </Page>
    </Template>
  );
};

export default OnnxOverview;
