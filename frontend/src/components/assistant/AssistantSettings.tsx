import React from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group";
import { errorText } from "../../functions/goData";
import {
  saveAssistantSettings,
  testAssistantSettings,
  type AssistantSettings as Settings,
  type AssistantSettingsUpdate,
} from "./settings";

type Notice = { kind: "ok" | "error"; text: string } | null;

/** A key field: write only. It shows whether a key is saved, never the key. */
const KeyField = ({
  id,
  label,
  isSet,
  fromEnv,
  envName,
  optional,
  value,
  onChange,
  onRemove,
}: {
  id: string;
  label: string;
  isSet: boolean;
  fromEnv: boolean;
  envName: string;
  optional?: boolean;
  value: string;
  onChange: (v: string) => void;
  onRemove: () => void;
}) => (
  <div className="grid gap-1.5">
    <Label htmlFor={id}>
      {label}
      {optional && <span className="ml-1 font-normal text-muted-foreground">(optional for a local server)</span>}
    </Label>
    <div className="flex gap-2">
      <Input
        id={id}
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={value}
        placeholder={isSet ? "A key is saved. Type a new one to replace it." : "Paste the key here"}
        onChange={(e) => onChange(e.target.value)}
      />
      {isSet && !value && (
        <Button type="button" variant="outline" onClick={onRemove}>
          Remove
        </Button>
      )}
    </div>
    <p className="text-xs text-muted-foreground">
      {fromEnv
        ? `${envName} is set in the environment of TTS WebUI and is used instead of the saved key.`
        : isSet
          ? "Saved in config.json on this computer. It is never shown again and is sent only to this provider."
          : `Saved in config.json on this computer, or set ${envName} in the environment.`}
    </p>
  </div>
);

