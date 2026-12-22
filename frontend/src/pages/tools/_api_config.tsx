/**
 * API Config: the voice presets of the OpenAI TTS API, shown in the Settings window
 * (components/settings/OpenAiApiSettings.tsx). The state and the requests are in useVoiceConfig, the cards and their
 * lists in components/settings/apiConfig/.
 */
import { ApiSample } from "../../components/settings/apiConfig/ApiSample";
import { ConfigOutput } from "../../components/settings/apiConfig/ConfigOutput";
import { PresetEditor } from "../../components/settings/apiConfig/PresetEditor";
import { PresetList } from "../../components/settings/apiConfig/PresetList";
import { useVoiceConfig } from "../../components/settings/apiConfig/useVoiceConfig";

export default function VoiceConfigGenerator() {
  const voiceConfig = useVoiceConfig();

  return (
    <div className="w-full">
      <div className="grid grid-cols-1 gap-6">
        <div className="space-y-6">
          <PresetList voiceConfig={voiceConfig} />
          <PresetEditor voiceConfig={voiceConfig} />
        </div>

        <div className="space-y-6">
          <ConfigOutput voiceConfig={voiceConfig} />
          <ApiSample voice={voiceConfig.currentPreset} />
        </div>
      </div>
    </div>
  );
}
