import { ProjectCard } from "../components/ProjectCard";
import { Template } from "../components/Template";

type ToolPage = { title: string; description: string; href: string; tags?: string[] };

/** The pages under Tools in the menu, as cards. */
const SECTIONS: { title: string; pages: ToolPage[] }[] = [
  {
    title: "Engines and extensions",
    pages: [
      {
        title: "Engines",
        description: "The installed engines. Open one to start, stop or manage it.",
        href: "/tools/engines",
        tags: ["Extensions"],
      },
      {
        title: "Extension Catalog",
        description: "Browse the online catalog and press Install on an entry.",
        href: "/tools/extension-catalog",
        tags: ["Extensions", "Online"],
      },
      {
        title: "Extension Lists",
        description: "Every extension and decorator, with install and uninstall.",
        href: "/tools/extensions",
        tags: ["Extensions"],
      },
      {
        title: "Custom Extensions Installer",
        description:
          "Paste extension JSON to check it, add it to extensions.external.json and install it.",
        href: "/tools/custom-extensions",
        tags: ["Extensions"],
      },
    ],
  },
  {
    title: "API",
    pages: [
      {
        title: "OpenAI TTS API",
        description:
          "Start an OpenAI-style text-to-speech API on this computer or your network, and try it.",
        href: "/tools/openai_tts_api",
        tags: ["API"],
      },
      {
        title: "API Config",
        description: "Voice config generator: presets with a model type, voice, device and data type.",
        href: "/tools/api_config",
        tags: ["API"],
      },
    ],
  },
  {
    title: "System",
    pages: [
      {
        title: "Huggingface Cache Manager",
        description: "See the models in the Hugging Face cache and delete the ones you do not need.",
        href: "/extensions/huggingface_cache_manager",
        tags: ["Models", "Disk"],
      },
      {
        title: "Installed Packages",
        description: "The Python packages installed for the app, with a filter.",
        href: "/tools/pip_list",
        tags: ["Python"],
      },
      {
        title: "Log Viewer",
        description: "The app's logs: all logs, pip installs and pip uninstalls.",
        href: "/tools/log_viewer",
        tags: ["Logs"],
      },
      {
        title: "YouTube Tutorials",
        description: "Tutorial videos for Chatterbox, ACE-Step, Bark and the extensions.",
        href: "/tools/youtube_tutorials",
        tags: ["Videos", "Online"],
      },
    ],
  },
];

export default function Tools() {
  return (
    <Template title="Tools">
      <div className="flex w-full max-w-6xl flex-col gap-8 p-2">
        <p className="text-sm text-muted-foreground">
          Tools for working with the generated audio and managing the models.
        </p>
        {SECTIONS.map((s) => (
          <section key={s.title} className="w-full">
            <h2 className="mb-3 text-xl font-semibold">{s.title}</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {s.pages.map((p) => (
                <ProjectCard key={p.href} {...p} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </Template>
  );
}