/** The model, its endpoint and the keys. Saving writes the "assistant" section of config.json through the core. */
export const AssistantSettings = ({
  settings,
  onSaved,
}: {
  settings: Settings | null;
  onSaved: (s: Settings) => void;
}) => {
  const [provider, setProvider] = React.useState<Settings["provider"]>("anthropic");
  const [anthropicModel, setAnthropicModel] = React.useState("");
  const [openaiBase, setOpenaiBase] = React.useState("");
  const [openaiModel, setOpenaiModel] = React.useState("");
  const [maxSteps, setMaxSteps] = React.useState(8);
  const [anthropicKey, setAnthropicKey] = React.useState("");
  const [openaiKey, setOpenaiKey] = React.useState("");
  const [models, setModels] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState("");
  const [notice, setNotice] = React.useState<Notice>(null);

  // Take the saved values in once they arrive (and after each save).
  React.useEffect(() => {
    if (!settings) return;
    setProvider(settings.provider);
    setAnthropicModel(settings.anthropic_model);
    setOpenaiBase(settings.openai_base_url);
    setOpenaiModel(settings.openai_model);
    setMaxSteps(settings.max_steps);
  }, [settings]);

  const run = async (name: string, work: () => Promise<void>) => {
    setBusy(name);
    setNotice(null);
    try {
      await work();
    } catch (e) {
      setNotice({ kind: "error", text: errorText(e) });
    } finally {
      setBusy("");
    }
  };

  const save = (extra: AssistantSettingsUpdate = {}) =>
    run("save", async () => {
      const update: AssistantSettingsUpdate = {
        provider,
        anthropic_model: anthropicModel,
        openai_base_url: openaiBase,
        openai_model: openaiModel,
        max_steps: maxSteps,
        ...extra,
      };
      if (anthropicKey.trim() && extra.anthropic_api_key === undefined) update.anthropic_api_key = anthropicKey.trim();
      if (openaiKey.trim() && extra.openai_api_key === undefined) update.openai_api_key = openaiKey.trim();
      onSaved(await saveAssistantSettings(update));
      setAnthropicKey("");
      setOpenaiKey("");
      setNotice({ kind: "ok", text: "Saved." });
    });

  const test = () =>
    run("test", async () => {
      const r = await testAssistantSettings();
      setModels(r.models);
      setNotice({ kind: "ok", text: `Connected. The endpoint offers ${r.models.length} models.` });
    });

  if (!settings) return <div className="p-4 text-sm text-muted-foreground">Loading…</div>;

  return (
    <form
      className="mx-auto grid w-full max-w-2xl gap-6 py-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <section className="grid gap-3">
        <h2 className="text-base font-semibold">Model</h2>
        <RadioGroup value={provider} onValueChange={(v) => setProvider(v as Settings["provider"])} className="gap-3">
          <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
            <RadioGroupItem value="anthropic" className="mt-1" />
            <span>
              <span className="block text-sm font-medium">Anthropic (Claude)</span>
              <span className="block text-xs text-muted-foreground">Uses api.anthropic.com with your API key.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
            <RadioGroupItem value="openai" className="mt-1" />
            <span>
              <span className="block text-sm font-medium">OpenAI-compatible endpoint</span>
              <span className="block text-xs text-muted-foreground">
                OpenAI, OpenRouter, or a local server: LM Studio, Ollama, llama.cpp, vLLM.
              </span>
            </span>
          </label>
        </RadioGroup>
      </section>

      {provider === "anthropic" ? (
        <section className="grid gap-4">
          <KeyField
            id="anthropic-key"
            label="Anthropic API key"
            isSet={settings.anthropic_key_set}
            fromEnv={settings.anthropic_key_from_env}
            envName="TTS_ASSISTANT_ANTHROPIC_KEY"
            value={anthropicKey}
            onChange={setAnthropicKey}
            onRemove={() => save({ anthropic_api_key: null })}
          />
          <div className="grid gap-1.5">
            <Label htmlFor="anthropic-model">Model</Label>
            <Input
              id="anthropic-model"
              list="assistant-models"
              value={anthropicModel}
              spellCheck={false}
              onChange={(e) => setAnthropicModel(e.target.value)}
            />
          </div>
        </section>
      ) : (
        <section className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="openai-base">Endpoint URL</Label>
            <Input
              id="openai-base"
              value={openaiBase}
              spellCheck={false}
              placeholder="http://127.0.0.1:1234/v1"
              onChange={(e) => setOpenaiBase(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              The API key below is sent to this address, so use one you trust. Prompts, including text you ask it to
              speak, go there too.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="openai-model">Model</Label>
            <Input
              id="openai-model"
              list="assistant-models"
              value={openaiModel}
              spellCheck={false}
              placeholder="the model id the endpoint lists"
              onChange={(e) => setOpenaiModel(e.target.value)}
            />
          </div>
          <KeyField
            id="openai-key"
            label="API key"
            optional
            isSet={settings.openai_key_set}
            fromEnv={settings.openai_key_from_env}
            envName="TTS_ASSISTANT_OPENAI_KEY"
            value={openaiKey}
            onChange={setOpenaiKey}
            onRemove={() => save({ openai_api_key: null })}
          />
        </section>
      )}
      <datalist id="assistant-models">
        {models.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>

      <section className="grid gap-1.5">
        <Label htmlFor="max-steps">Most tool-call rounds per question</Label>
        <Input
          id="max-steps"
          type="number"
          min={1}
          max={20}
          className="w-28"
          value={maxSteps}
          onChange={(e) => setMaxSteps(Number(e.target.value))}
        />
        <p className="text-xs text-muted-foreground">
          The last round has no tools, so the assistant always ends with an answer.
        </p>
      </section>

      <section className="rounded-md border p-3 text-xs text-muted-foreground">
        <div className="mb-1 font-medium text-foreground">Speech backend</div>
        {settings.speech_running ? "Running" : "Not running"} at {settings.speech_base_url}. The assistant’s tools call the
        OpenAI-compatible TTS API of this app; see the OpenAI TTS API page to start it.
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!!busy}>
          {busy === "save" ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="outline" disabled={!!busy || !settings.ready} onClick={test}>
          {busy === "test" ? "Testing…" : "Test connection"}
        </Button>
        {notice && (
          <span
            role={notice.kind === "error" ? "alert" : "status"}
            className={notice.kind === "error" ? "text-sm text-destructive" : "text-sm text-green-600 dark:text-green-500"}
          >
            {notice.text}
          </span>
        )}
      </div>
    </form>
  );
};
