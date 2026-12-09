import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../components/Template";
import { Badge } from "../components/ui/badge";
import { Input } from "../components/ui/input";
import { familiesWithUi, familyHref, loadFamilyUi } from "./registry";
import { useUiStatus } from "./FamilyPage";
import type { FamilyUi, UiGroup } from "./types";

const GROUPS: [UiGroup, string][] = [
  ["preset", "Speech with built-in voices"],
  ["clone", "Voice cloning"],
  ["design", "Voice design and instructions"],
  ["expressive", "Expressive, dialogue and long form"],
  ["music", "Music and sound effects"],
  ["convert", "Voice conversion and stem separation"],
  ["stt", "Speech to text"],
];

type Loaded = { family: string; ui: FamilyUi };

/** /audiocpp-ui: every family studio, by what it is for. */
const Gallery = () => {
  const { status } = useUiStatus();
  const [loaded, setLoaded] = React.useState<Loaded[]>([]);
  const [filter, setFilter] = React.useState("");
  React.useEffect(() => {
    Promise.all(
      familiesWithUi.map((family) =>
        loadFamilyUi(family)
          .then((ui) => (ui ? { family, ui } : null))
          .catch(() => null)
      )
    ).then((all) => setLoaded(all.filter((x): x is Loaded => !!x)));
  }, []);
  const q = filter.trim().toLowerCase();
  const shown = loaded.filter((l) => `${l.family} ${l.ui.title} ${l.ui.tagline}`.toLowerCase().includes(q));
  const installed = (family: string) => !!status?.models.some((m) => m.family === family && m.installed);

  return (
    <Template title="audio.cpp studios">
      <div className="flex w-full max-w-6xl flex-col gap-5 p-4">
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold">audio.cpp studios</h1>
          <p className="text-sm text-muted-foreground">
            A page for each model family run by the audio.cpp server. {loaded.length} studios.
          </p>
          <Input className="max-w-sm" placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </header>
        {GROUPS.map(([group, title]) => {
          const mine = shown.filter((l) => l.ui.group === group);
          if (mine.length === 0) return null;
          return (
            <section key={group} className="flex flex-col gap-2">
              <h2 className="font-semibold">
                {title} <span className="text-xs font-normal text-muted-foreground">{mine.length}</span>
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {mine.map((l) => (
                  <li key={l.family}>
                    <Link
                      to={familyHref(l.family)}
                      className="flex h-full flex-col gap-1 rounded-lg border bg-card p-4 hover:bg-accent"
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-medium">{l.ui.title}</span>
                        {installed(l.family) && <Badge>installed</Badge>}
                      </span>
                      <span className="text-xs text-muted-foreground">{l.ui.tagline}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </Template>
  );
};

export default Gallery;
