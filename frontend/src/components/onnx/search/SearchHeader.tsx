import { prose } from "./styles";

export const SearchHeader = () => (
  <header className="flex flex-col gap-1">
    <h1 className="text-2xl font-bold">Onnx searcher</h1>
    <p className={prose}>
      Search ONNX speech and audio models from sherpa-onnx and Hugging Face, and install the ones this app can run.
    </p>
  </header>
);
