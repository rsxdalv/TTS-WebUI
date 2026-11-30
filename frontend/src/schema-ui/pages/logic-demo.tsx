/** @jsxImportSource @tts-webui/ui-json */
// A page whose logic runs in the sandbox (lane B): `logic-demo.logic.js` next to this file. The page only names the
// functions it calls (`logic:suggest`, ...); where the code comes from is the host's decision (bundled.ts). Build with
//   node packages/ui-json/bin/ui-json.mjs src/schema-ui/pages/logic-demo.tsx --trust trusted
import { Button, Card, Data, EnginePage, For, Select, Slider, Text, TextArea } from "@tts-webui/ui-json/components";

export default (
  <EnginePage id="logic-demo" title="Sandboxed logic demo" state={{ mode: "calm", temperature: 0.5, note: "", keys: [], key: "" }}>
    <Data id="priv" source="ext:privileges" />
    <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">Sandboxed logic demo</h1>
      <p className="text-sm text-muted-foreground">
        The buttons run JavaScript in an iframe with no network and an opaque origin. It answers with a state patch, and it keeps its own state
        (<code>$logic</code>).
      </p>

      <Card title="A function that computes">
        <Select bind="mode" label="Mode" options="['calm', 'lively', 'wild']" />
        <Slider bind="temperature" label="Temperature ({{temperature}})" min={0} max={2} step={0.05} />
        <Button onClick={{ call: "logic:suggest", args: { mode: "mode", temperature: "temperature" } }}>Suggest settings</Button>
        <TextArea bind="note" label="Answer" rows={2} />
        <Text value="'The logic has been called ' + str($logic.calls ?? 0) + ' time(s); last: ' + ($logic.last ?? 'never')" className="cell text-xs" />
      </Card>

      <Card title="A function that asks the backend (ext.call)">
        <Button variant="secondary" onClick={{ call: "logic:readPrivileges" }}>
          Read privileges through the logic
        </Button>
        <Select bind="key" label="Keys it found" options="keys" />
        <ul className="list-disc pl-6 text-sm">
          <For each="keys" as="k">
            <li>{"{{k}}"}</li>
          </For>
        </ul>
      </Card>

      <Card title="A function that never returns">
        <p className="text-sm text-muted-foreground">
          This one loops forever. The call times out after 5 s, the sandbox is killed and the next call starts a new one (its <code>$logic</code>
          starts over).
        </p>
        <Button variant="destructive" onClick={{ call: "logic:spin" }}>
          Hang the logic
        </Button>
      </Card>
    </div>
  </EnginePage>
);
