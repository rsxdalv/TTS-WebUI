import React from "react";
import { Link } from "react-router-dom";
import { OnnxRunPage } from "../components/onnx/OnnxRunPage";
import { Badge, buttonClass, kit } from "../components/kit";
import { getWebuiURLWithHost } from "../data/getWebuiURL";
import { cn } from "../lib/utils";

/** What is in a clip: stretches of speech, speakers, tags, languages (/onnx-analyze). */
const OnnxAnalyzePage = () => (
  <OnnxRunPage shape="analyze" title="Analyze audio (ONNX)" blurb="Finds speech, speakers, sounds or musical notes in a clip, on the CPU.">
    {(r) => (
      <>
        {r.labels.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {r.labels.map((l) => (
              <li key={l.name}>
                <Badge tone="info" className="text-sm">
                  {l.name}
                  {l.score ? ` (${Math.round(l.score * 100)}%)` : ""}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        {r.segments.length > 0 && (
          <ul className={cn("divide-y divide-gray-300 rounded-md font-mono text-sm dark:divide-gray-700", kit.edge, kit.well, kit.ink)}>
            {r.segments.map((s, i) => (
              <li key={i} className="flex flex-wrap gap-x-3 px-3 py-1.5">
                <span className={cn("tabular-nums", kit.muted)}>
                  {s.start.toFixed(2)} – {s.end.toFixed(2)} s
                </span>
                {s.label && <span className="font-semibold">{s.label}</span>}
                {s.text && <span>{s.text}</span>}
              </li>
            ))}
          </ul>
        )}
        {!r.labels.length && !r.segments.length && <p className={kit.prose}>{r.text || "Nothing was found."}</p>}
        {r.midi && (
          <p className={cn("flex flex-wrap items-center gap-2 text-sm", kit.muted)}>
            <a className={buttonClass("primary")} href={getWebuiURLWithHost(r.midi)} download>
              Download MIDI
            </a>
            <span>
              It opens in <Link className="underline" to="/tools/synth">Tools &gt; Synth</Link>.
            </span>
          </p>
        )}
        <p className={cn("text-sm", kit.muted)}>
          {r.seconds.toFixed(1)} s, saved as <code className={kit.code}>{r.folder}</code>
        </p>
      </>
    )}
  </OnnxRunPage>
);

export default OnnxAnalyzePage;
