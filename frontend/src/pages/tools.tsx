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
        description: "What runs the models: Python engines, OpenAI, ONNX and audio.cpp.",
        href: "/engines",
        tags: ["Extensions"],
      },
      {
        title: "Installed",
        description: "Install, update and uninstall extensions: the interface extensions, decorators and models.",
        href: "/tools/installed",
        tags: ["Extensions"],
      },
      {
        title: "Platforms",
        description: "What they run on: the main Python environment, uv, ONNX and audio.cpp, the system checks and their disk.",
        href: "/tools/platforms",
        tags: ["Extensions"],
      },
      {
        title: "Catalog",
        description:
          "Browse the online catalog and press Install on an entry, or paste extension JSON under Add from JSON.",
        href: "/tools/extension-catalog",
        tags: ["Extensions", "Online"],
      },
      {
        title: "Add-ons",
        description: "Add-on modules and extension pages: what is installed, and what each may do.",
        href: "/tools/add-ons",
        tags: ["Extensions"],
      },
    ],
  },
  {
    title: "System",
    pages: [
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
