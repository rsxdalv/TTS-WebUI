import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Template } from "../components/Template";
import { aboutGroups } from "../about/groups";
import { fetchAbout } from "../about/library";
import { familyAboutHref, type Family } from "../data/families";

/** One About page in the list: its title and tagline (the library's, when the family has a page there). */
const AboutCard = ({ family }: { family: Family }) => {
  const [tagline, setTagline] = useState<string | null>(family.about?.tagline ?? null);
  useEffect(() => {
    if (!family.library) return;
    let alive = true;
    void fetchAbout(family.id).then((r) => {
      if (alive && r.ok) setTagline(r.about.tagline);
    });
    return () => {
      alive = false;
    };
  }, [family.id, family.library]);
  return (
    <Link
      to={familyAboutHref(family.id)}
      className="flex flex-col gap-1 rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <span className="font-semibold leading-tight">{family.title}</span>
      <span className="text-sm text-muted-foreground">{tagline ?? "About page"}</span>
    </Link>
  );
};

/** /about: every About page the app knows, grouped as the menu groups its models, with a filter by name. */
const AboutIndex = () => {
  const [query, setQuery] = useState("");
  const groups = aboutGroups(undefined, query);
  return (
    <Template title="About models">
      <div className="flex w-full max-w-6xl flex-col gap-8 p-2">
        <header className="flex flex-col gap-3">
          <h1 className="text-3xl font-bold tracking-tight">About models</h1>
          <p className="text-muted-foreground">What each model is, where it comes from, and where to read more.</p>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by name"
            aria-label="Filter About pages by name"
            className="w-full max-w-sm rounded-md border bg-background px-3 py-2 text-sm"
          />
        </header>
        {groups.map((g) => (
          <section key={g.id} className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold">{g.title}</h2>
              <span className="text-sm text-muted-foreground">
                {g.families.length} {g.families.length === 1 ? "page" : "pages"}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {g.families.map((f) => (
                <AboutCard key={f.id} family={f} />
              ))}
            </div>
          </section>
        ))}
        {!groups.length && <p className="text-sm text-muted-foreground">No About page matches “{query}”.</p>}
      </div>
    </Template>
  );
};

export default AboutIndex;
