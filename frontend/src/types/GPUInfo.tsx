/** A process the app started and the video memory it (with what it started) holds, in MB. */
export type GPUSource = {
  /** Extension package name, or "gradio" / "audiocpp". */
  package?: string;
  name: string;
  /** What runs it: "PyTorch" (a Python process), "audio.cpp". */
  platform: string;
  pid: number;
  /** "shim" for an extension's Gradio-free process; absent for its Gradio engine. */
  variant?: string;
  vram_mb: number;
};

export type GPUInfo = {
  vram: number;
  name: string;
  cuda_capabilities: number[];
  used_vram: number;
  used_vram_total: number;
  cached_vram: number;
  torch_version: string;
  cuda_version: string;
  idx: number;
  multi_processor_count: number;
  temperature: number;
  power_draw: number;
  utilization: number;
  /** The app's own processes, with one GPU only. Absent until the first measurement is in. */
  sources?: GPUSource[];
  /** False when this system cannot tell per-process memory. */
  sources_measured?: boolean;
};
