/** @jsxImportSource @tts-webui/ui-json */
// An extension page, as an extension author writes it. `npm run example:page` builds it, asks what it may do and installs it
// (examples/install-page.mjs); the app lists it under Tools > Extension pages.
import { Button, Card, Data, EnginePage, Text, TextInput } from "@tts-webui/ui-json/components";

export default (
  <EnginePage id="ext-hello" title="Hello from an extension" state={{ name: "world", greeting: "" }}>
    <Data id="priv" source="ext:privileges" />
    <div className="flex w-full max-w-xl flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">Hello from an extension</h1>
      <Card title="A function in the sandbox">
        <TextInput bind="name" label="Name" />
        <Button onClick={{ call: "logic:greet", args: { name: "name" } }}>Greet</Button>
        <Text value="greeting" />
        <Text value="'Greeted ' + str($logic.count ?? 0) + ' time(s)'" className="text-xs text-muted-foreground" />
      </Card>
      <Card title="An endpoint the record maps (ext:privileges)">
        <Button variant="secondary" onClick={{ call: "ext:privileges" }}>
          Reload
        </Button>
        <Text value="$data.priv ? join(keys($data.priv), ', ') : 'no answer yet'" className="text-xs" />
      </Card>
    </div>
  </EnginePage>
);
