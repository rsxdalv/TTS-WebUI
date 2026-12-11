import { prose } from "./styles";

export const SearchHeader = () => (
  <header className="flex flex-col gap-1">
    <h1 className="text-2xl font-bold">Onnx searcher</h1>
    <p className={prose}>
      ONNX speech and audio models, searched live in the sherpa-onnx releases (text to speech, speech to text,
      voice activity, separation…) and on Hugging Face (also music generation and voice conversion). Searching downloads
      nothing. A sherpa-onnx model this app can run has an Install button: it is installed on demand, with the
      sherpa-onnx version it needs (the Runs on column), and Open goes to the page that runs it. The others are
      listed with the reason they cannot run yet.
    </p>
  </header>
);
