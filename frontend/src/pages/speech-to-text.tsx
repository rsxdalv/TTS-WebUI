import { ModelGroup } from "../components/ModelGroup";
import { Template } from "../components/Template";

export const SpeechToTextModelList = () => <ModelGroup id="speech-to-text" />;

export default function SpeechToText() {
  return (
    <Template title="Speech to Text">
      <div className="w-full max-w-6xl p-2">
        <SpeechToTextModelList />
      </div>
    </Template>
  );
}
