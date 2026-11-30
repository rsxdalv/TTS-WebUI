import { ProjectCard } from "../../components/ProjectCard";
import { Template } from "../../components/Template";

/** The engines by what runs the models. Each opens its own page; the menu lists the same under Engines (React page lists the Python engines that have a page of their own). */
const RUNTIMES: { title: string; description: string; href: string }[] = [
  {
    title: "Python",
    description: "Engines that run in their own Python environment (extensions): install, start, stop and open their tab.",
    href: "/python",
  },
  {
    title: "React page",
    description: "The Python engines that have a page of their own in this app, with a link to the engine page of each.",
    href: "/react",
  },
  {
    title: "OpenAI",
    description: "Speech from an OpenAI-style endpoint, the app's own or another server.",
    href: "/openai",
  },
  {
    title: "ONNX",
    description: "Speech models run by a native ONNX runtime on the CPU, with no Python.",
    href: "/onnx",
  },
  {
    title: "audio.cpp",
    description: "GGUF speech models run by audio.cpp, with no Python.",
    href: "/audiocpp",
  },
];

export default function Engines() {
  return (
    <Template title="Engines">
      <div className="flex w-full max-w-6xl flex-col gap-4 p-2">
        <p className="text-sm text-muted-foreground">What runs the models, and where to start and stop it.</p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {RUNTIMES.map((r) => (
            <ProjectCard key={r.href} {...r} />
          ))}
        </div>
      </div>
    </Template>
  );
}
