import React from "react";
import { OnnxRunPage } from "../components/onnx/OnnxRunPage";
import { Button, kit } from "../components/kit";
import { cn } from "../lib/utils";

/** Adds punctuation to a text (/onnx-punctuate). */
const OnnxPunctuatePage = () => (
  <OnnxRunPage shape="punctuate" title="Punctuate (ONNX)" blurb="Adds punctuation to text that has none, on the CPU.">
    {(r) => (
      <>
        <p className={cn("whitespace-pre-wrap rounded-md p-3 text-base", kit.edge, kit.well, kit.ink)}>{r.text}</p>
        <div className="flex justify-end">
          <Button onClick={() => navigator.clipboard?.writeText(r.text)}>Copy text</Button>
        </div>
      </>
    )}
  </OnnxRunPage>
);

export default OnnxPunctuatePage;
