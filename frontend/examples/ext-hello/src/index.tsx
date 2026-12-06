import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Card, CardContent, CardHeader, CardTitle, useLocalStorage, goGetJson, type HostApi } from "@tts-webui/host";
import "./style.css";

// A trusted add-on module: it imports the app's own components and hooks through
// @tts-webui/host, and the page's import map gives it the app's own React and router.

const HelloPage = () => {
  const [count, setCount] = useLocalStorage<number>("addon-hello.count", 0);
  const [answer, setAnswer] = useState("");
  const navigate = useNavigate();
  return (
    <Card className="w-full max-w-xl" data-testid="hello-page">
      <CardHeader>
        <CardTitle>Hello from an add-on</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="rounded-md bg-fuchsia-500 p-3 text-white" data-testid="own-style">
          This box is styled by the add-on's own stylesheet.
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={() => setCount((c) => c + 1)} data-testid="hello-count">
            Clicked {count} times
          </Button>
          <Button variant="outline" onClick={() => navigate("/tools/add-ons")}>
            Add-ons page
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              // The app's own backend calls are reachable like any host function.
              const m = await goGetJson<{ modules: unknown[] }>("/ext-ui/manifest.json");
              setAnswer(`${m.modules.length} add-on(s) in the manifest`);
            }}
          >
            Ask the host
          </Button>
        </div>
        {answer && <p data-testid="hello-answer">{answer}</p>}
      </CardContent>
    </Card>
  );
};

export function register(host: HostApi) {
  host.registerPage({
    path: "/ext/hello",
    title: "Hello add-on",
    nav: { label: "Hello add-on", group: "Tools" },
    component: HelloPage,
  });
}
