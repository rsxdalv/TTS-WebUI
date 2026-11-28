import React from "react";
import { useSearchParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { AssistantChat } from "../../components/assistant/AssistantChat";
import { AssistantSettings } from "../../components/assistant/AssistantSettings";
import { useAssistantSettings } from "../../components/assistant/settings";

/**
 * Assistant: a chat with an LLM that uses this app's own MCP tools (list the
 * speech models, generate speech) and plays the clips in the chat. The model and
 * its keys are on the Settings tab. See documentation/core-rewrite/ASSISTANT.md.
 */
const AssistantPage = () => {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "settings" ? "settings" : "chat";
  const { settings, setSettings, error } = useAssistantSettings();
  const open = (value: string) => setParams(value === "settings" ? { tab: "settings" } : {}, { replace: true });

  return (
    <Template title="Assistant">
      <div className="w-full max-w-4xl">
        <Tabs value={tab} onValueChange={open}>
          <TabsList>
            <TabsTrigger value="chat">Chat</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>
          {/* Both tabs stay mounted: a chat that is answering must not stop when Settings is opened. */}
          <TabsContent value="chat" forceMount className="data-[state=inactive]:hidden">
            <AssistantChat settings={settings} settingsError={error} onOpenSettings={() => open("settings")} />
          </TabsContent>
          <TabsContent value="settings" className="pt-2">
            <AssistantSettings settings={settings} onSaved={setSettings} />
          </TabsContent>
        </Tabs>
      </div>
    </Template>
  );
};

export default AssistantPage;
