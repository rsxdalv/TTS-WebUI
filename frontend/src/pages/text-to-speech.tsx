import { ModelGroup } from "../components/ModelGroup";
import { Template } from "../components/Template";

export const TextToSpeechModelList = () => <ModelGroup id="text-to-speech" />;

export default function TextToSpeech() {
  return (
    <Template title="Text to Speech">
      <div className="w-full max-w-6xl p-2">
        <TextToSpeechModelList />
      </div>
    </Template>
  );
}
