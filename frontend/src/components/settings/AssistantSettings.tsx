import React from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group";
import { Switch } from "../ui/switch";
import { errorText } from "../../functions/goData";
import { OwnerOnly } from "../OwnerOnly";
import {
  PRESETS,
  presetOf,
  saveAssistantSettings,
  testAssistantSettings,
  useAssistantSettings,
  type AssistantSettings as Settings,
  type AssistantSettingsUpdate,
} from "../assistant/settings";
import { Field, SettingsSaveBar, useReportDirty } from "./SettingsForm";

type ApiType = Settings["provider"];

/** A key field: write only. It says whether a key is saved, never shows it. */
const KeyField = ({
  id,
  label,
  isSet,
  fromEnv,
  envName,
  need,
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
  /** What this endpoint wants: a key is "required" or can be left empty ("optional"). */
  need: "required" | "optional";
  value: string;
  /** The saved key will be removed when Save is pressed. */
  removed: boolean;
  onChange: (v: string) => void;
  onRemove: (remove: boolean) => void;
}) => (
  <Field
    id={id}
    label={`${label} (${need === "required" ? "required" : "optional for a local server"})`}
    hint={
      fromEnv
        ? `${envName} is set in the environment of TTS WebUI and is used instead of the saved key.`
        : removed
          ? "The saved key will be removed when you save."
          : isSet
            ? "A key is saved in config.json on this computer. It is never shown again and is sent only to this endpoint."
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

const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/**
 * The Assistant's endpoint: which API it speaks, where it is, which model, which
 * key. This is the "assistant" section of config.json, saved through the core.
 * Keys go in and never come out. Only what you changed is sent. Applies at once:
 * the next message uses it, no restart.
 *
 * Two API types, OpenAI-compatible first (it is what most servers speak, local
 * ones included) and Anthropic-compatible. Each keeps its own address, model and
 * key, so switching the type does not lose the other's. The presets (OpenAI,
 * OpenRouter, LM Studio, Ollama, Anthropic) only fill in the address.
 */
export const AssistantSettings = () => (
  <OwnerOnly title="Assistant" what="and use its assistant">
    <OwnerAssistantSettings />
  </OwnerOnly>
);

const OwnerAssistantSettings = () => {
  const { settings: saved, setSettings, error: loadError } = useAssistantSettings();
  const [type, setType] = React.useState<ApiType>("openai");
  const [openaiBase, setOpenaiBase] = React.useState("");
  const [openaiModel, setOpenaiModel] = React.useState("");
  const [anthropicBase, setAnthropicBase] = React.useState("");
  const [anthropicModel, setAnthropicModel] = React.useState("");
  const [maxSteps, setMaxSteps] = React.useState("8");
  const [toHistory, setToHistory] = React.useState(false);
  const [aiTitles, setAiTitles] = React.useState(false);
  const [openaiKey, setOpenaiKey] = React.useState("");
  const [anthropicKey, setAnthropicKey] = React.useState("");
  const [removeOpenaiKey, setRemoveOpenaiKey] = React.useState(false);
  const [removeAnthropicKey, setRemoveAnthropicKey] = React.useState(false);
  const [models, setModels] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [notice, setNotice] = React.useState("");
  const [error, setError] = React.useState("");

  /** Put the form back to what is stored (also after a save). */
  const load = React.useCallback((s: Settings) => {
    setType(s.provider);
    setOpenaiBase(s.openai_base_url);
    setOpenaiModel(s.openai_model);
    setAnthropicBase(s.anthropic_base_url);
    setAnthropicModel(s.anthropic_model);
    setMaxSteps(String(s.max_steps));
    setToHistory(s.save_to_history);
    setAiTitles(s.ai_titles);
    setOpenaiKey("");
    setAnthropicKey("");
    setRemoveOpenaiKey(false);
    setRemoveAnthropicKey(false);
  }, []);

  // Fill the form once, when the first answer arrives; a save loads its own answer.
  const filled = React.useRef(false);
  React.useEffect(() => {
    if (saved && !filled.current) {
      filled.current = true;
      load(saved);
    }
  }, [saved, load]);

  const isAnthropic = type === "anthropic";
  const base = isAnthropic ? anthropicBase : openaiBase;
  const setBase = isAnthropic ? setAnthropicBase : setOpenaiBase;
  const preset = presetOf(type, base);
  const keyNeed: "required" | "optional" = isAnthropic
    ? /^https?:\/\/api\.anthropic\.com(\/|$)/i.test(base.trim())
      ? "required"
      : "optional"
    : preset && !preset.local
      ? "required"
      : "optional";

  const problems: string[] = [];
  const steps = Number(maxSteps);
  if (!Number.isInteger(steps) || steps < 1 || steps > 20) problems.push("Tool-call rounds must be a whole number from 1 to 20.");
  for (const [name, url] of [["OpenAI-compatible", openaiBase], ["Anthropic-compatible", anthropicBase]] as const) {
    if (!/^https?:\/\/[^/\s@]+/i.test(url.trim())) problems.push(`The ${name} address must be an http or https address.`);
  }
  if ([openaiBase, openaiModel, anthropicBase, anthropicModel, openaiKey, anthropicKey].some((v) => /[\r\n\0]/.test(v))) {
    problems.push("Values must be single lines.");
  }

  // Only what differs from what is stored.
  const body: AssistantSettingsUpdate = {};
  if (saved) {
    const trimUrl = (u: string) => u.trim().replace(/\/+$/, "");
    if (type !== saved.provider) body.provider = type;
    if (trimUrl(openaiBase) !== saved.openai_base_url) body.openai_base_url = openaiBase.trim();
    if (openaiModel.trim() !== saved.openai_model) body.openai_model = openaiModel.trim();
    if (trimUrl(anthropicBase) !== saved.anthropic_base_url) body.anthropic_base_url = anthropicBase.trim();
    if (anthropicModel.trim() !== saved.anthropic_model) body.anthropic_model = anthropicModel.trim();
    if (Number.isInteger(steps) && steps !== saved.max_steps) body.max_steps = steps;
    if (toHistory !== saved.save_to_history) body.save_to_history = toHistory;
    if (aiTitles !== saved.ai_titles) body.ai_titles = aiTitles;
    if (removeOpenaiKey) body.openai_api_key = null;
    else if (openaiKey.trim()) body.openai_api_key = openaiKey.trim();
    if (removeAnthropicKey) body.anthropic_api_key = null;
    else if (anthropicKey.trim()) body.anthropic_api_key = anthropicKey.trim();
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

  const presets = PRESETS.filter((p) => p.type === type);
  const model = isAnthropic ? anthropicModel : openaiModel;
  const setModel = isAnthropic ? setAnthropicModel : setOpenaiModel;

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
        <h3 className="text-sm font-semibold">API type</h3>
        <RadioGroup value={type} onValueChange={(v) => setType(v as ApiType)} className="gap-2">
          <div className="flex items-start gap-2">
            <RadioGroupItem value="openai" id="assistant-type-openai" className="mt-1" />
            <Label htmlFor="assistant-type-openai" className="flex flex-col gap-0.5 font-normal">
              <span className="font-medium">OpenAI-compatible</span>
              <span className="text-xs text-muted-foreground">
                What most servers speak: OpenAI, OpenRouter, and local ones (LM Studio, Ollama, llama.cpp, vLLM).
              </span>
            </Label>
          </div>
          <div className="flex items-start gap-2">
            <RadioGroupItem value="anthropic" id="assistant-type-anthropic" className="mt-1" />
            <Label htmlFor="assistant-type-anthropic" className="flex flex-col gap-0.5 font-normal">
              <span className="font-medium">Anthropic-compatible</span>
              <span className="text-xs text-muted-foreground">
                The Anthropic Messages API: Claude, or another server that speaks it.
              </span>
            </Label>
          </div>
          <div className="flex items-start gap-2">
            <RadioGroupItem value="demo" id="assistant-type-demo" className="mt-1" />
            <Label htmlFor="assistant-type-demo" className="flex flex-col gap-0.5 font-normal">
              <span className="font-medium">Demo (mirror)</span>
              <span className="text-xs text-muted-foreground">
                No model, no key, no network: it repeats your message back. To try the chats, the streaming and the
                titles before a model is set up.
              </span>
            </Label>
          </div>
        </RadioGroup>
      </section>

      {type === "demo" ? (
        <section className="flex flex-col gap-2 rounded-md border p-3 text-sm">
          <h3 className="font-semibold">What the mirror does</h3>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>A message is repeated back, quoted, with its mirror image under it, streamed word by word.</li>
            <li>
              <code>/speak good morning</code> calls the speech tool with those words (it needs the speech backend below, or
              the card shows its error) and plays the clip in the chat.
            </li>
            <li>
              <code>/models</code> lists the speech models.
            </li>
            <li>With “Let the model name new chats” on, it names each chat after the first words of its first message.</li>
          </ul>
        </section>
      ) : (
        <section className="flex flex-col gap-4">
          <h3 className="text-sm font-semibold">Endpoint</h3>
          <Field id="assistant-preset" label="Preset" hint="A preset only fills in the address below; you can change it after.">
            <select
              id="assistant-preset"
              className={selectClass}
              value={preset?.id ?? "custom"}
              onChange={(e) => {
                const p = presets.find((x) => x.id === e.target.value);
                if (p) setBase(p.url);
              }}
            >
              <option value="custom">Custom address</option>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="assistant-base"
            label="Address"
            configKey={isAnthropic ? "anthropic_base_url" : "openai_base_url"}
            hint={
              isAnthropic
                ? "Without /v1: the app adds /v1/messages. The key is sent to this address, so use one you trust; prompts, including text you ask it to speak, go there too."
                : "The API key is sent to this address, so use one you trust; prompts, including text you ask it to speak, go there too."
            }
          >
            <Input
              id="assistant-base"
              value={base}
              spellCheck={false}
              placeholder={isAnthropic ? "https://api.anthropic.com" : "http://127.0.0.1:1234/v1"}
              onChange={(e) => setBase(e.target.value)}
            />
          </Field>
          <KeyField
            id="assistant-key"
            label="API key"
            isSet={isAnthropic ? saved.anthropic_key_set : saved.openai_key_set}
            fromEnv={isAnthropic ? saved.anthropic_key_from_env : saved.openai_key_from_env}
            envName={isAnthropic ? "TTS_ASSISTANT_ANTHROPIC_KEY" : "TTS_ASSISTANT_OPENAI_KEY"}
            need={keyNeed}
            value={isAnthropic ? anthropicKey : openaiKey}
            removed={isAnthropic ? removeAnthropicKey : removeOpenaiKey}
            onChange={isAnthropic ? setAnthropicKey : setOpenaiKey}
            onRemove={isAnthropic ? setRemoveAnthropicKey : setRemoveOpenaiKey}
          />
          <Field id="assistant-model" label="Model" configKey={isAnthropic ? "anthropic_model" : "openai_model"}>
            <Input
              id="assistant-model"
              list="assistant-models"
              value={model}
              spellCheck={false}
              placeholder={isAnthropic ? "claude-haiku-5-5" : "the model id the endpoint lists"}
              onChange={(e) => setModel(e.target.value)}
            />
          </Field>
          <datalist id="assistant-models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={test} disabled={testing || dirty}>
              {testing ? "Testing…" : "Test connection"}
            </Button>
            <span className="text-xs text-muted-foreground">
              {dirty
                ? "Save first: the test uses the saved settings."
                : "Checks the saved endpoint and lists its models (fills the Model suggestions)."}
            </span>
          </div>
          {notice && !dirty && (
            <p role="status" className="text-sm text-green-700 dark:text-green-500">
              {notice}
            </p>
          )}
        </section>
      )}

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

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Chat titles</h3>
        <div className="flex items-start gap-3">
          <Switch id="assistant-titles" checked={aiTitles} onCheckedChange={setAiTitles} className="mt-0.5" />
          <Label htmlFor="assistant-titles" className="flex flex-col gap-0.5 font-normal">
            <span className="font-medium">Let the model name new chats</span>
            <span className="text-xs text-muted-foreground">
              No extra request: on a chat’s first message the model is also offered a small “set title” tool and
              names the chat in the same answer, so it costs a few tokens, not a call. Off, or if the model does not
              use the tool: the title is the start of your first message. You can always rename a chat, and a name
              you typed is never replaced.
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
