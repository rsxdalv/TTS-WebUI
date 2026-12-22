// The shapes of the launcher's extension API (core/internal/launcher/extensions.go).
import type { OnnxEngine } from "../../../functions/onnxEngines";

export interface Ext {
  package_name: string;
  name: string;
  description: string;
  website: string;
  extension_class: string;
  kind: "interface" | "decorator" | "host" | "platform";
  proxy: string;
  validation?: string;
  builtin: boolean;
  installed: boolean;
  disabled: boolean;
  can_be_disabled: boolean;
  requires: string[];
  requirements_state: Requirement[];
  /** Set on a model installed from the ONNX searcher: it is opened and removed, not installed or updated. */
  onnx_model?: OnnxEngine;
}

export interface Requirement {
  name: string;
  kind: "platform" | "entry";
  state: "ready" | "missing";
  via?: string;
  would?: string;
  installable?: boolean;
}

/** The answer to an install that needs the uv platform before the user has chosen the GPU (409, needs: gpu_choice). */
export interface GPUAsk {
  proposed: string;
  reason: string;
  choices: { label: string; row: string; approx_mb: number }[];
  model_cache?: ModelCacheInfo;
}

/** Where model downloads go (#489): what each kind would use, and what .env says already. */
export interface ModelCacheInfo {
  default_dir: string;
  self_contained_dir: string;
  already_set: boolean;
}

export type CacheKind = "default" | "self-contained" | "custom";
export interface CacheChoice {
  kind: CacheKind;
  path: string;
}

export interface ListAnswer {
  extensions: Ext[];
  app_running: boolean;
  warning?: string;
  platform: string;
  platform_ready: boolean;
  platform_detail?: string;
  requires_error?: string;
}

export type Op = "install" | "uninstall" | "check-dependencies" | "latest-version";
