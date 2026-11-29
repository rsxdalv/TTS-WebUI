import React from "react";
import { Link, useParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { FAMILIES, type Variant, familyAboutHref, saveVariant, savedVariant } from "../../data/families";
import { useAudioCppModels } from "../../functions/audioCppModels";
import { useInstalledEngines } from "../../functions/engineState";

const badge = (installed: boolean | null) =>
  installed === null ? null : (
    <span className={`text-xs ${installed ? "text-green-600" : "text-muted-foreground"}`}>
      {installed ? "installed" : "not installed"}
    </span>
  );

/**
 * /folded/<family>: one model, and a dropdown to pick which build or page to
 * use. The pick is kept in this browser and is what "Open" goes to.
 */
const FoldedFamily = () => {
  const id = useParams().family ?? "";
  const family = FAMILIES.find((f) => f.id === id);
  const installed = useInstalledEngines();
  const [picked, setPicked] = React.useState<string | null>(family ? savedVariant(family) : null);

  if (!family) {
    return (
      <Template title="Folded">
        <div className="p-4">
          No such model. <Link to="/folded" className="underline">Folded</Link>
        </div>
      </Template>
    );
  }
  const audioCpp = useAudioCppModels();
  // A variant run by audio.cpp is installed as model files, which the extension state does not list: ask audio.cpp.
  const stateOf = (v: Variant) =>
    v.audiocpp
      ? (audioCpp?.find((m) => m.id === v.audiocpp)?.installed ?? null)
      : v.pkg && installed && v.pkg in installed
        ? installed[v.pkg]
        : null;
  const variant = family.variants.find((v) => v.id === picked) ?? family.variants[0];
  const choose = (v: string) => {
    setPicked(v);
    saveVariant(family.id, v);
  };

  return (
    <Template title={`Folded · ${family.title}`}>
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">{family.title}</h1>
        <p className="text-sm text-muted-foreground">{family.blurb}</p>
        {family.about && (
          <Link to={familyAboutHref(family.id)} className="text-sm underline-offset-2 hover:underline">
            About {family.title}: demo, GitHub, papers →
          </Link>
        )}

        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Variant</span>
          <select
            value={variant.id}
            onChange={(e) => choose(e.target.value)}
            className="w-full max-w-sm rounded-sm border bg-background px-2 py-1"
          >
            {family.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-col gap-2 rounded-md border p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-medium">{variant.label}</span>
            {badge(stateOf(variant))}
          </div>
          <span className="text-xs text-muted-foreground">{variant.runtime}</span>
          <span className="text-sm">{variant.blurb}</span>
          <div>
            <Link
              to={variant.href}
              className="inline-block rounded-sm bg-blue-600 px-3 py-1 text-white hover:bg-blue-700"
            >
              Open {variant.label}
            </Link>
          </div>
        </div>

        <h2 className="text-sm font-semibold">All variants</h2>
        <ul className="flex flex-col gap-1 text-sm">
          {family.variants.map((v) => (
            <li key={v.id} className="flex flex-wrap items-baseline gap-2">
              <Link to={v.href} className="underline-offset-2 hover:underline">
                {v.label}
              </Link>
              <span className="text-xs text-muted-foreground">{v.runtime}</span>
              {badge(stateOf(v))}
            </li>
          ))}
        </ul>
      </div>
    </Template>
  );
};

export default FoldedFamily;
