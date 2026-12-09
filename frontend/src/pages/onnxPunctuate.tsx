import React from "react";
import { OnnxRunPage } from "../components/onnx/OnnxRunPage";

/** Adds punctuation to a text (/onnx-punctuate). */
const OnnxPunctuatePage = () => (
  <OnnxRunPage shape="punctuate" title="Punctuate (ONNX)" blurb="Adds punctuation to text that has none, on the CPU.">
    {(r) => <p className="whitespace-pre-wrap">{r.text}</p>}
  </OnnxRunPage>
);

export default OnnxPunctuatePage;
