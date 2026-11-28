import { ProjectCard } from "../components/ProjectCard";
import { Template } from "../components/Template";

/** The pages under Outputs in the menu, as cards. */
const OUTPUT_PAGES = [
  {
    title: "History",
    description: "Everything you generated. The next part loads as you scroll.",
    href: "/outputs/paged/outputs",
    tags: ["Paged"],
  },
  {
    title: "Favorites",
    description: "The generations you marked as favorites.",
    href: "/outputs/paged/favorites",
    tags: ["Paged"],
  },
  {
    title: "Gallery",
    description:
      "A grid of the images from your generations, with the generation of the picked image beside it.",
    href: "/outputs/paged/outputs?view=gallery",
    tags: ["Images"],
  },
  {
    title: "History, all at once",
    description: "The whole history on one page. Slow when there are many files.",
    href: "/outputs/outputs",
    tags: ["Slow with many files"],
  },
  {
    title: "Favorites, all at once",
    description: "All favorites on one page. Slow when there are many files.",
    href: "/outputs/favorites",
    tags: ["Slow with many files"],
  },
  {
    title: "FFMPEG Metadata",
    description: "Upload an audio file to see its metadata.",
    href: "/outputs/ffmpeg-metadata-page",
    tags: ["ffprobe"],
  },
];

export default function Outputs() {
  return (
    <Template title="Outputs">
      <div className="w-full max-w-6xl p-2">
        <section className="w-full">
          <h2 className="text-xl font-semibold">Outputs</h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Generated files are saved in the <code>outputs</code> directory.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {OUTPUT_PAGES.map((p) => (
              <ProjectCard key={p.href} {...p} />
            ))}
          </div>
        </section>
      </div>
    </Template>
  );
}
