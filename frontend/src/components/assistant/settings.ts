import React from "react";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";

/** What GET /api/go-data/assistant/settings answers. No key is ever in it. */
export type AssistantSettings = {
  /**
   * The API type: "openai" (OpenAI-compatible, the default), "anthropic"
   * (Anthropic-compatible) or "demo" (a mirror that needs no model).
   */
  provider: "openai" | "anthropic" | "demo";
  /** The address without /v1 (https://api.anthropic.com). */
  anthropic_base_url: string;
  anthropic_model: string;
  openai_base_url: string;
  openai_model: string;
  max_steps: number;
  /** Every clip the assistant makes is also saved in the Outputs history. */
  save_to_history: boolean;
  /** The model names a new chat in its first answer (no extra request). */
  ai_titles: boolean;
  anthropic_key_set: boolean;
  anthropic_key_from_env: boolean;
  openai_key_set: boolean;
  openai_key_from_env: boolean;
  ready: boolean;
  problem?: string;
  speech_running: boolean;
  speech_base_url: string;
};

/** What PUT accepts. A key is a string to set it, null to remove it, left out to keep it. */
export type AssistantSettingsUpdate = Partial<
  Pick<
    AssistantSettings,
    | "provider"
    | "anthropic_base_url"
    | "anthropic_model"
    | "openai_base_url"
    | "openai_model"
    | "max_steps"
    | "save_to_history"
    | "ai_titles"
  >
> & { anthropic_api_key?: string | null; openai_api_key?: string | null };

const BASE = "/api/go-data/assistant";

/** Tells the Assistant page (and anything else showing them) that the settings changed. */
const CHANGED = "tts-webui-assistant-settings";

export const saveAssistantSettings = async (update: AssistantSettingsUpdate) => {
  const saved = await goSendJson<AssistantSettings>("PUT", `${BASE}/settings`, update);
  window.dispatchEvent(new Event(CHANGED));
  return saved;
};

export const testAssistantSettings = () =>
  goSendJson<{ ok: boolean; models: string[] }>("POST", `${BASE}/test`, {});

/** The saved settings; `reload` asks again (after a save elsewhere). */
export const useAssistantSettings = () => {
  const [settings, setSettings] = React.useState<AssistantSettings | null>(null);
  const [error, setError] = React.useState("");
  const reload = React.useCallback(async () => {
    try {
      setSettings(await goGetJson<AssistantSettings>(`${BASE}/settings`));
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  React.useEffect(() => {
    reload();
    // The settings are edited in the Settings window, which is not part of this page.
    window.addEventListener(CHANGED, reload);
    return () => window.removeEventListener(CHANGED, reload);
  }, [reload]);
  return { settings, setSettings, error, reload };
};

/**
 * Addresses worth offering, so nobody has to remember them. They only fill the
 * endpoint field (the server knows no presets): choosing one is the same as typing
 * its address. Which API type an address speaks is part of the preset.
 */
export type Preset = { id: string; label: string; type: Settings["provider"]; url: string; local?: boolean };
type Settings = AssistantSettings;

export const PRESETS: Preset[] = [
  { id: "openai", label: "OpenAI", type: "openai", url: "https://api.openai.com/v1" },
  { id: "openrouter", label: "OpenRouter", type: "openai", url: "https://openrouter.ai/api/v1" },
  { id: "lmstudio", label: "LM Studio (this computer)", type: "openai", url: "http://127.0.0.1:1234/v1", local: true },
  { id: "ollama", label: "Ollama (this computer)", type: "openai", url: "http://127.0.0.1:11434/v1", local: true },
  { id: "anthropic", label: "Anthropic", type: "anthropic", url: "https://api.anthropic.com" },
];

const sameUrl = (a: string, b: string) => a.trim().replace(/\/+$/, "").toLowerCase() === b.trim().replace(/\/+$/, "").toLowerCase();

/** The preset an address of this API type is, if it is one. */
export const presetOf = (type: Settings["provider"], url: string): Preset | undefined =>
  PRESETS.find((p) => p.type === type && sameUrl(p.url, url));
