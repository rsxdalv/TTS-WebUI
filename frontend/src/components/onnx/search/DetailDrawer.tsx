import React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { XIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { errorText } from "../../../functions/goData";
import { onnxModelHref } from "../../../functions/onnxRun";
import { fetchDetail } from "./detail";
import { InstallState } from "./InstallState";
import { languageName } from "./languages";
import { licenseInfo, licenseOrigin, SHERPA_DOCS, sourcePage } from "./licenses";
import { SamplePlayer } from "./SampleButton";
import { formatSize } from "./size";
import { button, buttonPrimary, codeBlock, errorColor, link, muted, okColor } from "./styles";
import { TaskChip } from "./TaskChip";
import { rowKey, type Entry, type RowContext } from "./types";

export type DetailDrawerProps = {
  /** The chosen row; null = closed. */
  entry: Entry | null;
  ctx: RowContext;
  /** The catalog server, for /files and /pin. */
  base: string;
  onClose: () => void;
};

/** Everything about one model, at the side of the page; a stack's builds are compared here. Esc closes. */
export const DetailDrawer = ({ entry, ctx, base, onClose }: DetailDrawerProps) => {
  // there is no Dialog.Trigger (a row opens it), so closing has to be told where the focus was
  const opener = React.useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement as HTMLElement | null;
          }}
          onCloseAutoFocus={(event) => {
            if (!opener.current?.isConnected) return;
            event.preventDefault();
            opener.current.focus();
          }}
          // the install log floats over the drawer: using it must not close the drawer
          onInteractOutside={(event) => {
            if ((event.target as Element).closest?.("[data-install-log]")) event.preventDefault();
          }}
          className="fixed inset-y-0 right-0 z-50 flex w-full flex-col gap-4 overflow-y-auto border-l border-gray-300 bg-white p-4 text-sm text-gray-900 shadow-xl sm:max-w-xl dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
        >
          {entry && <Details key={rowKey(entry)} entry={entry} ctx={ctx} base={base} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

const fileName = (e: Entry) => e.name.replace(/\.tar\.bz2$/, "");

/** The day a source last changed a model; "" when it does not say. */
export const day = (updated?: string) => (updated && !updated.startsWith("0001") ? updated.slice(0, 10) : "");

const size = (e: Entry) => (e.size ? formatSize(e.size) : "—");

const Details = ({ entry, ctx, base }: { entry: Entry; ctx: RowContext; base: string }) => {
  const builds = entry.variants && entry.variants.length > 1 ? entry.variants : [entry];
  const [chosen, setChosen] = React.useState(rowKey(entry));
  const build = builds.find((b) => rowKey(b) === chosen) ?? entry;

  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Dialog.Title className="text-lg font-semibold break-words">{entry.title ?? fileName(entry)}</Dialog.Title>
          <div className={`break-all font-mono text-xs ${muted}`}>{fileName(build)}</div>
        </div>
        <Dialog.Close className={`${button} shrink-0`} aria-label="Close details">
          <XIcon className="h-4 w-4" />
        </Dialog.Close>
      </div>

      {builds.length > 1 && <Variants builds={builds} chosen={rowKey(build)} onChoose={setChosen} ctx={ctx} />}

      <div className="flex flex-wrap items-center gap-2">
        <Actions entry={build} ctx={ctx} />
        {ctx.install?.name === build.name && (
          <span
            role="status"
            className={ctx.install.state === "failed" ? errorColor : ctx.install.state === "done" ? okColor : muted}
          >
            {ctx.install.state === "running"
              ? ctx.install.lines[ctx.install.lines.length - 1] ?? "Installing…"
              : ctx.install.state === "done"
                ? "Installed"
                : `Install failed: ${ctx.install.lines[ctx.install.lines.length - 1] ?? ""}`}
          </span>
        )}
      </div>

      <SamplePlayer entry={build} />
      <Facts entry={build} />
      <BuildText key={rowKey(build)} entry={build} base={base} />
    </>
  );
};

/** Install, or Open and Remove, for one build; nothing for one this app cannot run. */
const Actions = ({ entry: e, ctx }: { entry: Entry; ctx: RowContext }) => {
  const installed = e.package ? ctx.installed[e.package] : undefined;
  const refused = ctx.privileges !== null && !ctx.privileges.allowed;
  return (
    <InstallState entry={e} ctx={ctx}>
      {installed ? (
        <span className="inline-flex gap-1">
          <Link className={button} to={onnxModelHref(installed)}>
            Open
          </Link>
          {installed.user && (
            <button type="button" className={button} onClick={() => ctx.onRemove(e.package!)}>
              Remove
            </button>
          )}
        </span>
      ) : e.runnable && !e.pinned ? (
        <button
          type="button"
          className={buttonPrimary}
          disabled={ctx.installing || refused}
          title={refused ? "Installing is done on the control port" : ""}
          aria-label={`Install ${fileName(e)}`}
          onClick={() => ctx.onInstall(e)}
        >
          Install
        </button>
      ) : null}
    </InstallState>
  );
};

