/** The popover that mixes Kokoro voices: a voice listed twice in the voice string weighs twice as much. */
import { Check, Edit, Minus, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KOKORO_VOICES } from "./defaults";
import type { VoiceConfig } from "./useVoiceConfig";

/** The voices of a mix with their counts. */
export const VoiceBadges = ({
  selections,
}: {
  selections: Record<string, number>;
}) => (
  <>
    {Object.entries(selections).map(([voice, count]) => (
      <Badge key={voice} variant="secondary">
        {voice} {count > 1 && `(x${count})`}
      </Badge>
    ))}
  </>
);

const VoiceRow = ({
  voice,
  count,
  voiceConfig,
}: {
  voice: string;
  count: number | undefined;
  voiceConfig: VoiceConfig;
}) => (
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="icon"
        className="h-6 w-6"
        onClick={() => voiceConfig.toggleVoice(voice)}
      >
        {count ? (
          <Check className="h-3 w-3" />
        ) : (
          <Plus className="h-3 w-3" />
        )}
      </Button>
      <span className="text-sm">{voice}</span>
    </div>
    {count && (
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="icon"
          className="h-6 w-6"
          onClick={() => voiceConfig.decrementVoice(voice)}
        >
          <Minus className="h-3 w-3" />
        </Button>
        <span className="text-sm w-5 text-center">{count}</span>
        <Button
          variant="outline"
          size="icon"
          className="h-6 w-6"
          onClick={() => voiceConfig.incrementVoice(voice)}
        >
          <Plus className="h-3 w-3" />
        </Button>
      </div>
    )}
  </div>
);

export const VoiceMixer = ({ voiceConfig }: { voiceConfig: VoiceConfig }) => {
  const {
    voiceSelections,
    customVoiceString,
    handleCustomVoiceStringChange,
    clearVoiceSelections,
  } = voiceConfig;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon">
          <Edit className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80">
        <div className="space-y-4">
          <h4 className="font-medium">Voice Mixer</h4>
          <p className="text-sm text-muted-foreground">
            Select multiple voices and adjust their counts.
          </p>

          <Tabs defaultValue="select">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="select">Select</TabsTrigger>
              <TabsTrigger value="custom">Custom</TabsTrigger>
            </TabsList>
            <TabsContent value="select" className="space-y-4">
              <div className="max-h-60 overflow-y-auto space-y-2">
                {KOKORO_VOICES.map((voice) => (
                  <VoiceRow
                    key={voice}
                    voice={voice}
                    count={voiceSelections[voice]}
                    voiceConfig={voiceConfig}
                  />
                ))}
              </div>
            </TabsContent>
            <TabsContent value="custom">
              <div className="space-y-2">
                <Label htmlFor="custom_voice_string">Custom Voice String</Label>
                <Input
                  id="custom_voice_string"
                  value={customVoiceString}
                  onChange={(e) =>
                    handleCustomVoiceStringChange(e.target.value)
                  }
                  placeholder="e.g., af_heart,af_heart,af_aoede"
                />
                <p className="text-xs text-muted-foreground">
                  Enter comma-separated voice IDs. Repeat IDs to increase their
                  weight.
                </p>
              </div>
            </TabsContent>
          </Tabs>

          <div className="pt-2">
            <h5 className="text-sm font-medium mb-2">Selected Voices:</h5>
            <div className="flex flex-wrap gap-1">
              <VoiceBadges selections={voiceSelections} />
              {Object.keys(voiceSelections).length === 0 && (
                <span className="text-sm text-muted-foreground">
                  No voices selected
                </span>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={clearVoiceSelections}>
              Clear
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
};
