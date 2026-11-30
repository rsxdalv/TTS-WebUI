import { fetchOptionList } from "../functions/fetchOptionList";

export const modelsFnFactory = (
  setLoading: React.Dispatch<React.SetStateAction<boolean>>,
  setOptions: React.Dispatch<React.SetStateAction<string[]>>,
  prefix: string
) => ({
  fetchOptions: async () => {
    setLoading(true);
    setOptions(await fetchOptionList(`/api/gradio/${prefix}_get_models`));
    return setLoading(false);
  },

  openModels: () =>
    fetch(`/api/gradio/${prefix}_open_model_dir`, {
      method: "POST",
    }),

  unloadModel: () =>
    fetch(`/api/gradio/${prefix}_unload_model`, {
      method: "POST",
    }),
});
