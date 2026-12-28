import React from "react";
import { openSettings } from "../../components/settings/SettingsDialog";
import { OwnerOnly } from "../../components/OwnerOnly";
import { AudioPlayer } from "../../components/MemoizedWaveSurferPlayer";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Switch } from "../../components/ui/switch";
import { Textarea } from "../../components/ui/textarea";
import { Badge } from "../../components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";

type Status = {
  host: string;
  port: number;
  auto_start: boolean;
  api_key_set: boolean;
  api_key_from_env: boolean;
  running: boolean;
  base_url: string;
  exposed: boolean;
  /** It listens (or, started now, would) on this computer only, because no key is set. */
  limited: boolean;
  bound: string;
};

type Backend = {
  models: { models?: unknown[] } | null;
  voices: unknown;
  proxies: unknown;
  errors?: Record<string, string>;
};

const FORMATS = ["wav", "mp3", "flac", "opus", "aac", "pcm"];

const Problem = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm text-red-600">{children}</p>
);

/** A model entry of the server is {id}; a plain string is accepted too. */
const modelId = (m: unknown): string =>
  typeof m === "string" ? m : m && typeof m === "object" ? String((m as any).id ?? (m as any).name ?? "") : "";

type Voice = { value: string; label: string };

/** A voice of one model is {value, label}; {id, name} and a plain string are accepted too. */
const toVoice = (v: unknown): Voice | null => {
  const o = (v && typeof v === "object" ? v : {}) as any;
  const value = typeof v === "string" ? v : String(o.value ?? o.id ?? o.voice ?? o.name ?? "");
  return value ? { value, label: typeof v === "string" ? v : String(o.label ?? o.name ?? value) } : null;
};

const Snippet = ({ text }: { text: string }) => (
  <div className="relative">
    <pre className="overflow-x-auto rounded-sm border bg-muted p-3 text-xs">{text}</pre>
    <Button
      size="sm"
      variant="outline"
      className="absolute right-2 top-2"
      onClick={() => navigator.clipboard?.writeText(text)}
    >
      Copy
    </Button>
  </div>
);

/**
 * The OpenAI TTS API: its settings, whether it runs, start, stop and restart, a
 * try-it form and what it offers. The API is served by the TTS WebUI core; each
 * model is answered by its engine. The key is write-only: it never comes back
 * from the app, an empty field keeps the saved one. Someone on a share link does
 * not get it.
 */
const OpenAITTSApiPage = () => (
  <OwnerOnly title="OpenAI TTS API" what="and use its OpenAI TTS API">
    <OpenAITTSApi />
  </OwnerOnly>
);

