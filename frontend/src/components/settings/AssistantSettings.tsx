import React from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group";
import { Switch } from "../ui/switch";
import { errorText } from "../../functions/goData";
import {
  saveAssistantSettings,
  testAssistantSettings,
  useAssistantSettings,
  type AssistantSettings as Settings,
  type AssistantSettingsUpdate,
} from "../assistant/settings";
import { Field, SettingsSaveBar, useReportDirty } from "./SettingsForm";

/** A key field: write only. It says whether a key is saved, never shows it. */
const KeyField = ({
  id,
  label,
  isSet,
  fromEnv,
  envName,
  optional,
  value,
  removed,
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
  /** The saved key will be removed when Save is pressed. */
  removed: boolean;
  onChange: (v: string) => void;
  onRemove: (remove: boolean) => void;
}) => (
  <Field
    id={id}
    label={label + (optional ? " (optional for a local server)" : "")}
    hint={
      fromEnv
        ? `${envName} is set in the environment of TTS WebUI and is used instead of the saved key.`
        : removed
          ? "The saved key will be removed when you save."
          : isSet
            ? "A key is saved in config.json on this computer. It is never shown again and is sent only to this provider."
            : `Saved in config.json on this computer, or set ${envName} in the environment.`
    }
  >
    <div className="flex gap-2">
      <Input
        id={id}
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={value}
        placeholder={isSet && !removed ? "A key is saved. Type a new one to replace it." : "Paste the key here"}
        onChange={(e) => {
          onChange(e.target.value);
          if (e.target.value) onRemove(false);
        }}
      />
      {isSet && !value && (
        <Button type="button" variant="outline" onClick={() => onRemove(!removed)}>
          {removed ? "Keep" : "Remove"}
        </Button>
      )}
    </div>
  </Field>
);

/**
 * The Assistant's model, endpoint and keys: the "assistant" section of
 * config.json, saved through the core. Keys go in and never come out. Only what
 * you changed is sent. Applies at once: the next message uses it, no restart.
 */
