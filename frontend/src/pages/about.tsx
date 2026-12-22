import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  BoxIcon,
  FileTextIcon,
  GithubIcon,
  LanguagesIcon,
  MicVocalIcon,
  NewspaperIcon,
  PlayCircleIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";
import { Template } from "../components/Template";
import { type AboutKind, type AboutLink, FAMILIES } from "../data/families";
import { fetchAbout } from "../about/library";
import { SpaceDemo } from "../about/SpaceDemo";
import type { AboutBody } from "../about/schema";
import { cn } from "../lib/utils";

/** Icon and colour of each kind of link; the section it belongs to follows from the kind. */
const KINDS: Record<AboutKind, { icon: LucideIcon; label: string; tile: string }> = {
  demo: { icon: PlayCircleIcon, label: "Live demo", tile: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300" },
  code: { icon: GithubIcon, label: "Source code", tile: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" },
  weights: { icon: BoxIcon, label: "Model", tile: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300" },
  library: { icon: LanguagesIcon, label: "Library", tile: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
  paper: { icon: FileTextIcon, label: "Paper", tile: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" },
  article: { icon: NewspaperIcon, label: "Write-up", tile: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" },
  voices: { icon: MicVocalIcon, label: "Voices", tile: "bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300" },
};

const SECTIONS: { title: (links: AboutLink[]) => string; kinds: AboutKind[] }[] = [
  { title: () => "Try it", kinds: ["demo"] },
  { title: () => "Code and weights", kinds: ["code", "weights", "library"] },
  {
    title: (links) => {
      const paper = links.some((l) => l.kind === "paper");
      const article = links.some((l) => l.kind === "article");
      return paper && article ? "Papers and write-ups" : article ? "Write-ups" : "Papers";
    },
    kinds: ["paper", "article"],
  },
  { title: () => "More voices", kinds: ["voices"] },
];

const LinkCard = ({ link }: { link: AboutLink }) => {
  const k = KINDS[link.kind];
  const Icon = k.icon;
  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      className="group flex items-start gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", k.tile)}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-semibold leading-tight group-hover:underline">{link.label}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{k.label}</span>
        </span>
        <span className="text-sm text-muted-foreground">{link.note}</span>
        <span className="truncate text-xs text-muted-foreground/80">{new URL(link.href).host} ↗</span>
      </span>
    </a>
  );
};

type Shown = { about: AboutBody | null; error: string | null; loading: boolean };

/**
 * The page of a family: the one written in the app (`family.about`) shows at once; a family with a page in the About
 * library asks for it and shows that one when it arrives (a failed ask keeps the bundled page, or says why there is none).
 */
const useAbout = (id: string): Shown => {
  const family = FAMILIES.find((f) => f.id === id);
  const bundled = family?.about ?? null;
  const [fetched, setFetched] = useState<{ id: string; about: AboutBody | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!family?.library) return;
    let alive = true;
    void fetchAbout(id).then((r) => alive && setFetched({ id, about: r.ok ? r.about : null, error: r.ok ? null : r.error }));
    return () => {
      alive = false;
    };
  }, [id, family?.library]);
  const mine = fetched?.id === id ? fetched : null;
  return { about: mine?.about ?? bundled, error: mine?.error ?? null, loading: !!family?.library && !mine };
};

/** /about/<family>: what the model is and where to read more (links open on other sites). */
const ModelAbout = () => {
  const id = useParams().family ?? "";
  const family = FAMILIES.find((f) => f.id === id);
  const { about, error, loading } = useAbout(id);
  if (!family || (!about && !loading && !error)) {
    return (
      <Template title="About">
        <div className="p-4">Nothing about this model yet.</div>
      </Template>
    );
  }
  if (!about) {
    return (
      <Template title={`About ${family.title}`}>
        <div className="p-4" role={error ? "alert" : "status"} data-testid="about-state">
          {error ? `The About page of ${family.title} could not be loaded: ${error}.` : "Loading…"}
        </div>
      </Template>
    );
  }
  const { tagline, summary, facts, links, caution, embed } = about;
  return (
    <Template title={`About ${family.title}`}>
      <div className="flex w-full max-w-4xl flex-col gap-8 p-4 pb-10">
        <header className="flex flex-col gap-4 rounded-2xl border bg-gradient-to-br from-violet-50 via-card to-card p-6 dark:from-violet-950/40">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium text-muted-foreground">About</p>
            <h1 className="text-3xl font-bold tracking-tight">{family.title}</h1>
            <p className="text-lg text-muted-foreground">{tagline}</p>
          </div>
          <ul className="flex flex-wrap gap-2">
            {facts.map((f) => (
              <li key={f} className="rounded-full border bg-background/70 px-3 py-1 text-xs font-medium">
                {f}
              </li>
            ))}
          </ul>
          <p className="max-w-2xl text-sm leading-relaxed">{summary}</p>
        </header>

        {SECTIONS.map((s) => {
          const inSection = links.filter((l) => s.kinds.includes(l.kind));
          const demo = s.kinds[0] === "demo" ? embed : undefined;
          if (!inSection.length && !demo) return null;
          return (
            <section key={s.kinds[0]} className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{s.title(inSection)}</h2>
              <div className={cn("grid gap-3", inSection.length > 1 && "sm:grid-cols-2")}>
                {inSection.map((l) => (
                  <LinkCard key={l.href} link={l} />
                ))}
              </div>
              {demo && <SpaceDemo key={demo.src} embed={demo} />}
            </section>
          );
        })}

        {caution && (
          <aside
            role="note"
            className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
          >
            <TriangleAlertIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
            <p>{caution}</p>
          </aside>
        )}
      </div>
    </Template>
  );
};

export default ModelAbout;
