/** The card with the presets as buttons: choose, rename, delete and add one. */
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { VoiceConfig } from "./useVoiceConfig";

export const PresetList = ({ voiceConfig }: { voiceConfig: VoiceConfig }) => {
  const {
    presets,
    currentPreset,
    setCurrentPreset,
    renamePreset,
    removePreset,
    handleAddNewPreset,
  } = voiceConfig;
  const [isRenaming, setIsRenaming] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");

  const startRename = (presetId: string) => {
    setCurrentPreset(presetId);
    setNewPresetName(presetId);
    setIsRenaming(true);
  };

  const finishRename = (presetId: string) => {
    renamePreset(presetId, newPresetName);
    setIsRenaming(false);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Voice Config Generator</CardTitle>
        <CardDescription>Manage your voice presets</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-2 mb-4">
          {presets.map((presetId) => (
            <div key={presetId} className="flex items-center">
              {isRenaming && currentPreset === presetId ? (
                <div className="flex items-center gap-2">
                  <Input
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    className="h-9 w-40"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        finishRename(presetId);
                      } else if (e.key === "Escape") {
                        setIsRenaming(false);
                      }
                    }}
                  />
                  <Button size="sm" onClick={() => finishRename(presetId)}>
                    Save
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsRenaming(false)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  variant={currentPreset === presetId ? "default" : "outline"}
                  onClick={() => setCurrentPreset(presetId)}
                  onDoubleClick={() => startRename(presetId)}
                  className="flex items-center gap-2"
                >
                  {presetId}
                  <div className="flex items-center">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5 p-0"
                      onClick={(e) => {
                        e.stopPropagation();
                        startRename(presetId);
                      }}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-pencil"
                      >
                        <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                      </svg>
                    </Button>
                    <Trash2
                      className="h-4 w-4 text-destructive cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        removePreset(presetId);
                      }}
                    />
                  </div>
                </Button>
              )}
            </div>
          ))}
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => handleAddNewPreset("kokoro")}>
              <Plus className="h-4 w-4 mr-2" />
              Add Kokoro
            </Button>
            <Button
              variant="outline"
              onClick={() => handleAddNewPreset("chatterbox")}
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Chatterbox
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
