/** The RVC conversion applied to a preset's audio. */
import { SelectItem } from "@/components/ui/select";
import { InputField, SelectField, SliderField } from "./fields";

export const RvcParams = ({
  rvc,
  onChange,
}: {
  /** The preset's `rvc_params`. */
  rvc: any;
  onChange: (key: string, value: string | number) => void;
}) => (
  <>
    <SliderField
      id="pitch_up_key"
      label="Pitch Up Key"
      shown={rvc?.pitch_up_key || "0"}
      min={-12}
      max={12}
      step={1}
      value={Number.parseInt(rvc?.pitch_up_key || "0")}
      onChange={(value) => onChange("pitch_up_key", value.toString())}
    />

    <InputField
      id="index_path"
      label="Index Path"
      value={rvc?.index_path || ""}
      onChange={(value) => onChange("index_path", value)}
    />

    <SelectField
      id="pitch_collection_method"
      label="Pitch Collection Method"
      placeholder="Select method"
      value={rvc?.pitch_collection_method || "harvest"}
      onChange={(value) => onChange("pitch_collection_method", value)}
    >
      <SelectItem value="harvest">Harvest</SelectItem>
      <SelectItem value="dio">DIO</SelectItem>
      <SelectItem value="crepe">Crepe</SelectItem>
    </SelectField>

    <InputField
      id="model_path"
      label="Model Path"
      value={rvc?.model_path || ""}
      onChange={(value) => onChange("model_path", value)}
    />

    <SliderField
      id="index_rate"
      label="Index Rate"
      min={0}
      max={1}
      step={0.01}
      value={rvc?.index_rate || 0.66}
      onChange={(value) => onChange("index_rate", value)}
    />

    <SliderField
      id="filter_radius"
      label="Filter Radius"
      min={0}
      max={10}
      step={1}
      value={rvc?.filter_radius || 3}
      onChange={(value) => onChange("filter_radius", value)}
    />

    <InputField
      id="resample_sr"
      label="Resample SR"
      type="number"
      value={rvc?.resample_sr || 0}
      onChange={(value) => onChange("resample_sr", Number.parseInt(value))}
    />

    <SliderField
      id="rms_mix_rate"
      label="RMS Mix Rate"
      min={0}
      max={1}
      step={0.01}
      value={rvc?.rms_mix_rate || 1}
      onChange={(value) => onChange("rms_mix_rate", value)}
    />

    <SliderField
      id="protect"
      label="Protect"
      min={0}
      max={1}
      step={0.01}
      value={rvc?.protect || 0.33}
      onChange={(value) => onChange("protect", value)}
    />
  </>
);
