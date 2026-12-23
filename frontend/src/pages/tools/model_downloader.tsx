import React from "react";
import { useSearchParams } from "react-router-dom";
import { DefaultModelsCard } from "../../components/DefaultModels";
import { Template } from "../../components/Template";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Progress } from "../../components/ui/progress";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { errorText } from "../../functions/goData";
import { goPostStream } from "../../functions/goStream";
import { DEFAULT_MODELS_DOWNLOAD_PATH } from "../../functions/defaultModels";

/** The folders under data/models the engines look in (the old tab's hint). */
const MODEL_TYPES = [
  "magnet",
  "maha-tts",
  "musicgen_audiogen",
  "parler_tts",
  "rvc",
  "stable-audio",
  "tortoise",
  "vall-e-x",
  "whisper",
  "xtts",
];

type Progress = {
  file: string;
  file_done: number;
  file_total: number;
  done: number;
  total: number;
  files_done: number;
  files_total: number;
};

const bytes = (n: number) => {
  if (n < 1024) return `${n} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
};

/** "https://huggingface.co/openai/whisper-small/tree/main" -> "openai/whisper-small". */
const repoFromInput = (input: string) =>
  input
    .trim()
    .replace(/^https?:\/\/(www\.)?(huggingface\.co|hf\.co)\//i, "")
    .replace(/\/(tree|blob|resolve|commit|discussions)\/.*$/, "")
    .replace(/\/+$/, "");

/** The folder name the server gives a repository (same rule as the old extension). */
const folderOf = (repo: string) => repo.replace(/\//g, "__").replace(/:/g, "_").replace(/\./g, "_");

/**
 * The engines' default models (DefaultModelsCard), and any repository of the
 * Hugging Face Hub into data/models/<type>/<name>.
 * The server (Go) lists the repository and fetches its files; nothing here needs
 * Python or Gradio. A token is only for private or gated models: it is sent with
 * this one request and is not kept anywhere.
 */
const ModelDownloaderPage = () => {
  const [type, setType] = React.useState("");
  const [repoText, setRepoText] = React.useState("");
  const [token, setToken] = React.useState("");
  const [running, setRunning] = React.useState(false);
  const [progress, setProgress] = React.useState<Progress | null>(null);
  const [lines, setLines] = React.useState<string[]>([]);
  const [result, setResult] = React.useState<{ ok: boolean; path?: string } | null>(null);
  const abort = React.useRef<AbortController | null>(null);
  const log = React.useRef<HTMLPreElement>(null);
  const output = React.useRef<HTMLDivElement>(null);
  const [finished, setFinished] = React.useState(0);
  const focus = useSearchParams()[0].get("engine") ?? "";

  const repo = repoFromInput(repoText);
  const destination = `data/models/${type.trim() ? type.trim() + "/" : ""}${repo ? folderOf(repo) : "<name>"}`;

  React.useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [lines]);
  React.useEffect(() => () => abort.current?.abort(), []);

  // `saved` is what the "Done" line says for a download whose answer names no folder
  const run = async (url: string, body: unknown, saved?: string) => {
    setRunning(true);
    setResult(null);
    setProgress(null);
    setLines([]);
    const controller = new AbortController();
    abort.current = controller;
    let path: string | undefined;
    try {
      const ok = await goPostStream(
        url,
        body,
        (line) => setLines((l) => [...l, line]),
        {
          signal: controller.signal,
          onMessage: (m) => {
            if (m.progress) setProgress(m.progress as Progress);
            if (m.done && typeof m.path === "string") path = m.path;
          },
        }
      );
      setResult({ ok, path: path ?? saved });
    } catch (e) {
      if (controller.signal.aborted) {
        setLines((l) => [...l, "Cancelled."]);
        setResult({ ok: false });
      } else {
        setLines((l) => [...l, `Error: ${errorText(e)}`]);
        setResult({ ok: false });
      }
    } finally {
      abort.current = null;
      setRunning(false);
      setFinished((n) => n + 1);
    }
  };

  const start = () => run("/api/go-data/model-download", { model_type: type.trim(), repo, token: token.trim() }, destination);
  const downloadDefaults = (pkg: string, models?: number[]) => {
    void run(DEFAULT_MODELS_DOWNLOAD_PATH, { package_name: pkg, models }, "where the engine looks for them");
    // the progress is below the lists
    setTimeout(() => output.current?.scrollIntoView({ block: "nearest" }), 0);
  };

  const percent = progress
    ? progress.total > 0
      ? (progress.done / progress.total) * 100
      : progress.files_total > 0
        ? (progress.files_done / progress.files_total) * 100
        : 0
    : 0;

  return (
    <Template title="Model Downloader">
      <div className="flex w-full max-w-2xl flex-col gap-4 p-4">
        <DefaultModelsCard focus={focus} busy={running} version={finished} onDownload={downloadDefaults} />

        <p className="text-sm text-muted-foreground">
          Models can be found on the{" "}
          <a className="underline" href="https://huggingface.co/models?search=whisper" target="_blank" rel="noreferrer">
            Hugging Face model hub
          </a>
          . The files go to <code>{destination}</code>.
        </p>

        <Card>
          <CardHeader>
            <CardTitle>Download a model</CardTitle>
            <CardDescription>The whole repository is downloaded; files that are already there are kept.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="md-type">Model type</Label>
              <Input
                id="md-type"
                list="md-types"
                placeholder="whisper"
                value={type}
                disabled={running}
                onChange={(e) => setType(e.target.value)}
                autoComplete="off"
              />
              <datalist id="md-types">
                {MODEL_TYPES.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
              <p className="text-xs text-muted-foreground">
                The folder under <code>data/models</code> the engine looks in: {MODEL_TYPES.join(", ")}. Optional.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="md-repo">Hugging Face repository</Label>
              <Input
                id="md-repo"
                placeholder="openai/whisper-small"
                value={repoText}
                disabled={running}
                onChange={(e) => setRepoText(e.target.value)}
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">The name, or the address of its page.</p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="md-token">Token</Label>
              <Input
                id="md-token"
                type="password"
                placeholder="hf_…"
                value={token}
                disabled={running}
                onChange={(e) => setToken(e.target.value)}
                autoComplete="new-password"
              />
              <p className="text-xs text-muted-foreground">
                Only for private or gated models. It is used for this download and not saved.
              </p>
            </div>
            <Button className="self-start" onClick={start} disabled={running || !repo}>
              {running ? "Downloading…" : "Download"}
            </Button>
          </CardContent>
        </Card>

        {(running || progress || lines.length > 0) && (
          <Card ref={output}>
            <CardContent className="flex flex-col gap-3 pt-6">
              {running && (
                <Button variant="outline" size="sm" className="self-start" onClick={() => abort.current?.abort()}>
                  Cancel
                </Button>
              )}
              {progress && (
                <div className="flex flex-col gap-1.5">
                  <Progress value={percent} max={100} />
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>
                      File {progress.file_done >= progress.file_total ? progress.files_done : progress.files_done + 1} of{" "}
                      {progress.files_total}
                      {running && progress.file ? `: ${progress.file}` : ""}
                    </span>
                    <span>
                      {bytes(progress.done)}
                      {progress.total > 0 ? ` of ${bytes(progress.total)}` : ""}
                    </span>
                  </div>
                </div>
              )}
              {result && (
                <p className={`text-sm ${result.ok ? "text-green-700 dark:text-green-400" : "text-red-600"}`}>
                  {result.ok ? `Done. Saved to ${result.path ?? destination}.` : "The download did not finish."}
                </p>
              )}
              <pre
                ref={log}
                className="max-h-64 overflow-auto whitespace-pre-wrap rounded-sm bg-gray-100 p-2 text-xs dark:bg-gray-900"
              >
                {lines.join("\n")}
              </pre>
            </CardContent>
          </Card>
        )}
      </div>
    </Template>
  );
};

export default ModelDownloaderPage;
