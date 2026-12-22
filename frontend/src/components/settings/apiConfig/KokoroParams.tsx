/** The basic parameters of a Kokoro (or custom) preset. */
import { Check, Edit } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { KOKORO_VOICES, MODEL_NAME_OPTIONS, VOICE_OPTIONS } from "./defaults";
import { SelectField, selectItems } from "./fields";
import type { VoiceConfig } from "./useVoiceConfig";
import { VoiceBadges, VoiceMixer } from "./VoiceMixer";

export const KokoroParams = ({
  params,
  voiceConfig,
  onChange,
  isEditingVoice,
  setIsEditingVoice,
}: {
  /** The preset's `params`. */
  params: any;
  voiceConfig: VoiceConfig;
  onChange: (key: string, value: string | boolean) => void;
  /** The voice is typed as text instead of picked from the list. */
  isEditingVoice: boolean;
  setIsEditingVoice: (editing: boolean) => void;
}) => {
  const {
    customVoiceString,
    voiceSelections,
    handleVoiceSelection,
    handleCustomVoiceStringChange,
  } = voiceConfig;
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="voice">Voice</Label>
        <div className="flex gap-2">
          {isEditingVoice ? (
            <div className="flex-1">
              <Input
                id="custom_voice"
                value={customVoiceString}
                onChange={(e) => handleCustomVoiceStringChange(e.target.value)}
                placeholder="e.g., af_heart,af_heart,af_aoede"
              />
            </div>
          ) : (
            <Select
              value={customVoiceString || ""}
              onValueChange={handleVoiceSelection}
            >
              <SelectTrigger id="voice" className="flex-1">
                <SelectValue placeholder="Select voice" />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(VOICE_OPTIONS).map(([label, value]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
                {/* current selection */}
                {customVoiceString &&
                  !KOKORO_VOICES.includes(customVoiceString) && (
                    <SelectItem value={customVoiceString}>
                      {customVoiceString}
                    </SelectItem>
                  )}
              </SelectContent>
            </Select>
          )}
          <VoiceMixer voiceConfig={voiceConfig} />
          <Button
            variant="outline"
            size="icon"
            onClick={() => setIsEditingVoice(!isEditingVoice)}
          >
            {isEditingVoice ? (
              <Check className="h-4 w-4" />
            ) : (
              <Edit className="h-4 w-4" />
            )}
          </Button>
        </div>
        {customVoiceString && customVoiceString.includes(",") && (
          <div className="mt-1">
            <div className="flex flex-wrap gap-1">
              <VoiceBadges selections={voiceSelections} />
            </div>
          </div>
        )}
      </div>

      <SelectField
        id="model_name"
        label="Model Name"
        placeholder="Select model name"
        value={params?.model_name || ""}
        onChange={(value) => onChange("model_name", value)}
      >
        {selectItems(MODEL_NAME_OPTIONS)}
        <SelectItem value="custom">Custom</SelectItem>
      </SelectField>

      <div className="flex items-center space-x-2">
        <Switch
          id="use_gpu"
          checked={params?.use_gpu || false}
          onCheckedChange={(checked) => onChange("use_gpu", checked)}
        />
        <Label htmlFor="use_gpu">Use GPU</Label>
      </div>
    </>
  );
};
