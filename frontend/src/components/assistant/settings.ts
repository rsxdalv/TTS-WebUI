import React from "react";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";

/** What GET /api/go-data/assistant/settings answers. No key is ever in it. */
export type AssistantSettings = {
  provider: "anthropic" | "openai";
  anthropic_model: string;
  openai_base_url: string;
  openai_model: string;
  max_steps: number;
  /** Every clip the assistant makes is also saved in the Outputs history. */
  save_to_history: boolean;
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
    "provider" | "anthropic_model" | "openai_base_url" | "openai_model" | "max_steps" | "save_to_history"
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
