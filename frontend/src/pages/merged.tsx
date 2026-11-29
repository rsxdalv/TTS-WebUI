import React from "react";
import { Template } from "../components/Template";
import { MergedList } from "../components/MergedList";

/**
 * /merged: the models of the original UI and the engines of the catalog in one
 * list (an intermediate step towards /folded). The list itself is MergedList,
 * which the page of each group (/text-to-speech, ...) shows for one group.
 */
const Merged = () => (
  <Template title="Merged">
    <div className="flex w-full max-w-3xl flex-col gap-6 p-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">Merged</h1>
        <p className="text-sm text-muted-foreground">
          The models and the engines in one list. A model that has a page of its own has two variants: the
          React page (this app's) and the Gradio tab (the engine's own). Engines without a model page open their engine page.
        </p>
      </header>
      <MergedList />
    </div>
  </Template>
);

export default Merged;
