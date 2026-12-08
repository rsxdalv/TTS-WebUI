import React from "react";
import { OnnxRunPage } from "../components/onnx/OnnxRunPage";

/** Speech to text with an installed ONNX model (/onnx-transcribe). */
const OnnxTranscribePage = () => (
  <OnnxRunPage shape="transcribe" title="Transcribe (ONNX)" blurb="Speech to text on the CPU, with no Python.">
    {(r) => (
      <>
        <p className="whitespace-pre-wrap">{r.text || "No speech was recognised."}</p>
        <p className="text-sm text-gray-600">
          {r.seconds.toFixed(1)} s, saved as <code>{r.folder}</code>.
        </p>
      </>
    )}
  </OnnxRunPage>
);

export default OnnxTranscribePage;
