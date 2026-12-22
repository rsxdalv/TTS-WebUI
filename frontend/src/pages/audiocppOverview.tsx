import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../components/Template";
import { Badge } from "../components/ui/badge";
import { LauncherExtensionsLink } from "../components/LauncherExtensionsLink";
import { errorText, goGetJson } from "../functions/goData";
import { audioCppModelHref } from "../functions/audioCppModels";
import { listedModels } from "../functions/audioCppOverview";
import type { Model, Status } from "../functions/audioCppModelOptions";

const facts = (m: Model) =>
  [
    m.size_mb > 0 ? `about ${m.size_mb} MB` : "",
    m.voices.length > 0 ? `${m.voices.length} voice${m.voices.length === 1 ? "" : "s"}` : m.clone ? "clones a voice from a clip" : "",
    m.mode,
    m.license && `license ${m.license}`,
  ]
    .filter(Boolean)
    .join(" · ");

/**
 * /audiocpp: what the audio.cpp platform has, as a listing: the platform and its server, and the installed models,
 * each with what is known about it and a link to its page (/audiocpp/<id>), where it is run. Models that are not
 * installed are not listed: models are installed through the Extensions pages.
 */
const AudioCppOverview = () => {
  const [status, setStatus] = React.useState<Status | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    goGetJson<Status>("/api/go-data/audiocpp/status")
      .then((s) => setStatus({ ...s, models: (s.models ?? []).map((m) => ({ ...m, voices: m.voices ?? [] })) }))
      .catch((e) => setError(errorText(e)));
  }, []);
  const models = status ? listedModels(status.models) : [];

  return (
    <Template title="audio.cpp">
      <div className="flex w-full max-w-3xl flex-col gap-5 p-4">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">audio.cpp</h1>
          <p className="text-sm text-gray-600">
            Speech models run from GGUF files by the audio.cpp server, with no Python. The platform and its models are
            installed through the Extensions pages (the <LauncherExtensionsLink text="launcher's Extensions page" />, or
            find a model with the{" "}
            <Link className="underline" to="/extensions/audiocpp-search">
              audio.cpp searcher
            </Link>
            ). Open an installed model to generate speech with it, or browse the{" "}
            <Link className="underline" to="/audiocpp-ui">
              studio of every model family
            </Link>
            .
          </p>
          {status && status.supported && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge variant="secondary">
                {status.ready ? `audio.cpp ${status.version} · ${status.row}` : "platform not installed"}
              </Badge>
              <Badge variant={status.server.running ? "default" : "outline"}>
                {status.server.running
                  ? `server running${status.server.busy ? ", generating" : ""}`
                  : "server stopped"}
              </Badge>
              <span className="text-xs text-gray-500">The server starts with the first generation and stops with the app.</span>
            </div>
          )}
        </header>
        {error && <div className="text-red-600">{error}</div>}
        {status && !status.supported && <div className="text-amber-700">{status.detail}</div>}
        {status && status.supported && !status.ready && <p className="rounded-sm border p-3 text-sm">{status.detail}</p>}
        {status && status.ready && models.length === 0 && (
          <p className="rounded-sm border p-3 text-sm">No audio.cpp model is installed.</p>
        )}
        {models.length > 0 && (
          <section className="flex flex-col gap-1 rounded-sm border p-3">
            <h2 className="font-semibold">
              Installed models <span className="text-xs font-normal text-gray-500">{models.length}</span>
            </h2>
            <ul className="divide-y">
              {models.map((m) => (
                <li key={m.id} className="flex flex-col gap-0.5 py-1.5">
                  <Link className="font-medium underline-offset-2 hover:underline" to={audioCppModelHref(m.id, m.task)}>
                    {m.name}
                  </Link>
                  <div className="text-xs text-gray-500">{facts(m)}</div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Template>
  );
};

export default AudioCppOverview;