const OpenAITTSApi = () => {
  const [status, setStatus] = React.useState<Status | null>(null);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState("");
  const [host, setHost] = React.useState("");
  const [port, setPort] = React.useState("");
  const [autoStart, setAutoStart] = React.useState(false);
  const [newKey, setNewKey] = React.useState("");
  const [backend, setBackend] = React.useState<Backend | null>(null);
  const [backendError, setBackendError] = React.useState("");

  const [model, setModel] = React.useState("");
  const [voice, setVoice] = React.useState("");
  const [voiceChoices, setVoiceChoices] = React.useState<Voice[]>([]);
  const [text, setText] = React.useState("Today is a wonderful day to build something people love!");
  const [speed, setSpeed] = React.useState("1");
  const [format, setFormat] = React.useState("wav");
  // The format is kept with the clip: the select may change after it was made.
  const [audio, setAudio] = React.useState<{ url: string; format: string } | null>(null);
  const [trying, setTrying] = React.useState(false);
  const [tryError, setTryError] = React.useState("");

  const apply = (s: Status) => {
    setStatus(s);
    setHost(s.host);
    setPort(String(s.port));
    setAutoStart(s.auto_start);
  };

  const refresh = React.useCallback(async () => {
    try {
      apply(await goGetJson<Status>("/api/go-data/openai-api"));
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  React.useEffect(() => {
    refresh();
  }, [refresh]);

  const loadBackend = React.useCallback(async () => {
    setBackendError("");
    try {
      const b = await goGetJson<Backend>("/api/go-data/openai-api/backend");
      setBackend(b);
      setModel((m) => m || modelId(b.models?.models?.[0]));
    } catch (e) {
      setBackend(null);
      setBackendError(errorText(e));
    }
  }, []);
  React.useEffect(() => {
    if (status?.running) loadBackend();
    else setBackend(null);
  }, [status?.running, loadBackend]);

  // The voices of the chosen model (the server lists them per model).
  React.useEffect(() => {
    if (!status?.running || !model.trim()) {
      setVoiceChoices([]);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      goGetJson<{ voices?: unknown[] }>(`/api/go-data/openai-api/voices?model=${encodeURIComponent(model.trim())}`, ctl.signal)
        .then((r) => setVoiceChoices((r.voices ?? []).map(toVoice).filter((v): v is Voice => !!v)))
        .catch(() => setVoiceChoices([]));
    }, 300);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [status?.running, model]);

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const save = (extra: object = {}) =>
    run("save", async () => {
      const body: Record<string, unknown> = { host: host.trim(), port: Number(port), auto_start: autoStart, ...extra };
      if (newKey && !("api_key" in body)) body.api_key = newKey;
      apply(await goSendJson<Status>("PUT", "/api/go-data/openai-api", body));
      setNewKey("");
    });

  const control = (op: "activate" | "stop" | "restart") =>
    run(op, async () => {
      apply(await goSendJson<Status>("POST", `/api/go-data/openai-api/${op}`, {}));
    });

  const tryIt = async () => {
    setTrying(true);
    setTryError("");
    try {
      const body: Record<string, unknown> = { model, input: text, speed: Number(speed) || 1, response_format: format };
      if (voice.trim()) body.voice = voice.trim();
      const r = await fetch("/api/go-data/openai-api/speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        const t = await r.text();
        let msg = t;
        try {
          msg = JSON.parse(t).error ?? JSON.parse(t).detail ?? t;
        } catch {
          // not JSON
        }
        throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
      }
      const blob = await r.blob();
      if (blob.size === 0) {
        // A streaming model whose engine failed answers 200 with nothing.
        throw new Error(
          "The API answered with no audio. The model's engine may not be installed or may have failed; the engine's log says which."
        );
      }
      setAudio((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { url: URL.createObjectURL(blob), format };
      });
    } catch (e) {
      setTryError(errorText(e));
    } finally {
      setTrying(false);
    }
  };

  const models = (backend?.models?.models ?? []).map(modelId).filter(Boolean);
  const base = status?.base_url ?? "http://localhost:7778/v1";
  const dirty =
    !!status && (host.trim() !== status.host || Number(port) !== status.port || autoStart !== status.auto_start || newKey !== "");

  const pythonSnippet = `from openai import OpenAI

client = OpenAI(api_key="YOUR_API_KEY", base_url="${base}")
with client.audio.speech.with_streaming_response.create(
    model="${model || "chatterbox"}",
    voice="${voice || "your_voice"}",
    input="Hello from TTS WebUI",
) as response:
    response.stream_to_file("speech.${format}")`;
  const curlSnippet = `curl -X POST ${base}/audio/speech \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"model": "${model || "chatterbox"}", "input": "Hello from TTS WebUI"}' \\
  --output speech.${format}`;

  return (
    <>
      <div className="flex w-full flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-3">
              OpenAI TTS API
              {status && (
                <Badge variant={status.running ? "default" : "secondary"}>
                  {status.running ? "Running" : "Not running"}
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              An OpenAI-compatible text-to-speech endpoint for TTS WebUI's models, for other apps (SillyTavern, Open WebUI,
              scripts). Presets for voices are edited in{" "}
              <button type="button" className="underline" onClick={() => openSettings("openai-tts-api", "api-config")}>
                API Config
              </button>
              .
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {error && <Problem>{error}</Problem>}
            {status?.limited && status.exposed && (
              <p className="rounded-sm border border-yellow-300 bg-yellow-50 p-2 text-sm text-yellow-900">
                {status.running ? "It listens on this computer only" : "It will listen on this computer only"} (127.0.0.1)
                {status.api_key_set || status.api_key_from_env
                  ? `. A key is set now: restart it to listen on ${status.host}.`
                  : `, because no key is set. Set a key to listen on ${status.host}, then restart it.`}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>Base URL</span>
              <code className="rounded-sm bg-muted px-2 py-1">{base}</code>
              <Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(base)}>
                Copy
              </Button>
              {!status?.running ? (
                <Button size="sm" disabled={!status || !!busy} onClick={() => control("activate")}>
                  {busy === "activate" ? "Starting…" : "Start the API"}
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="outline" disabled={!!busy} onClick={() => control("restart")}>
                    {busy === "restart" ? "Restarting…" : "Restart"}
                  </Button>
                  <Button size="sm" variant="outline" disabled={!!busy} onClick={() => control("stop")}>
                    {busy === "stop" ? "Stopping…" : "Stop"}
                  </Button>
                </>
              )}
              <Button size="sm" variant="outline" disabled={!!busy} onClick={refresh}>
                Refresh
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Settings</CardTitle>
            <CardDescription>
              Saved to config.json (extension_openai_tts_api). A new key applies at once; a new host or port when you restart the API.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="api-host">Listen on</Label>
                <Input id="api-host" value={host} onChange={(e) => setHost(e.target.value)} />
                <p className="text-xs text-muted-foreground">0.0.0.0 is the whole network, 127.0.0.1 this computer only.</p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="api-port">Port</Label>
                <Input id="api-port" type="number" value={port} onChange={(e) => setPort(e.target.value)} />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="api-key">API key</Label>
              <div className="flex gap-2">
                <Input
                  id="api-key"
                  type="password"
                  autoComplete="new-password"
                  value={newKey}
                  placeholder={status?.api_key_set ? "A key is saved. Type to replace it." : "No key: anyone who can reach the port may use it."}
                  onChange={(e) => setNewKey(e.target.value)}
                />
                {status?.api_key_set && (
                  <Button variant="outline" disabled={!!busy} onClick={() => save({ api_key: null })}>
                    Remove key
                  </Button>
                )}
              </div>
              {status?.api_key_from_env && (
                <p className="text-xs text-muted-foreground">
                  OPENAI_API_KEY is set for the app and is used instead of the saved key.
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Switch id="api-auto" checked={autoStart} onCheckedChange={setAutoStart} />
              <Label htmlFor="api-auto">Start the API with the app</Label>
            </div>
            <div>
              <Button disabled={!dirty || !!busy} onClick={() => save()}>
                {busy === "save" ? "Saving…" : "Save"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Try it</CardTitle>
            <CardDescription>
              One request through the running API, with the saved key. [pause:500] in the text adds 500 ms of silence.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {!status?.running ? (
              <p className="text-sm text-muted-foreground">Start the API to try it.</p>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="try-model">Model</Label>
                    <Input id="try-model" list="api-models" value={model} onChange={(e) => setModel(e.target.value)} />
                    <datalist id="api-models">
                      {models.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="try-voice">Voice</Label>
                    <Input id="try-voice" list="api-voices" value={voice} onChange={(e) => setVoice(e.target.value)} />
                    <datalist id="api-voices">
                      {voiceChoices.map((v) => (
                        <option key={v.value} value={v.value} label={v.label} />
                      ))}
                    </datalist>
                  </div>
                </div>
                <Textarea value={text} rows={3} maxLength={4096} onChange={(e) => setText(e.target.value)} />
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="try-speed">Speed</Label>
                    <Input id="try-speed" className="w-24" type="number" step="0.05" min="0.25" max="4" value={speed} onChange={(e) => setSpeed(e.target.value)} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="try-format">Format</Label>
                    <select
                      id="try-format"
                      className="h-10 rounded-md border bg-background px-2 text-sm"
                      value={format}
                      onChange={(e) => setFormat(e.target.value)}
                    >
                      {FORMATS.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                  <Button disabled={trying || !model || !text.trim()} onClick={tryIt}>
                    {trying ? "Generating…" : "Generate"}
                  </Button>
                </div>
                {tryError && <Problem>{tryError}</Problem>}
                {audio && <AudioPlayer url={audio.url} downloadName={`speech.${audio.format}`} />}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>What the API offers</CardTitle>
            <CardDescription>The models, voices and proxied engines the running server lists.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {!status?.running && <p className="text-sm text-muted-foreground">Start the API to see them.</p>}
            {backendError && <Problem>{backendError}</Problem>}
            {backend && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {models.map((m) => (
                    <Badge key={m} variant="outline">
                      {m}
                    </Badge>
                  ))}
                  {models.length === 0 && <span className="text-sm text-muted-foreground">No models are registered.</span>}
                </div>
                {Object.entries(backend.errors ?? {}).map(([k, v]) => (
                  <Problem key={k}>
                    {k}: {v}
                  </Problem>
                ))}
                <details>
                  <summary className="cursor-pointer text-sm">Raw answers</summary>
                  <pre className="mt-2 max-h-80 overflow-auto rounded-sm border bg-muted p-3 text-xs">
                    {JSON.stringify({ models: backend.models, voices: backend.voices, proxies: backend.proxies }, null, 2)}
                  </pre>
                </details>
                <Button size="sm" variant="outline" className="self-start" onClick={loadBackend}>
                  Reload
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Use it from code</CardTitle>
            <CardDescription>Replace YOUR_API_KEY with your key, or send none when no key is set.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Snippet text={pythonSnippet} />
            <Snippet text={curlSnippet} />
          </CardContent>
        </Card>
      </div>
    </>
  );
};

export default OpenAITTSApiPage;
