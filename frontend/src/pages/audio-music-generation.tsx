import { ModelGroup } from "../components/ModelGroup";
import { Template } from "../components/Template";

export const AudioMusicGenerationModelList = () => <ModelGroup id="audio-music-generation" />;

export default function AudioMusicGeneration() {
  return (
    <Template title="Audio Music Generation">
      <div className="w-full max-w-6xl p-2">
        <AudioMusicGenerationModelList />
      </div>
    </Template>
  );
}