export const AssistantSettings = () => {
  const { settings: saved, setSettings, error: loadError } = useAssistantSettings();
  const [provider, setProvider] = React.useState<Settings["provider"]>("anthropic");
  const [anthropicModel, setAnthropicModel] = React.useState("");
  const [openaiBase, setOpenaiBase] = React.useState("");
  const [openaiModel, setOpenaiModel] = React.useState("");
  const [maxSteps, setMaxSteps] = React.useState("8");
  const [toHistory, setToHistory] = React.useState(false);
  const [anthropicKey, setAnthropicKey] = React.useState("");
  const [openaiKey, setOpenaiKey] = React.useState("");
  const [removeAnthropicKey, setRemoveAnthropicKey] = React.useState(false);
  const [removeOpenaiKey, setRemoveOpenaiKey] = React.useState(false);
  const [models, setModels] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [notice, setNotice] = React.useState("");
  const [error, setError] = React.useState("");

  /** Put the form back to what is stored (also after a save). */
  const load = React.useCallback((s: Settings) => {
    setProvider(s.provider);
    setAnthropicModel(s.anthropic_model);
    setOpenaiBase(s.openai_base_url);
    setOpenaiModel(s.openai_model);
    setMaxSteps(String(s.max_steps));
    setToHistory(s.save_to_history);
    setAnthropicKey("");
    setOpenaiKey("");
    setRemoveAnthropicKey(false);
    setRemoveOpenaiKey(false);
  }, []);

  // Fill the form once, when the first answer arrives; later answers (after our own save) are loaded by save().
  const filled = React.useRef(false);
  React.useEffect(() => {
    if (saved && !filled.current) {
      filled.current = true;
      load(saved);
    }
  }, [saved, load]);

  const problems: string[] = [];
  const steps = Number(maxSteps);
  if (!Number.isInteger(steps) || steps < 1 || steps > 20) problems.push("Tool-call rounds must be a whole number from 1 to 20.");
  if (provider === "openai" && !/^https?:\/\/[^/\s@]+/i.test(openaiBase.trim())) {
    problems.push("The endpoint must be an http or https address.");
  }
  if ([anthropicModel, openaiModel, openaiBase, anthropicKey, openaiKey].some((v) => /[\r\n\0]/.test(v))) {
    problems.push("Values must be single lines.");
  }

  // Only what differs from what is stored.
  const body: AssistantSettingsUpdate = {};
  if (saved) {
    if (provider !== saved.provider) body.provider = provider;
    if (anthropicModel.trim() !== saved.anthropic_model) body.anthropic_model = anthropicModel.trim();
    if (openaiBase.trim().replace(/\/+$/, "") !== saved.openai_base_url) body.openai_base_url = openaiBase.trim();
    if (openaiModel.trim() !== saved.openai_model) body.openai_model = openaiModel.trim();
    if (Number.isInteger(steps) && steps !== saved.max_steps) body.max_steps = steps;
    if (toHistory !== saved.save_to_history) body.save_to_history = toHistory;
    if (removeAnthropicKey) body.anthropic_api_key = null;
    else if (anthropicKey.trim()) body.anthropic_api_key = anthropicKey.trim();
    if (removeOpenaiKey) body.openai_api_key = null;
    else if (openaiKey.trim()) body.openai_api_key = openaiKey.trim();
  }
  const dirty = Object.keys(body).length > 0;
  useReportDirty(dirty);

  const save = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = await saveAssistantSettings(body);
      setSettings(next);
      load(next);
      setNotice("Saved. The next message uses it.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setTesting(true);
    setError("");
    setNotice("");
    try {
      const r = await testAssistantSettings();
      setModels(r.models);
      setNotice(`Connected. The endpoint offers ${r.models.length} models.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setTesting(false);
    }
  };

  if (!saved) {
    return (
      <div className="flex w-full max-w-2xl flex-col gap-2">
        <h2 className="text-lg font-semibold">Assistant</h2>
        <p className="text-sm text-muted-foreground">{loadError ? `Could not read the settings: ${loadError}` : "Loading…"}</p>
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-2xl flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold">Assistant</h2>
        <p className="text-sm text-muted-foreground">
          The chat on the Assistant page: a model that uses this app’s speech tools. Stored in <code>config.json</code>;
          a change applies to the next message.
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Model</h3>
        <RadioGroup value={provider} onValueChange={(v) => setProvider(v as Settings["provider"])} className="gap-2">
          <div className="flex items-start gap-2">
            <RadioGroupItem value="anthropic" id="assistant-anthropic" className="mt-1" />
            <Label htmlFor="assistant-anthropic" className="flex flex-col gap-0.5 font-normal">
              <span className="font-medium">Anthropic (Claude)</span>
              <span className="text-xs text-muted-foreground">Uses api.anthropic.com with your API key.</span>
            </Label>
          </div>
          <div className="flex items-start gap-2">
            <RadioGroupItem value="openai" id="assistant-openai" className="mt-1" />
            <Label htmlFor="assistant-openai" className="flex flex-col gap-0.5 font-normal">
              <span className="font-medium">OpenAI-compatible endpoint</span>
              <span className="text-xs text-muted-foreground">
                OpenAI, OpenRouter, or a local server: LM Studio, Ollama, llama.cpp, vLLM.
              </span>
            </Label>
          </div>
        </RadioGroup>

        {provider === "anthropic" ? (
          <>
            <KeyField
              id="assistant-anthropic-key"
              label="Anthropic API key"
              isSet={saved.anthropic_key_set}
              fromEnv={saved.anthropic_key_from_env}
              envName="TTS_ASSISTANT_ANTHROPIC_KEY"
              value={anthropicKey}
              removed={removeAnthropicKey}
              onChange={setAnthropicKey}
              onRemove={setRemoveAnthropicKey}
            />
            <Field id="assistant-anthropic-model" label="Model" configKey="anthropic_model">
              <Input
                id="assistant-anthropic-model"
                list="assistant-models"
                value={anthropicModel}
                spellCheck={false}
                onChange={(e) => setAnthropicModel(e.target.value)}
              />
            </Field>
          </>
        ) : (
          <>
            <Field
              id="assistant-openai-base"
              label="Endpoint URL"
              configKey="openai_base_url"
              hint="The API key below is sent to this address, so use one you trust. Prompts, including text you ask it to speak, go there too."
            >
              <Input
                id="assistant-openai-base"
                value={openaiBase}
                spellCheck={false}
                placeholder="http://127.0.0.1:1234/v1"
                onChange={(e) => setOpenaiBase(e.target.value)}
              />
            </Field>
            <Field id="assistant-openai-model" label="Model" configKey="openai_model">
              <Input
                id="assistant-openai-model"
                list="assistant-models"
                value={openaiModel}
                spellCheck={false}
                placeholder="the model id the endpoint lists"
                onChange={(e) => setOpenaiModel(e.target.value)}
              />
            </Field>
            <KeyField
              id="assistant-openai-key"
              label="API key"
              optional
              isSet={saved.openai_key_set}
              fromEnv={saved.openai_key_from_env}
              envName="TTS_ASSISTANT_OPENAI_KEY"
              value={openaiKey}
              removed={removeOpenaiKey}
              onChange={setOpenaiKey}
              onRemove={setRemoveOpenaiKey}
            />
          </>
        )}
        <datalist id="assistant-models">
          {models.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={test} disabled={testing || dirty || !saved.ready}>
            {testing ? "Testing…" : "Test connection"}
          </Button>
          <span className="text-xs text-muted-foreground">
            {dirty ? "Save first: the test uses the saved settings." : "Checks the saved settings and lists the models."}
          </span>
        </div>
        {notice && !dirty && (
          <p role="status" className="text-sm text-green-700 dark:text-green-500">
            {notice}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Generated speech</h3>
        <div className="flex items-start gap-3">
          <Switch id="assistant-history" checked={toHistory} onCheckedChange={setToHistory} className="mt-0.5" />
          <Label htmlFor="assistant-history" className="flex flex-col gap-0.5 font-normal">
            <span className="font-medium">Save every clip to the Outputs history</span>
            <span className="text-xs text-muted-foreground">
              Off: a clip stays in the chat and gets a “Save to history” button. On: each one is also saved as
              outputs/&lt;date&gt;__assistant__&lt;text&gt; and shows up on the Outputs page.
            </span>
          </Label>
        </div>
      </section>

      <Field
        id="assistant-steps"
        label="Most tool-call rounds per question"
        configKey="max_steps"
        hint="The last round has no tools, so the assistant always ends with an answer."
      >
        <Input
          id="assistant-steps"
          type="number"
          min={1}
          max={20}
          className="w-28"
          value={maxSteps}
          onChange={(e) => setMaxSteps(e.target.value)}
        />
      </Field>

      <section className="rounded-md border p-3 text-xs text-muted-foreground">
        <div className="mb-1 font-medium text-foreground">Speech backend</div>
        {saved.speech_running ? "Running" : "Not running"} at {saved.speech_base_url}. The assistant’s tools call the
        OpenAI-compatible TTS API of this app; the OpenAI TTS API page starts it.
      </section>

      <SettingsSaveBar
        dirty={dirty}
        busy={busy}
        canSave={problems.length === 0}
        onSave={save}
        onDiscard={() => load(saved)}
        problems={problems}
        error={error}
      />
    </div>
  );
};
