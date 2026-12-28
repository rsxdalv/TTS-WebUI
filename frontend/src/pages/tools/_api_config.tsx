/**
 * API Config: the voice presets of the OpenAI TTS API, shown in the Settings window
 * (components/settings/OpenAiApiSettings.tsx). The state and the requests are in useVoiceConfig, the cards and their
 * lists in components/settings/apiConfig/.
 */
import { OwnerOnly } from "../../components/OwnerOnly";
import { ApiSample } from "../../components/settings/apiConfig/ApiSample";
import { ConfigOutput } from "../../components/settings/apiConfig/ConfigOutput";
import { PresetEditor } from "../../components/settings/apiConfig/PresetEditor";
import { PresetList } from "../../components/settings/apiConfig/PresetList";
import { useVoiceConfig } from "../../components/settings/apiConfig/useVoiceConfig";

/** Someone on a share link cannot save or try a preset, so the page is not offered to them. */
export default function ApiConfigPage() {
  return (
    <OwnerOnly title="API Config" what="and use its OpenAI TTS API">
      <VoiceConfigGenerator />
    </OwnerOnly>
  );
}

function VoiceConfigGenerator() {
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
