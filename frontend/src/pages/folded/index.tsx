import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../../components/Template";
import { FAMILIES, familyHref } from "../../data/families";

/** /folded: the model families, one line each, with how many ways there are to open them. */
const FoldedIndex = () => (
  <Template title="Folded">
    <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">Folded</h1>
      <p className="text-sm text-muted-foreground">
        A demo of the menu with one entry per model and the ways to run it underneath: Folded, then the model, then its
        variants. A variant is a build or a page of the same model, not another model.
      </p>
      <ul className="flex flex-col gap-2">
        {FAMILIES.map((f) => (
          <li key={f.id} className="flex flex-col rounded-md border p-3">
            <Link to={familyHref(f.id)} className="font-medium underline-offset-2 hover:underline">
              {f.title}
            </Link>
            <span className="text-sm text-muted-foreground">{f.blurb}</span>
            <span className="text-xs text-muted-foreground">
              {f.variants.length} variants: {f.variants.map((v) => v.label).join(", ")}
            </span>
          </li>
        ))}
      </ul>
    </div>
  </Template>
);

export default FoldedIndex;
