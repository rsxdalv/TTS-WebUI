import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { useEffectOnce } from "@/hooks/useEffectOnce";
import {
  DEFAULT_CHATTERBOX_PRESET,
  DEFAULT_CONFIG,
  DEFAULT_PRESET,
  DEFAULT_RVC_PARAMS,
} from "./defaults";

const PRESETS_URL = "/api/go-data/openai-api/presets";

/** "af_heart,af_heart,af_aoede" as how many times each voice is in the mix. */
const countVoices = (voiceString: string) => {
  const counts: Record<string, number> = {};
  if (voiceString) {
    voiceString.split(",").forEach((voice) => {
      counts[voice] = (counts[voice] || 0) + 1;
    });
  }
  return counts;
};

/** The reverse of countVoices: each voice id repeated by its count. */
const joinVoices = (counts: Record<string, number>) => {
  const voices: string[] = [];
  Object.entries(counts).forEach(([voice, count]) => {
    for (let i = 0; i < count; i++) {
      voices.push(voice);
    }
  });
  return voices.join(",");
};

/**
 * The voice presets of the OpenAI TTS API and what the API Config page does with them: load and save through the Go
 * server, edit the chosen preset, mix Kokoro voices, test a voice and copy the result.
 */
export const useVoiceConfig = () => {
  const [config, setConfig] = useState({ ...DEFAULT_CONFIG });
  const [presets, setPresets] = useState<string[]>([]);
  const [currentPreset, setCurrentPreset] = useState("");
  const [includeRvcParams, setIncludeRvcParams] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [availableChatterboxVoices, setAvailableChatterboxVoices] = useState<
    string[]
  >([]);
  const [customVoiceString, setCustomVoiceString] = useState("");
  const [voiceSelections, setVoiceSelections] = useState<
    Record<string, number>
  >({});

  const jsonOutput = useMemo(() => JSON.stringify(config, null, 4), [config]);

  // Load initial configuration on mount
  useEffectOnce(() => {
    loadConfig();
    loadAvailableVoices();
  });

  // Update custom voice string when current preset changes
  useEffect(() => {
    if (
      currentPreset &&
      config.global_preset[currentPreset]?.model === "kokoro"
    ) {
      const voiceString =
        config.global_preset[currentPreset]?.params?.voice || "";
      setCustomVoiceString(voiceString);
      setVoiceSelections(countVoices(voiceString));
    }
  }, [currentPreset, config]);

  const loadConfig = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(PRESETS_URL);
      if (response.ok) {
        const data = await response.json();
        setConfig(data);
        setPresets(Object.keys(data.global_preset || {}));
        if (Object.keys(data.global_preset || {}).length > 0) {
          setCurrentPreset(Object.keys(data.global_preset)[0]);
        }
        toast("Configuration loaded", {
          description: "Successfully loaded configuration from server.",
        });
      } else {
        throw new Error("Failed to load configuration");
      }
    } catch (error) {
      toast.error("Load failed", {
        description: "Failed to load configuration from server.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const saveConfig = async () => {
    setIsSaving(true);
    try {
      const response = await fetch(PRESETS_URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      if (response.ok) {
        toast("Configuration saved", {
          description: "Successfully saved configuration to server.",
        });
      } else {
        throw new Error("Failed to save configuration");
      }
    } catch (error) {
      toast.error("Save failed", {
        description: "Failed to save configuration to server.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const loadAvailableVoices = async () => {
    try {
      // Load Chatterbox voices only
      const chatterboxResponse = await fetch(
        "/api/go-data/openai-api/chatterbox-voices"
      );
      if (chatterboxResponse.ok) {
        const voices = await chatterboxResponse.json();
        setAvailableChatterboxVoices(voices);
      }
    } catch (error) {
      console.error("Failed to load available voices:", error);
      toast.error("Voice loading failed", {
        description: "Failed to load available voices.",
      });
    }
  };

  const testVoice = async (testText: string) => {
    if (!currentPreset || !testText.trim()) return;

    setIsTesting(true);
    try {
      await saveConfig();

      // Through the running OpenAI TTS API (the page of that name starts it).
      const response = await fetch("/api/go-data/openai-api/speech", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "global_preset",
          voice: currentPreset,
          input: testText,
        }),
      });
      if (!response.ok) {
        let message = "Failed to generate voice";
        try {
          const body = await response.json();
          message = body.error ?? body.detail ?? message;
        } catch {
          // not JSON
        }
        throw new Error(
          response.status === 409
            ? "The OpenAI TTS API is not running. Start it on the OpenAI TTS API page."
            : String(message)
        );
      }
      const blob = await response.blob();
      if (blob.size === 0) {
        throw new Error(
          "The API answered with no audio: the engine of this preset may not be installed."
        );
      }
      const audio = new Audio(URL.createObjectURL(blob));
      audio.play();
      toast("Voice test", { description: "Playing generated audio." });
    } catch (error) {
      toast.error("Test failed", {
        description:
          error instanceof Error ? error.message : "Failed to generate voice test.",
      });
    } finally {
      setIsTesting(false);
    }
  };

  const copySillyTavernVoices = () => {
    const voicesList = presets.join(",");
    navigator.clipboard.writeText(voicesList);
    toast("Copied to clipboard", {
      description: `Copied ${presets.length} voice names for SillyTavern.`,
    });
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(jsonOutput);
    toast("Copied to clipboard", {
      description: "The JSON configuration has been copied to your clipboard.",
    });
  };

  const addPreset = (presetId: string, modelType = "kokoro") => {
    if (!presetId || presets.includes(presetId)) return;

    const newPresets = [...presets, presetId];
    setPresets(newPresets);
    setCurrentPreset(presetId);

    const template =
      modelType === "chatterbox" ? DEFAULT_CHATTERBOX_PRESET : DEFAULT_PRESET;

    setConfig((prev) => {
      const newConfig = { ...prev };
      newConfig.global_preset = {
        ...newConfig.global_preset,
        [presetId]: {
          ...template,
          params: {
            ...template.params,
            voice: modelType === "kokoro" ? "af_heart" : undefined,
          },
        },
      };
      return newConfig;
    });
  };

  const handleAddNewPreset = (modelType = "kokoro") => {
    // Find a unique preset ID
    let counter = 1;
    let newPresetId = `${modelType}_preset_${counter}`;
    while (presets.includes(newPresetId)) {
      counter++;
      newPresetId = `${modelType}_preset_${counter}`;
    }

    addPreset(newPresetId, modelType);
  };

  const removePreset = (presetId: string) => {
    if (!presetId || !presets.includes(presetId)) return;

    const newPresets = presets.filter((p) => p !== presetId);
    setPresets(newPresets);

    if (currentPreset === presetId) {
      setCurrentPreset(newPresets.length > 0 ? newPresets[0] : "");
    }

    setConfig((prev) => {
      const newConfig = { ...prev };
      const newGlobalPreset = { ...newConfig.global_preset };
      delete newGlobalPreset[presetId];
      newConfig.global_preset = newGlobalPreset;
      return newConfig;
    });
  };

  /** Does nothing for an empty, unchanged or taken name. */
  const renamePreset = (oldPresetId: string, newPresetId: string) => {
    if (
      !newPresetId ||
      presets.includes(newPresetId) ||
      oldPresetId === newPresetId
    ) {
      return;
    }

    // Update presets array
    const newPresets = presets.map((p) =>
      p === oldPresetId ? newPresetId : p
    );
    setPresets(newPresets);

    // Update current preset if it's the one being renamed
    if (currentPreset === oldPresetId) {
      setCurrentPreset(newPresetId);
    }

    // Update config
    setConfig((prev) => {
      const newConfig = { ...prev };
      const presetConfig = { ...newConfig.global_preset[oldPresetId] };

      // Update voice parameter if it matches the old preset ID
      if (presetConfig.params && presetConfig.params.voice === oldPresetId) {
        presetConfig.params = {
          ...presetConfig.params,
          voice: newPresetId,
        };
      }

      // Add the renamed preset and remove the old one
      newConfig.global_preset = {
        ...newConfig.global_preset,
        [newPresetId]: presetConfig,
      };
      delete newConfig.global_preset[oldPresetId];

      return newConfig;
    });
  };

  const updatePresetField = (presetId: string, path: string[], value: any) => {
    setConfig((prev) => {
      const newConfig = { ...prev };
      let target = newConfig.global_preset[presetId];

      // Navigate to the nested property
      for (let i = 0; i < path.length - 1; i++) {
        if (!target[path[i]]) {
          target[path[i]] = {};
        }
        target = target[path[i]];
      }

      // Set the value
      target[path[path.length - 1]] = value;

      // If changing model type, reset model_name and voice to defaults
      if (path.length === 1 && path[0] === "model") {
        if (value === "kokoro") {
          target.params.model_name = "hexgrad/Kokoro-82M";
          target.params.voice = "af_heart";
          // Remove audio_prompt_path if it exists
          delete target.params.audio_prompt_path;

          // Reset voice selections
          setVoiceSelections({ af_heart: 1 });
          setCustomVoiceString("af_heart");
        } else if (value === "chatterbox") {
          target.params.model_name = "just_a_placeholder";
          // Remove voice for chatterbox (it uses audio_prompt_path instead)
          delete target.params.voice;
        }
      }

      return newConfig;
    });
  };

  const toggleRvcParams = () => {
    setIncludeRvcParams(!includeRvcParams);

    if (!includeRvcParams && currentPreset) {
      // Add RVC params when toggling on
      setConfig((prev) => {
        const newConfig = { ...prev };
        if (newConfig.global_preset[currentPreset]) {
          newConfig.global_preset[currentPreset].rvc_params = {
            ...DEFAULT_RVC_PARAMS,
          };
        }
        return newConfig;
      });
    } else if (includeRvcParams && currentPreset) {
      // Remove RVC params when toggling off
      setConfig((prev) => {
        const newConfig = { ...prev };
        if (newConfig.global_preset[currentPreset]) {
          const newPreset = { ...newConfig.global_preset[currentPreset] };
          delete newPreset.rvc_params;
          newConfig.global_preset[currentPreset] = newPreset;
        }
        return newConfig;
      });
    }
  };

  const handleVoiceSelection = (voiceId: string) => {
    if (currentPreset) {
      updatePresetField(currentPreset, ["params", "voice"], voiceId);
      setCustomVoiceString(voiceId);
      setVoiceSelections({ [voiceId]: 1 });
    }
  };

  const handleCustomVoiceStringChange = (value: string) => {
    setCustomVoiceString(value);
    if (currentPreset) {
      updatePresetField(currentPreset, ["params", "voice"], value);
      setVoiceSelections(countVoices(value));
    }
  };

  const handleChatterboxVoiceSelection = (voiceId: string) => {
    if (currentPreset) {
      if (voiceId === "unset") {
        // Remove audio_prompt_path to make it undefined
        setConfig((prev) => {
          const newConfig = { ...prev };
          if (newConfig.global_preset[currentPreset]?.params) {
            delete newConfig.global_preset[currentPreset].params
              .audio_prompt_path;
          }
          return newConfig;
        });
      } else {
        updatePresetField(
          currentPreset,
          ["params", "audio_prompt_path"],
          voiceId
        );
      }
    }
  };

  const applyVoiceSelections = (newSelections: Record<string, number>) => {
    setVoiceSelections(newSelections);
    const voiceString = joinVoices(newSelections);
    setCustomVoiceString(voiceString);
    if (currentPreset) {
      updatePresetField(currentPreset, ["params", "voice"], voiceString);
    }
  };

  const incrementVoice = (voice: string) => {
    const newSelections = { ...voiceSelections };
    newSelections[voice] = (newSelections[voice] || 0) + 1;
    applyVoiceSelections(newSelections);
  };

  const decrementVoice = (voice: string) => {
    const newSelections = { ...voiceSelections };
    if (newSelections[voice] > 1) {
      newSelections[voice] -= 1;
    } else {
      delete newSelections[voice];
    }
    applyVoiceSelections(newSelections);
  };

  const toggleVoice = (voice: string) => {
    const newSelections = { ...voiceSelections };
    if (newSelections[voice]) {
      delete newSelections[voice];
    } else {
      newSelections[voice] = 1;
    }
    applyVoiceSelections(newSelections);
  };

  /** Empties the mixer only: the preset keeps its voice until a voice is picked again. */
  const clearVoiceSelections = () => setVoiceSelections({});

  return {
    config,
    jsonOutput,
    presets,
    currentPreset,
    setCurrentPreset,
    includeRvcParams,
    isLoading,
    isSaving,
    isTesting,
    availableChatterboxVoices,
    customVoiceString,
    voiceSelections,
    loadConfig,
    saveConfig,
    testVoice,
    copyToClipboard,
    copySillyTavernVoices,
    handleAddNewPreset,
    removePreset,
    renamePreset,
    updatePresetField,
    toggleRvcParams,
    handleVoiceSelection,
    handleCustomVoiceStringChange,
    handleChatterboxVoiceSelection,
    incrementVoice,
    decrementVoice,
    toggleVoice,
    clearVoiceSelections,
  };
};

export type VoiceConfig = ReturnType<typeof useVoiceConfig>;
