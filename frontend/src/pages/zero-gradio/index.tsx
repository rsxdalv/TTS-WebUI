import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../../components/Template";
import { ENGINES, STAGES } from "../../zero-gradio/registry";

const ZeroGradioIndex = () => (
  <Template title="Zero-Gradio">
    <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">Zero-Gradio</h1>
      <p className="text-sm text-muted-foreground">
        The tabs of Gradio extensions, drawn by this frontend. Every engine below can be shown in these stages and
        switched between them on its page:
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
      <div className="flex flex-col gap-1">
        {Object.values(ENGINES).map((e) => (
          <Link key={e.id} to={`/zero-gradio/${e.id}`} className="underline">
            {e.title}
          </Link>
        ))}
      </div>
    </div>
  </Template>
);

export default ZeroGradioIndex;
