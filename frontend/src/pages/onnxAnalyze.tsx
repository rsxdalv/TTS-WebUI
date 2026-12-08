import React from "react";
import { OnnxRunPage } from "../components/onnx/OnnxRunPage";

/** What is in a clip: stretches of speech, speakers, tags, languages (/onnx-analyze). */
const OnnxAnalyzePage = () => (
  <OnnxRunPage shape="analyze" title="Analyze audio (ONNX)" blurb="Finds speech, speakers or sounds in a clip, on the CPU.">
    {(r) => (
      <>
        {r.labels.length > 0 && (
          <ul>
            {r.labels.map((l) => (
              <li key={l.name}>
                {l.name}
                {l.score ? ` (${Math.round(l.score * 100)}%)` : ""}
              </li>
            ))}
          </ul>
        )}
        {r.segments.length > 0 && (
          <ul className="font-mono text-sm">
            {r.segments.map((s) => (
              <li key={`${s.start}-${s.end}`}>
                {s.start.toFixed(2)} – {s.end.toFixed(2)} s {s.label} {s.text}
              </li>
            ))}
          </ul>
        )}
        {!r.labels.length && !r.segments.length && <p>{r.text || "Nothing was found."}</p>}
        <p className="text-sm text-gray-600">
          {r.seconds.toFixed(1)} s, saved as <code>{r.folder}</code>.
        </p>
      </>
    )}
  </OnnxRunPage>
);

export default OnnxAnalyzePage;
