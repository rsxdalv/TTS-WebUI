/** The basic parameters of a Chatterbox preset. */
import { SelectItem } from "@/components/ui/select";
import { DEVICE_OPTIONS, DTYPE_OPTIONS } from "./defaults";
import { InputField, SelectField, SliderField, selectItems } from "./fields";

export const ChatterboxParams = ({
  params,
  voices,
  onChange,
  onVoiceChange,
}: {
  /** The preset's `params`. */
  params: any;
  /** The reference clips of voices/chatterbox. */
  voices: string[];
  onChange: (key: string, value: string | number) => void;
  /** "unset" removes the reference clip. */
  onVoiceChange: (value: string) => void;
}) => (
  <>
    <SelectField
      id="chatterbox_voice"
      label="Voice (Audio Prompt Path)"
      placeholder="Select voice"
      value={params?.audio_prompt_path || "unset"}
      onChange={onVoiceChange}
    >
      <SelectItem value="unset">Unset</SelectItem>
      {voices.map((voice) => (
        <SelectItem key={voice} value={`voices/chatterbox/${voice}`}>
          {voice.replace(".wav", "")}
        </SelectItem>
      ))}
    </SelectField>

    <SliderField
      id="exaggeration"
      label="Exaggeration"
      min={0}
      max={1}
      step={0.1}
      value={params?.exaggeration || 0.5}
      onChange={(value) => onChange("exaggeration", value)}
    />

    <SliderField
      id="cfg_weight"
      label="CFG Weight"
      min={0}
      max={1}
      step={0.1}
      value={params?.cfg_weight || 0.5}
      onChange={(value) => onChange("cfg_weight", value)}
    />

    <SliderField
      id="temperature"
      label="Temperature"
      min={0}
      max={2}
      step={0.1}
      value={params?.temperature || 0.8}
      onChange={(value) => onChange("temperature", value)}
    />

    <InputField
      id="model_name"
      label="Model Name"
      value={params?.model_name || ""}
      onChange={(value) => onChange("model_name", value)}
    />

    <SelectField
      id="device"
      label="Device"
      placeholder="Select device"
      value={params?.device || "auto"}
      onChange={(value) => onChange("device", value)}
    >
      {selectItems(DEVICE_OPTIONS)}
    </SelectField>

    <SelectField
      id="dtype"
      label="Data Type"
      placeholder="Select data type"
      value={params?.dtype || "float32"}
      onChange={(value) => onChange("dtype", value)}
    >
      {selectItems(DTYPE_OPTIONS)}
    </SelectField>
  </>
);