/** The builds of a stack side by side. Choosing one shows its facts below. */
const Variants = ({
  builds,
  chosen,
  onChoose,
  ctx,
}: {
  builds: Entry[];
  chosen: string;
  onChoose: (key: string) => void;
  ctx: RowContext;
}) => {
  const languages = new Set(builds.map((b) => b.language)).size > 1;
  return (
    <section className="flex flex-col gap-1">
      <h3 className="font-semibold">{builds.length} variants</h3>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className={`border-b border-gray-300 dark:border-gray-700 ${muted}`}>
              <th className="py-1 pr-2 font-medium">Variant</th>
              <th className="py-1 pr-2 text-right font-medium">Size</th>
              <th className="py-1 pr-2 font-medium">Quantization</th>
              <th className="py-1 pr-2 font-medium">Updated</th>
              <th className="py-1 font-medium">
                <span className="sr-only">Status</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {builds.map((b) => {
              const key = rowKey(b);
              const on = key === chosen;
              const label = b.variant_label || "default";
              // a Whisper label already says it: "tiny, English only"
              const said = /English only|multilingual/.test(label);
              const name = [languages && !said ? b.language : "", label].filter(Boolean).join(", ");
              return (
                <tr
                  key={key}
                  className={`cursor-pointer border-b border-gray-200 dark:border-gray-800 ${on ? "bg-sky-100 dark:bg-sky-950" : "hover:bg-gray-100 dark:hover:bg-gray-800"}`}
                  onClick={() => onChoose(key)}
                >
                  <td className="py-1 pr-2">
                    <button type="button" className="text-left" aria-pressed={on} title={fileName(b)} onClick={() => onChoose(key)}>
                      {name}
                    </button>
                  </td>
                  <td className="whitespace-nowrap py-1 pr-2 text-right tabular-nums">{size(b)}</td>
                  <td className="py-1 pr-2">{b.precision || <span className={muted}>—</span>}</td>
                  <td className="whitespace-nowrap py-1 pr-2 tabular-nums">{day(b.updated) || "—"}</td>
                  <td className={`whitespace-nowrap py-1 text-xs ${okColor}`}>
                    {b.package && ctx.installed[b.package] ? "installed" : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <>
    <dt className={muted}>{label}</dt>
    <dd className="min-w-0 break-words">{children}</dd>
  </>
);

const External = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a className={link} href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

const Facts = ({ entry: e }: { entry: Entry }) => {
  const codes = e.languages?.length ? e.languages : e.language ? [e.language] : [];
  const spoken = codes.map((c) => languageName(c)).join(", ") || (e.multilingual ? "Multilingual (not listed)" : "");
  const license = e.license ? licenseInfo(e.license) : null;
  const origin = licenseOrigin(e.license_source);
  const page = sourcePage(e);
  return (
    <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1">
      {e.task && (
        <Fact label="Task">
          <TaskChip task={e.task} />
        </Fact>
      )}
      {spoken && <Fact label="Languages">{spoken}</Fact>}
      {(e.streaming || e.task === "stt") && <Fact label="Mode">{e.streaming ? "Streaming" : "Offline"}</Fact>}
      <Fact label="Size">{size(e)}</Fact>
      {e.precision && <Fact label="Quantization">{e.precision}</Fact>}
      {!!e.sample_rate && <Fact label="Sample rate">{e.sample_rate.toLocaleString("en-US")} Hz</Fact>}
      <Fact label="License">
        {license ? (
          <>
            {license.url ? <External href={license.url}>{license.name}</External> : license.name}
            {license.note && <div className={muted}>{license.note}</div>}
            {origin && (
              <div className={`${muted} break-words`}>
                {origin.href ? <External href={origin.href}>{origin.text}</External> : origin.text}
              </div>
            )}
          </>
        ) : (
          <span className={muted}>Not listed by the source</span>
        )}
      </Fact>
      {day(e.updated) && <Fact label="Updated">{day(e.updated)}</Fact>}
      {e.downloads > 0 && (
        <Fact label="Downloads">
          {e.downloads.toLocaleString("en-US")} ({e.origin === "huggingface" ? "Hugging Face" : "GitHub release"})
        </Fact>
      )}
      <Fact label="Runs on">
        {e.runnable ? e.engine || "this app" : <span className={muted}>{e.run_note || "Not runnable here"}</span>}
      </Fact>
      {e.shape && <Fact label="Input / output">{e.shape}</Fact>}
      <Fact label="Source">
        <span className="flex flex-wrap gap-x-3">
          {page && <External href={page.href}>{page.label}</External>}
          {e.origin !== "huggingface" && (
            <>
              {e.url && <External href={e.url}>Download file</External>}
              <External href={SHERPA_DOCS}>sherpa-onnx model docs</External>
            </>
          )}
        </span>
      </Fact>
      {e.sha256 && (
        <Fact label="sha256">
          <span className="break-all font-mono text-xs">{e.sha256}</span>
        </Fact>
      )}
    </dl>
  );
};

/** A repo's files, or the pin snippet of a sherpa-onnx file (which is the one file of that model). */
const BuildText = ({ entry, base }: { entry: Entry; base: string }) => {
  const hf = entry.origin === "huggingface";
  const [text, setText] = React.useState<string | null>(null);
  const [error, setError] = React.useState("");
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    const ctl = new AbortController();
    fetchDetail(base, entry, ctl.signal)
      .then((d) => setText(d.text))
      .catch((err) => !ctl.signal.aborted && setError(errorText(err)));
    return () => ctl.abort();
    // keyed by the build: one load each
  }, [base, entry.name, entry.origin]);

  return (
    <section className="flex flex-col gap-1">
      {!hf && (
        <>
          <h3 className="font-semibold">File</h3>
          <div className="break-all">
            {entry.name} <span className={muted}>({size(entry)})</span>
          </div>
        </>
      )}
      <div className="flex items-center gap-2">
        <h3 className="mr-auto font-semibold">{hf ? "Files" : "Code snippet (pin.go)"}</h3>
        {text !== null && (
          <button
            type="button"
            className={button}
            onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true))}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        )}
      </div>
      {error ? (
        <div className={`${errorColor} whitespace-pre-wrap`}>{error}</div>
      ) : (
        <pre className={`${codeBlock} max-h-72 shrink-0`}>{text ?? "Loading…"}</pre>
      )}
    </section>
  );
};
