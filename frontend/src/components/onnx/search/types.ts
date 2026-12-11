/**
 * The data contract of the ONNX model searcher: what the catalog server answers
 * (core/internal/platform/onnx/modelcatalog) and what the page's parts pass to each other.
 */
import type { OnnxEngine } from "../../../functions/onnxEngines";
import type { Privileges } from "../../../functions/privileges";

export type Entry = {
  /** GitHub asset name or Hugging Face repo id: the identity of a model, what install and files take. */
  name: string;
  origin: string;
  task: string;
  kind: string;
  family: string;
  variant: string;
  version: string;
  language: string;
  voice: string;
  quality: string;
  precision: string;
  license: string;
  /** Archive bytes; 0 = unknown (a Hugging Face repo has many files). */
  size: number;
  size_mb: number;
  downloads: number;
  likes: number;
  url: string;
  sha256: string;
  pinned: boolean;
  /** What this app knows about running it: the id once installed, the engine it needs, or why it cannot. */
  package?: string;
  engine?: string;
  runnable: boolean;
  run_note?: string;
  /** The name for people, split from `name` (modelcatalog/names.go). Absent from an older standalone server. */
  title?: string;
  /** Entries with the same key are builds of one model and stack into one row (modelcatalog/names.go). */
  stack_key?: string;
  /** What tells this build from the others of its stack, e.g. "low, int8". */
  variant_label?: string;
  /** With stack=true, on the entry that stands for a stack of two or more: all its builds, itself included. */
  variants?: Entry[];
};

export type SourceStatus = {
  name: string;
  count: number;
  fetched_at: string;
  stale: boolean;
  last_error?: string;
  warning?: string;
};

export type Result = {
  sources: SourceStatus[];
  /** Matching rows before the page was cut: stacks with stack=true, models otherwise. */
  total: number;
  /** Matching models before stacking. */
  total_models?: number;
  offset: number;
  limit: number;
  items: Entry[];
};

export type Facets = {
  total: number;
  tasks: Record<string, number>;
  origins: Record<string, number>;
  families: Record<string, number>;
  /** By language without region. */
  languages?: Record<string, number>;
  licenses?: Record<string, number>;
};

export type RepoFiles = {
  name: string;
  total_bytes: number;
  total_mb: number;
  files: { path: string; size: number; sha256?: string }[];
};

/** Everything the catalog is asked to filter and order by. Text values: "" means any. */
export type Filters = {
  q: string;
  task: string;
  origin: string;
  family: string;
  lang: string;
  license: string;
  /** Megabytes, as text; "" = no bound. */
  minMb: string;
  maxMb: string;
  sort: string;
  /** Also ask Hugging Face's own search for the typed words. */
  live: boolean;
  /** Only models this app can run. */
  runnable: boolean;
  /** Builds of one model as one row. */
  stack: boolean;
};

/** One install in progress or just finished: the lines the Go side reports. */
export type Install = { name: string; lines: string[]; state: "running" | "done" | "failed" };

/** What a row needs to draw and drive its actions. */
export type RowContext = {
  /** Installed models, by package id. */
  installed: Record<string, OnnxEngine>;
  /** An install is running: no other can start. */
  installing: boolean;
  privileges: Privileges | null;
  onInstall: (e: Entry) => void;
  onRemove: (pkg: string) => void;
  /** A Hugging Face repo's files, or a sherpa-onnx file's pin snippet. */
  onDetail: (e: Entry) => void;
};
