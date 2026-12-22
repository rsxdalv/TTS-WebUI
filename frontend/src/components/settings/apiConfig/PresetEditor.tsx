/** The card that sets the model type and the parameters of the chosen preset. */
import { useState } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SelectItem } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ChatterboxParams } from "./ChatterboxParams";
import { SelectField } from "./fields";
import { KokoroParams } from "./KokoroParams";
import { RvcParams } from "./RvcParams";
import type { VoiceConfig } from "./useVoiceConfig";

export const PresetEditor = ({
  voiceConfig,
}: {
  voiceConfig: VoiceConfig;
}) => {
  const {
    config,
    currentPreset,
    includeRvcParams,
    availableChatterboxVoices,
    updatePresetField,
    toggleRvcParams,
    handleChatterboxVoiceSelection,
  } = voiceConfig;
  // Held here, above the accordion, so it outlives a closed section and a change of model type.
  const [isEditingVoice, setIsEditingVoice] = useState(false);

  if (!currentPreset) return null;

  const preset = config.global_preset[currentPreset];
  const setParam = (key: string, value: unknown) =>
    updatePresetField(currentPreset, ["params", key], value);
  const setRvcParam = (key: string, value: unknown) =>
    updatePresetField(currentPreset, ["rvc_params", key], value);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Configure Preset: {currentPreset}</CardTitle>
        <CardDescription>Set parameters for this voice preset</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <SelectField
          id="model"
          label="Model Type"
          placeholder="Select model type"
          value={preset?.model || "kokoro"}
          onChange={(value) =>
            updatePresetField(currentPreset, ["model"], value)
          }
        >
          <SelectItem value="kokoro">Kokoro</SelectItem>
          <SelectItem value="chatterbox">Chatterbox</SelectItem>
          <SelectItem value="custom">Custom</SelectItem>
        </SelectField>

        <Accordion type="single" collapsible defaultValue="params">
          <AccordionItem value="params">
            <AccordionTrigger>Basic Parameters</AccordionTrigger>
            <AccordionContent className="space-y-4 pt-4">
              {preset?.model === "chatterbox" ? (
                <ChatterboxParams
                  params={preset?.params}
                  voices={availableChatterboxVoices}
                  onChange={setParam}
                  onVoiceChange={handleChatterboxVoiceSelection}
                />
              ) : (
                <KokoroParams
                  params={preset?.params}
                  voiceConfig={voiceConfig}
                  onChange={setParam}
                  isEditingVoice={isEditingVoice}
                  setIsEditingVoice={setIsEditingVoice}
                />
              )}
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="rvc">
            <AccordionTrigger>
              <div className="flex items-center">
                <span>RVC Parameters</span>
                <Switch
                  className="ml-2"
                  checked={includeRvcParams}
                  onCheckedChange={toggleRvcParams}
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            </AccordionTrigger>
            <AccordionContent className="space-y-4 pt-4">
              {includeRvcParams && (
                <RvcParams rvc={preset?.rvc_params} onChange={setRvcParam} />
              )}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </CardContent>
    </Card>
  );
};
