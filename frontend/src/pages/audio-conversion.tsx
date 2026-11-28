import { ModelGroup } from "../components/ModelGroup";
import { Template } from "../components/Template";

export const AudioConversionModelList = () => <ModelGroup id="audio-conversion" />;

export default function AudioConversion() {
  return (
    <Template title="Audio Conversion">
      <div className="w-full max-w-6xl p-2">
        <AudioConversionModelList />
      </div>
    </Template>
  );
}
