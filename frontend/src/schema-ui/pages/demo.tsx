/** @jsxImportSource @tts-webui/ui-json */
// A page that uses the dynamic parts the Chatterbox page does not: a submenu that opens by the state, a list
// made by a loop, data from an endpoint, and actions that change the state. Build it with
//   node packages/ui-json/bin/ui-json.mjs src/schema-ui/pages/demo.tsx --trust trusted
import {
  Accordion,
  Button,
  Card,
  Case,
  Data,
  Default,
  EnginePage,
  For,
  Markdown,
  Match,
  Radio,
  Select,
  Show,
  Slider,
  Tab,
  Tabs,
  Text,
  TextArea,
  Toggle,
} from "@tts-webui/ui-json/components";

export default (
  <EnginePage
    id="demo"
    title="Schema demo"
    state={{
      mode: "simple",
      advanced: false,
      temperature: 0.7,
      voices: ["Ada", "Grace", "Linus"],
      voice: "Grace",
      note: "",
      tab: "one",
    }}
  >
    <Data id="priv" source="ext:privileges" />
    <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">Schema page demo</h1>
      <Markdown value="Everything here is **JSON**. The state lives in localStorage under `schema.demo`." className="text-muted-foreground" />

      <Card title="Match, Show and a submenu">
        <Radio bind="mode" label="Mode" options={["simple", "expert", "custom"]} />
        <Match value="mode">
          <Case is="'simple'">
            <p>Simple mode: nothing to configure.</p>
          </Case>
          <Case is="'expert'">
            <Slider bind="temperature" label="Temperature ({{temperature}})" min={0} max={2} step={0.05} />
          </Case>
          <Default>
            <TextArea bind="note" label="Note" rows={2} />
          </Default>
        </Match>
        <Toggle bind="advanced" label="Show advanced options" />
        <Show when="advanced && mode != 'simple'">
          <p className="text-sm">{"Advanced options for {{mode}} mode (temperature is {{temperature}})."}</p>
        </Show>
        <Show when="!(advanced && mode != 'simple')">
          <p className="text-sm text-muted-foreground">Advanced options appear when the toggle is on and the mode is not simple.</p>
        </Show>
      </Card>

      <Card title="For, with an index">
        <Select bind="voice" label="Voice" options="voices" />
        <ul className="list-disc pl-6 text-sm">
          <For each="voices" as="v" index="i">
            <li>{"{{i + 1}}. {{v}}{{v == voice ? ' (selected)' : ''}}"}</li>
          </For>
        </ul>
      </Card>

      <Card title="Data from an endpoint">
        <Button variant="secondary" onClick={{ call: "ext:privileges" }}>
          Reload
        </Button>
        <Text value="$data.priv ? join(keys($data.priv), ', ') : 'no answer yet'" className="cell text-xs" />
      </Card>

      <Card title="Tabs and an accordion">
        <Tabs bind="tab">
          <Tab id="one" label="One">
            <p>The first tab.</p>
          </Tab>
          <Tab id="two" label="Two">
            <Accordion title="More" open>
              <p>The active tab is the state field <code>tab</code>.</p>
            </Accordion>
          </Tab>
        </Tabs>
      </Card>

      <Card title="Actions">
        <Button variant="secondary" onClick={{ call: "host:state.patch", args: { mode: "'expert'", advanced: "true" } }}>
          Expert, advanced
        </Button>
        <Button variant="ghost" onClick="host:state.reset">
          Reset
        </Button>
      </Card>
    </div>
  </EnginePage>
);
