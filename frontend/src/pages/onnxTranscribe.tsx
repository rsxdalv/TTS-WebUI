import React from "react";
import { OnnxRunPage } from "../components/onnx/OnnxRunPage";
import { Button, kit } from "../components/kit";
import { cn } from "../lib/utils";

/** Speech to text with an installed ONNX model (/onnx-transcribe). */
const OnnxTranscribePage = () => (
  <OnnxRunPage shape="transcribe" title="Transcribe (ONNX)" blurb="Speech to text on the CPU, with no Python.">
    {(r) => (
      <>
        <p className={cn("whitespace-pre-wrap rounded-md p-3 text-base", kit.edge, kit.well, kit.ink)}>
          {r.text || "No speech was recognised."}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={cn("text-sm", kit.muted)}>
            {r.seconds.toFixed(1)} s, saved as <code className={kit.code}>{r.folder}</code>
          </p>
          {r.text && <Button onClick={() => navigator.clipboard?.writeText(r.text)}>Copy text</Button>}
        </div>
      </>
    )}
  </OnnxRunPage>
);

export default OnnxTranscribePage;
