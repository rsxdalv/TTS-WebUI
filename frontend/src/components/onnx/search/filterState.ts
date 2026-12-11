import { RUNNABLE_DEFAULT } from "./RunnableFilter";
import type { Filters } from "./types";

/** Whether the page asks the catalog to stack builds of one model (stack=true). */
export const STACK_DEFAULT = true;

/** The search as the page opens. */
export const initialFilters: Filters = {
  q: "",
  task: "",
  origin: "",
  family: "",
  lang: "",
  license: "",
  licenseKnown: false,
  precision: "",
  streaming: "",
  minMb: "",
  maxMb: "",
  sort: "downloads",
  live: true,
  runnable: RUNNABLE_DEFAULT,
  stack: STACK_DEFAULT,
};
