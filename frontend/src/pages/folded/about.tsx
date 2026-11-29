import React from "react";
import { Link, useParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { FAMILIES, familyHref } from "../../data/families";

/** /folded/<family>/about: what the model is and where to read more (links open on other sites). */
const FoldedAbout = () => {
  const id = useParams().family ?? "";
  const family = FAMILIES.find((f) => f.id === id);
  if (!family?.about) {
    return (
      <Template title="Folded">
        <div className="p-4">
          Nothing about this model yet. <Link to="/folded" className="underline">Folded</Link>
        </div>
      </Template>
    );
  }
  const { summary, links, caution } = family.about;
  return (
    <Template title={`About ${family.title}`}>
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <div>
          <h1 className="text-xl font-bold">About {family.title}</h1>
          <Link to={familyHref(family.id)} className="text-sm underline-offset-2 hover:underline">
            ← Ways to run it
          </Link>
        </div>
        <p className="text-sm">{summary}</p>

        <ul className="flex flex-col gap-2">
          {links.map((l) => (
            <li key={l.href} className="flex flex-col rounded-md border p-3">
              <a
                href={l.href}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                className="font-medium underline-offset-2 hover:underline"
              >
                {l.label} ↗
              </a>
              <span className="text-sm text-muted-foreground">{l.note}</span>
              <span className="text-xs text-muted-foreground">{new URL(l.href).host}</span>
            </li>
          ))}
        </ul>

        {caution && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
            {caution}
          </div>
        )}
      </div>
    </Template>
  );
};

export default FoldedAbout;
