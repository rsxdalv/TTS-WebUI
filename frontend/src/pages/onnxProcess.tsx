import React from "react";
import { OnnxRunPage } from "../components/onnx/OnnxRunPage";
import { AudioOutput } from "../components/AudioComponents";
import { kit } from "../components/kit";
import { getWebuiURLWithHost } from "../data/getWebuiURL";
import { cn } from "../lib/utils";
import { SEND_TO_WITHOUT_AUDIO } from "../functions/sendTo";

/** Audio in, audio out: noise removal and stem separation (/onnx-process). */
const OnnxProcessPage = () => (
  <OnnxRunPage shape="process" title="Enhance and separate (ONNX)" blurb="Removes noise or splits a mix into parts, on the CPU.">
    {(r) => (
      <>
        {r.files.map((f) => (
          <div key={f.wav} className={cn("rounded-md p-2", kit.edge, kit.well)}>
            <AudioOutput label={f.name} audioOutput={{ url: getWebuiURLWithHost(f.wav) }} filter={SEND_TO_WITHOUT_AUDIO} />
          </div>
        ))}
        <p className={cn("text-sm", kit.muted)}>
          Saved as <code className={kit.code}>{r.folder}</code>
        </p>
      </>
    )}
  </OnnxRunPage>
);

export default OnnxProcessPage;
