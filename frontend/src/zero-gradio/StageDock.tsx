import React from "react";
import { Link } from "react-router-dom";
import { SlidersHorizontalIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { engineHref, type EngineDef, type StageDef } from "./registry";
import type { StageState } from "./stageState";
import type { BackendState } from "./useBackend";
import { BackendAddresses, BackendStatus, StageLinks } from "./StageView";

const dot = (s: BackendState) =>
  s.kind === "up" ? "bg-green-500" : s.kind === "checking" ? "bg-yellow-400" : "bg-gray-400";

/**
 * The stage page's controls (stage links, the two backends with Start / Stop, their addresses) folded into one
 * small button at the bottom-right corner, so the page itself is the tab and nothing else. The button carries
 * the two status dots; the panel opens on click and closes on Esc or a click outside.
 */
export const StageDock = ({ def, stage, st }: { def: EngineDef; stage: StageDef; st: StageState }) => (
  <div className="fixed bottom-4 right-4 z-40">
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Engine and stage controls"
          title="Engine and stage controls"
          className="flex items-center gap-2 rounded-full border bg-background/90 px-3 py-1.5 text-xs text-muted-foreground shadow-md backdrop-blur hover:text-foreground"
        >
          <SlidersHorizontalIcon className="h-3.5 w-3.5" />
          <span>
            {def.title} · {stage.name}
          </span>
          <span className="flex gap-1" aria-hidden>
            <span className={`h-2 w-2 rounded-full ${dot(st.gradio)}`} />
            <span className={`h-2 w-2 rounded-full ${dot(st.shim)}`} />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="flex w-[28rem] max-w-[calc(100vw-2rem)] flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <Link to={engineHref(def.id, true)} className="font-semibold underline-offset-2 hover:underline">
            {def.title}
          </Link>
          <Link to="/tools/engines" className="text-xs underline">
            Start or stop engines
          </Link>
        </div>
        <StageLinks def={def} st={st} current={stage.id} />
        <p className="text-xs text-muted-foreground">
          {stage.name}: {stage.blurb}.
          {stage.id === "custom" && !st.why(stage.id)
            ? ` It calls the ${st.shim.kind === "up" ? "shim" : "Gradio engine"}.`
            : ""}
        </p>
        <BackendStatus def={def} st={st} />
        <BackendAddresses def={def} />
      </PopoverContent>
    </Popover>
  </div>
);
