/**
 * The data contract of the ONNX model searcher: what the catalog server answers
 * (core/internal/platform/onnx/modelcatalog) and what the page's parts pass to each other.
 */
import type React from "react";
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
  /** sherpa-onnx release tag. */
  release?: string;
  /** When the source last changed it, RFC 3339; "0001-01-01T00:00:00Z" = not known. */
  updated?: string;
  /** What it takes and gives, for a model the app knows. */
  shape?: string;
  tags?: string[];
  /** Normalized codes of every language it speaks (modelcatalog/language.go). */
  languages?: string[];
  /** More than one language, listed or not. */
  multilingual?: boolean;
  /** Takes audio as it arrives (modelcatalog/streaming.go). */
  streaming?: boolean;
  /** Where a license its source does not list came from (onnx/licenses.go). */
  license_source?: string;
  /** Audio of the model speaking (modelcatalog/sample.go). */
  sample_url?: string;
  /** Hz (modelcatalog/samplerate.go). */
  sample_rate?: number;
};

/** The identity of a row: React key, selection, keyboard focus. */
export const rowKey = (e: Entry) => `${e.origin}/${e.name}`;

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
  /** All the matches (not only this page) by engine (modelcatalog/engines.go). */
  engines?: Record<string, number>;
};

export type Facets = {
  total: number;
  tasks: Record<string, number>;
  origins: Record<string, number>;
  families: Record<string, number>;
  /** By language without region. */
  languages?: Record<string, number>;
  licenses?: Record<string, number>;
  /** "default" = the name says none. */
  precisions?: Record<string, number>;
  /** Under "streaming" and "offline". */
  streaming?: Record<string, number>;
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
  /** Only models that list a license (license_known=). */
  licenseKnown: boolean;
  /** int8, fp16, fp32, or "default" for none (precision=). */
  precision: string;
  /** "streaming" or "offline" (streaming=). */
  streaming: string;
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
export type Install = {
  name: string;
  lines: string[];
  state: "running" | "done" | "failed";
  /** 0 to 1 while downloading, when known. */
  progress?: number;
};

/** What a filter control gets. */
export type FilterProps = {
  filters: Filters;
  update: (patch: Partial<Filters>) => void;
  facets: Facets | null;
  /** Whether the numbers in `facets` are worth showing beside the choices. */
  showCounts: boolean;
};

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
  /** The running or just finished install. */
  install: Install | null;
  /** The search shows only what runs here. */
  runnableOnly: boolean;
  /** A row was chosen: open its details. */
  onOpen: (e: Entry) => void;
  /** rowKey of the row whose details are open. */
  selectedKey: string | null;
  /** Extra attributes of a row, for keyboard navigation (useKeyboardNav.ts). */
  rowProps: (e: Entry) => React.HTMLAttributes<HTMLTableRowElement>;
};
