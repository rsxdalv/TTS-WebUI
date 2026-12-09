import React from "react";
import { OnnxRunPage } from "../components/onnx/OnnxRunPage";
import { AudioOutput } from "../components/AudioComponents";
import { getWebuiURLWithHost } from "../data/getWebuiURL";
import { SEND_TO_WITHOUT_AUDIO } from "./audiocpp";

/** Audio in, audio out: noise removal and stem separation (/onnx-process). */
const OnnxProcessPage = () => (
  <OnnxRunPage shape="process" title="Enhance and separate (ONNX)" blurb="Removes noise or splits a mix into parts, on the CPU.">
    {(r) => (
      <>
        {r.files.map((f) => (
          <AudioOutput key={f.wav} label={f.name} audioOutput={{ url: getWebuiURLWithHost(f.wav) }} filter={SEND_TO_WITHOUT_AUDIO} />
        ))}
        <p className="text-sm text-gray-600">
          Saved as <code>{r.folder}</code>.
        </p>
      </>
    )}
  </OnnxRunPage>
);

export default OnnxProcessPage;
