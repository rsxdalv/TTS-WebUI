import { Template } from "../../components/Template";
import { SynthPage } from "../../synth/SynthPage";

/** The /tools/synth page (lazy route in routes.tsx): SoundFont instruments and a Tone.js synth. */
export default function ToolsSynth() {
  return (
    <Template title="Synth">
      <SynthPage />
    </Template>
  );
}
