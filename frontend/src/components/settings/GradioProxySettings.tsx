import React from "react";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { Field, SettingsSaveBar, useReportDirty } from "./SettingsForm";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group";

type FileMode = "disk" | "proxy" | "router";

const FILE_MODES: { value: FileMode; label: string; hint: string }[] = [
  {
    value: "disk",
    label: "Read from disk (default)",
    hint: "The app reads the generated file straight from the folder Gradio saved it in, and asks Gradio for it only when it is somewhere else. Seeking in audio works.",
  },
  {
    value: "proxy",
    label: "Fetch through the app",
    hint: "The app always fetches the file from Gradio and sends it on. The oldest behaviour; use it if disk misbehaves.",
  },
  {
    value: "router",
    label: "Straight from Gradio",
    hint: "The page asks Gradio for the file itself, through the app's address. Works only when Gradio is under a path of this app on this computer; otherwise it falls back to fetching through the app.",
  },
];

type View = {
  file_mode: "" | FileMode;
  file_mode_effective: FileMode;
  file_mode_locked: boolean;
  lan: boolean;
  allowed_hosts: string[];
  env_locked: boolean;
  gradio_prefix: string;
  share: boolean;
  show_api: boolean;
  show_error: boolean;
  debug: boolean;
  quiet: boolean;
  max_threads: number;
};

type Flag = "show_api" | "show_error" | "debug" | "quiet";

const FLAGS: { key: Flag; label: string; hint: string }[] = [
  { key: "show_api", label: "Show the API link", hint: "The “Use via API” footer of the Gradio pages." },
  { key: "show_error", label: "Show errors in the page", hint: "An error in a Gradio function appears as a message, not only in the log." },
  { key: "debug", label: "Debug mode", hint: "Gradio prints more to the console." },
  { key: "quiet", label: "Quiet", hint: "Gradio does not print its startup messages." },
];

/** "a.local, b.local" or one per line, to the list the server wants. */
const parseHosts = (text: string): string[] =>
  text
    .split(/[\s,]+/)
    .map((h) => h.trim())
    .filter(Boolean);

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

const Check = ({
  id,
  checked,
  onChange,
  title,
  configKey,
  hint,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  configKey?: string;
  hint: React.ReactNode;
}) => (
  <div className="flex items-start gap-2">
    <input id={id} type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <Label htmlFor={id} className="flex flex-col gap-0.5 font-normal">
      <span className="font-medium">
        {title} {configKey && <code className="text-xs font-normal text-muted-foreground">{configKey}</code>}
      </span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </Label>
  </div>
);

const Warning = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
    {children}
  </p>
);

/**
 * Settings > Gradio proxy: who can reach the app's front door (the router on
 * the public port that serves the app and puts the Gradio pages under its
 * prefix), and the Gradio-only options of config.json that Server settings
 * leaves out. Only what changed is sent. Those two apply when the app is
 * restarted; how generated files reach the page applies at once.
 * The network switch can be changed only on this computer (the server refuses
 * it over the network).
 */
