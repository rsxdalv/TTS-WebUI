import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../../components/Template";
import { ENGINES, STAGES, stageHref } from "../../zero-gradio/registry";

const ZeroGradioIndex = () => (
  <Template title="Zero-Gradio">
    <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">Zero-Gradio</h1>
      <p className="text-sm text-muted-foreground">
        The tabs of Gradio extensions, drawn by this frontend. Every engine below has one page per stage; the stages
        draw the same tab, from the least to the most change:
      </p>
      <ul className="text-sm">
        {STAGES.map((s) => (
          <li key={s.id}>
            <b>
              {s.letter} · {s.name}
            </b>{" "}
            — {s.blurb}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3">
        {Object.values(ENGINES).map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-3">
            <Link to={`/zero-gradio/${e.id}`} className="font-medium underline">
              {e.title}
            </Link>
            {STAGES.map((s) => (
              <Link key={s.id} to={stageHref(e.id, s.id)} className="rounded-md border px-2 py-0.5 text-sm">
                {s.letter} · {s.name}
              </Link>
            ))}
          </div>
        ))}
      </div>
    </div>
  </Template>
);

export default ZeroGradioIndex;
