import React from "react";
import { Label } from "../ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { SettingsSaveBar, useReportDirty } from "./SettingsForm";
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
};

const Warning = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
    {children}
  </p>
);

/**
 * Settings > Gradio proxy: how the files an engine's Gradio app generates reach
 * the page. Only what changed is sent, and it applies at once. Who may reach
 * the app over the network is in Server settings. The server refuses these
 * changes over the network.
 */
export const GradioProxySettings = () => {
  const [saved, setSaved] = React.useState<View | null>(null);
  const [fileMode, setFileMode] = React.useState<FileMode>("disk");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  const load = React.useCallback((v: View) => {
    setSaved(v);
    setFileMode(v.file_mode || "disk");
  }, []);

  React.useEffect(() => {
    goGetJson<View>("/api/go-data/gradio-proxy")
      .then(load)
      .catch((e) => setError(errorText(e)));
  }, [load]);

  // Only what differs from what is stored.
  const body: Record<string, unknown> = {};
  // The default is stored as nothing, so it stays the default if that changes.
  if (saved && fileMode !== (saved.file_mode || "disk")) body.file_mode = fileMode === "disk" ? "" : fileMode;
  const changed = Object.keys(body).length > 0;
  useReportDirty(changed);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      load(await goSendJson<View>("PUT", "/api/go-data/gradio-proxy", body));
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
        The engines draw their pages with Gradio. This is how the audio and images they generate reach
        this page. Stored in <code>config.json</code>. Who can reach the app from other devices is chosen
        under Server settings &gt; Network.
      </p>

      {saved && (
        <>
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

        </>
      )}

      <SettingsSaveBar
        dirty={changed}
        busy={busy}
        canSave={!!saved}
        onSave={save}
        onDiscard={() => saved && load(saved)}
        problems={[]}
        error={error}
      />
    </div>
  );
};
