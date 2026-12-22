/** The card with the presets as JSON: copy, load, save and test the chosen voice. */
import { useState } from "react";
import { Clipboard, Copy, Play, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { VoiceConfig } from "./useVoiceConfig";

export const ConfigOutput = ({
  voiceConfig,
}: {
  voiceConfig: VoiceConfig;
}) => {
  const {
    jsonOutput,
    currentPreset,
    isLoading,
    isSaving,
    isTesting,
    copyToClipboard,
    copySillyTavernVoices,
    loadConfig,
    saveConfig,
    testVoice,
  } = voiceConfig;
  const [testText, setTestText] = useState(
    "Hello, this is a test of the voice synthesis."
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex justify-between items-center">
          <span>JSON Output</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={copyToClipboard}>
              <Clipboard className="h-4 w-4 mr-2" />
              Copy JSON
            </Button>
            <Button onClick={copySillyTavernVoices} variant="outline" size="sm">
              <Copy className="h-4 w-4 mr-2" />
              Copy Voices
            </Button>
            <Button
              onClick={loadConfig}
              disabled={isLoading}
              variant="outline"
              size="sm"
            >
              <RefreshCw
                className={`h-4 w-4 mr-2 ${isLoading ? "animate-spin" : ""}`}
              />
              Load
            </Button>
            <Button onClick={saveConfig} disabled={isSaving} size="sm">
              <Save className="h-4 w-4 mr-2" />
              {isSaving ? "Saving..." : "Save"}
            </Button>
          </div>
        </CardTitle>
        <CardDescription>Generated configuration</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="test-text">Test Voice</Label>
          <div className="flex gap-2">
            <Input
              id="test-text"
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              placeholder="Enter text to test..."
              className="flex-1"
            />
            <Button
              onClick={() => testVoice(testText)}
              disabled={isTesting || !currentPreset}
            >
              <Play
                className={`h-4 w-4 mr-2 ${isTesting ? "animate-spin" : ""}`}
              />
              {isTesting ? "Testing..." : "Save & Test"}
            </Button>
          </div>
        </div>
        <Textarea
          className="font-mono h-[400px] resize-none"
          value={jsonOutput}
          readOnly
        />
      </CardContent>
    </Card>
  );
};