export const GradioProxySettings = () => {
  const [saved, setSaved] = React.useState<View | null>(null);
  const [lan, setLan] = React.useState(false);
  const [hosts, setHosts] = React.useState("");
  const [flags, setFlags] = React.useState<Record<Flag, boolean>>({
    show_api: true,
    show_error: false,
    debug: false,
    quiet: true,
  });
  const [share, setShare] = React.useState(false);
  const [fileMode, setFileMode] = React.useState<FileMode>("disk");
  const [threads, setThreads] = React.useState("40");
  const [busy, setBusy] = React.useState(false);
  const [applied, setApplied] = React.useState(false);
  const [error, setError] = React.useState("");

  const load = React.useCallback((v: View) => {
    setSaved(v);
    setLan(v.lan);
    setHosts(v.allowed_hosts.join(", "));
    setFlags({ show_api: v.show_api, show_error: v.show_error, debug: v.debug, quiet: v.quiet });
    setShare(v.share);
    setFileMode(v.file_mode || "disk");
    setThreads(String(v.max_threads));
  }, []);

  React.useEffect(() => {
    goGetJson<View>("/api/go-data/gradio-proxy")
      .then(load)
      .catch((e) => setError(errorText(e)));
  }, [load]);

  const hostList = parseHosts(hosts);
  const threadsNumber = Number(threads);
  const problems: string[] = [];
  if (!Number.isInteger(threadsNumber) || threadsNumber < 1 || threadsNumber > 1000) {
    problems.push("Threads must be a whole number from 1 to 1000.");
  }
  if (hostList.some((h) => /[/:*\\]/.test(h) || h.length > 253)) {
    problems.push("Allowed hosts are names or addresses only: no port, no slash, no wildcard.");
  }

  // Only what differs from what is stored.
  const body: Record<string, unknown> = {};
  if (saved) {
    if (lan !== saved.lan) body.lan = lan;
    if (!sameList(hostList, saved.allowed_hosts)) body.allowed_hosts = hostList;
    for (const { key } of FLAGS) if (flags[key] !== saved[key]) body[key] = flags[key];
    if (share !== saved.share) body.share = share;
    // The default is stored as nothing, so it stays the default if that changes.
    if (fileMode !== (saved.file_mode || "disk")) body.file_mode = fileMode === "disk" ? "" : fileMode;
    if (Number.isInteger(threadsNumber) && threadsNumber !== saved.max_threads) body.max_threads = threadsNumber;
  }
  const changed = Object.keys(body).length > 0;
  useReportDirty(changed);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      load(await goSendJson<View>("PUT", "/api/go-data/gradio-proxy", body));
      // The file setting applies at once; the rest waits for a restart.
      if (Object.keys(body).some((k) => k !== "file_mode")) setApplied(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <h2 className="text-lg font-semibold">Gradio proxy</h2>
      <p className="text-sm text-muted-foreground">
        The app&rsquo;s front door serves the pages and puts the Gradio pages under{" "}
        <code>{saved?.gradio_prefix || "/"}</code>. Stored in <code>config.json</code>; a change takes
        effect when the app is restarted, except the choice for generated files.
      </p>

      {saved && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Network access</CardTitle>
              <CardDescription>Whether other devices on your network can open the app.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {saved.env_locked && (
                <Warning>
                  The launcher was started with <code>TTS_GO_PROXY_LISTEN</code> set, which overrides these
                  two settings. They stay in <code>config.json</code> but have no effect until that variable
                  is removed.
                </Warning>
              )}
              <Check
                id="proxy-lan"
                checked={lan}
                onChange={setLan}
                title="Let other devices on my network open the app"
                hint="Phones and other computers can use it by this computer's address. Installing extensions and the launcher stay on this computer only."
              />
              {lan && (
                <Warning>
                  The app&rsquo;s pages have no password. Anyone who can reach this computer on the network
                  can generate audio and use the app. Turn this on only on a network you trust.
                </Warning>
              )}
              <Field
                id="proxy-hosts"
                label="Allowed host names"
                hint="Names or addresses people type to reach this computer, separated by commas. This computer's own addresses are always accepted in this mode; any other name is refused."
              >
                <Input
                  id="proxy-hosts"
                  value={hosts}
                  disabled={!lan}
                  placeholder="my-pc.local, tts.example.com"
                  onChange={(e) => setHosts(e.target.value)}
                  autoComplete="off"
                />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Generated files</CardTitle>
              <CardDescription>
                How the page gets the audio and images a generation produces. Applies at once, no restart.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {saved.file_mode_locked && (
                <Warning>
                  The launcher was started with <code>TTS_GO_FILE_MODE</code> set, which overrides this choice
                  (it is using <code>{saved.file_mode_effective}</code>). Remove that variable to use the setting.
                </Warning>
              )}
              <RadioGroup
                value={fileMode}
                onValueChange={(v) => setFileMode(v as FileMode)}
                disabled={saved.file_mode_locked}
                className="gap-3"
                aria-label="How generated files reach the page"
              >
                {FILE_MODES.map(({ value, label, hint }) => (
                  <div key={value} className="flex items-start gap-2">
                    <RadioGroupItem value={value} id={`file-mode-${value}`} className="mt-1" />
                    <Label htmlFor={`file-mode-${value}`} className="flex flex-col gap-0.5 font-normal">
                      <span className="font-medium">{label}</span>
                      <span className="text-xs text-muted-foreground">{hint}</span>
                    </Label>
                  </div>
                ))}
              </RadioGroup>
              <p className="text-xs text-muted-foreground">
                Stored in <code>config.json</code> as <code>proxy.file_mode</code> (nothing stored means the
                default).
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Gradio options</CardTitle>
              <CardDescription>Options of the Gradio pages that Server settings does not cover.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {FLAGS.map(({ key, label, hint }) => (
                <Check
                  key={key}
                  id={`gradio-${key}`}
                  checked={flags[key]}
                  onChange={(v) => setFlags({ ...flags, [key]: v })}
                  title={label}
                  configKey={key}
                  hint={hint}
                />
              ))}
              <Field
                id="gradio-threads"
                label="Threads"
                configKey="max_threads"
                hint="How many requests Gradio handles at once (40 is its default)."
              >
                <Input
                  id="gradio-threads"
                  className="w-32"
                  inputMode="numeric"
                  value={threads}
                  onChange={(e) => setThreads(e.target.value.replace(/[^0-9]/g, ""))}
                />
              </Field>
              <div className="border-t pt-4">
                <Check
                  id="gradio-share"
                  checked={share}
                  onChange={setShare}
                  title="Public link"
                  configKey="share"
                  hint="Gradio opens a link on the internet to its pages. It goes around this app's own address checks, so anyone with the link can use the Gradio pages. Leave it off unless you need it."
                />
              </div>
            </CardContent>
          </Card>
        </>
      )}

      <SettingsSaveBar
        dirty={changed}
        busy={busy}
        canSave={!!saved && problems.length === 0}
        onSave={save}
        onDiscard={() => saved && load(saved)}
        problems={problems}
        error={error}
        restartNeeded={applied}
      />
    </div>
  );
};
