import React from "react";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";

/** What GET /api/go-data/assistant/settings answers. No key is ever in it. */
export type AssistantSettings = {
  provider: "anthropic" | "openai";
  anthropic_model: string;
  openai_base_url: string;
  openai_model: string;
  max_steps: number;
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
  Pick<AssistantSettings, "provider" | "anthropic_model" | "openai_base_url" | "openai_model" | "max_steps">
> & { anthropic_api_key?: string | null; openai_api_key?: string | null };

const BASE = "/api/go-data/assistant";

export const saveAssistantSettings = (update: AssistantSettingsUpdate) =>
  goSendJson<AssistantSettings>("PUT", `${BASE}/settings`, update);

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
  }, [reload]);
  return { settings, setSettings, error, reload };
};
